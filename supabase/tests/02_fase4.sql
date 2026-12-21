-- =============================================================================
-- 02_fase4.sql: pruebas del módulo CheckoutWhatsApp (Fase 4).
-- Corre después de 01_fase1.sql (usa sus usuarios de prueba).
-- =============================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

RESET ROLE;
CREATE OR REPLACE FUNCTION test_venta_de(p_codigo text) RETURNS ventas LANGUAGE sql SECURITY DEFINER AS $$
  SELECT v.* FROM ventas v JOIN pedidos_whatsapp p ON p.venta_id = v.id WHERE p.codigo = p_codigo;
$$;
CREATE OR REPLACE FUNCTION test_pedido(p_codigo text) RETURNS pedidos_whatsapp LANGUAGE sql SECURITY DEFINER AS $$
  SELECT * FROM pedidos_whatsapp WHERE codigo = p_codigo;
$$;
CREATE OR REPLACE FUNCTION test_cuantos(p_codigo text) RETURNS bigint LANGUAGE sql SECURITY DEFINER AS $$
  SELECT count(*) FROM pedidos_whatsapp WHERE codigo LIKE p_codigo || '%';
$$;
GRANT EXECUTE ON FUNCTION test_venta_de(text), test_pedido(text), test_cuantos(text) TO anon, authenticated;

-- Pedido tal cual lo arma js/app.js: 2 x 500 g de Garbanzos (19) + 300 g sueltos de Lentejas (18)
CREATE OR REPLACE FUNCTION test_pedido_json(p_codigo text, p_tel text DEFAULT '249 155-1234') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'id', p_codigo,
    'customer', jsonb_build_object('name', 'Juana Pérez', 'phone', p_tel, 'address', 'Mitre 123', 'ref', ''),
    'delivery', 'envio', 'pay', 'Transferencia', 'notes', 'tocar timbre',
    'items', jsonb_build_array(
      jsonb_build_object('id', 19, 'name', 'Garbanzos', 'variant', '500 g', 'qty', 2, 'unit', 3400),
      jsonb_build_object('id', 18, 'name', 'Lentejas Turcas', 'variant', '300 g', 'qty', 1, 'unit', 2880, 'grams', 300)
    ),
    'subtotal', 9680, 'discount', 999999, 'shipping', 2500, 'total', 1
  );
$$;
GRANT EXECUTE ON FUNCTION test_pedido_json(text, text) TO anon;
CREATE OR REPLACE FUNCTION ventas_de_prueba() RETURNS SETOF uuid LANGUAGE sql SECURITY DEFINER AS $$
  SELECT id FROM ventas WHERE canal = 'whatsapp' AND notas = 'tocar timbre' AND id IN (SELECT venta_id FROM pedidos_whatsapp WHERE codigo = 'SWA0001');
$$;
GRANT EXECUTE ON FUNCTION ventas_de_prueba() TO anon;

\echo '1-2. Checkout sin sesión: venta pendiente canal whatsapp con reserva de stock'
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$
DECLARE r jsonb; v ventas; s19 numeric; s18 numeric;
BEGIN
  s19 := test_stock(19); s18 := test_stock(18);
  r := whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', test_pedido_json('SWA0001'));
  ASSERT (r ->> 'codigo') = 'SWA0001' AND NOT (r ->> 'sin_stock')::boolean, 'respuesta inesperada: ' || r;
  v := test_venta_de('SWA0001');
  ASSERT v.canal = 'whatsapp' AND v.estado = 'pendiente', 'la venta no quedó pendiente/whatsapp';
  ASSERT v.stock_reservado AND NOT v.stock_descontado, 'la venta no reservó stock';
  ASSERT test_stock(19) = s19 - 1000, 'garbanzos: reserva de 2 x 500 g mal aplicada';
  ASSERT test_stock(18) = s18 - 300, 'lentejas: reserva de 300 g mal aplicada';
  -- Descuento por transferencia lo calcula el servidor (5% del subtotal), no el navegador
  ASSERT v.subtotal = 6800 + 2880, 'subtotal inesperado: ' || v.subtotal;
  ASSERT v.descuento = round(v.subtotal * 0.05), 'el descuento vino del navegador: ' || v.descuento;
  ASSERT v.recargo_envio = 2500;
  ASSERT (test_pedido('SWA0001')).estado_ui = 'sin_confirmar';
