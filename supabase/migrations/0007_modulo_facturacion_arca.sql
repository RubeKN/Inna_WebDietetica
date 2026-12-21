-- =============================================================================
-- 0007_modulo_facturacion_arca.sql  (Fase 6, parte sin certificados)
-- Módulo FacturacionARCA: comprobante legal 1:1 con la venta.
--
-- Lo que hace este archivo:
--   - Tabla propia comprobantes_legales (venta_id UNIQUE: un reintento nunca
--     genera dos comprobantes).
--   - Escucha el evento del Núcleo venta.pagada (outbox eventos_nucleo) y, si
--     facturacion_arca está activo, deja el comprobante "pendiente_cae" con el
--     tipo y los importes calculados. No llama a PagosOnline ni a WhatsApp.
--   - Tipo: monotributo -> Factura C. Responsable inscripto -> Factura A si el
--     cliente es responsable inscripto con CUIT; si no, Factura B.
--   - Importes por alícuota desde el snapshot de detalle_venta (los precios
--     son finales, con IVA incluido).
--
-- Lo que NO hace (necesita certificados de ARCA): pedir el CAE a wsfev1 con
-- un ticket de WSAA, numerar con el último comprobante autorizado y generar
-- el PDF. Eso va en una Edge Function que toma los "pendiente_cae" y llama a
-- facturacion_registrar_cae. Mientras tanto, todo ticket sigue diciendo
-- "Documento no válido como factura".
--
-- Zero-Core-Migration: sin columnas nuevas en el Núcleo.
-- =============================================================================

CREATE TABLE IF NOT EXISTS comprobantes_legales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  venta_id uuid NOT NULL UNIQUE REFERENCES ventas (id) ON DELETE RESTRICT,
  tipo_comprobante text NOT NULL,
  punto_venta integer,
  numero bigint,
  cae text,
  cae_vencimiento date,
  pdf_path text,
  neto_gravado numeric(12, 2) NOT NULL DEFAULT 0,
  iva numeric(12, 2) NOT NULL DEFAULT 0,
  iva_detalle jsonb NOT NULL DEFAULT '[]'::jsonb,
  percepciones numeric(12, 2) NOT NULL DEFAULT 0,
  total numeric(12, 2) NOT NULL,
  receptor jsonb NOT NULL DEFAULT '{}'::jsonb,
  estado text NOT NULL DEFAULT 'pendiente_cae',
  error text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comprobantes_tipo CHECK (tipo_comprobante IN ('A', 'B', 'C')),
  CONSTRAINT comprobantes_estado CHECK (estado IN ('pendiente_cae', 'autorizado', 'rechazado')),
  CONSTRAINT comprobantes_numero UNIQUE (comercio_id, tipo_comprobante, punto_venta, numero)
);

COMMENT ON TABLE comprobantes_legales IS
  'Módulo FacturacionARCA. 1:1 con la venta. CAE, número y PDF los completa la integración con wsfev1.';

ALTER TABLE comprobantes_legales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS comprobantes_select ON comprobantes_legales;
CREATE POLICY comprobantes_select ON comprobantes_legales
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));
REVOKE ALL ON TABLE comprobantes_legales FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE comprobantes_legales TO authenticated;

