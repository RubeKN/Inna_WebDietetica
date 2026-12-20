-- =============================================================================
-- 0005_modulo_ventas_mostrador.sql  (Fase 3)
-- Módulo VentasMostrador: caja del local dentro de /admin.
--
-- Zero-Core-Migration: tabla propia ventas_mostrador (número de ticket, medio
-- de pago y cajero), ligada al Núcleo solo por comercio_id y venta_id.
-- Cada cobro es registrar_venta con canal "mostrador", sin reserva y pagada
-- (y entregada): el stock baja en el acto por el ledger.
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
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ventas_mostrador_ticket UNIQUE (comercio_id, numero_ticket),
  CONSTRAINT ventas_mostrador_medio CHECK (length(trim(medio_pago)) BETWEEN 1 AND 40)
);

COMMENT ON TABLE ventas_mostrador IS
  'Módulo VentasMostrador: número de ticket, medio de pago y cajero de cada venta de mostrador. La venta y el stock viven en el Núcleo.';

CREATE INDEX IF NOT EXISTS idx_ventas_mostrador_comercio ON ventas_mostrador (comercio_id, creado_en DESC);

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
    INSERT INTO ventas_mostrador (comercio_id, venta_id, numero_ticket, medio_pago, cajero_id)
    VALUES (
      p_comercio_id, v_venta,
      COALESCE((SELECT max(numero_ticket) FROM ventas_mostrador WHERE comercio_id = p_comercio_id), 0) + 1,
      left(trim(p_medio_pago), 40), auth.uid()
    )
    RETURNING * INTO v_ticket;
  END IF;

  -- En el mostrador la mercadería se entrega en el acto.
  IF (SELECT estado FROM ventas WHERE id = v_venta) = 'pagada' THEN
    PERFORM actualizar_estado_venta(v_venta, 'entregada');
  END IF;

  RETURN nucleo_venta_a_json(v_venta) || jsonb_build_object('ticket', to_jsonb(v_ticket));
END;
$$;

COMMENT ON FUNCTION mostrador_cobrar(uuid, jsonb, text, numeric, text) IS
  'Cobro de mostrador: registrar_venta (canal mostrador, sin reserva, pagada) + ticket del módulo.';

REVOKE ALL ON FUNCTION mostrador_cobrar(uuid, jsonb, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mostrador_cobrar(uuid, jsonb, text, numeric, text) TO authenticated;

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