END $$;

\echo '5. Reintento del mismo checkout no duplica'
DO $$
DECLARE r jsonb; n int;
BEGIN
  r := whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', test_pedido_json('SWA0001'));
  ASSERT (r ->> 'repetido')::boolean, 'el reintento no se detectó';
  ASSERT test_cuantos('SWA0001') = 1, 'pedido duplicado';
  ASSERT (SELECT count(*) FROM ventas_de_prueba()) = 1, 'venta duplicada';
END $$;

\echo 'Seguridad: anon no lee pedidos, no cambia estados y no inventa productos'
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM pedidos_whatsapp;
    RAISE EXCEPTION 'anon leyó pedidos';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0001', '{"status":"cancelado"}');
    RAISE EXCEPTION 'anon cambió un pedido';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111',
      jsonb_set(test_pedido_json('SWA0099'), '{items,0,id}', '999'));
    RAISE EXCEPTION 'aceptó un producto inexistente';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%producto_no_disponible%' THEN RAISE; END IF;
  END;
  ASSERT test_cuantos('SWA0099') = 0, 'quedó un pedido a medias';
  BEGIN
    PERFORM whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111',
      jsonb_set(test_pedido_json('SWA0098'), '{customer,phone}', '"12"'));
    RAISE EXCEPTION 'aceptó un teléfono inválido';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%telefono_invalido%' THEN RAISE; END IF;
  END;
END $$;

\echo 'Anti abuso: más de 5 pedidos sin confirmar por teléfono en una hora'
DO $$
BEGIN
  FOR i IN 2..5 LOOP
    PERFORM whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', test_pedido_json('SWA000' || i));
  END LOOP;
  BEGIN
    PERFORM whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', test_pedido_json('SWA0006'));
    RAISE EXCEPTION 'no limitó pedidos repetidos';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%demasiados_pedidos%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

\echo '3. Confirmar cobro desde el panel: pagada y la reserva pasa a salida'
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', false);
DO $$
DECLARE v ventas; s19 numeric; tipos text;
BEGIN
  s19 := test_stock(19);
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0001', '{"status":"nuevo","stockApplied":true}');
  ASSERT (test_pedido('SWA0001')).estado_ui = 'nuevo';
  ASSERT (test_venta_de('SWA0001')).estado = 'pendiente', 'confirmar el pedido no debe cobrarlo';
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0001', '{"paid":{"method":"Transferencia","at":"2026-12-20T10:00:00Z"}}');
  v := test_venta_de('SWA0001');
  ASSERT v.estado = 'pagada' AND v.stock_descontado AND NOT v.stock_reservado, 'el cobro no confirmó la venta';
  ASSERT test_stock(19) = s19, 'confirmar el cobro cambió el disponible';
  SELECT string_agg(tipo::text, ',' ORDER BY tipo::text) INTO tipos FROM movimientos_stock WHERE referencia_id = v.id;
  ASSERT tipos = 'liberacion,liberacion,reserva,reserva,salida,salida', 'movimientos: ' || tipos;
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0001', '{"status":"preparando","packed":[0]}');
  ASSERT (test_venta_de('SWA0001')).estado = 'preparando';
  ASSERT (test_pedido('SWA0001')).datos -> 'packed' = '[0]'::jsonb, 'no guardó el armado';
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0001', '{"status":"listo"}');
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0001', '{"status":"entregado"}');
  ASSERT (test_venta_de('SWA0001')).estado = 'entregada';
END $$;

