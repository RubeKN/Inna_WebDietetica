-- =============================================================================
-- 0001_core_domain.sql
-- Núcleo estable del producto INNA (Etapa 1).
-- Destino: Supabase / PostgreSQL.
--
-- Incluye:
--   comercios, comercio_usuarios, proveedores, productos, variantes,
--   movimientos_stock, clientes, ventas, detalle_venta,
--   idempotency_keys, eventos_nucleo
--   RLS por comercio_id
--   RPC: registrar_venta, confirmar_pago_venta, cancelar_venta, ajustar_stock
--
-- No incluye columnas de Mercado Pago, ARCA ni WhatsApp (Zero-Core-Migration).
-- Esas piezas viven en migraciones posteriores de cada módulo.
--
-- stock_actual es el disponible: baja con reserva y salida, sube con
-- liberacion, entrada y devolucion. El ledger es inmutable.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'condicion_iva') THEN
    CREATE TYPE condicion_iva AS ENUM ('monotributo', 'responsable_inscripto');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'rol_comercio') THEN
    CREATE TYPE rol_comercio AS ENUM ('dueno', 'cajero');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'unidad_stock') THEN
    CREATE TYPE unidad_stock AS ENUM ('unidad', 'g', 'kg', 'ml', 'l');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tipo_movimiento_stock') THEN
    CREATE TYPE tipo_movimiento_stock AS ENUM (
      'entrada', 'salida', 'ajuste', 'devolucion', 'reserva', 'liberacion'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_venta') THEN
    CREATE TYPE estado_venta AS ENUM (
      'pendiente', 'pagada', 'preparando', 'entregada', 'cancelada'
    );
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- Tablas
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS comercios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  razon_social text NOT NULL,
  cuit text,
  condicion_iva condicion_iva NOT NULL DEFAULT 'monotributo',
  modulos_activos jsonb NOT NULL DEFAULT jsonb_build_object(
    'ventas_mostrador', false,
    'checkout_whatsapp', true,
    'pagos_online', false,
    'facturacion_arca', false
  ),
  configuracion jsonb NOT NULL DEFAULT '{}'::jsonb,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comercios_razon_social_no_vacia CHECK (length(trim(razon_social)) > 0),
  CONSTRAINT comercios_modulos_objeto CHECK (jsonb_typeof(modulos_activos) = 'object'),
  CONSTRAINT comercios_config_objeto CHECK (jsonb_typeof(configuracion) = 'object')
);

COMMENT ON TABLE comercios IS
  'Comercio tenant. modulos_activos son feature flags. configuracion guarda marca, envíos y reglas (reserva WhatsApp, TTL).';

-- Pertenece a auth.users (Supabase Auth). En PostgreSQL puro, crear antes un stub de auth.users.
CREATE TABLE IF NOT EXISTS comercio_usuarios (
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  rol rol_comercio NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comercio_id, user_id)
);

COMMENT ON TABLE comercio_usuarios IS
  'Pertenencia de un usuario Auth a un comercio. Roles: dueno, cajero.';

CREATE TABLE IF NOT EXISTS proveedores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  nombre text NOT NULL,
  cuit text,
  telefono text,
  email text,
  notas text,
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT proveedores_nombre_no_vacio CHECK (length(trim(nombre)) > 0)
);

CREATE TABLE IF NOT EXISTS productos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  proveedor_id uuid REFERENCES proveedores (id) ON DELETE SET NULL,
  nombre text NOT NULL,
  descripcion text,
  categoria text,
  imagen_url text,
  venta_fraccionable boolean NOT NULL DEFAULT false,
  unidad_stock unidad_stock NOT NULL DEFAULT 'unidad',
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT productos_nombre_no_vacio CHECK (length(trim(nombre)) > 0)
);

COMMENT ON TABLE productos IS
  'Ítem de catálogo. Precio, SKU, IVA y stock no viven acá: viven en variantes.';
COMMENT ON COLUMN productos.venta_fraccionable IS
  'Si es true, el producto admite venta suelta. El stock se lleva en unidad_stock (típico: g).';

