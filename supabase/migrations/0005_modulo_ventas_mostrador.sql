-- =============================================================================
-- 0005_modulo_ventas_mostrador.sql  (Fase 3)
-- Módulo VentasMostrador: caja del local dentro de /admin.
--
-- Zero-Core-Migration: tablas propias ventas_mostrador (ticket, medio de pago,
-- quién atendió, anulación) y cierres_caja, ligadas al Núcleo solo por
-- comercio_id y venta_id.
-- Cada cobro es registrar_venta con canal "mostrador", sin reserva y pagada:
-- el stock baja en el acto por el ledger. Anular = cancelar_venta del Núcleo
-- (devuelve el stock), solo el dueño y antes del cierre de caja.
--
-- También: fijar_stock_minimo (alertas de stock bajo desde el panel).
-- Se apaga con comercios.modulos_activos.ventas_mostrador = false.
-- No llama a CheckoutWhatsApp, PagosOnline ni FacturacionARCA.
-- Idempotente: se puede correr dos veces.
-- =============================================================================

CREATE TABLE IF NOT EXISTS ventas_mostrador (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  venta_id uuid NOT NULL UNIQUE REFERENCES ventas (id) ON DELETE RESTRICT,
  numero_ticket bigint NOT NULL,
  medio_pago text NOT NULL,
  cajero_id uuid,
  cajero_nombre text,
  cierre_id uuid,
  anulada_en timestamptz,
  anulada_por uuid,
  motivo_anulacion text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ventas_mostrador_ticket UNIQUE (comercio_id, numero_ticket),
  CONSTRAINT ventas_mostrador_medio CHECK (length(trim(medio_pago)) BETWEEN 1 AND 40)
);

COMMENT ON TABLE ventas_mostrador IS
  'Módulo VentasMostrador: número de ticket, medio de pago y cajero de cada venta de mostrador. La venta y el stock viven en el Núcleo.';

CREATE INDEX IF NOT EXISTS idx_ventas_mostrador_comercio ON ventas_mostrador (comercio_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_ventas_mostrador_abiertas ON ventas_mostrador (comercio_id) WHERE cierre_id IS NULL;

-- Cierres de caja: foto de lo vendido en el local entre un cierre y el siguiente.
CREATE TABLE IF NOT EXISTS cierres_caja (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  numero bigint NOT NULL,
  desde timestamptz,
  hasta timestamptz NOT NULL DEFAULT now(),
  cantidad integer NOT NULL DEFAULT 0,
  anuladas integer NOT NULL DEFAULT 0,
  total numeric(12, 2) NOT NULL DEFAULT 0,
  por_medio jsonb NOT NULL DEFAULT '{}'::jsonb,
  por_cajero jsonb NOT NULL DEFAULT '{}'::jsonb,
  efectivo_esperado numeric(12, 2) NOT NULL DEFAULT 0,
  efectivo_contado numeric(12, 2) NOT NULL DEFAULT 0,
  diferencia numeric(12, 2) NOT NULL DEFAULT 0,
  nota text,
  cerrado_por uuid,
  cerrado_por_nombre text,
  CONSTRAINT cierres_caja_numero UNIQUE (comercio_id, numero)
);

ALTER TABLE cierres_caja ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cierres_caja_select ON cierres_caja;
CREATE POLICY cierres_caja_select ON cierres_caja
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));
REVOKE ALL ON TABLE cierres_caja FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE cierres_caja TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ventas_mostrador_cierre_fk') THEN
    ALTER TABLE ventas_mostrador ADD CONSTRAINT ventas_mostrador_cierre_fk FOREIGN KEY (cierre_id) REFERENCES cierres_caja (id);
  END IF;
END
$$;

-- Nombre visible del usuario logueado (para tickets y cierres).
CREATE OR REPLACE FUNCTION mostrador_nombre_usuario()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(auth.jwt() -> 'user_metadata' ->> 'name', ''), auth.jwt() ->> 'email', 'Sin nombre');
$$;

ALTER TABLE ventas_mostrador ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ventas_mostrador_select ON ventas_mostrador;
CREATE POLICY ventas_mostrador_select ON ventas_mostrador
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

REVOKE ALL ON TABLE ventas_mostrador FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE ventas_mostrador TO authenticated;