\echo '4. Cancelar: venta cancelada y vuelve el disponible'
DO $$
DECLARE s19 numeric; s18 numeric;
BEGIN
  s19 := test_stock(19); s18 := test_stock(18);
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0002', '{"status":"cancelado"}');
  ASSERT (test_venta_de('SWA0002')).estado = 'cancelada';
  ASSERT test_stock(19) = s19 + 1000 AND test_stock(18) = s18 + 300, 'cancelar no liberó la reserva';
  -- Cancelar un pedido cobrado devuelve el stock
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0003', '{"paid":{"method":"Efectivo","at":"2026-12-20T10:00:00Z"}}');
  s19 := test_stock(19);
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0003', '{"status":"cancelado"}');
  ASSERT test_stock(19) = s19 + 1000, 'cancelar un pedido cobrado no devolvió el stock';
END $$;

\echo 'Reabrir un pedido cancelado registra una venta nueva'
DO $$
DECLARE v1 uuid; v2 uuid;
BEGIN
  v1 := (test_pedido('SWA0002')).venta_id;
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SWA0002', '{"status":"nuevo"}');
  v2 := (test_pedido('SWA0002')).venta_id;
  ASSERT v2 IS NOT NULL AND v2 <> v1, 'no registró una venta nueva al reabrir';
  ASSERT (SELECT estado FROM ventas WHERE id = v1) = 'cancelada', 'la venta vieja tiene que quedar cancelada';
  ASSERT (test_pedido('SWA0002')).datos -> 'ventas_anteriores' ? v1::text;
END $$;
RESET ROLE;

\echo 'Sin stock: el pedido llega igual, sin venta; se registra al confirmar'
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$
DECLARE r jsonb;
BEGIN
  r := whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', jsonb_build_object(
    'id', 'SSINSTK', 'customer', jsonb_build_object('name', 'Ana', 'phone', '2494000000'),
    'delivery', 'retiro', 'pay', 'Efectivo',
    'items', jsonb_build_array(jsonb_build_object('id', 24, 'variant', '100 g', 'qty', 1)), 'shipping', 0));
  ASSERT (r ->> 'sin_stock')::boolean AND (r ->> 'venta_id') IS NULL, 'pedido sin stock: ' || r;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
BEGIN
  BEGIN
    PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SSINSTK', '{"status":"nuevo"}');
    RAISE EXCEPTION 'confirmó un pedido sin stock';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%stock_insuficiente%' THEN RAISE; END IF;
  END;
  ASSERT (test_pedido('SSINSTK')).estado_ui = 'sin_confirmar', 'el error dejó el pedido a medias';
  PERFORM ajustar_stock(test_var(24, '100 g'), 'entrada', 500, 'Reposición', 'reposicion');   -- en gramos
  PERFORM whatsapp_actualizar_pedido('11111111-1111-4111-8111-111111111111', 'SSINSTK', '{"status":"nuevo"}');
  ASSERT (test_venta_de('SSINSTK')).stock_reservado, 'al reponer y confirmar tiene que reservar';
END $$;
RESET ROLE;

\echo 'Módulo apagado: el checkout se rechaza y el resto sigue andando'
UPDATE comercios SET modulos_activos = modulos_activos || '{"checkout_whatsapp": false}' WHERE id = '11111111-1111-4111-8111-111111111111';
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$
BEGIN
  BEGIN
    PERFORM whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', test_pedido_json('SOFF001', '2490000001'));
    RAISE EXCEPTION 'aceptó un pedido con el módulo apagado';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%modulo_inactivo%' THEN RAISE; END IF;
  END;
  ASSERT jsonb_array_length(catalogo_publico('11111111-1111-4111-8111-111111111111') -> 'productos') = 40, 'el catálogo dejó de andar';
END $$;
RESET ROLE;
UPDATE comercios SET modulos_activos = modulos_activos || '{"checkout_whatsapp": true}' WHERE id = '11111111-1111-4111-8111-111111111111';

\echo 'Zero-Core-Migration: el módulo no agregó columnas al Núcleo'
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'ventas';
  ASSERT n = 14, 'ventas cambió de columnas (0001 define 14): ' || n;
END $$;

\echo 'Fase 4: todas las pruebas pasaron'
