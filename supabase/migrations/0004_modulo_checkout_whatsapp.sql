-- =============================================================================
-- 0004_modulo_checkout_whatsapp.sql  (Fase 4)
-- Módulo CheckoutWhatsApp: el pedido de la tienda deja de vivir solo en el
-- navegador.
--
-- Zero-Core-Migration: el módulo tiene su tabla propia (pedidos_whatsapp)
-- ligada al Núcleo solo por comercio_id, venta_id y cliente_id. No agrega
-- columnas al Núcleo. Ventas y stock pasan solo por las operaciones del Núcleo.
--
-- Flujo:
--   Tienda (sin sesión)  whatsapp_crear_pedido
--     - valida el pedido, limita abusos, registra/actualiza el cliente
--     - si reservar_stock_whatsapp (default true): venta "pendiente" con
--       reserva de stock (nucleo_registrar_venta, canal whatsapp)
--     - si no hay stock o la reserva está apagada: queda el pedido sin venta;
--       la venta se registra cuando el comercio lo confirma
--   Panel (dueño o cajero)  whatsapp_actualizar_pedido
--     - estados de la demo: sin_confirmar, nuevo, preparando, listo,
--       entregado, cancelado (los guarda el módulo)
--     - el Núcleo se sincroniza: confirmar cobro -> confirmar_pago_venta,
--       preparando/listo -> preparando, entregado -> entregada,
--       cancelado -> cancelar_venta (libera o devuelve stock)
--
-- Se apaga con comercios.modulos_activos.checkout_whatsapp = false.
-- Idempotente: se puede correr dos veces.
-- =============================================================================

CREATE TABLE IF NOT EXISTS pedidos_whatsapp (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  codigo text NOT NULL,
  venta_id uuid UNIQUE REFERENCES ventas (id) ON DELETE RESTRICT,
  cliente_id uuid REFERENCES clientes (id) ON DELETE SET NULL,
  estado_ui text NOT NULL DEFAULT 'sin_confirmar',
  datos jsonb NOT NULL DEFAULT '{}'::jsonb,
  pago jsonb,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pedidos_whatsapp_codigo UNIQUE (comercio_id, codigo),
  CONSTRAINT pedidos_whatsapp_estado CHECK (
    estado_ui IN ('sin_confirmar', 'nuevo', 'preparando', 'listo', 'entregado', 'cancelado')
  ),
  CONSTRAINT pedidos_whatsapp_datos_objeto CHECK (jsonb_typeof(datos) = 'object')
);

COMMENT ON TABLE pedidos_whatsapp IS
  'Módulo CheckoutWhatsApp. Código visible, estado de armado, envío, medio de pago y notas. La venta y el stock viven en el Núcleo.';

