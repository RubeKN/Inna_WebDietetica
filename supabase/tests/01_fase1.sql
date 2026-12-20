-- =============================================================================
-- 01_fase1.sql: pruebas de aceptación de la Fase 1 (Núcleo + seed + RLS).
-- Correr con supabase/tests/run_local.sh (PostgreSQL local, NO Supabase).
-- Cada bloque falla con ASSERT/EXCEPTION si un criterio no se cumple.
-- =============================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

-- Usuarios de prueba y un segundo comercio (para probar aislamiento por RLS)
RESET ROLE;
INSERT INTO auth.users (id, email) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@piloto.test'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'cajero@piloto.test'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'dueno@otro.test');

SELECT vincular_usuario_comercio('dueno@piloto.test', '11111111-1111-4111-8111-111111111111', 'dueno');
SELECT vincular_usuario_comercio('cajero@piloto.test', '11111111-1111-4111-8111-111111111111', 'cajero');

INSERT INTO comercios (id, razon_social) VALUES ('22222222-2222-4222-8222-222222222222', 'Tienda de ropa de prueba');
SELECT vincular_usuario_comercio('dueno@otro.test', '22222222-2222-4222-8222-222222222222', 'dueno');
DO $$
DECLARE v_p uuid; v_v uuid;
BEGIN
  -- Comercio de otro rubro: talles con stock propio (sin stock_de)
  INSERT INTO productos (comercio_id, nombre, categoria) VALUES ('22222222-2222-4222-8222-222222222222', 'Remera lisa', 'remeras') RETURNING id INTO v_p;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, orden) VALUES ('22222222-2222-4222-8222-222222222222', v_p, 'Talle M', 15000, 0) RETURNING id INTO v_v;
  PERFORM nucleo_aplicar_movimiento('22222222-2222-4222-8222-222222222222', v_v, 'entrada', 5, 'reposicion', NULL, 'test');
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, orden) VALUES ('22222222-2222-4222-8222-222222222222', v_p, 'Talle L', 15000, 1) RETURNING id INTO v_v;
  PERFORM nucleo_aplicar_movimiento('22222222-2222-4222-8222-222222222222', v_v, 'entrada', 2, 'reposicion', NULL, 'test');
END $$;

-- Helper de pruebas: variante por número de producto y nombre
CREATE OR REPLACE FUNCTION test_var(p_numero bigint, p_nombre text) RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$
  SELECT v.id FROM variantes v JOIN productos p ON p.id = v.producto_id
  WHERE p.comercio_id = '11111111-1111-4111-8111-111111111111' AND p.numero = p_numero AND v.nombre = p_nombre;
$$;
CREATE OR REPLACE FUNCTION test_stock(p_numero bigint) RETURNS numeric LANGUAGE sql SECURITY DEFINER AS $$
  SELECT v.stock_actual FROM variantes v JOIN productos p ON p.id = v.producto_id
  WHERE p.comercio_id = '11111111-1111-4111-8111-111111111111' AND p.numero = p_numero AND v.stock_de IS NULL AND v.orden = 0;
$$;
GRANT EXECUTE ON FUNCTION test_var(bigint, text), test_stock(bigint) TO authenticated, anon;

\echo '1. Tablas del Núcleo'
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM information_schema.tables
  WHERE table_schema = 'public' AND table_name IN ('comercios','proveedores','productos','variantes','movimientos_stock','clientes','ventas','detalle_venta','idempotency_keys','comercio_usuarios','eventos_nucleo');
  ASSERT n = 11, 'faltan tablas del Núcleo: ' || n;
END $$;

