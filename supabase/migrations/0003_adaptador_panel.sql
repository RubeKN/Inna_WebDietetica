-- =============================================================================
-- 0003_adaptador_panel.sql  (Fase 2)
-- RPC que usa el adaptador Supabase de js/db.js para el panel, y Realtime.
--
-- guardar_producto      alta/edición de producto + variantes en una transacción
--                       (nunca toca stock_actual: el stock solo se mueve con
--                       ajustar_stock / ventas).
-- eliminar_producto     baja física si no tiene historia; si la tiene, baja lógica.
-- guardar_configuracion escribe una clave permitida de comercios.configuracion.
-- mi_comercio           pertenencia y rol del usuario logueado.
-- Realtime              ventas, variantes y eventos_nucleo publicados.
--
-- Zero-Core-Migration: sin columnas nuevas en el Núcleo.
-- Idempotente: se puede correr dos veces.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- guardar_producto
-- p_producto:
-- {
--   "numero": 12 | null,                 -- null = alta
--   "nombre", "descripcion", "categoria", "imagen_url",
--   "venta_fraccionable": bool, "unidad_stock": "g" | "unidad" | ...,
--   "activo": bool, "atributos": {...},
--   "variantes": [
--     { "clave": "p0", "nombre": "250 g", "orden": 0, "precio_venta": 100,
--       "precio_anterior": null, "factor_stock": 250, "es_suelto": false,
--       "activo": true, "stock_de": null | "p0" }
--   ]
-- }
-- Las presentaciones se emparejan por orden (la de orden 0 conserva el stock)
-- y la variante suelta por es_suelto. Las que sobran se borran; si tienen
-- historia (ventas o movimientos), se desactivan.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION guardar_producto(p_comercio_id uuid, p_producto jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_numero bigint := NULLIF(p_producto ->> 'numero', '')::bigint;
  v_prod productos%ROWTYPE;
  v_creado boolean := false;
  v_item jsonb;
  v_var_id uuid;
  v_claves jsonb := '{}'::jsonb;
  v_usadas uuid[] := '{}';
  v_titular uuid;
  v_sobrante record;
BEGIN
  IF nucleo_rol_en_comercio(p_comercio_id) IS DISTINCT FROM 'dueno' THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  IF p_producto IS NULL OR jsonb_typeof(p_producto -> 'variantes') <> 'array'
     OR jsonb_array_length(p_producto -> 'variantes') = 0 THEN
    RAISE EXCEPTION 'producto_sin_variantes';
  END IF;
  IF length(trim(COALESCE(p_producto ->> 'nombre', ''))) = 0 THEN
    RAISE EXCEPTION 'nombre_requerido';
  END IF;

  IF v_numero IS NOT NULL THEN
    SELECT * INTO v_prod FROM productos
    WHERE comercio_id = p_comercio_id AND numero = v_numero
    FOR UPDATE;
  END IF;

  IF v_prod.id IS NULL THEN
    INSERT INTO productos (
      comercio_id, numero, nombre, descripcion, categoria, imagen_url,
      venta_fraccionable, unidad_stock, activo, atributos
    ) VALUES (
      p_comercio_id,
      COALESCE(v_numero, nextval('productos_numero_seq')),
      trim(p_producto ->> 'nombre'),
      p_producto ->> 'descripcion',
      p_producto ->> 'categoria',
      p_producto ->> 'imagen_url',
      COALESCE((p_producto ->> 'venta_fraccionable')::boolean, false),
      COALESCE(p_producto ->> 'unidad_stock', 'unidad')::unidad_stock,
      COALESCE((p_producto ->> 'activo')::boolean, true),
      COALESCE(p_producto -> 'atributos', '{}'::jsonb)
    )
    RETURNING * INTO v_prod;
    v_creado := true;
    -- Mantiene la secuencia por delante de los números cargados a mano.
    PERFORM setval('productos_numero_seq', GREATEST(v_prod.numero, (SELECT last_value FROM productos_numero_seq)));
  ELSE
    UPDATE productos SET
      nombre = trim(p_producto ->> 'nombre'),
      descripcion = p_producto ->> 'descripcion',
      categoria = p_producto ->> 'categoria',
      imagen_url = p_producto ->> 'imagen_url',
      venta_fraccionable = COALESCE((p_producto ->> 'venta_fraccionable')::boolean, false),
      unidad_stock = COALESCE(p_producto ->> 'unidad_stock', 'unidad')::unidad_stock,
      activo = COALESCE((p_producto ->> 'activo')::boolean, true),
      atributos = COALESCE(p_producto -> 'atributos', '{}'::jsonb),
      actualizado_en = now()
    WHERE id = v_prod.id
    RETURNING * INTO v_prod;
  END IF;

  -- Primero se sueltan todas las dependencias de stock del producto, para
  -- poder reasignarlas sin violar el trigger de cadenas.
  UPDATE variantes SET stock_de = NULL WHERE producto_id = v_prod.id AND stock_de IS NOT NULL;

  -- Alta o edición de cada variante (sin tocar stock_actual).
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_producto -> 'variantes')
  LOOP
    v_var_id := NULL;
    IF COALESCE((v_item ->> 'es_suelto')::boolean, false) THEN
      SELECT id INTO v_var_id FROM variantes
      WHERE producto_id = v_prod.id AND es_suelto AND NOT (id = ANY (v_usadas))
      ORDER BY activo DESC, creado_en LIMIT 1;
    ELSE
      SELECT id INTO v_var_id FROM variantes
      WHERE producto_id = v_prod.id AND NOT es_suelto AND NOT (id = ANY (v_usadas))
        AND orden = COALESCE((v_item ->> 'orden')::smallint, 0)
      ORDER BY activo DESC, creado_en LIMIT 1;
    END IF;

    IF v_var_id IS NULL THEN
      INSERT INTO variantes (
        comercio_id, producto_id, nombre, precio_venta, precio_anterior,
        factor_stock, es_suelto, orden, activo
      ) VALUES (
        p_comercio_id, v_prod.id, trim(v_item ->> 'nombre'),
        COALESCE((v_item ->> 'precio_venta')::numeric, 0),
        NULLIF(v_item ->> 'precio_anterior', '')::numeric,
        COALESCE((v_item ->> 'factor_stock')::numeric, 1),
        COALESCE((v_item ->> 'es_suelto')::boolean, false),
        COALESCE((v_item ->> 'orden')::smallint, 0),
        COALESCE((v_item ->> 'activo')::boolean, true)
      )
      RETURNING id INTO v_var_id;
    ELSE
      UPDATE variantes SET
        nombre = trim(v_item ->> 'nombre'),
        precio_venta = COALESCE((v_item ->> 'precio_venta')::numeric, 0),
        precio_anterior = NULLIF(v_item ->> 'precio_anterior', '')::numeric,
        factor_stock = COALESCE((v_item ->> 'factor_stock')::numeric, 1),
        orden = COALESCE((v_item ->> 'orden')::smallint, 0),
        activo = COALESCE((v_item ->> 'activo')::boolean, true),
        actualizado_en = now()
      WHERE id = v_var_id;
    END IF;

    v_usadas := v_usadas || v_var_id;
    v_claves := v_claves || jsonb_build_object(COALESCE(v_item ->> 'clave', v_var_id::text), v_var_id);
  END LOOP;

  -- Variantes que ya no vienen: se borran o, si tienen historia, se desactivan.
  FOR v_sobrante IN
    SELECT v.id,
           EXISTS (SELECT 1 FROM detalle_venta d WHERE d.variante_id = v.id)
           OR EXISTS (SELECT 1 FROM movimientos_stock m WHERE m.variante_id = v.id) AS con_historia,
           v.stock_actual
    FROM variantes v
    WHERE v.producto_id = v_prod.id AND NOT (v.id = ANY (v_usadas))
  LOOP
    IF v_sobrante.stock_actual <> 0 THEN
      RAISE EXCEPTION 'variante_con_stock: no se puede quitar una presentación que guarda stock';
    END IF;
    IF v_sobrante.con_historia THEN
      UPDATE variantes SET activo = false, actualizado_en = now() WHERE id = v_sobrante.id;
    ELSE
      DELETE FROM variantes WHERE id = v_sobrante.id;
    END IF;
  END LOOP;

  -- Stock compartido: se resuelve la clave a id. Una variante que pasa a
  -- depender de otra no puede tener saldo propio.
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_producto -> 'variantes')
  LOOP
    IF NULLIF(v_item ->> 'stock_de', '') IS NOT NULL THEN
      v_var_id := (v_claves ->> COALESCE(v_item ->> 'clave', ''))::uuid;
      v_titular := (v_claves ->> (v_item ->> 'stock_de'))::uuid;
      IF v_titular IS NULL THEN
        RAISE EXCEPTION 'stock_de_desconocido: %', v_item ->> 'stock_de';
      END IF;
      IF (SELECT stock_actual FROM variantes WHERE id = v_var_id) <> 0 THEN
        RAISE EXCEPTION 'variante_con_stock_propio: %', v_item ->> 'nombre';
      END IF;
      UPDATE variantes SET stock_de = v_titular WHERE id = v_var_id;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'creado', v_creado,
    'producto_id', v_prod.id,
    'numero', v_prod.numero,
    'variantes', v_claves
  );