-- -----------------------------------------------------------------------------
-- Prepara el comprobante de una venta pagada (idempotente).
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION facturacion_preparar(p_venta_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_venta ventas%ROWTYPE;
  v_com comercios%ROWTYPE;
  v_cli clientes%ROWTYPE;
  v_tipo text;
  v_bruto numeric;
  v_factor numeric;
  v_detalle jsonb;
  v_neto numeric;
  v_iva numeric;
  v_id uuid;
BEGIN
  SELECT id INTO v_id FROM comprobantes_legales WHERE venta_id = p_venta_id;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  SELECT * INTO v_venta FROM ventas WHERE id = p_venta_id;
  SELECT * INTO v_com FROM comercios WHERE id = v_venta.comercio_id;
  IF NOT COALESCE((v_com.modulos_activos ->> 'facturacion_arca')::boolean, false) THEN
    RETURN NULL;
  END IF;
  IF v_venta.cliente_id IS NOT NULL THEN
    SELECT * INTO v_cli FROM clientes WHERE id = v_venta.cliente_id;
  END IF;

  IF v_com.condicion_iva = 'monotributo' THEN
    v_tipo := 'C';
  ELSIF v_cli.condicion_iva = 'responsable_inscripto' AND length(regexp_replace(COALESCE(v_cli.dni_cuit, ''), '\D', '', 'g')) = 11 THEN
    v_tipo := 'A';
  ELSE
    v_tipo := 'B';
  END IF;

  -- Precios finales con IVA. El descuento se reparte en proporción entre las
  -- líneas; el envío se factura como un concepto más al 21%.
  SELECT sum(subtotal) INTO v_bruto FROM detalle_venta WHERE venta_id = v_venta.id;
  v_factor := CASE WHEN COALESCE(v_bruto, 0) > 0 THEN (v_bruto - v_venta.descuento) / v_bruto ELSE 1 END;

  WITH lineas AS (
    SELECT alicuota_iva AS alic, subtotal * v_factor AS final FROM detalle_venta WHERE venta_id = v_venta.id
    UNION ALL
    SELECT 21, v_venta.recargo_envio WHERE v_venta.recargo_envio > 0
  ), por_alic AS (
    SELECT alic, round(sum(final), 2) AS final, round(sum(final) / (1 + alic / 100), 2) AS neto
    FROM lineas GROUP BY alic
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('alicuota', alic, 'neto', neto, 'iva', final - neto) ORDER BY alic), '[]'::jsonb),
         COALESCE(sum(neto), 0), COALESCE(sum(final - neto), 0)
    INTO v_detalle, v_neto, v_iva
  FROM por_alic;

  INSERT INTO comprobantes_legales (
    comercio_id, venta_id, tipo_comprobante, punto_venta,
    neto_gravado, iva, iva_detalle, total, receptor
  ) VALUES (
    v_venta.comercio_id, v_venta.id, v_tipo,
    NULLIF(v_com.configuracion -> 'arca' ->> 'punto_venta', '')::integer,
    CASE WHEN v_tipo = 'C' THEN v_venta.total ELSE v_neto END,
    CASE WHEN v_tipo = 'C' THEN 0 ELSE v_iva END,
    CASE WHEN v_tipo = 'C' THEN '[]'::jsonb ELSE v_detalle END,
    v_venta.total,
    jsonb_build_object(
      'condicion_iva', COALESCE(v_cli.condicion_iva::text, 'consumidor_final'),
      'documento', NULLIF(regexp_replace(COALESCE(v_cli.dni_cuit, ''), '\D', '', 'g'), ''),
      'nombre', v_cli.nombre
    )
  )
  ON CONFLICT (venta_id) DO NOTHING
  RETURNING id INTO v_id;

  RETURN COALESCE(v_id, (SELECT id FROM comprobantes_legales WHERE venta_id = p_venta_id));
END;
$$;

-- Escucha el evento del Núcleo (no a PagosOnline ni a otro módulo).
CREATE OR REPLACE FUNCTION facturacion_escuchar_evento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.tipo = 'venta.pagada' THEN
    -- Un error de facturación nunca bloquea el cobro: el Núcleo sigue y el
    -- comprobante se puede preparar después con facturacion_preparar.
    BEGIN
      PERFORM facturacion_preparar((NEW.payload ->> 'venta_id')::uuid);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'facturacion_preparar falló para la venta %: %', NEW.payload ->> 'venta_id', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_facturacion_venta_pagada ON eventos_nucleo;
CREATE TRIGGER trg_facturacion_venta_pagada
  AFTER INSERT ON eventos_nucleo
  FOR EACH ROW
  EXECUTE PROCEDURE facturacion_escuchar_evento();

-- La integración con wsfev1 (Edge Function con service role) registra el resultado.
CREATE OR REPLACE FUNCTION facturacion_registrar_cae(
  p_comprobante_id uuid,
  p_numero bigint,
  p_cae text,
  p_cae_vencimiento date,
  p_pdf_path text DEFAULT NULL,
  p_error text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c comprobantes_legales%ROWTYPE;
BEGIN
  SELECT * INTO v_c FROM comprobantes_legales WHERE id = p_comprobante_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'comprobante_inexistente';
  END IF;
  IF v_c.estado = 'autorizado' THEN
    RETURN to_jsonb(v_c);   -- idempotente: un CAE ya otorgado no se pisa
  END IF;
  UPDATE comprobantes_legales
     SET numero = p_numero, cae = p_cae, cae_vencimiento = p_cae_vencimiento, pdf_path = p_pdf_path,
         estado = CASE WHEN p_cae IS NOT NULL THEN 'autorizado' ELSE 'rechazado' END,
         error = p_error, actualizado_en = now()
   WHERE id = v_c.id
  RETURNING * INTO v_c;
  RETURN to_jsonb(v_c);
END;
$$;

REVOKE ALL ON FUNCTION facturacion_preparar(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION facturacion_escuchar_evento() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION facturacion_registrar_cae(uuid, bigint, text, date, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION facturacion_registrar_cae(uuid, bigint, text, date, text, text) TO service_role;