-- -----------------------------------------------------------------------------
-- mostrador_cobrar
-- p_items: [{ "variante_id": "...", "cantidad": 2 }]  (venta suelta: gramos)
-- Devuelve la venta del Núcleo + el ticket del módulo.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION mostrador_cobrar(
  p_comercio_id uuid,
  p_items jsonb,
  p_medio_pago text,
  p_descuento numeric DEFAULT 0,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res jsonb;
  v_venta uuid;
  v_ticket ventas_mostrador%ROWTYPE;
BEGIN
  IF NOT nucleo_usuario_en_comercio(p_comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  IF NOT COALESCE((SELECT (modulos_activos ->> 'ventas_mostrador')::boolean FROM comercios WHERE id = p_comercio_id), false) THEN
    RAISE EXCEPTION 'modulo_inactivo';
  END IF;
  IF p_medio_pago IS NULL OR length(trim(p_medio_pago)) = 0 THEN
    RAISE EXCEPTION 'medio_de_pago_requerido';
  END IF;

  -- Venta pagada, sin reserva: el stock baja en el acto. Si falta stock, no queda nada.
  v_res := registrar_venta(
    p_comercio_id, 'mostrador', p_items, NULL,
    COALESCE(p_descuento, 0), 0, NULL,
    false, true,
    CASE WHEN p_idempotency_key IS NULL THEN NULL ELSE 'mostrador:' || p_idempotency_key END
  );
  v_venta := (v_res -> 'venta' ->> 'id')::uuid;

  -- Reintento con la misma clave: el ticket ya existe.
  SELECT * INTO v_ticket FROM ventas_mostrador WHERE venta_id = v_venta;
  IF NOT FOUND THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_comercio_id::text || '|ticket', 0));
    INSERT INTO ventas_mostrador (comercio_id, venta_id, numero_ticket, medio_pago, cajero_id, cajero_nombre)
    VALUES (
      p_comercio_id, v_venta,
      COALESCE((SELECT max(numero_ticket) FROM ventas_mostrador WHERE comercio_id = p_comercio_id), 0) + 1,
      left(trim(p_medio_pago), 40), auth.uid(), left(mostrador_nombre_usuario(), 120)
    )
    RETURNING * INTO v_ticket;
  END IF;

  -- La venta queda "pagada" (no "entregada") para que el dueño la pueda anular
  -- con cancelar_venta antes del cierre de caja.
  RETURN nucleo_venta_a_json(v_venta) || jsonb_build_object('ticket', to_jsonb(v_ticket));
END;
$$;

COMMENT ON FUNCTION mostrador_cobrar(uuid, jsonb, text, numeric, text) IS
  'Cobro de mostrador: registrar_venta (canal mostrador, sin reserva, pagada) + ticket del módulo con quién atendió.';