\echo '2. Seed: comercio piloto, productos con al menos una variante, stock por ledger'
DO $$
DECLARE n int; sin_var int; mov int;
BEGIN
  SELECT count(*) INTO n FROM productos WHERE comercio_id = '11111111-1111-4111-8111-111111111111';
  ASSERT n = 40, 'esperaba 40 productos, hay ' || n;
  SELECT count(*) INTO sin_var FROM productos p WHERE NOT EXISTS (SELECT 1 FROM variantes v WHERE v.producto_id = p.id);
  ASSERT sin_var = 0, 'hay productos sin variante';
  ASSERT test_stock(3) = 60 * 250, 'Mix Energético: stock esperado 15000 g, hay ' || test_stock(3);
  ASSERT test_stock(23) = 40, 'Magnesio: stock esperado 40 u.';
  SELECT count(*) INTO mov FROM movimientos_stock WHERE comercio_id = '11111111-1111-4111-8111-111111111111' AND tipo = 'entrada';
  ASSERT mov = 39, 'cada producto con stock debe tener su entrada inicial (39 con stock > 0), hay ' || mov;
  ASSERT (SELECT count(*) FROM variantes WHERE es_suelto AND comercio_id = '11111111-1111-4111-8111-111111111111') > 20, 'faltan variantes sueltas';
  ASSERT (SELECT bool_and(stock_actual = 0) FROM variantes WHERE stock_de IS NOT NULL), 'una variante con stock compartido tiene saldo propio';
END $$;

\echo '3. Seguridad: anon no ve tablas ni ejecuta funciones internas'
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM productos LIMIT 1;
    RAISE EXCEPTION 'anon pudo leer productos';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM nucleo_aplicar_movimiento('11111111-1111-4111-8111-111111111111', test_var(3, '250 g'), 'entrada', 999, 'x', NULL, 'ataque');
    RAISE EXCEPTION 'anon pudo ejecutar nucleo_aplicar_movimiento';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM registrar_venta('11111111-1111-4111-8111-111111111111', 'whatsapp', '[]'::jsonb);
    RAISE EXCEPTION 'anon pudo ejecutar registrar_venta';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

\echo '4. Catálogo público: anon lo lee sin costos'
DO $$
DECLARE c jsonb;
BEGIN
  c := catalogo_publico('11111111-1111-4111-8111-111111111111');
  ASSERT jsonb_array_length(c -> 'productos') = 40, 'catálogo público incompleto';
  ASSERT position('precio_costo' in c::text) = 0, 'el catálogo público expone precio_costo';
  ASSERT position('historial_precios' in c::text) = 0, 'el catálogo público expone configuración privada';
  ASSERT (c -> 'tienda' ->> 'name') = 'Sinter Natural', 'falta la configuración de la tienda';
END $$;
RESET ROLE;

\echo '5. RLS por comercio_id'
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM productos;
  ASSERT n = 1, 'el dueño del otro comercio ve productos ajenos: ' || n;
  SELECT count(*) INTO n FROM comercios;
  ASSERT n = 1, 'el dueño del otro comercio ve comercios ajenos';
  BEGIN
    PERFORM ajustar_stock(test_var(3, '250 g'), 'entrada', 10);
    RAISE EXCEPTION 'ajustó stock de otro comercio';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%no_autorizado%' THEN RAISE; END IF;
  END;
END $$;

SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM productos;
  ASSERT n = 40, 'el dueño piloto debería ver sus 40 productos, ve ' || n;
  BEGIN
    UPDATE variantes SET stock_actual = 999999 WHERE id = test_var(3, '250 g');
    RAISE EXCEPTION 'se pudo actualizar stock_actual directo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO movimientos_stock (comercio_id, variante_id, tipo, cantidad, stock_resultante, origen)
    VALUES ('11111111-1111-4111-8111-111111111111', test_var(3, '250 g'), 'entrada', 1, 1, 'x');
    RAISE EXCEPTION 'se pudo escribir el ledger directo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO ventas (comercio_id, canal) VALUES ('11111111-1111-4111-8111-111111111111', 'x');
    RAISE EXCEPTION 'se pudo insertar una venta directo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

\echo '6. Cajero: opera ventas, no edita catálogo'
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', false);
DO $$
DECLARE n int;
BEGIN
  UPDATE productos SET nombre = 'hackeado' WHERE numero = 1;
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'el cajero pudo editar un producto';
END $$;