END;
$$;

COMMENT ON FUNCTION guardar_producto(uuid, jsonb) IS
  'Alta o edición de producto y variantes en una transacción. Solo dueño. No mueve stock.';

-- -----------------------------------------------------------------------------
-- eliminar_producto
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION eliminar_producto(p_comercio_id uuid, p_numero bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prod productos%ROWTYPE;
  v_historia boolean;
BEGIN
  IF nucleo_rol_en_comercio(p_comercio_id) IS DISTINCT FROM 'dueno' THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  SELECT * INTO v_prod FROM productos WHERE comercio_id = p_comercio_id AND numero = p_numero FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('eliminado', false, 'motivo', 'inexistente');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM variantes v
    WHERE v.producto_id = v_prod.id
      AND (EXISTS (SELECT 1 FROM detalle_venta d WHERE d.variante_id = v.id)
           OR EXISTS (SELECT 1 FROM movimientos_stock m WHERE m.variante_id = v.id))
  ) INTO v_historia;

  IF v_historia THEN
    -- El ledger y las ventas no se pierden: baja lógica.
    UPDATE productos
       SET activo = false,
           atributos = atributos || jsonb_build_object('eliminado', true),
           actualizado_en = now()
     WHERE id = v_prod.id;
    UPDATE variantes SET activo = false, actualizado_en = now() WHERE producto_id = v_prod.id;
    RETURN jsonb_build_object('eliminado', true, 'baja', 'logica');
  END IF;

  UPDATE variantes SET stock_de = NULL WHERE producto_id = v_prod.id;
  DELETE FROM productos WHERE id = v_prod.id;
  RETURN jsonb_build_object('eliminado', true, 'baja', 'fisica');
