-- =============================================================================
-- 0006_modulo_pagos_online.sql  (Fase 5, parte sin credenciales)
-- Módulo PagosOnline (Mercado Pago): tabla propia + procesamiento idempotente.
--
-- Lo que hace falta de afuera (credenciales) vive en las Edge Functions
-- supabase/functions/mp-crear-preferencia y supabase/functions/mp-webhook:
-- el webhook valida la firma, CONSULTA EL PAGO A LA API de Mercado Pago y
-- recién ahí llama a pagos_procesar_pago con la service role.
--
-- Reglas:
--   - Cero datos de tarjeta: del pago se guarda una lista blanca de campos
--     (estado, monto, moneda, medio, fechas). Nada de PAN, CVV, vencimiento,
--     titular, primeros/últimos dígitos ni tokens.
--   - Idempotencia por (comercio, proveedor, external_payment_id).
--   - Pago aprobado y por el total: confirmar pago en el Núcleo.
--   - Pago cancelado o vencido con la venta pendiente: cancelar la venta.
--   - Zero-Core-Migration: no se agregan columnas al Núcleo.
-- Se apaga con comercios.modulos_activos.pagos_online = false.
-- =============================================================================

CREATE TABLE IF NOT EXISTS pagos_online (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  venta_id uuid NOT NULL REFERENCES ventas (id) ON DELETE RESTRICT,
  proveedor text NOT NULL DEFAULT 'mercado_pago',
  external_payment_id text,
  preferencia_id text,
  estado text NOT NULL,
  monto numeric(12, 2),
  moneda text NOT NULL DEFAULT 'ARS',
  payload_webhook jsonb NOT NULL DEFAULT '{}'::jsonb,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pagos_online_externo UNIQUE (comercio_id, proveedor, external_payment_id)
);

COMMENT ON TABLE pagos_online IS
  'Módulo PagosOnline. Un intento de pago por fila. Sin datos de tarjeta: payload_webhook guarda solo campos de una lista blanca.';

CREATE INDEX IF NOT EXISTS idx_pagos_online_venta ON pagos_online (venta_id);

ALTER TABLE pagos_online ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pagos_online_select ON pagos_online;
CREATE POLICY pagos_online_select ON pagos_online
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

REVOKE ALL ON TABLE pagos_online FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE pagos_online TO authenticated;