\echo '7. registrar_venta sin stock falla entera y no deja nada a medias'
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
DECLARE ventas_antes int; mov_antes int; stock_antes numeric;
BEGIN
  SELECT count(*) INTO ventas_antes FROM ventas;
  SELECT count(*) INTO mov_antes FROM movimientos_stock;
  stock_antes := test_stock(3);
  BEGIN
    -- primera línea con stock, segunda sin stock (Spirulina, stock 0)
    PERFORM registrar_venta('11111111-1111-4111-8111-111111111111', 'mostrador',
      jsonb_build_array(
        jsonb_build_object('variante_id', test_var(3, '250 g'), 'cantidad', 1),
        jsonb_build_object('variante_id', test_var(24, '100 g'), 'cantidad', 1)
      ), NULL, 0, 0, NULL, false, true, NULL);
    RAISE EXCEPTION 'la venta sin stock no falló';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%stock_insuficiente%' THEN RAISE; END IF;
  END;
  ASSERT (SELECT count(*) FROM ventas) = ventas_antes, 'quedó una venta a medias';
  ASSERT (SELECT count(*) FROM movimientos_stock) = mov_antes, 'quedó un movimiento a medias';
  ASSERT test_stock(3) = stock_antes, 'cambió el stock de la línea que sí tenía';
END $$;

\echo '8. Idempotencia de registrar_venta'
DO $$
DECLARE r1 jsonb; r2 jsonb; n int; s0 numeric;
BEGIN
  s0 := test_stock(3);
  r1 := registrar_venta('11111111-1111-4111-8111-111111111111', 'mostrador',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(3, '500 g'), 'cantidad', 2)),
    NULL, 0, 0, NULL, false, true, 'test-idem-1');
  r2 := registrar_venta('11111111-1111-4111-8111-111111111111', 'mostrador',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(3, '500 g'), 'cantidad', 2)),
    NULL, 0, 0, NULL, false, true, 'test-idem-1');
  ASSERT r1 -> 'venta' ->> 'id' = r2 -> 'venta' ->> 'id', 'el reintento devolvió otra venta';
  SELECT count(*) INTO n FROM ventas WHERE id = (r1 -> 'venta' ->> 'id')::uuid;
  ASSERT n = 1, 'venta duplicada';
  -- 2 x 500 g salen del bolsón compartido (una sola vez)
  ASSERT test_stock(3) = s0 - 1000, 'stock compartido mal descontado: ' || test_stock(3);
  ASSERT (r1 -> 'venta' ->> 'total')::numeric = 21200, 'total inesperado: ' || (r1 -> 'venta' ->> 'total');
  ASSERT (r1 -> 'venta' ->> 'estado') = 'pagada', 'venta de mostrador no quedó pagada';
END $$;

\echo '9. Venta suelta por gramos descuenta del mismo bolsón'
DO $$
DECLARE r jsonb; s0 numeric;
BEGIN
  s0 := test_stock(3);
  r := registrar_venta('11111111-1111-4111-8111-111111111111', 'mostrador',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(3, 'Suelto'), 'cantidad', 350)),
    NULL, 0, 0, NULL, false, true, NULL);
  ASSERT test_stock(3) = s0 - 350, 'suelto mal descontado';
  ASSERT (r -> 'venta' ->> 'total')::numeric = 7420, 'precio suelto inesperado: ' || (r -> 'venta' ->> 'total');
  ASSERT (SELECT variante_id FROM movimientos_stock WHERE referencia_id = (r -> 'venta' ->> 'id')::uuid) = test_var(3, '250 g'),
    'el ledger debe apuntar a la variante titular del stock';
END $$;