END;
$$;

-- -----------------------------------------------------------------------------
-- guardar_configuracion: escribe una sola clave de comercios.configuracion
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION guardar_configuracion(p_comercio_id uuid, p_clave text, p_valor jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conf jsonb;
BEGIN
  IF nucleo_rol_en_comercio(p_comercio_id) IS DISTINCT FROM 'dueno' THEN
    RAISE EXCEPTION 'no_autorizado';
  END IF;
  IF p_clave NOT IN (
    'tienda', 'categorias', 'etiquetas', 'resenas',
    'historial_precios', 'clientes_notas', 'reservar_stock_whatsapp'
  ) THEN
    RAISE EXCEPTION 'clave_no_permitida: %', p_clave;
  END IF;

  UPDATE comercios
     SET configuracion = jsonb_set(configuracion, ARRAY[p_clave], COALESCE(p_valor, 'null'::jsonb), true),
         actualizado_en = now()
   WHERE id = p_comercio_id
  RETURNING configuracion INTO v_conf;

  RETURN v_conf -> p_clave;
END;
$$;

-- -----------------------------------------------------------------------------
-- mi_comercio: pertenencia y rol del usuario logueado en un comercio
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION mi_comercio(p_comercio_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'comercio_id', c.id,
    'nombre', c.razon_social,
    'rol', cu.rol,
    'modulos', c.modulos_activos
  )
  FROM comercio_usuarios cu
  JOIN comercios c ON c.id = cu.comercio_id
  WHERE cu.comercio_id = p_comercio_id
    AND cu.user_id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- Permisos
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION guardar_producto(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION eliminar_producto(uuid, bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION guardar_configuracion(uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION mi_comercio(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION guardar_producto(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION eliminar_producto(uuid, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION guardar_configuracion(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION mi_comercio(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- Realtime: pedidos entrantes y stock en vivo para /admin.
-- Supabase Realtime respeta RLS: cada usuario recibe solo su comercio.
-- -----------------------------------------------------------------------------

DO $$
DECLARE
  t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE 'No existe la publicación supabase_realtime (¿no es Supabase?). Realtime queda sin configurar.';
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['ventas', 'variantes', 'eventos_nucleo']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END
$$;