CREATE TABLE IF NOT EXISTS variantes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  producto_id uuid NOT NULL REFERENCES productos (id) ON DELETE CASCADE,
  nombre text NOT NULL,
  sku text,
  codigo_barras text,
  precio_costo numeric(12, 2) NOT NULL DEFAULT 0,
  precio_venta numeric(12, 2) NOT NULL,
  alicuota_iva numeric(5, 2) NOT NULL DEFAULT 21.00,
  stock_actual numeric(14, 3) NOT NULL DEFAULT 0,
  stock_minimo numeric(14, 3) NOT NULL DEFAULT 0,
  factor_stock numeric(14, 3) NOT NULL DEFAULT 1,
  es_suelto boolean NOT NULL DEFAULT false,
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT variantes_nombre_no_vacio CHECK (length(trim(nombre)) > 0),
  CONSTRAINT variantes_precio_costo_no_neg CHECK (precio_costo >= 0),
  CONSTRAINT variantes_precio_venta_no_neg CHECK (precio_venta >= 0),
  CONSTRAINT variantes_alicuota_valida CHECK (alicuota_iva IN (0, 10.5, 21, 27)),
  CONSTRAINT variantes_stock_minimo_no_neg CHECK (stock_minimo >= 0),
  CONSTRAINT variantes_factor_positivo CHECK (factor_stock > 0),
  CONSTRAINT variantes_sku_comercio UNIQUE (comercio_id, sku)
);

COMMENT ON TABLE variantes IS
  'Unidad vendible e inventariable. Todo producto tiene al menos una variante.';
COMMENT ON COLUMN variantes.factor_stock IS
  'Unidades de stock que consume una unidad de venta. Ej: presentación 250 g con unidad_stock g -> 250. Variante suelta -> 1 (la cantidad del detalle son gramos).';
COMMENT ON COLUMN variantes.stock_actual IS
  'Disponible. Solo lo mutan las RPC del Núcleo.';

CREATE TABLE IF NOT EXISTS movimientos_stock (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE RESTRICT,
  variante_id uuid NOT NULL REFERENCES variantes (id) ON DELETE RESTRICT,
  tipo tipo_movimiento_stock NOT NULL,
  cantidad numeric(14, 3) NOT NULL,
  stock_resultante numeric(14, 3) NOT NULL,
  origen text NOT NULL,
  referencia_id uuid,
  nota text,
  creado_por uuid,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT movimientos_cantidad_positiva CHECK (cantidad > 0),
  CONSTRAINT movimientos_origen_no_vacio CHECK (length(trim(origen)) > 0)
);

COMMENT ON TABLE movimientos_stock IS
  'Ledger inmutable y auditable. Un error se corrige con un movimiento nuevo, nunca editando una fila.';

CREATE TABLE IF NOT EXISTS clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  nombre text,
  telefono text,
  email text,
  dni_cuit text,
  condicion_iva condicion_iva,
  consentimiento_datos boolean NOT NULL DEFAULT false,
  consentimiento_en timestamptz,
  notas text,
  anonimizado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE clientes IS
  'Minimización de datos (Ley 25.326). dni_cuit y condicion_iva solo cuando hagan falta. Derechos ARCO: anonimizar sin borrar el historial de ventas.';

CREATE TABLE IF NOT EXISTS ventas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE RESTRICT,
  cliente_id uuid REFERENCES clientes (id) ON DELETE SET NULL,
  canal text NOT NULL,
  estado estado_venta NOT NULL DEFAULT 'pendiente',
  subtotal numeric(12, 2) NOT NULL DEFAULT 0,
  descuento numeric(12, 2) NOT NULL DEFAULT 0,
  recargo_envio numeric(12, 2) NOT NULL DEFAULT 0,
  total numeric(12, 2) NOT NULL DEFAULT 0,
  stock_reservado boolean NOT NULL DEFAULT false,
  stock_descontado boolean NOT NULL DEFAULT false,
  notas text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ventas_canal_no_vacio CHECK (length(trim(canal)) > 0),
  CONSTRAINT ventas_descuento_no_neg CHECK (descuento >= 0),
  CONSTRAINT ventas_envio_no_neg CHECK (recargo_envio >= 0),
  CONSTRAINT ventas_totales_no_neg CHECK (subtotal >= 0 AND total >= 0)
);

COMMENT ON TABLE ventas IS
  'Tabla única multicanal. canal es texto libre acotado (mostrador, whatsapp, online). Sin columnas de un proveedor externo.';
COMMENT ON COLUMN ventas.canal IS
  'Origen de la venta. No agregar columnas específicas de WhatsApp, Mercado Pago o ARCA.';