\echo '10. Pedido con reserva: confirmar pago y cancelar'
DO $$
DECLARE r jsonb; v uuid; s0 numeric; tipos text;
BEGIN
  s0 := test_stock(1);
  r := registrar_venta('11111111-1111-4111-8111-111111111111', 'whatsapp',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(1, '1 kg'), 'cantidad', 1)),
    NULL, 0, 2500, 'test', true, false, 'test-reserva-1');
  v := (r -> 'venta' ->> 'id')::uuid;
  ASSERT test_stock(1) = s0 - 1000, 'la reserva no bajó el disponible';
  PERFORM confirmar_pago_venta(v, 'pago-1');
  PERFORM confirmar_pago_venta(v, 'pago-1');
  PERFORM confirmar_pago_venta(v);
  ASSERT test_stock(1) = s0 - 1000, 'confirmar el pago cambió el disponible';
  SELECT string_agg(tipo::text, ',' ORDER BY tipo::text) INTO tipos FROM movimientos_stock WHERE referencia_id = v;
  ASSERT tipos = 'liberacion,reserva,salida', 'movimientos inesperados: ' || tipos;
  PERFORM cancelar_venta(v);
  PERFORM cancelar_venta(v);
  ASSERT test_stock(1) = s0, 'cancelar no devolvió el stock';
  ASSERT (SELECT estado FROM ventas WHERE id = v) = 'cancelada';
  ASSERT (SELECT count(*) FROM eventos_nucleo WHERE payload ->> 'venta_id' = v::text) = 3, 'eventos esperados: creada, pagada, cancelada';
END $$;

\echo '11. ajustar_stock deja movimiento y actualiza stock'
DO $$
DECLARE r jsonb; s0 numeric; n0 int;
BEGIN
  s0 := test_stock(5);
  SELECT count(*) INTO n0 FROM movimientos_stock;
  r := ajustar_stock(test_var(5, '500 g'), 'entrada', 2500, 'Reposición', 'reposicion');
  ASSERT test_stock(5) = s0 + 2500, 'ajustar_stock no sumó';
  ASSERT (r ->> 'stock_actual')::numeric = s0 + 2500;
  r := ajustar_stock(test_var(5, '250 g'), 'ajuste', 1000, 'Conteo');
  ASSERT test_stock(5) = 1000, 'ajuste absoluto falló';
  ASSERT (SELECT count(*) FROM movimientos_stock) = n0 + 2, 'faltan movimientos';
  BEGIN
    PERFORM ajustar_stock(test_var(5, '250 g'), 'reserva', 10);
    RAISE EXCEPTION 'ajustar_stock aceptó reserva';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%tipo_ajuste_invalido%' THEN RAISE; END IF;
  END;
END $$;

\echo '12. Ledger inmutable'
RESET ROLE;
DO $$
BEGIN
  BEGIN
    UPDATE movimientos_stock SET cantidad = 1 WHERE true;
    RAISE EXCEPTION 'se pudo editar el ledger';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%movimientos_stock_inmutable%' THEN RAISE; END IF;
  END;
END $$;

\echo '13. Zero-Core-Migration: sin columnas de Mercado Pago, WhatsApp ni ARCA en el Núcleo'
DO $$
DECLARE c text;
BEGIN
  SELECT string_agg(table_name || '.' || column_name, ', ') INTO c
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name IN ('comercios','proveedores','productos','variantes','movimientos_stock','clientes','ventas','detalle_venta','idempotency_keys','comercio_usuarios','eventos_nucleo')
    AND column_name ~* '(mercado|mp_|preference|whatsapp|wa_|cae|arca|afip|factura|payment)';
  ASSERT c IS NULL, 'columnas prohibidas en el Núcleo: ' || c;
END $$;

\echo '14. Storage: solo el dueño sube fotos a la carpeta de su comercio'
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
INSERT INTO storage.objects (bucket_id, name) VALUES ('catalogo', '11111111-1111-4111-8111-111111111111/productos/foto.webp');
DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('catalogo', '22222222-2222-4222-8222-222222222222/productos/intruso.webp');
    RAISE EXCEPTION 'subió una foto a otro comercio';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('catalogo', 'sin-comercio.webp');
    RAISE EXCEPTION 'subió una foto fuera de una carpeta de comercio';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', false);
DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('catalogo', '11111111-1111-4111-8111-111111111111/productos/cajero.webp');
    RAISE EXCEPTION 'el cajero pudo subir una foto';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

\echo '15. Stock compartido: integridad'
DO $$
BEGIN
  BEGIN
    UPDATE variantes SET stock_de = test_var(1, '250 g') WHERE id = test_var(3, '500 g');
    RAISE EXCEPTION 'stock_de aceptó una variante de otro producto';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%stock_de_otro_producto%' THEN RAISE; END IF;
  END;
END $$;

\echo 'Fase 1: todas las pruebas pasaron'