-- -----------------------------------------------------------------------------
-- Núcleo: confirmar_pago_venta con núcleo interno (igual que cancelar_venta en
-- 0002), para que un módulo que valida su propio acceso (el webhook con
-- service role, que no tiene usuario) confirme sin duplicar la lógica.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION nucleo_confirmar_pago_venta(p_venta_id uuid, p_idempotency_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_venta ventas%ROWTYPE;
  v_prev jsonb;
  v_linea detalle_venta%ROWTYPE;
  v_resultado jsonb;
  v_ids uuid[];
BEGIN
  SELECT * INTO v_venta FROM ventas WHERE id = p_venta_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'venta_inexistente';
  END IF;

  PERFORM nucleo_idempotencia_lock(v_venta.comercio_id, p_idempotency_key, 'confirmar_pago_venta');
  IF p_idempotency_key IS NOT NULL THEN
    v_prev := nucleo_idempotencia_leer(v_venta.comercio_id, p_idempotency_key, 'confirmar_pago_venta');
    IF v_prev IS NOT NULL THEN
      RETURN v_prev;
    END IF;
  END IF;

  IF v_venta.estado = 'cancelada' THEN
    RAISE EXCEPTION 'venta_cancelada';
  END IF;

  IF v_venta.estado IN ('pagada', 'preparando', 'entregada') THEN
    v_resultado := nucleo_venta_a_json(v_venta.id);
    PERFORM nucleo_idempotencia_guardar(v_venta.comercio_id, p_idempotency_key, 'confirmar_pago_venta', v_resultado);
    RETURN v_resultado;
  END IF;

  IF v_venta.stock_reservado AND NOT v_venta.stock_descontado THEN
    SELECT array_agg(DISTINCT variante_id) INTO v_ids FROM detalle_venta WHERE venta_id = v_venta.id;
    PERFORM nucleo_bloquear_titulares(v_venta.comercio_id, v_ids);
    FOR v_linea IN SELECT * FROM detalle_venta WHERE venta_id = v_venta.id ORDER BY variante_id
    LOOP
      PERFORM nucleo_aplicar_movimiento(v_venta.comercio_id, v_linea.variante_id, 'liberacion', v_linea.cantidad_stock,
        'pago', v_venta.id, 'Libera reserva al confirmar pago');
      PERFORM nucleo_aplicar_movimiento(v_venta.comercio_id, v_linea.variante_id, 'salida', v_linea.cantidad_stock,
        'pago', v_venta.id, 'Salida al confirmar pago');
    END LOOP;
  END IF;

  UPDATE ventas
     SET estado = 'pagada', stock_reservado = false, stock_descontado = true, actualizado_en = now()
   WHERE id = v_venta.id;

  PERFORM nucleo_emitir_evento(v_venta.comercio_id, 'venta.pagada',
    jsonb_build_object('venta_id', v_venta.id, 'canal', v_venta.canal));

  v_resultado := nucleo_venta_a_json(v_venta.id);
  PERFORM nucleo_idempotencia_guardar(v_venta.comercio_id, p_idempotency_key, 'confirmar_pago_venta', v_resultado);
  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION nucleo_confirmar_pago_venta(uuid, text) FROM PUBLIC, anon, authenticated;

-- La RPC pública conserva su contrato y delega en el núcleo interno.
CREATE OR REPLACE FUNCTION confirmar_pago_venta(
  p_venta_id uuid,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_comercio uuid;
BEGIN
  SELECT comercio_id INTO v_comercio FROM ventas WHERE id = p_venta_id;
  IF v_comercio IS NULL THEN
    RAISE EXCEPTION 'venta_inexistente';
  END IF;
  IF NOT nucleo_usuario_en_comercio(v_comercio) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  RETURN nucleo_confirmar_pago_venta(p_venta_id, p_idempotency_key);
END;
$$;

REVOKE ALL ON FUNCTION confirmar_pago_venta(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION confirmar_pago_venta(uuid, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- Datos de la venta para armar la preferencia de pago (Edge Function).
-- Solo service_role.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION pagos_datos_venta(p_venta_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_venta ventas%ROWTYPE;
BEGIN
  SELECT * INTO v_venta FROM ventas WHERE id = p_venta_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'venta_inexistente';
  END IF;
  IF NOT COALESCE((SELECT (modulos_activos ->> 'pagos_online')::boolean FROM comercios WHERE id = v_venta.comercio_id), false) THEN
    RAISE EXCEPTION 'modulo_inactivo';
  END IF;
  IF v_venta.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'venta_no_pendiente';
  END IF;
  RETURN jsonb_build_object(
    'venta_id', v_venta.id,
    'comercio_id', v_venta.comercio_id,
    'total', v_venta.total,
    'titulo', COALESCE((SELECT razon_social FROM comercios WHERE id = v_venta.comercio_id), 'Compra')
  );
END;
$$;

CREATE OR REPLACE FUNCTION pagos_registrar_preferencia(p_venta_id uuid, p_preferencia_id text, p_monto numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO pagos_online (comercio_id, venta_id, preferencia_id, estado, monto)
  SELECT comercio_id, id, p_preferencia_id, 'preferencia', p_monto FROM ventas WHERE id = p_venta_id
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- pagos_procesar_pago: lo llama el webhook DESPUÉS de consultar el pago a la
-- API de Mercado Pago. p_pago es la respuesta de GET /v1/payments/{id}.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION pagos_procesar_pago(p_proveedor text, p_pago jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ext text := p_pago ->> 'id';
  v_venta ventas%ROWTYPE;
  v_estado text := COALESCE(p_pago ->> 'status', 'desconocido');
  v_monto numeric := (p_pago ->> 'transaction_amount')::numeric;
  v_limpio jsonb;
  v_fila pagos_online%ROWTYPE;
  v_accion text := 'registrado';
BEGIN
  IF v_ext IS NULL OR length(v_ext) = 0 THEN
    RAISE EXCEPTION 'pago_sin_id';
  END IF;

  -- external_reference = venta_id (lo pone mp-crear-preferencia)
  SELECT * INTO v_venta FROM ventas WHERE id = nucleo_uuid_o_null(p_pago ->> 'external_reference');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'venta_inexistente';
  END IF;
  IF NOT COALESCE((SELECT (modulos_activos ->> 'pagos_online')::boolean FROM comercios WHERE id = v_venta.comercio_id), false) THEN
    RAISE EXCEPTION 'modulo_inactivo';
  END IF;

  -- Cero datos de tarjeta: solo campos de esta lista.
  SELECT COALESCE(jsonb_object_agg(k, p_pago -> k), '{}'::jsonb) INTO v_limpio
  FROM unnest(ARRAY['id', 'status', 'status_detail', 'transaction_amount', 'currency_id',
                    'external_reference', 'date_created', 'date_approved', 'date_last_updated',
                    'payment_method_id', 'payment_type_id', 'installments', 'live_mode']) AS k
  WHERE p_pago ? k;

  -- Un webhook repetido no repite efectos.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_venta.comercio_id::text || '|pago|' || p_proveedor || '|' || v_ext, 0));

  INSERT INTO pagos_online (comercio_id, venta_id, proveedor, external_payment_id, estado, monto, moneda, payload_webhook)
  VALUES (v_venta.comercio_id, v_venta.id, p_proveedor, v_ext, v_estado, v_monto, COALESCE(p_pago ->> 'currency_id', 'ARS'), v_limpio)
  ON CONFLICT (comercio_id, proveedor, external_payment_id) DO UPDATE
    SET estado = EXCLUDED.estado, monto = EXCLUDED.monto, payload_webhook = EXCLUDED.payload_webhook, actualizado_en = now()
  RETURNING * INTO v_fila;

  IF v_estado = 'approved' THEN
    IF v_monto IS NULL OR v_monto < v_venta.total THEN
      v_accion := 'monto_insuficiente';
    ELSIF v_venta.estado = 'cancelada' THEN
      v_accion := 'venta_cancelada_requiere_devolucion';
    ELSE
      PERFORM nucleo_confirmar_pago_venta(v_venta.id, 'pago:' || p_proveedor || ':' || v_ext);
      v_accion := 'venta_pagada';
    END IF;
  ELSIF v_estado IN ('cancelled', 'expired') AND v_venta.estado = 'pendiente' THEN
    PERFORM nucleo_cancelar_venta(v_venta.id, 'pago-cancelado:' || p_proveedor || ':' || v_ext, 'Pago online ' || v_estado);
    v_accion := 'venta_cancelada';
  END IF;

  UPDATE pagos_online
     SET payload_webhook = payload_webhook || jsonb_build_object('accion', v_accion)
   WHERE id = v_fila.id;

  RETURN jsonb_build_object('pago_id', v_fila.id, 'venta_id', v_venta.id, 'estado', v_estado, 'accion', v_accion);
END;
$$;

COMMENT ON FUNCTION pagos_procesar_pago(text, jsonb) IS
  'Webhook de PagosOnline: solo service_role, después de consultar el pago a la API del proveedor. Idempotente por external_payment_id.';

-- Solo la service role (Edge Functions). Nunca anon ni usuarios del panel.
REVOKE ALL ON FUNCTION pagos_datos_venta(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION pagos_registrar_preferencia(uuid, text, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION pagos_procesar_pago(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION pagos_datos_venta(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION pagos_registrar_preferencia(uuid, text, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION pagos_procesar_pago(text, jsonb) TO service_role;