CREATE TABLE IF NOT EXISTS detalle_venta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE RESTRICT,
  venta_id uuid NOT NULL REFERENCES ventas (id) ON DELETE CASCADE,
  variante_id uuid NOT NULL REFERENCES variantes (id) ON DELETE RESTRICT,
  descripcion text NOT NULL,
  cantidad numeric(14, 3) NOT NULL,
  cantidad_stock numeric(14, 3) NOT NULL,
  precio_unitario numeric(12, 2) NOT NULL,
  alicuota_iva numeric(5, 2) NOT NULL,
  subtotal numeric(12, 2) NOT NULL,
  CONSTRAINT detalle_cantidad_positiva CHECK (cantidad > 0),
  CONSTRAINT detalle_cantidad_stock_positiva CHECK (cantidad_stock > 0),
  CONSTRAINT detalle_precio_no_neg CHECK (precio_unitario >= 0),
  CONSTRAINT detalle_subtotal_no_neg CHECK (subtotal >= 0)
);

COMMENT ON TABLE detalle_venta IS
  'Líneas de la venta. precio_unitario y alicuota_iva son snapshot: un cambio posterior de catálogo no las reescribe.';
COMMENT ON COLUMN detalle_venta.cantidad IS
  'Cantidad de venta. En variante suelta son gramos (u otra unidad base). Puede ser fraccionaria.';
COMMENT ON COLUMN detalle_venta.cantidad_stock IS
  'Unidades de stock consumidas: cantidad * factor_stock de la variante al momento de vender.';

CREATE TABLE IF NOT EXISTS idempotency_keys (
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  clave text NOT NULL,
  operacion text NOT NULL,
  resultado jsonb NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comercio_id, clave, operacion),
  CONSTRAINT idempotency_clave_no_vacia CHECK (length(trim(clave)) > 0),
  CONSTRAINT idempotency_operacion_no_vacia CHECK (length(trim(operacion)) > 0)
);

COMMENT ON TABLE idempotency_keys IS
  'Reintentos seguros. La misma clave + operación devuelve el resultado original y no repite efectos.';

CREATE TABLE IF NOT EXISTS eventos_nucleo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES comercios (id) ON DELETE CASCADE,
  tipo text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eventos_tipo_conocido CHECK (
    tipo IN ('venta.creada', 'venta.pagada', 'venta.cancelada', 'stock.bajo')
  )
);

COMMENT ON TABLE eventos_nucleo IS
  'Outbox de eventos del Núcleo. Los módulos escuchan; no se llaman entre sí.';