CREATE INDEX IF NOT EXISTS idx_pedidos_whatsapp_comercio ON pedidos_whatsapp (comercio_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_pedidos_whatsapp_cliente ON pedidos_whatsapp (cliente_id);

ALTER TABLE pedidos_whatsapp ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pedidos_whatsapp_select ON pedidos_whatsapp;
CREATE POLICY pedidos_whatsapp_select ON pedidos_whatsapp
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

REVOKE ALL ON TABLE pedidos_whatsapp FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE pedidos_whatsapp TO authenticated;

-- -----------------------------------------------------------------------------
-- Helpers internos del módulo (no expuestos)
-- -----------------------------------------------------------------------------

-- Teléfono normalizado: solo dígitos.
CREATE OR REPLACE FUNCTION whatsapp_tel(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(COALESCE(p, ''), '\D', '', 'g');
$$;

-- Ítems de la tienda -> ítems del Núcleo.
-- Tienda: [{ id: numero, variant: "500 g", qty: 2 } | { id, grams: 350 }]
-- Núcleo: [{ variante_id, cantidad }]
CREATE OR REPLACE FUNCTION whatsapp_items_nucleo(p_comercio_id uuid, p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_it jsonb;
  v_out jsonb := '[]'::jsonb;
  v_var uuid;
  v_cant numeric;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'pedido_sin_items';
  END IF;
  IF jsonb_array_length(p_items) > 60 THEN
    RAISE EXCEPTION 'pedido_demasiado_grande';
  END IF;
  FOR v_it IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_var := NULL;
    IF NULLIF(v_it ->> 'grams', '') IS NOT NULL THEN
      v_cant := (v_it ->> 'grams')::numeric;
      SELECT v.id INTO v_var
      FROM variantes v JOIN productos p ON p.id = v.producto_id
      WHERE p.comercio_id = p_comercio_id AND p.numero = (v_it ->> 'id')::bigint
        AND v.es_suelto AND v.activo AND p.activo
      LIMIT 1;
    ELSE
      v_cant := (v_it ->> 'qty')::numeric;
      SELECT v.id INTO v_var
      FROM variantes v JOIN productos p ON p.id = v.producto_id
      WHERE p.comercio_id = p_comercio_id AND p.numero = (v_it ->> 'id')::bigint
        AND NOT v.es_suelto AND v.activo AND p.activo
        AND lower(trim(v.nombre)) = lower(trim(v_it ->> 'variant'))
      ORDER BY v.orden
      LIMIT 1;
    END IF;
    IF v_var IS NULL THEN
      RAISE EXCEPTION 'producto_no_disponible: %', COALESCE(v_it ->> 'name', v_it ->> 'id');
    END IF;
    IF v_cant IS NULL OR v_cant <= 0 OR v_cant > 100000 THEN
      RAISE EXCEPTION 'cantidad_invalida';
    END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object('variante_id', v_var, 'cantidad', v_cant));
  END LOOP;
  RETURN v_out;
END;
$$;

-- Subtotal que va a calcular el Núcleo (misma fórmula que nucleo_registrar_venta).
CREATE OR REPLACE FUNCTION whatsapp_subtotal(p_items jsonb)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(sum(round(v.precio_venta * (i ->> 'cantidad')::numeric, 2)), 0)
  FROM jsonb_array_elements(p_items) i
  JOIN variantes v ON v.id = (i ->> 'variante_id')::uuid;
$$;

-- Registra la venta del pedido en el Núcleo (venta pendiente con reserva).
-- Descuento por transferencia: lo calcula el servidor con la configuración
-- del comercio (no se confía en el navegador).
CREATE OR REPLACE FUNCTION whatsapp_registrar_venta(p_pedido_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ped pedidos_whatsapp%ROWTYPE;
  v_items jsonb;
  v_conf jsonb;
  v_sub numeric;
  v_desc numeric := 0;
  v_envio numeric;
  v_max_envio numeric;
  v_res jsonb;
  v_n int;
BEGIN
  SELECT * INTO v_ped FROM pedidos_whatsapp WHERE id = p_pedido_id FOR UPDATE;
  IF v_ped.venta_id IS NOT NULL AND EXISTS (SELECT 1 FROM ventas WHERE id = v_ped.venta_id AND estado <> 'cancelada') THEN
    RETURN v_ped.venta_id;
  END IF;

  SELECT configuracion INTO v_conf FROM comercios WHERE id = v_ped.comercio_id;
  v_items := whatsapp_items_nucleo(v_ped.comercio_id, v_ped.datos -> 'items');
  v_sub := whatsapp_subtotal(v_items);

  IF v_ped.datos ->> 'pay' = 'Transferencia' THEN
    v_desc := round(v_sub * COALESCE((v_conf -> 'tienda' ->> 'transferDiscount')::numeric, 0));
  END IF;

  -- Envío: el que calculó la tienda, acotado al mayor costo configurado.
  SELECT GREATEST(
           COALESCE((v_conf -> 'tienda' ->> 'shippingCost')::numeric, 0),
           COALESCE((SELECT max((z ->> 'price')::numeric) FROM jsonb_array_elements(COALESCE(v_conf -> 'tienda' -> 'shippingZones', '[]'::jsonb)) z), 0)
         ) INTO v_max_envio;
  v_envio := LEAST(GREATEST(COALESCE((v_ped.datos ->> 'shipping')::numeric, 0), 0), v_max_envio);

  -- Un pedido reabierto registra una venta nueva (la cancelada queda en la historia).
  SELECT count(*) INTO v_n FROM jsonb_array_elements(COALESCE(v_ped.datos -> 'ventas_anteriores', '[]'::jsonb));

  v_res := nucleo_registrar_venta(
    v_ped.comercio_id, 'whatsapp', v_items, v_ped.cliente_id,
    v_desc, v_envio, NULLIF(v_ped.datos ->> 'notes', ''),
    true, false,
    'whatsapp:' || v_ped.codigo || CASE WHEN v_n > 0 THEN ':' || v_n ELSE '' END
  );

  UPDATE pedidos_whatsapp
     SET venta_id = (v_res -> 'venta' ->> 'id')::uuid,
         datos = datos - 'sin_stock',
         actualizado_en = now()
   WHERE id = v_ped.id;
  RETURN (v_res -> 'venta' ->> 'id')::uuid;
END;
$$;

REVOKE ALL ON FUNCTION whatsapp_tel(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION whatsapp_items_nucleo(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION whatsapp_subtotal(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION whatsapp_registrar_venta(uuid) FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- whatsapp_crear_pedido: checkout de la tienda (sin sesión)
-- p_pedido: el objeto que arma js/app.js
--   { id: "SXXXXXX", customer: { name, phone, address, ref }, delivery, pay,
--     notes, items: [...], subtotal, discount, shipping, total }
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION whatsapp_crear_pedido(p_comercio_id uuid, p_pedido jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_com comercios%ROWTYPE;
  v_codigo text := upper(trim(COALESCE(p_pedido ->> 'id', '')));
  v_nombre text := left(trim(COALESCE(p_pedido -> 'customer' ->> 'name', '')), 120);
  v_tel text := whatsapp_tel(p_pedido -> 'customer' ->> 'phone');
  v_existente pedidos_whatsapp%ROWTYPE;
  v_cliente uuid;
  v_ped_id uuid;
  v_datos jsonb;
  v_venta uuid;
  v_sin_stock boolean := false;
BEGIN
  SELECT * INTO v_com FROM comercios WHERE id = p_comercio_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'comercio_inexistente';
  END IF;
  IF NOT COALESCE((v_com.modulos_activos ->> 'checkout_whatsapp')::boolean, false) THEN
    RAISE EXCEPTION 'modulo_inactivo';
  END IF;

  -- Validación de datos mínimos (Ley 25.326: solo lo necesario para el pedido)
  IF v_codigo !~ '^[A-Z0-9-]{4,20}$' THEN
    RAISE EXCEPTION 'codigo_invalido';
  END IF;
  IF length(v_nombre) = 0 THEN
    RAISE EXCEPTION 'nombre_requerido';
  END IF;
  IF length(v_tel) < 6 OR length(v_tel) > 20 THEN
    RAISE EXCEPTION 'telefono_invalido';
  END IF;
  IF p_pedido ->> 'delivery' NOT IN ('envio', 'retiro') THEN
    RAISE EXCEPTION 'entrega_invalida';
  END IF;

  -- Serializa reintentos del mismo pedido.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_comercio_id::text || '|whatsapp|' || v_codigo, 0));

  -- Reintento del mismo pedido (misma clave y mismo teléfono): devuelve el existente.
  SELECT * INTO v_existente FROM pedidos_whatsapp WHERE comercio_id = p_comercio_id AND codigo = v_codigo;
  IF FOUND THEN
    IF COALESCE((SELECT whatsapp_tel(telefono) FROM clientes WHERE id = v_existente.cliente_id), '') = v_tel THEN
      RETURN jsonb_build_object('codigo', v_existente.codigo, 'venta_id', v_existente.venta_id, 'repetido', true);
    END IF;
    -- Mismo código de otro cliente (choque muy raro): se le agrega un sufijo.
    v_codigo := v_codigo || '-' || upper(substr(md5(random()::text), 1, 3));
  END IF;

  -- Límite anti abuso: pedidos sin confirmar por teléfono y por comercio.
  IF (SELECT count(*) FROM pedidos_whatsapp pw JOIN clientes c ON c.id = pw.cliente_id
      WHERE pw.comercio_id = p_comercio_id AND whatsapp_tel(c.telefono) = v_tel
        AND pw.estado_ui = 'sin_confirmar' AND pw.creado_en > now() - interval '1 hour') >= 5 THEN
    RAISE EXCEPTION 'demasiados_pedidos';
  END IF;
  IF (SELECT count(*) FROM pedidos_whatsapp
      WHERE comercio_id = p_comercio_id AND creado_en > now() - interval '1 minute') >= 30 THEN
    RAISE EXCEPTION 'demasiados_pedidos';
  END IF;

  -- Cliente (minimización: nombre y teléfono; la dirección queda en el pedido)
  SELECT id INTO v_cliente FROM clientes
  WHERE comercio_id = p_comercio_id AND whatsapp_tel(telefono) = v_tel AND anonimizado_en IS NULL
  ORDER BY creado_en LIMIT 1;
  IF v_cliente IS NULL THEN
    INSERT INTO clientes (comercio_id, nombre, telefono)
    VALUES (p_comercio_id, v_nombre, left(trim(p_pedido -> 'customer' ->> 'phone'), 30))
    RETURNING id INTO v_cliente;
  ELSE
    UPDATE clientes SET nombre = v_nombre, actualizado_en = now() WHERE id = v_cliente;
  END IF;

  -- Validación de ítems antes de guardar nada (producto inexistente, etc.)
  PERFORM whatsapp_items_nucleo(p_comercio_id, p_pedido -> 'items');

  v_datos := jsonb_build_object(
    'customer', jsonb_build_object(
      'address', left(COALESCE(p_pedido -> 'customer' ->> 'address', ''), 200),
      'ref', left(COALESCE(p_pedido -> 'customer' ->> 'ref', ''), 200)
    ),
    'delivery', p_pedido ->> 'delivery',
    'pay', left(COALESCE(p_pedido ->> 'pay', ''), 40),
    'notes', left(COALESCE(p_pedido ->> 'notes', ''), 500),
    'items', p_pedido -> 'items',
    'shipping', COALESCE((p_pedido ->> 'shipping')::numeric, 0),
    'tienda_totales', jsonb_build_object(
      'subtotal', p_pedido -> 'subtotal', 'discount', p_pedido -> 'discount', 'total', p_pedido -> 'total'
    ),
    'history', jsonb_build_array(jsonb_build_object('status', 'sin_confirmar', 'at', now()))
  );

  INSERT INTO pedidos_whatsapp (comercio_id, codigo, cliente_id, estado_ui, datos)
  VALUES (p_comercio_id, v_codigo, v_cliente, 'sin_confirmar', v_datos)
  RETURNING id INTO v_ped_id;

  -- Reserva de stock al hacer el pedido (configurable).
  IF COALESCE((v_com.configuracion ->> 'reservar_stock_whatsapp')::boolean, true) THEN
    BEGIN
      v_venta := whatsapp_registrar_venta(v_ped_id);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM LIKE '%stock_insuficiente%' THEN
        -- El pedido igual llega al panel; la venta se registra al confirmarlo.
        v_sin_stock := true;
        UPDATE pedidos_whatsapp SET datos = datos || '{"sin_stock": true}'::jsonb WHERE id = v_ped_id;
      ELSE
        RAISE;
      END IF;
    END;
  END IF;

  RETURN jsonb_build_object('codigo', v_codigo, 'venta_id', v_venta, 'sin_stock', v_sin_stock, 'repetido', false);
END;
$$;

COMMENT ON FUNCTION whatsapp_crear_pedido(uuid, jsonb) IS
  'Checkout público del módulo CheckoutWhatsApp. Valida, limita abusos y registra la venta pendiente con reserva por el Núcleo.';

-- -----------------------------------------------------------------------------
-- whatsapp_actualizar_pedido: panel (dueño o cajero)
-- p_cambios: lo que manda js/admin.js por DB.updateOrder
--   { status, history, stockApplied } | { paid: {method, at} | null }
--   | { packed: [...] } | { internalNote: "..." }
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION whatsapp_actualizar_pedido(p_comercio_id uuid, p_codigo text, p_cambios jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ped pedidos_whatsapp%ROWTYPE;
  v_estado text;
  v_venta ventas%ROWTYPE;
  v_libres jsonb;
BEGIN
  IF NOT nucleo_usuario_en_comercio(p_comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;

  SELECT * INTO v_ped FROM pedidos_whatsapp
  WHERE comercio_id = p_comercio_id AND codigo = p_codigo
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pedido_inexistente';
  END IF;

  -- Datos propios del módulo (armado, nota interna, historial)
  v_libres := COALESCE(p_cambios, '{}'::jsonb) - 'status' - 'paid' - 'stockApplied' - 'id'
              - 'items' - 'customer' - 'subtotal' - 'discount' - 'shipping' - 'total' - 'ventaId';
  v_ped.datos := v_ped.datos || v_libres;

  -- Pago
  IF p_cambios ? 'paid' THEN
    IF jsonb_typeof(p_cambios -> 'paid') = 'object' THEN
      v_ped.pago := p_cambios -> 'paid';
    ELSE
      -- El Núcleo no vuelve atrás un cobro: queda registrado que se desmarcó.
      v_ped.pago := NULL;
      v_ped.datos := v_ped.datos || jsonb_build_object('pago_desmarcado_en', now());
    END IF;
  END IF;

  -- Estado de la demo
  v_estado := COALESCE(p_cambios ->> 'status', v_ped.estado_ui);
  IF v_estado NOT IN ('sin_confirmar', 'nuevo', 'preparando', 'listo', 'entregado', 'cancelado') THEN
    RAISE EXCEPTION 'estado_invalido';
  END IF;

  UPDATE pedidos_whatsapp
     SET estado_ui = v_estado, datos = v_ped.datos, pago = v_ped.pago, actualizado_en = now()
   WHERE id = v_ped.id;

  -- Sincroniza el Núcleo (solo por sus operaciones)
  IF v_ped.venta_id IS NOT NULL THEN
    SELECT * INTO v_venta FROM ventas WHERE id = v_ped.venta_id;
  END IF;

  IF v_estado = 'cancelado' THEN
    IF v_venta.id IS NOT NULL AND v_venta.estado NOT IN ('cancelada', 'entregada') THEN
      PERFORM nucleo_cancelar_venta(v_venta.id, 'whatsapp-cancelar:' || v_venta.id, 'Pedido ' || v_ped.codigo || ' cancelado');
    END IF;
  ELSE
    -- Reabierto después de cancelar: la venta cancelada queda en la historia.
    IF v_venta.id IS NOT NULL AND v_venta.estado = 'cancelada' THEN
      UPDATE pedidos_whatsapp
         SET venta_id = NULL,
             datos = jsonb_set(datos, '{ventas_anteriores}', COALESCE(datos -> 'ventas_anteriores', '[]'::jsonb) || to_jsonb(v_venta.id::text))
       WHERE id = v_ped.id;
      v_venta := NULL;
    END IF;
    -- Confirmado (o pago marcado) sin venta todavía: se registra ahora, con reserva.
    IF v_venta.id IS NULL AND (v_estado <> 'sin_confirmar' OR v_ped.pago IS NOT NULL) THEN
      PERFORM whatsapp_registrar_venta(v_ped.id);
      SELECT v.* INTO v_venta FROM ventas v JOIN pedidos_whatsapp p ON p.venta_id = v.id WHERE p.id = v_ped.id;
    END IF;
    IF v_venta.id IS NOT NULL THEN
      IF v_ped.pago IS NOT NULL AND v_venta.estado = 'pendiente' THEN
        -- Atajo interno: la pertenencia ya se verificó arriba.
        PERFORM confirmar_pago_venta(v_venta.id, 'whatsapp-pago:' || v_venta.id);
        SELECT * INTO v_venta FROM ventas WHERE id = v_venta.id;
      END IF;
      IF v_venta.estado IN ('pagada', 'preparando') THEN
        IF v_estado = 'entregado' THEN
          PERFORM actualizar_estado_venta(v_venta.id, 'entregada');
        ELSIF v_estado IN ('preparando', 'listo') AND v_venta.estado = 'pagada' THEN
          PERFORM actualizar_estado_venta(v_venta.id, 'preparando');
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN (SELECT to_jsonb(p) FROM pedidos_whatsapp p WHERE p.id = v_ped.id);
END;
$$;

COMMENT ON FUNCTION whatsapp_actualizar_pedido(uuid, text, jsonb) IS
  'Panel: estado de armado, cobro y cancelación de un pedido WhatsApp. Mueve ventas y stock solo con las operaciones del Núcleo.';

REVOKE ALL ON FUNCTION whatsapp_crear_pedido(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION whatsapp_actualizar_pedido(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION whatsapp_crear_pedido(uuid, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION whatsapp_actualizar_pedido(uuid, text, jsonb) TO authenticated;

-- La configuración de la reserva la escribe el dueño desde guardar_configuracion
-- (clave reservar_stock_whatsapp, ya permitida en 0003).

-- Realtime: pedidos entrantes en el panel.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pedidos_whatsapp'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pedidos_whatsapp;
  END IF;
END
$$;
