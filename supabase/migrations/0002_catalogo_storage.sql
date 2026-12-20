-- =============================================================================
-- 0002_catalogo_storage.sql  (Fase 1)
-- Cierra los cimientos del Núcleo para enchufar la demo sin reescribirla.
--
-- 1. Seguridad: en Supabase todo objeto nuevo de public nace ejecutable por
--    anon y authenticated (default privileges). Las funciones internas del
--    Núcleo (SECURITY DEFINER, sin chequeo de usuario) quedaban expuestas por
--    /rest/v1/rpc: cualquiera con la anon key podía mover stock. Se revocan.
-- 2. Catálogo: número de artículo, atributos de presentación, orden y precio
--    anterior de variantes. Todo genérico (sirve para dietética o ropa).
-- 3. Stock compartido entre presentaciones (variantes.stock_de): una variante
--    puede descontar del stock de otra del mismo producto. Es el "bolsón" de la
--    venta fraccionable (250 g, 500 g, 1 kg y suelto salen del mismo saldo).
--    Si stock_de es NULL, la variante tiene stock propio (talle, color, etc.).
-- 4. Idempotencia sin carreras: lock transaccional por clave.
-- 5. registrar_venta se divide en un núcleo interno + la RPC pública, para que
--    los módulos (ej. CheckoutWhatsApp) puedan registrar sin duplicar lógica.
-- 6. Catálogo público de solo lectura (catalogo_publico) para la tienda.
-- 7. Storage: bucket "catalogo" con path por comercio_id.
-- 8. vincular_usuario_comercio: alta del dueño desde el SQL Editor.
--
-- Zero-Core-Migration: no se agregan columnas de Mercado Pago, WhatsApp ni ARCA.
-- Idempotente: se puede correr dos veces.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Seguridad de funciones
-- -----------------------------------------------------------------------------