-- -----------------------------------------------------------------------------
-- Índices
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_comercio_usuarios_user ON comercio_usuarios (user_id);
CREATE INDEX IF NOT EXISTS idx_proveedores_comercio ON proveedores (comercio_id);
CREATE INDEX IF NOT EXISTS idx_productos_comercio ON productos (comercio_id);
CREATE INDEX IF NOT EXISTS idx_productos_proveedor ON productos (proveedor_id);
CREATE INDEX IF NOT EXISTS idx_variantes_comercio ON variantes (comercio_id);
CREATE INDEX IF NOT EXISTS idx_variantes_producto ON variantes (producto_id);
CREATE INDEX IF NOT EXISTS idx_variantes_barras ON variantes (comercio_id, codigo_barras);
CREATE INDEX IF NOT EXISTS idx_movimientos_comercio ON movimientos_stock (comercio_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_movimientos_variante ON movimientos_stock (variante_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_movimientos_referencia ON movimientos_stock (referencia_id);
CREATE INDEX IF NOT EXISTS idx_clientes_comercio ON clientes (comercio_id);
CREATE INDEX IF NOT EXISTS idx_clientes_telefono ON clientes (comercio_id, telefono);
CREATE INDEX IF NOT EXISTS idx_ventas_comercio ON ventas (comercio_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_ventas_estado ON ventas (comercio_id, estado);
CREATE INDEX IF NOT EXISTS idx_ventas_cliente ON ventas (cliente_id);
CREATE INDEX IF NOT EXISTS idx_detalle_venta ON detalle_venta (venta_id);
CREATE INDEX IF NOT EXISTS idx_detalle_comercio ON detalle_venta (comercio_id);
CREATE INDEX IF NOT EXISTS idx_detalle_variante ON detalle_venta (variante_id);
CREATE INDEX IF NOT EXISTS idx_eventos_comercio ON eventos_nucleo (comercio_id, creado_en DESC);

-- Un código de barras no se repite dentro del mismo comercio (varios NULL sí).
CREATE UNIQUE INDEX IF NOT EXISTS uq_variantes_barras
  ON variantes (comercio_id, codigo_barras)
  WHERE codigo_barras IS NOT NULL AND length(trim(codigo_barras)) > 0;

-- -----------------------------------------------------------------------------
-- Integridad: producto y variante del mismo comercio; ledger inmutable
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION nucleo_variante_mismo_comercio()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_comercio uuid;
BEGIN
  SELECT comercio_id INTO v_comercio FROM productos WHERE id = NEW.producto_id;
  IF v_comercio IS NULL THEN
    RAISE EXCEPTION 'producto_inexistente';
  END IF;
  IF NEW.comercio_id <> v_comercio THEN
    RAISE EXCEPTION 'variante_comercio_distinto_al_producto';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_variante_mismo_comercio ON variantes;
CREATE TRIGGER trg_variante_mismo_comercio
  BEFORE INSERT OR UPDATE OF comercio_id, producto_id ON variantes
  FOR EACH ROW
  EXECUTE PROCEDURE nucleo_variante_mismo_comercio();

CREATE OR REPLACE FUNCTION nucleo_bloquear_mutacion_ledger()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'movimientos_stock_inmutable';
END;
$$;

DROP TRIGGER IF EXISTS trg_movimientos_no_update ON movimientos_stock;
CREATE TRIGGER trg_movimientos_no_update
  BEFORE UPDATE OR DELETE ON movimientos_stock
  FOR EACH ROW
  EXECUTE PROCEDURE nucleo_bloquear_mutacion_ledger();

-- -----------------------------------------------------------------------------
-- Helpers de pertenencia y eventos
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION nucleo_comercios_del_usuario()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT comercio_id
  FROM comercio_usuarios
  WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION nucleo_usuario_en_comercio(p_comercio_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM comercio_usuarios
    WHERE comercio_id = p_comercio_id
      AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION nucleo_rol_en_comercio(p_comercio_id uuid)
RETURNS rol_comercio
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT rol
  FROM comercio_usuarios
  WHERE comercio_id = p_comercio_id
    AND user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION nucleo_emitir_evento(
  p_comercio_id uuid,
  p_tipo text,
  p_payload jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO eventos_nucleo (comercio_id, tipo, payload)
  VALUES (p_comercio_id, p_tipo, COALESCE(p_payload, '{}'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION nucleo_idempotencia_leer(
  p_comercio_id uuid,
  p_clave text,
  p_operacion text
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT resultado
  FROM idempotency_keys
  WHERE comercio_id = p_comercio_id
    AND clave = p_clave
    AND operacion = p_operacion;
$$;

CREATE OR REPLACE FUNCTION nucleo_idempotencia_guardar(
  p_comercio_id uuid,
  p_clave text,
  p_operacion text,
  p_resultado jsonb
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
  INSERT INTO idempotency_keys (comercio_id, clave, operacion, resultado)
  VALUES (p_comercio_id, p_clave, p_operacion, p_resultado)
  ON CONFLICT (comercio_id, clave, operacion) DO NOTHING;
END;
$$;

-- Aplica un movimiento y actualiza stock_actual. Uso interno de las RPC.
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
  v_stock numeric(14, 3);
  v_minimo numeric(14, 3);
  v_nuevo numeric(14, 3);
  v_delta numeric(14, 3);
BEGIN
  IF p_cantidad IS NULL OR p_cantidad < 0 OR (p_tipo <> 'ajuste' AND p_cantidad = 0) THEN
    RAISE EXCEPTION 'cantidad_invalida';
  END IF;

  SELECT stock_actual, stock_minimo
    INTO v_stock, v_minimo
  FROM variantes
  WHERE id = p_variante_id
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
   WHERE id = p_variante_id;

  INSERT INTO movimientos_stock (
    comercio_id, variante_id, tipo, cantidad, stock_resultante,
    origen, referencia_id, nota, creado_por
  ) VALUES (
    p_comercio_id,
    p_variante_id,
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
        'variante_id', p_variante_id,
        'stock_actual', v_nuevo,
        'stock_minimo', v_minimo
      )
    );
  END IF;

  RETURN v_nuevo;
END;
$$;

CREATE OR REPLACE FUNCTION nucleo_venta_a_json(p_venta_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'venta', to_jsonb(v),
    'detalle', COALESCE((
      SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id)
      FROM detalle_venta d
      WHERE d.venta_id = v.id
    ), '[]'::jsonb)
  )
  FROM ventas v
  WHERE v.id = p_venta_id;
$$;

-- -----------------------------------------------------------------------------
-- RPC: registrar_venta
-- p_items: [{"variante_id": "...", "cantidad": 1}, ...]
-- -----------------------------------------------------------------------------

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
BEGIN
  IF NOT nucleo_usuario_en_comercio(p_comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;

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

  -- Bloqueo estable de variantes para evitar deadlocks.
  SELECT array_agg(DISTINCT (item ->> 'variante_id')::uuid ORDER BY (item ->> 'variante_id')::uuid)
    INTO v_ids
  FROM jsonb_array_elements(p_items) AS item;

  IF v_ids IS NULL OR array_length(v_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'items_requeridos';
  END IF;

  PERFORM 1
  FROM variantes
  WHERE id = ANY (v_ids)
    AND comercio_id = p_comercio_id
  ORDER BY id
  FOR UPDATE;

  v_venta_id := gen_random_uuid();
  v_estado := CASE WHEN p_marcar_pagada THEN 'pagada'::estado_venta ELSE 'pendiente'::estado_venta END;

  INSERT INTO ventas (
    id, comercio_id, cliente_id, canal, estado,
    descuento, recargo_envio, notas,
    stock_reservado, stock_descontado
  ) VALUES (
    v_venta_id, p_comercio_id, p_cliente_id, trim(p_canal), v_estado,
    COALESCE(p_descuento, 0), COALESCE(p_recargo_envio, 0), p_notas,
    COALESCE(p_reservar, false) AND NOT COALESCE(p_marcar_pagada, false),
    (NOT COALESCE(p_reservar, false)) OR COALESCE(p_marcar_pagada, false)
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

    IF COALESCE(p_reservar, false) AND NOT COALESCE(p_marcar_pagada, false) THEN
      PERFORM nucleo_aplicar_movimiento(
        p_comercio_id, v_variante.id, 'reserva', v_cant_stock,
        'venta', v_venta_id, 'Reserva al registrar venta'
      );
    ELSE
      PERFORM nucleo_aplicar_movimiento(
        p_comercio_id, v_variante.id, 'salida', v_cant_stock,
        'venta', v_venta_id, 'Salida al registrar venta'
      );
    END IF;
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

COMMENT ON FUNCTION registrar_venta IS
  'Único alta de ventas. Bloquea variantes, toma snapshot de precio e IVA, mueve stock y emite eventos.';

-- -----------------------------------------------------------------------------
-- RPC: confirmar_pago_venta
-- -----------------------------------------------------------------------------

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
BEGIN
  SELECT * INTO v_venta FROM ventas WHERE id = p_venta_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'venta_inexistente';
  END IF;
  IF NOT nucleo_usuario_en_comercio(v_venta.comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_prev := nucleo_idempotencia_leer(v_venta.comercio_id, p_idempotency_key, 'confirmar_pago_venta');
    IF v_prev IS NOT NULL THEN
      RETURN v_prev;
    END IF;
  END IF;

  IF v_venta.estado = 'cancelada' THEN
    RAISE EXCEPTION 'venta_cancelada';
  END IF;

  -- Idempotente por estado: si ya está pagada o posterior, devolver sin repetir stock.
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

-- -----------------------------------------------------------------------------
-- RPC: cancelar_venta
-- -----------------------------------------------------------------------------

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
  v_venta ventas%ROWTYPE;
  v_prev jsonb;
  v_linea detalle_venta%ROWTYPE;
  v_resultado jsonb;
BEGIN
  SELECT * INTO v_venta FROM ventas WHERE id = p_venta_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'venta_inexistente';
  END IF;
  IF NOT nucleo_usuario_en_comercio(v_venta.comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;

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

-- -----------------------------------------------------------------------------
-- RPC: ajustar_stock
-- p_tipo: entrada | salida | ajuste | devolucion
-- entrada/salida/devolucion: p_cantidad es el delta (> 0)
-- ajuste: p_cantidad es el saldo deseado (>= 0)
-- -----------------------------------------------------------------------------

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
  v_nuevo numeric(14, 3);
  v_resultado jsonb;
BEGIN
  SELECT * INTO v_variante FROM variantes WHERE id = p_variante_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'variante_inexistente';
  END IF;
  IF NOT nucleo_usuario_en_comercio(v_variante.comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;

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

  v_nuevo := nucleo_aplicar_movimiento(
    v_variante.comercio_id,
    p_variante_id,
    p_tipo,
    p_cantidad,
    COALESCE(NULLIF(trim(p_origen), ''), 'ajuste_manual'),
    NULL,
    p_nota
  );

  SELECT * INTO v_variante FROM variantes WHERE id = p_variante_id;
  v_resultado := jsonb_build_object(
    'variante_id', v_variante.id,
    'stock_actual', v_variante.stock_actual,
    'stock_minimo', v_variante.stock_minimo
  );

  PERFORM nucleo_idempotencia_guardar(
    v_variante.comercio_id, p_idempotency_key, 'ajustar_stock', v_resultado
  );
  RETURN v_resultado;
END;
$$;

-- Avance de preparación / entrega. No mueve stock: el stock ya se resolvió
-- al registrar, pagar o cancelar. Queda en el Núcleo para no abrir un segundo
-- punto de escritura de ventas.
CREATE OR REPLACE FUNCTION actualizar_estado_venta(
  p_venta_id uuid,
  p_estado estado_venta
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_venta ventas%ROWTYPE;
BEGIN
  SELECT * INTO v_venta FROM ventas WHERE id = p_venta_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'venta_inexistente';
  END IF;
  IF NOT nucleo_usuario_en_comercio(v_venta.comercio_id) THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;

  IF v_venta.estado = 'cancelada' OR v_venta.estado = 'entregada' THEN
    RAISE EXCEPTION 'estado_terminal';
  END IF;

  IF p_estado = 'preparando' AND v_venta.estado IN ('pagada', 'preparando') THEN
    NULL;
  ELSIF p_estado = 'entregada' AND v_venta.estado IN ('pagada', 'preparando') THEN
    NULL;
  ELSIF p_estado = v_venta.estado THEN
    NULL;
  ELSE
    RAISE EXCEPTION 'transicion_invalida';
  END IF;

  UPDATE ventas
     SET estado = p_estado,
         actualizado_en = now()
   WHERE id = v_venta.id;

  RETURN nucleo_venta_a_json(v_venta.id);
END;
$$;

COMMENT ON FUNCTION actualizar_estado_venta IS
  'Pasa una venta pagada a preparando o entregada. No toca stock. Cancelar y pagar siguen en sus RPC.';

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------

ALTER TABLE comercios ENABLE ROW LEVEL SECURITY;
ALTER TABLE comercio_usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE proveedores ENABLE ROW LEVEL SECURITY;
ALTER TABLE productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE variantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE movimientos_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE detalle_venta ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE eventos_nucleo ENABLE ROW LEVEL SECURITY;

-- comercios
DROP POLICY IF EXISTS comercios_select ON comercios;
CREATE POLICY comercios_select ON comercios
  FOR SELECT TO authenticated
  USING (id IN (SELECT nucleo_comercios_del_usuario()));

DROP POLICY IF EXISTS comercios_update_dueno ON comercios;
CREATE POLICY comercios_update_dueno ON comercios
  FOR UPDATE TO authenticated
  USING (nucleo_rol_en_comercio(id) = 'dueno')
  WITH CHECK (nucleo_rol_en_comercio(id) = 'dueno');

-- comercio_usuarios
DROP POLICY IF EXISTS comercio_usuarios_select ON comercio_usuarios;
CREATE POLICY comercio_usuarios_select ON comercio_usuarios
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

DROP POLICY IF EXISTS comercio_usuarios_write_dueno ON comercio_usuarios;
CREATE POLICY comercio_usuarios_write_dueno ON comercio_usuarios
  FOR ALL TO authenticated
  USING (nucleo_rol_en_comercio(comercio_id) = 'dueno')
  WITH CHECK (nucleo_rol_en_comercio(comercio_id) = 'dueno');

-- proveedores
DROP POLICY IF EXISTS proveedores_select ON proveedores;
CREATE POLICY proveedores_select ON proveedores
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

DROP POLICY IF EXISTS proveedores_write_dueno ON proveedores;
CREATE POLICY proveedores_write_dueno ON proveedores
  FOR ALL TO authenticated
  USING (nucleo_rol_en_comercio(comercio_id) = 'dueno')
  WITH CHECK (nucleo_rol_en_comercio(comercio_id) = 'dueno');

-- productos
DROP POLICY IF EXISTS productos_select ON productos;
CREATE POLICY productos_select ON productos
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

DROP POLICY IF EXISTS productos_write_dueno ON productos;
CREATE POLICY productos_write_dueno ON productos
  FOR ALL TO authenticated
  USING (nucleo_rol_en_comercio(comercio_id) = 'dueno')
  WITH CHECK (nucleo_rol_en_comercio(comercio_id) = 'dueno');

-- variantes: lectura para miembros. El dueño edita catálogo.
-- stock_actual no se debe actualizar desde el cliente: las RPC son SECURITY DEFINER.
DROP POLICY IF EXISTS variantes_select ON variantes;
CREATE POLICY variantes_select ON variantes
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

DROP POLICY IF EXISTS variantes_write_dueno ON variantes;
CREATE POLICY variantes_write_dueno ON variantes
  FOR ALL TO authenticated
  USING (nucleo_rol_en_comercio(comercio_id) = 'dueno')
  WITH CHECK (nucleo_rol_en_comercio(comercio_id) = 'dueno');

-- movimientos: solo lectura. La escritura es de las RPC.
DROP POLICY IF EXISTS movimientos_select ON movimientos_stock;
CREATE POLICY movimientos_select ON movimientos_stock
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

-- clientes
DROP POLICY IF EXISTS clientes_select ON clientes;
CREATE POLICY clientes_select ON clientes
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

DROP POLICY IF EXISTS clientes_write_miembros ON clientes;
CREATE POLICY clientes_write_miembros ON clientes
  FOR ALL TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()))
  WITH CHECK (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

-- ventas y detalle: lectura. Escritura solo por RPC.
DROP POLICY IF EXISTS ventas_select ON ventas;
CREATE POLICY ventas_select ON ventas
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

DROP POLICY IF EXISTS detalle_select ON detalle_venta;
CREATE POLICY detalle_select ON detalle_venta
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

-- idempotencia y eventos: lectura para miembros. Escritura por RPC.
DROP POLICY IF EXISTS idempotency_select ON idempotency_keys;
CREATE POLICY idempotency_select ON idempotency_keys
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

DROP POLICY IF EXISTS eventos_select ON eventos_nucleo;
CREATE POLICY eventos_select ON eventos_nucleo
  FOR SELECT TO authenticated
  USING (comercio_id IN (SELECT nucleo_comercios_del_usuario()));

-- -----------------------------------------------------------------------------
-- Permisos
-- -----------------------------------------------------------------------------

REVOKE ALL ON TABLE comercios FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE comercio_usuarios FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE proveedores FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE productos FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE variantes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE movimientos_stock FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE clientes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE ventas FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE detalle_venta FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE idempotency_keys FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE eventos_nucleo FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE comercios TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE comercio_usuarios TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE proveedores TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE productos TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE variantes TO authenticated;
GRANT UPDATE (
  producto_id, nombre, sku, codigo_barras, precio_costo, precio_venta,
  alicuota_iva, stock_minimo, factor_stock, es_suelto, activo, actualizado_en
) ON TABLE variantes TO authenticated;
GRANT SELECT ON TABLE movimientos_stock TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE clientes TO authenticated;
GRANT SELECT ON TABLE ventas TO authenticated;
GRANT SELECT ON TABLE detalle_venta TO authenticated;
GRANT SELECT ON TABLE idempotency_keys TO authenticated;
GRANT SELECT ON TABLE eventos_nucleo TO authenticated;
GRANT UPDATE ON TABLE comercios TO authenticated;

REVOKE ALL ON FUNCTION registrar_venta(uuid, text, jsonb, uuid, numeric, numeric, text, boolean, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION confirmar_pago_venta(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION cancelar_venta(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ajustar_stock(uuid, tipo_movimiento_stock, numeric, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION actualizar_estado_venta(uuid, estado_venta) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION registrar_venta(uuid, text, jsonb, uuid, numeric, numeric, text, boolean, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION confirmar_pago_venta(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION cancelar_venta(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION ajustar_stock(uuid, tipo_movimiento_stock, numeric, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION actualizar_estado_venta(uuid, estado_venta) TO authenticated;
GRANT EXECUTE ON FUNCTION nucleo_comercios_del_usuario() TO authenticated;
GRANT EXECUTE ON FUNCTION nucleo_usuario_en_comercio(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION nucleo_rol_en_comercio(uuid) TO authenticated;