REVOKE ALL ON FUNCTION mostrador_cobrar(uuid, jsonb, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mostrador_cobrar(uuid, jsonb, text, numeric, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- mostrador_anular: solo el dueño, antes del cierre de caja. Devuelve el stock
-- con cancelar_venta del Núcleo.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION mostrador_anular(p_comercio_id uuid, p_venta_id uuid, p_motivo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_t ventas_mostrador%ROWTYPE;
BEGIN
  IF nucleo_rol_en_comercio(p_comercio_id) IS DISTINCT FROM 'dueno' THEN
    RAISE EXCEPTION 'no_autorizado: solo el dueño puede anular ventas';
  END IF;
  SELECT * INTO v_t FROM ventas_mostrador WHERE comercio_id = p_comercio_id AND venta_id = p_venta_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'venta_inexistente';
  END IF;
  IF v_t.anulada_en IS NOT NULL THEN
    RETURN to_jsonb(v_t);
  END IF;
  IF v_t.cierre_id IS NOT NULL THEN
    RAISE EXCEPTION 'venta_en_caja_cerrada';
  END IF;

  PERFORM nucleo_cancelar_venta(p_venta_id, 'mostrador-anular:' || p_venta_id,
    'Anulación de venta del local' || COALESCE(': ' || NULLIF(trim(p_motivo), ''), ''));

  UPDATE ventas_mostrador
     SET anulada_en = now(), anulada_por = auth.uid(), motivo_anulacion = left(NULLIF(trim(p_motivo), ''), 200)
   WHERE id = v_t.id
  RETURNING * INTO v_t;
  RETURN to_jsonb(v_t);
END;
$$;

-- -----------------------------------------------------------------------------
-- Caja abierta y cierre de caja (dueño o cajero)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION mostrador_resumen(p_comercio_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v jsonb;
BEGIN
  IF NOT nucleo_usuario_en_comercio(p_comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  WITH abiertas AS (
    SELECT t.*, ve.total
    FROM ventas_mostrador t JOIN ventas ve ON ve.id = t.venta_id
    WHERE t.comercio_id = p_comercio_id AND t.cierre_id IS NULL
  ), validas AS (SELECT * FROM abiertas WHERE anulada_en IS NULL)
  SELECT jsonb_build_object(
    'desde', COALESCE((SELECT max(hasta) FROM cierres_caja WHERE comercio_id = p_comercio_id), (SELECT min(creado_en) FROM abiertas)),
    'cantidad', (SELECT count(*) FROM validas),
    'anuladas', (SELECT count(*) FROM abiertas WHERE anulada_en IS NOT NULL),
    'total', COALESCE((SELECT sum(total) FROM validas), 0),
    'por_medio', COALESCE((SELECT jsonb_object_agg(medio_pago, s) FROM (SELECT medio_pago, sum(total) s FROM validas GROUP BY 1) x), '{}'::jsonb),
    'por_cajero', COALESCE((SELECT jsonb_object_agg(n, jsonb_build_object('ventas', c, 'total', s))
                            FROM (SELECT COALESCE(cajero_nombre, 'Sin nombre') n, count(*) c, sum(total) s FROM validas GROUP BY 1) x), '{}'::jsonb),
    'efectivo_esperado', COALESCE((SELECT sum(total) FROM validas WHERE medio_pago = 'Efectivo'), 0)
  ) INTO v;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION mostrador_cerrar_caja(p_comercio_id uuid, p_efectivo_contado numeric, p_nota text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r jsonb;
  v_c cierres_caja%ROWTYPE;
BEGIN
  IF NOT nucleo_usuario_en_comercio(p_comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  IF p_efectivo_contado IS NULL OR p_efectivo_contado < 0 THEN
    RAISE EXCEPTION 'efectivo_invalido';
  END IF;
  -- Un cierre a la vez por comercio (dos cajeros cerrando juntos no se pisan).
  PERFORM pg_advisory_xact_lock(hashtextextended(p_comercio_id::text || '|cierre', 0));
  r := mostrador_resumen(p_comercio_id);

  INSERT INTO cierres_caja (
    comercio_id, numero, desde, cantidad, anuladas, total, por_medio, por_cajero,
    efectivo_esperado, efectivo_contado, diferencia, nota, cerrado_por, cerrado_por_nombre
  ) VALUES (
    p_comercio_id,
    COALESCE((SELECT max(numero) FROM cierres_caja WHERE comercio_id = p_comercio_id), 0) + 1,
    (r ->> 'desde')::timestamptz, (r ->> 'cantidad')::int, (r ->> 'anuladas')::int, (r ->> 'total')::numeric,
    r -> 'por_medio', r -> 'por_cajero', (r ->> 'efectivo_esperado')::numeric,
    round(p_efectivo_contado, 2), round(p_efectivo_contado - (r ->> 'efectivo_esperado')::numeric, 2),
    left(NULLIF(trim(p_nota), ''), 300), auth.uid(), left(mostrador_nombre_usuario(), 120)
  )
  RETURNING * INTO v_c;

  UPDATE ventas_mostrador SET cierre_id = v_c.id WHERE comercio_id = p_comercio_id AND cierre_id IS NULL;
  RETURN to_jsonb(v_c);
END;
$$;

REVOKE ALL ON FUNCTION mostrador_anular(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION mostrador_resumen(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION mostrador_cerrar_caja(uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION mostrador_nombre_usuario() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mostrador_anular(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION mostrador_resumen(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION mostrador_cerrar_caja(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION mostrador_nombre_usuario() TO authenticated;

-- -----------------------------------------------------------------------------
-- fijar_stock_minimo: umbral de alerta de una variante (solo dueño).
-- No mueve stock; si la variante comparte stock, se fija en la titular.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION fijar_stock_minimo(p_variante_id uuid, p_minimo numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_var variantes%ROWTYPE;
BEGIN
  SELECT * INTO v_var FROM variantes WHERE id = p_variante_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'variante_inexistente';
  END IF;
  IF nucleo_rol_en_comercio(v_var.comercio_id) IS DISTINCT FROM 'dueno' THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  IF p_minimo IS NULL OR p_minimo < 0 THEN
    RAISE EXCEPTION 'cantidad_invalida';
  END IF;
  UPDATE variantes
     SET stock_minimo = p_minimo, actualizado_en = now()
   WHERE id = COALESCE(v_var.stock_de, v_var.id)
  RETURNING * INTO v_var;
  RETURN jsonb_build_object('variante_id', v_var.id, 'stock_actual', v_var.stock_actual, 'stock_minimo', v_var.stock_minimo);
END;
$$;

REVOKE ALL ON FUNCTION fijar_stock_minimo(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fijar_stock_minimo(uuid, numeric) TO authenticated;