REVOKE EXECUTE ON FUNCTION nucleo_aplicar_movimiento(uuid, uuid, tipo_movimiento_stock, numeric, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION nucleo_emitir_evento(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION nucleo_idempotencia_leer(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION nucleo_idempotencia_guardar(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION nucleo_venta_a_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION nucleo_variante_mismo_comercio() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION nucleo_bloquear_mutacion_ledger() FROM PUBLIC, anon, authenticated;

-- Las RPC de negocio son para usuarios autenticados del comercio, no para anon.
REVOKE EXECUTE ON FUNCTION registrar_venta(uuid, text, jsonb, uuid, numeric, numeric, text, boolean, boolean, text) FROM anon;
REVOKE EXECUTE ON FUNCTION confirmar_pago_venta(uuid, text) FROM anon;
REVOKE EXECUTE ON FUNCTION cancelar_venta(uuid, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION ajustar_stock(uuid, tipo_movimiento_stock, numeric, text, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION actualizar_estado_venta(uuid, estado_venta) FROM anon;
REVOKE EXECUTE ON FUNCTION nucleo_comercios_del_usuario() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION nucleo_usuario_en_comercio(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION nucleo_rol_en_comercio(uuid) FROM PUBLIC, anon;

-- -----------------------------------------------------------------------------
-- 2. Catálogo: columnas genéricas
-- -----------------------------------------------------------------------------

-- Número de artículo corto y estable (el id visible del panel y de la tienda).
CREATE SEQUENCE IF NOT EXISTS productos_numero_seq;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS numero bigint;
ALTER TABLE productos ALTER COLUMN numero SET DEFAULT nextval('productos_numero_seq');
ALTER SEQUENCE productos_numero_seq OWNED BY productos.numero;
UPDATE productos SET numero = nextval('productos_numero_seq') WHERE numero IS NULL;
ALTER TABLE productos ALTER COLUMN numero SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_productos_numero ON productos (comercio_id, numero);

COMMENT ON COLUMN productos.numero IS
  'Número de artículo corto, único por comercio. Es el id que usan la tienda y el panel.';

-- Atributos de presentación del catálogo (etiquetas, destacado, novedad,
-- mínimo y paso de venta suelta, precio por kg de referencia, etc.).
-- No son datos de un proveedor externo: son del catálogo del comercio.
ALTER TABLE productos ADD COLUMN IF NOT EXISTS atributos jsonb NOT NULL DEFAULT '{}'::jsonb;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'productos_atributos_objeto') THEN
    ALTER TABLE productos ADD CONSTRAINT productos_atributos_objeto CHECK (jsonb_typeof(atributos) = 'object');
  END IF;
END
$$;

COMMENT ON COLUMN productos.atributos IS
  'Atributos de presentación del catálogo (etiquetas, destacado, novedad, venta suelta). Nunca precio ni stock: eso vive en variantes.';

ALTER TABLE variantes ADD COLUMN IF NOT EXISTS orden smallint NOT NULL DEFAULT 0;
ALTER TABLE variantes ADD COLUMN IF NOT EXISTS precio_anterior numeric(12, 2);
ALTER TABLE variantes ADD COLUMN IF NOT EXISTS stock_de uuid REFERENCES variantes (id) ON DELETE RESTRICT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'variantes_precio_anterior_no_neg') THEN
    ALTER TABLE variantes ADD CONSTRAINT variantes_precio_anterior_no_neg CHECK (precio_anterior IS NULL OR precio_anterior >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'variantes_stock_de_no_propio') THEN
    ALTER TABLE variantes ADD CONSTRAINT variantes_stock_de_no_propio CHECK (stock_de IS NULL OR stock_de <> id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'variantes_stock_de_sin_saldo') THEN
    ALTER TABLE variantes ADD CONSTRAINT variantes_stock_de_sin_saldo CHECK (stock_de IS NULL OR stock_actual = 0);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_variantes_stock_de ON variantes (stock_de);
CREATE INDEX IF NOT EXISTS idx_variantes_orden ON variantes (producto_id, orden);

COMMENT ON COLUMN variantes.orden IS 'Orden de la presentación dentro del producto (0 = principal).';
COMMENT ON COLUMN variantes.precio_anterior IS 'Precio tachado de una oferta. NULL si no está en oferta.';
COMMENT ON COLUMN variantes.stock_de IS
  'Si no es NULL, esta variante descuenta del stock de otra variante del mismo producto (stock compartido, ej. bolsón de venta suelta). Su propio stock_actual queda en 0.';

-- Integridad de stock_de: misma producto, sin cadenas, y la variante que
-- presta su stock no puede a la vez depender de otra.
CREATE OR REPLACE FUNCTION nucleo_validar_stock_de()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_destino variantes%ROWTYPE;
BEGIN
  IF NEW.stock_de IS NOT NULL THEN
    SELECT * INTO v_destino FROM variantes WHERE id = NEW.stock_de;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'stock_de_inexistente';
    END IF;
    IF v_destino.producto_id <> NEW.producto_id OR v_destino.comercio_id <> NEW.comercio_id THEN
      RAISE EXCEPTION 'stock_de_otro_producto';
    END IF;
    IF v_destino.stock_de IS NOT NULL THEN
      RAISE EXCEPTION 'stock_de_encadenado';
    END IF;
    IF EXISTS (SELECT 1 FROM variantes WHERE stock_de = NEW.id) THEN
      RAISE EXCEPTION 'variante_presta_stock';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_variante_stock_de ON variantes;
CREATE TRIGGER trg_variante_stock_de
  BEFORE INSERT OR UPDATE OF stock_de, producto_id ON variantes
  FOR EACH ROW
  EXECUTE PROCEDURE nucleo_validar_stock_de();

REVOKE EXECUTE ON FUNCTION nucleo_validar_stock_de() FROM PUBLIC, anon, authenticated;

-- El dueño edita catálogo por columnas. stock_actual y stock_de no se tocan
-- desde el cliente (stock_de se maneja con guardar_producto en la Fase 2).
GRANT UPDATE (orden, precio_anterior) ON TABLE variantes TO authenticated;
GRANT USAGE ON SEQUENCE productos_numero_seq TO authenticated;
REVOKE ALL ON SEQUENCE productos_numero_seq FROM anon;

-- -----------------------------------------------------------------------------
-- 3 y 4. Movimientos sobre el titular del stock + idempotencia con lock
-- -----------------------------------------------------------------------------

-- Variante que realmente guarda el saldo (ella misma o la que le presta stock).
CREATE OR REPLACE FUNCTION nucleo_titular_stock(p_variante_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(stock_de, id) FROM variantes WHERE id = p_variante_id;
$$;

REVOKE EXECUTE ON FUNCTION nucleo_titular_stock(uuid) FROM PUBLIC, anon, authenticated;

-- Serializa operaciones con la misma clave de idempotencia (evita dos ventas
-- iguales si llegan dos reintentos en paralelo).
CREATE OR REPLACE FUNCTION nucleo_idempotencia_lock(
  p_comercio_id uuid,
  p_clave text,
  p_operacion text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_clave IS NULL OR length(trim(p_clave)) = 0 THEN
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_comercio_id::text || '|' || p_operacion || '|' || p_clave, 0)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION nucleo_idempotencia_lock(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- Bloquea en orden estable los titulares de stock de una lista de variantes.
CREATE OR REPLACE FUNCTION nucleo_bloquear_titulares(p_comercio_id uuid, p_variantes uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM 1
  FROM variantes
  WHERE comercio_id = p_comercio_id
    AND id IN (
      SELECT COALESCE(v.stock_de, v.id)
      FROM variantes v
      WHERE v.id = ANY (p_variantes)
        AND v.comercio_id = p_comercio_id
    )
  ORDER BY id
  FOR UPDATE;
END;
$$;

REVOKE EXECUTE ON FUNCTION nucleo_bloquear_titulares(uuid, uuid[]) FROM PUBLIC, anon, authenticated;

-- Misma firma y contrato que en 0001. Ahora el movimiento se asienta sobre el
-- titular del stock (la variante que presta su saldo, si la hay).
CREATE OR REPLACE FUNCTION nucleo_aplicar_movimiento(
  p_comercio_id uuid,
  p_variante_id uuid,
  p_tipo tipo_movimiento_stock,
  p_cantidad numeric,
  p_origen text,
  p_referencia_id uuid,
  p_nota text
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_titular uuid;
  v_stock numeric(14, 3);
  v_minimo numeric(14, 3);
  v_nuevo numeric(14, 3);
  v_delta numeric(14, 3);
BEGIN
  IF p_cantidad IS NULL OR p_cantidad < 0 OR (p_tipo <> 'ajuste' AND p_cantidad = 0) THEN
    RAISE EXCEPTION 'cantidad_invalida';
  END IF;

  SELECT COALESCE(stock_de, id)
    INTO v_titular
  FROM variantes
  WHERE id = p_variante_id
    AND comercio_id = p_comercio_id;

  IF v_titular IS NULL THEN
    RAISE EXCEPTION 'variante_inexistente';
  END IF;

  SELECT stock_actual, stock_minimo
    INTO v_stock, v_minimo
  FROM variantes
  WHERE id = v_titular
    AND comercio_id = p_comercio_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'variante_inexistente';
  END IF;

  IF p_tipo IN ('salida', 'reserva') THEN
    v_delta := -p_cantidad;
  ELSIF p_tipo IN ('entrada', 'devolucion', 'liberacion') THEN
    v_delta := p_cantidad;
  ELSIF p_tipo = 'ajuste' THEN
    -- En ajuste, p_cantidad es el saldo deseado (absoluto).
    v_delta := p_cantidad - v_stock;
    IF v_delta = 0 THEN
      RETURN v_stock;
    END IF;
  ELSE
    RAISE EXCEPTION 'tipo_movimiento_invalido';
  END IF;

  v_nuevo := v_stock + v_delta;
  IF v_nuevo < 0 THEN
    RAISE EXCEPTION 'stock_insuficiente';
  END IF;

  UPDATE variantes
     SET stock_actual = v_nuevo,
         actualizado_en = now()
   WHERE id = v_titular;

  INSERT INTO movimientos_stock (
    comercio_id, variante_id, tipo, cantidad, stock_resultante,
    origen, referencia_id, nota, creado_por
  ) VALUES (
    p_comercio_id,
    v_titular,
    p_tipo,
    CASE WHEN p_tipo = 'ajuste' THEN abs(v_delta) ELSE p_cantidad END,
    v_nuevo,
    p_origen,
    p_referencia_id,
    p_nota,
    auth.uid()
  );

  IF v_nuevo <= v_minimo THEN
    PERFORM nucleo_emitir_evento(
      p_comercio_id,
      'stock.bajo',
      jsonb_build_object(
        'variante_id', v_titular,
        'stock_actual', v_nuevo,
        'stock_minimo', v_minimo
      )
    );
  END IF;

  RETURN v_nuevo;
END;
$$;

REVOKE EXECUTE ON FUNCTION nucleo_aplicar_movimiento(uuid, uuid, tipo_movimiento_stock, numeric, text, uuid, text) FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. registrar_venta: núcleo interno + RPC pública
-- -----------------------------------------------------------------------------

-- Lógica completa de alta de venta, SIN chequeo de usuario.
-- No se expone por la API: la llaman registrar_venta (usuarios del comercio)
-- y las RPC de módulos que validan su propio acceso (ej. checkout público).
CREATE OR REPLACE FUNCTION nucleo_registrar_venta(
  p_comercio_id uuid,
  p_canal text,
  p_items jsonb,
  p_cliente_id uuid,
  p_descuento numeric,
  p_recargo_envio numeric,
  p_notas text,
  p_reservar boolean,
  p_marcar_pagada boolean,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev jsonb;
  v_venta_id uuid;
  v_item jsonb;
  v_variante variantes%ROWTYPE;
  v_producto productos%ROWTYPE;
  v_cantidad numeric(14, 3);
  v_cant_stock numeric(14, 3);
  v_subtotal numeric(12, 2) := 0;
  v_linea numeric(12, 2);
  v_total numeric(12, 2);
  v_estado estado_venta;
  v_ids uuid[];
  v_resultado jsonb;
  v_reservar boolean := COALESCE(p_reservar, false) AND NOT COALESCE(p_marcar_pagada, false);
BEGIN
  PERFORM nucleo_idempotencia_lock(p_comercio_id, p_idempotency_key, 'registrar_venta');
  IF p_idempotency_key IS NOT NULL THEN
    v_prev := nucleo_idempotencia_leer(p_comercio_id, p_idempotency_key, 'registrar_venta');
    IF v_prev IS NOT NULL THEN
      RETURN v_prev;
    END IF;
  END IF;

  IF p_canal IS NULL OR length(trim(p_canal)) = 0 THEN
    RAISE EXCEPTION 'canal_requerido';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'items_requeridos';
  END IF;
  IF COALESCE(p_descuento, 0) < 0 OR COALESCE(p_recargo_envio, 0) < 0 THEN
    RAISE EXCEPTION 'totales_invalidos';
  END IF;

  IF p_cliente_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM clientes
      WHERE id = p_cliente_id AND comercio_id = p_comercio_id
    ) THEN
      RAISE EXCEPTION 'cliente_inexistente';
    END IF;
  END IF;

  SELECT array_agg(DISTINCT (item ->> 'variante_id')::uuid)
    INTO v_ids
  FROM jsonb_array_elements(p_items) AS item;

  IF v_ids IS NULL OR array_length(v_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'items_requeridos';
  END IF;

  -- Bloqueo estable de los titulares de stock para evitar deadlocks.
  PERFORM nucleo_bloquear_titulares(p_comercio_id, v_ids);

  v_venta_id := gen_random_uuid();
  v_estado := CASE WHEN p_marcar_pagada THEN 'pagada'::estado_venta ELSE 'pendiente'::estado_venta END;

  INSERT INTO ventas (
    id, comercio_id, cliente_id, canal, estado,
    descuento, recargo_envio, notas,
    stock_reservado, stock_descontado
  ) VALUES (
    v_venta_id, p_comercio_id, p_cliente_id, trim(p_canal), v_estado,
    COALESCE(p_descuento, 0), COALESCE(p_recargo_envio, 0), p_notas,
    v_reservar,
    NOT v_reservar
  );

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_cantidad := (v_item ->> 'cantidad')::numeric;
    IF v_cantidad IS NULL OR v_cantidad <= 0 THEN
      RAISE EXCEPTION 'cantidad_invalida';
    END IF;

    SELECT * INTO v_variante
    FROM variantes
    WHERE id = (v_item ->> 'variante_id')::uuid
      AND comercio_id = p_comercio_id;

    IF NOT FOUND OR NOT v_variante.activo THEN
      RAISE EXCEPTION 'variante_inexistente';
    END IF;

    SELECT * INTO v_producto
    FROM productos
    WHERE id = v_variante.producto_id
      AND comercio_id = p_comercio_id;

    IF NOT FOUND OR NOT v_producto.activo THEN
      RAISE EXCEPTION 'producto_inactivo';
    END IF;

    v_cant_stock := round(v_cantidad * v_variante.factor_stock, 3);
    v_linea := round(v_variante.precio_venta * v_cantidad, 2);
    v_subtotal := v_subtotal + v_linea;

    INSERT INTO detalle_venta (
      comercio_id, venta_id, variante_id, descripcion,
      cantidad, cantidad_stock, precio_unitario, alicuota_iva, subtotal
    ) VALUES (
      p_comercio_id,
      v_venta_id,
      v_variante.id,
      v_producto.nombre || ' · ' || v_variante.nombre,
      v_cantidad,
      v_cant_stock,
      v_variante.precio_venta,
      v_variante.alicuota_iva,
      v_linea
    );

    PERFORM nucleo_aplicar_movimiento(
      p_comercio_id, v_variante.id,
      CASE WHEN v_reservar THEN 'reserva'::tipo_movimiento_stock ELSE 'salida'::tipo_movimiento_stock END,
      v_cant_stock,
      'venta', v_venta_id,
      CASE WHEN v_reservar THEN 'Reserva al registrar venta' ELSE 'Salida al registrar venta' END
    );
  END LOOP;

  v_total := v_subtotal - COALESCE(p_descuento, 0) + COALESCE(p_recargo_envio, 0);
  IF v_total < 0 THEN
    RAISE EXCEPTION 'total_negativo';
  END IF;

  UPDATE ventas
     SET subtotal = v_subtotal,
         total = v_total,
         actualizado_en = now()
   WHERE id = v_venta_id;

  PERFORM nucleo_emitir_evento(
    p_comercio_id,
    'venta.creada',
    jsonb_build_object('venta_id', v_venta_id, 'canal', trim(p_canal), 'estado', v_estado)
  );

  IF v_estado = 'pagada' THEN
    PERFORM nucleo_emitir_evento(
      p_comercio_id,
      'venta.pagada',
      jsonb_build_object('venta_id', v_venta_id, 'canal', trim(p_canal))
    );
  END IF;

  v_resultado := nucleo_venta_a_json(v_venta_id);
  PERFORM nucleo_idempotencia_guardar(
    p_comercio_id, p_idempotency_key, 'registrar_venta', v_resultado
  );
  RETURN v_resultado;
END;
$$;

REVOKE EXECUTE ON FUNCTION nucleo_registrar_venta(uuid, text, jsonb, uuid, numeric, numeric, text, boolean, boolean, text) FROM PUBLIC, anon, authenticated;

-- RPC pública: mismo contrato que 0001, verifica pertenencia y delega.
CREATE OR REPLACE FUNCTION registrar_venta(
  p_comercio_id uuid,
  p_canal text,
  p_items jsonb,
  p_cliente_id uuid DEFAULT NULL,
  p_descuento numeric DEFAULT 0,
  p_recargo_envio numeric DEFAULT 0,
  p_notas text DEFAULT NULL,
  p_reservar boolean DEFAULT true,
  p_marcar_pagada boolean DEFAULT false,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT nucleo_usuario_en_comercio(p_comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  RETURN nucleo_registrar_venta(
    p_comercio_id, p_canal, p_items, p_cliente_id, p_descuento,
    p_recargo_envio, p_notas, p_reservar, p_marcar_pagada, p_idempotency_key
  );
END;
$$;

-- confirmar_pago_venta: mismo contrato, con lock de idempotencia y de titulares.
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
  IF NOT nucleo_usuario_en_comercio(v_venta.comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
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
    PERFORM nucleo_idempotencia_guardar(
      v_venta.comercio_id, p_idempotency_key, 'confirmar_pago_venta', v_resultado
    );
    RETURN v_resultado;
  END IF;

  IF v_venta.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'estado_invalido';
  END IF;

  IF v_venta.stock_reservado AND NOT v_venta.stock_descontado THEN
    SELECT array_agg(DISTINCT variante_id) INTO v_ids FROM detalle_venta WHERE venta_id = v_venta.id;
    PERFORM nucleo_bloquear_titulares(v_venta.comercio_id, v_ids);
    FOR v_linea IN
      SELECT * FROM detalle_venta WHERE venta_id = v_venta.id ORDER BY variante_id
    LOOP
      PERFORM nucleo_aplicar_movimiento(
        v_venta.comercio_id, v_linea.variante_id, 'liberacion', v_linea.cantidad_stock,
        'pago', v_venta.id, 'Libera reserva al confirmar pago'
      );
      PERFORM nucleo_aplicar_movimiento(
        v_venta.comercio_id, v_linea.variante_id, 'salida', v_linea.cantidad_stock,
        'pago', v_venta.id, 'Salida al confirmar pago'
      );
    END LOOP;
  END IF;

  UPDATE ventas
     SET estado = 'pagada',
         stock_reservado = false,
         stock_descontado = true,
         actualizado_en = now()
   WHERE id = v_venta.id;

  PERFORM nucleo_emitir_evento(
    v_venta.comercio_id,
    'venta.pagada',
    jsonb_build_object('venta_id', v_venta.id, 'canal', v_venta.canal)
  );

  v_resultado := nucleo_venta_a_json(v_venta.id);
  PERFORM nucleo_idempotencia_guardar(
    v_venta.comercio_id, p_idempotency_key, 'confirmar_pago_venta', v_resultado
  );
  RETURN v_resultado;
END;
$$;

-- cancelar_venta: núcleo interno (para módulos que validan su acceso) + RPC.
CREATE OR REPLACE FUNCTION nucleo_cancelar_venta(
  p_venta_id uuid,
  p_idempotency_key text,
  p_nota text
)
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

  PERFORM nucleo_idempotencia_lock(v_venta.comercio_id, p_idempotency_key, 'cancelar_venta');
  IF p_idempotency_key IS NOT NULL THEN
    v_prev := nucleo_idempotencia_leer(v_venta.comercio_id, p_idempotency_key, 'cancelar_venta');
    IF v_prev IS NOT NULL THEN
      RETURN v_prev;
    END IF;
  END IF;

  IF v_venta.estado = 'cancelada' THEN
    v_resultado := nucleo_venta_a_json(v_venta.id);
    PERFORM nucleo_idempotencia_guardar(
      v_venta.comercio_id, p_idempotency_key, 'cancelar_venta', v_resultado
    );
    RETURN v_resultado;
  END IF;

  IF v_venta.estado = 'entregada' THEN
    RAISE EXCEPTION 'venta_entregada_no_se_cancela';
  END IF;

  SELECT array_agg(DISTINCT variante_id) INTO v_ids FROM detalle_venta WHERE venta_id = v_venta.id;
  IF v_ids IS NOT NULL THEN
    PERFORM nucleo_bloquear_titulares(v_venta.comercio_id, v_ids);
  END IF;

  FOR v_linea IN
    SELECT * FROM detalle_venta WHERE venta_id = v_venta.id ORDER BY variante_id
  LOOP
    IF v_venta.stock_reservado AND NOT v_venta.stock_descontado THEN
      PERFORM nucleo_aplicar_movimiento(
        v_venta.comercio_id, v_linea.variante_id, 'liberacion', v_linea.cantidad_stock,
        'cancelacion', v_venta.id, COALESCE(p_nota, 'Libera reserva al cancelar')
      );
    ELSIF v_venta.stock_descontado THEN
      PERFORM nucleo_aplicar_movimiento(
        v_venta.comercio_id, v_linea.variante_id, 'devolucion', v_linea.cantidad_stock,
        'cancelacion', v_venta.id, COALESCE(p_nota, 'Devuelve stock al cancelar')
      );
    END IF;
  END LOOP;

  UPDATE ventas
     SET estado = 'cancelada',
         stock_reservado = false,
         stock_descontado = false,
         actualizado_en = now()
   WHERE id = v_venta.id;

  PERFORM nucleo_emitir_evento(
    v_venta.comercio_id,
    'venta.cancelada',
    jsonb_build_object('venta_id', v_venta.id, 'canal', v_venta.canal)
  );

  v_resultado := nucleo_venta_a_json(v_venta.id);
  PERFORM nucleo_idempotencia_guardar(
    v_venta.comercio_id, p_idempotency_key, 'cancelar_venta', v_resultado
  );
  RETURN v_resultado;
END;
$$;

REVOKE EXECUTE ON FUNCTION nucleo_cancelar_venta(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION cancelar_venta(
  p_venta_id uuid,
  p_idempotency_key text DEFAULT NULL,
  p_nota text DEFAULT NULL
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
  RETURN nucleo_cancelar_venta(p_venta_id, p_idempotency_key, p_nota);
END;
$$;

-- ajustar_stock: mismo contrato, con lock de idempotencia.
CREATE OR REPLACE FUNCTION ajustar_stock(
  p_variante_id uuid,
  p_tipo tipo_movimiento_stock,
  p_cantidad numeric,
  p_nota text DEFAULT NULL,
  p_origen text DEFAULT 'ajuste_manual',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_variante variantes%ROWTYPE;
  v_prev jsonb;
  v_titular uuid;
  v_resultado jsonb;
BEGIN
  SELECT * INTO v_variante FROM variantes WHERE id = p_variante_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'variante_inexistente';
  END IF;
  IF NOT nucleo_usuario_en_comercio(v_variante.comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;

  PERFORM nucleo_idempotencia_lock(v_variante.comercio_id, p_idempotency_key, 'ajustar_stock');
  IF p_idempotency_key IS NOT NULL THEN
    v_prev := nucleo_idempotencia_leer(v_variante.comercio_id, p_idempotency_key, 'ajustar_stock');
    IF v_prev IS NOT NULL THEN
      RETURN v_prev;
    END IF;
  END IF;

  IF p_tipo NOT IN ('entrada', 'salida', 'ajuste', 'devolucion') THEN
    RAISE EXCEPTION 'tipo_ajuste_invalido';
  END IF;
  IF p_cantidad IS NULL OR p_cantidad < 0 OR (p_tipo <> 'ajuste' AND p_cantidad = 0) THEN
    RAISE EXCEPTION 'cantidad_invalida';
  END IF;

  PERFORM nucleo_aplicar_movimiento(
    v_variante.comercio_id,
    p_variante_id,
    p_tipo,
    p_cantidad,
    COALESCE(NULLIF(trim(p_origen), ''), 'ajuste_manual'),
    NULL,
    p_nota
  );

  v_titular := COALESCE(v_variante.stock_de, v_variante.id);
  SELECT * INTO v_variante FROM variantes WHERE id = v_titular;
  v_resultado := jsonb_build_object(
    'variante_id', p_variante_id,
    'titular_stock_id', v_variante.id,
    'stock_actual', v_variante.stock_actual,
    'stock_minimo', v_variante.stock_minimo
  );

  PERFORM nucleo_idempotencia_guardar(
    v_variante.comercio_id, p_idempotency_key, 'ajustar_stock', v_resultado
  );
  RETURN v_resultado;
END;
$$;

-- Permisos de las RPC redefinidas (CREATE OR REPLACE conserva los grants,
-- se repiten por claridad y para entornos donde se aplique desde cero).
REVOKE ALL ON FUNCTION registrar_venta(uuid, text, jsonb, uuid, numeric, numeric, text, boolean, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION confirmar_pago_venta(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION cancelar_venta(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION ajustar_stock(uuid, tipo_movimiento_stock, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registrar_venta(uuid, text, jsonb, uuid, numeric, numeric, text, boolean, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION confirmar_pago_venta(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION cancelar_venta(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION ajustar_stock(uuid, tipo_movimiento_stock, numeric, text, text, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Catálogo público (tienda sin sesión)
-- -----------------------------------------------------------------------------

-- Devuelve solo lo que la tienda muestra: sin costos, sin datos de clientes,
-- sin configuración privada. Solo productos y variantes activos.
-- Claves públicas de comercios.configuracion: tienda, categorias, etiquetas, resenas.
CREATE OR REPLACE FUNCTION catalogo_publico(p_comercio_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'comercio', jsonb_build_object('id', c.id, 'nombre', c.razon_social),
    'modulos', c.modulos_activos,
    'tienda', COALESCE(c.configuracion -> 'tienda', '{}'::jsonb),
    'categorias', COALESCE(c.configuracion -> 'categorias', '[]'::jsonb),
    'etiquetas', COALESCE(c.configuracion -> 'etiquetas', '{}'::jsonb),
    'resenas', COALESCE(c.configuracion -> 'resenas', '[]'::jsonb),
    'productos', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'numero', p.numero,
          'nombre', p.nombre,
          'descripcion', p.descripcion,
          'categoria', p.categoria,
          'imagen_url', p.imagen_url,
          'venta_fraccionable', p.venta_fraccionable,
          'unidad_stock', p.unidad_stock,
          'activo', p.activo,
          'atributos', p.atributos,
          'variantes', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', v.id,
                'nombre', v.nombre,
                'precio_venta', v.precio_venta,
                'precio_anterior', v.precio_anterior,
                'factor_stock', v.factor_stock,
                'es_suelto', v.es_suelto,
                'orden', v.orden,
                'stock_de', v.stock_de,
                'stock_disponible', COALESCE(t.stock_actual, v.stock_actual),
                'activo', v.activo
              ) ORDER BY v.es_suelto, v.orden, v.creado_en
            )
            FROM variantes v
            LEFT JOIN variantes t ON t.id = v.stock_de
            WHERE v.producto_id = p.id
              AND v.activo
          ), '[]'::jsonb)
        ) ORDER BY p.numero
      )
      FROM productos p
      WHERE p.comercio_id = c.id
        AND p.activo
    ), '[]'::jsonb)
  )
  FROM comercios c
  WHERE c.id = p_comercio_id;
$$;

COMMENT ON FUNCTION catalogo_publico(uuid) IS
  'Catálogo de la tienda para visitantes sin sesión. Sin costos ni datos privados.';

REVOKE ALL ON FUNCTION catalogo_publico(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION catalogo_publico(uuid) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Storage: fotos del catálogo, path por comercio_id
--    <comercio_id>/productos/<archivo>   fotos de productos
--    <comercio_id>/tienda/<archivo>      logo y banners
-- Lectura pública (bucket público). Escritura solo del dueño de ese comercio.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION nucleo_uuid_o_null(p_texto text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  RETURN p_texto::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION nucleo_uuid_o_null(text) TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'catalogo', 'catalogo', true, 5242880,
  ARRAY['image/webp', 'image/jpeg', 'image/png', 'image/avif', 'image/gif', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS catalogo_lectura ON storage.objects;
CREATE POLICY catalogo_lectura ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'catalogo');

DROP POLICY IF EXISTS catalogo_alta_dueno ON storage.objects;
CREATE POLICY catalogo_alta_dueno ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'catalogo'
    AND nucleo_rol_en_comercio(nucleo_uuid_o_null((storage.foldername(name))[1])) = 'dueno'
  );

DROP POLICY IF EXISTS catalogo_cambio_dueno ON storage.objects;
CREATE POLICY catalogo_cambio_dueno ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'catalogo'
    AND nucleo_rol_en_comercio(nucleo_uuid_o_null((storage.foldername(name))[1])) = 'dueno'
  )
  WITH CHECK (
    bucket_id = 'catalogo'
    AND nucleo_rol_en_comercio(nucleo_uuid_o_null((storage.foldername(name))[1])) = 'dueno'
  );

DROP POLICY IF EXISTS catalogo_baja_dueno ON storage.objects;
CREATE POLICY catalogo_baja_dueno ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'catalogo'
    AND nucleo_rol_en_comercio(nucleo_uuid_o_null((storage.foldername(name))[1])) = 'dueno'
  );

-- -----------------------------------------------------------------------------
-- 8. Alta de usuarios del comercio (solo desde el SQL Editor / service_role)
-- -----------------------------------------------------------------------------

-- Uso (SQL Editor de Supabase, después de crear el usuario en Authentication):
--   SELECT vincular_usuario_comercio('dueno@ejemplo.com', '<comercio_id>', 'dueno');
CREATE OR REPLACE FUNCTION vincular_usuario_comercio(
  p_email text,
  p_comercio_id uuid,
  p_rol rol_comercio DEFAULT 'dueno'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid;
BEGIN
  SELECT id INTO v_user FROM auth.users WHERE lower(email) = lower(trim(p_email));
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'usuario_inexistente: creá primero el usuario en Authentication > Users';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM comercios WHERE id = p_comercio_id) THEN
    RAISE EXCEPTION 'comercio_inexistente';
  END IF;
  INSERT INTO comercio_usuarios (comercio_id, user_id, rol)
  VALUES (p_comercio_id, v_user, p_rol)
  ON CONFLICT (comercio_id, user_id) DO UPDATE SET rol = EXCLUDED.rol;
  RETURN v_user;
END;
$$;

REVOKE ALL ON FUNCTION vincular_usuario_comercio(text, uuid, rol_comercio) FROM PUBLIC, anon, authenticated;
