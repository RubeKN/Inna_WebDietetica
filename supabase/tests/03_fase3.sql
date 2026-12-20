-- =============================================================================
-- 03_fase3.sql: pruebas del módulo VentasMostrador (Fase 3).
-- Corre después de 01 y 02 (usa sus usuarios y helpers).
-- =============================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

\echo '1. Cobro de mostrador: venta + detalle + salida, pagada, con ticket y quién atendió'
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', false);
DO $$
DECLARE r jsonb; r2 jsonb; s0 numeric; v uuid;
BEGIN
  s0 := test_stock(7);
  r := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(7, '1 kg'), 'cantidad', 1),
                      jsonb_build_object('variante_id', test_var(7, 'Suelto'), 'cantidad', 150)),
    'Débito', 100, 'caja-1');
  v := (r -> 'venta' ->> 'id')::uuid;
  ASSERT (r -> 'venta' ->> 'canal') = 'mostrador' AND (r -> 'venta' ->> 'estado') = 'pagada', 'estado: ' || (r -> 'venta' ->> 'estado');
  ASSERT (r -> 'ticket' ->> 'cajero_nombre') IS NOT NULL, 'el ticket no guardó quién atendió';
  ASSERT jsonb_array_length(r -> 'detalle') = 2, 'faltan líneas';
  ASSERT test_stock(7) = s0 - 1150, 'el stock no bajó en el acto';
  ASSERT (SELECT count(*) FROM movimientos_stock WHERE referencia_id = v AND tipo = 'salida') = 2;
  ASSERT (r -> 'ticket' ->> 'medio_pago') = 'Débito';
  ASSERT (r -> 'venta' ->> 'descuento')::numeric = 100;
  -- Reintento del mismo cobro: mismo ticket, sin duplicar
  r2 := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(7, '1 kg'), 'cantidad', 1)), 'Débito', 0, 'caja-1');
  ASSERT (r2 -> 'ticket' ->> 'numero_ticket') = (r -> 'ticket' ->> 'numero_ticket'), 'el reintento generó otro ticket';
  ASSERT test_stock(7) = s0 - 1150, 'el reintento descontó dos veces';
  r2 := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(7, '250 g'), 'cantidad', 1)), 'Efectivo', 0, 'caja-2');
  ASSERT (r2 -> 'ticket' ->> 'numero_ticket')::int = (r -> 'ticket' ->> 'numero_ticket')::int + 1, 'tickets no correlativos';
END $$;

\echo '3. Sin stock la venta no se registra'
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM ventas WHERE canal = 'mostrador';
  BEGIN
    PERFORM mostrador_cobrar('11111111-1111-4111-8111-111111111111',
      jsonb_build_array(jsonb_build_object('variante_id', test_var(22, '300 g'), 'cantidad', 999)), 'Efectivo', 0, 'caja-3');
    RAISE EXCEPTION 'cobró sin stock';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%stock_insuficiente%' THEN RAISE; END IF;
  END;
  ASSERT (SELECT count(*) FROM ventas WHERE canal = 'mostrador') = n, 'quedó una venta sin stock';
END $$;

\echo '4. Stock mínimo: alerta y evento stock.bajo'
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', false);
DO $$
BEGIN
  BEGIN
    PERFORM fijar_stock_minimo(test_var(22, '300 g'), 10);
    RAISE EXCEPTION 'el cajero fijó un mínimo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%no_autorizado%' THEN RAISE; END IF;
  END;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
DECLARE e0 int;
BEGIN
  PERFORM fijar_stock_minimo(test_var(22, '300 g'), 14 * 300);   -- en gramos: 14 unidades de 300 g
  SELECT count(*) INTO e0 FROM eventos_nucleo WHERE tipo = 'stock.bajo';
  PERFORM mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(22, '300 g'), 'cantidad', 1)), 'Efectivo', 0, 'caja-4');
  ASSERT test_stock(22) = 14 * 300, 'colágeno: esperaba 4200 g, hay ' || test_stock(22);
  ASSERT (SELECT count(*) FROM eventos_nucleo WHERE tipo = 'stock.bajo') = e0 + 1, 'no se emitió stock.bajo';
  ASSERT (SELECT count(*) FROM variantes WHERE comercio_id = '11111111-1111-4111-8111-111111111111' AND stock_de IS NULL AND stock_actual <= stock_minimo AND stock_minimo > 0) >= 1;
END $$;

\echo '5. Módulo apagado: la caja se rechaza y el checkout WhatsApp sigue'
RESET ROLE;
UPDATE comercios SET modulos_activos = modulos_activos || '{"ventas_mostrador": false}' WHERE id = '11111111-1111-4111-8111-111111111111';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
BEGIN
  BEGIN
    PERFORM mostrador_cobrar('11111111-1111-4111-8111-111111111111',
      jsonb_build_array(jsonb_build_object('variante_id', test_var(7, '250 g'), 'cantidad', 1)), 'Efectivo', 0, 'caja-5');
    RAISE EXCEPTION 'cobró con el módulo apagado';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%modulo_inactivo%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$
BEGIN
  PERFORM whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', test_pedido_json('SCAJAOFF', '2497777777'));
END $$;
DO $$
BEGIN
  BEGIN
    PERFORM mostrador_cobrar('11111111-1111-4111-8111-111111111111', '[]', 'Efectivo');
    RAISE EXCEPTION 'anon pudo cobrar';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
UPDATE comercios SET modulos_activos = modulos_activos || '{"ventas_mostrador": true}' WHERE id = '11111111-1111-4111-8111-111111111111';

\echo 'Anular: solo el dueño, devuelve el stock; cierre de caja con efectivo contado'
RESET ROLE;
-- La caja abierta arranca limpia para esta prueba
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated","email":"cajero@piloto.test","user_metadata":{"name":"Lucía"}}', false);
DO $$
DECLARE r1 jsonb; r2 jsonb; s0 numeric; res jsonb; c jsonb;
BEGIN
  PERFORM mostrador_cerrar_caja('11111111-1111-4111-8111-111111111111', 0, 'arranque de la prueba');
  s0 := test_stock(9);
  r1 := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(9, '250 g'), 'cantidad', 2)), 'Efectivo', 0, 'anular-1');
  r2 := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(9, '250 g'), 'cantidad', 1)), 'Débito', 0, 'anular-2');
  ASSERT (r1 -> 'ticket' ->> 'cajero_nombre') = 'Lucía', 'cajero: ' || (r1 -> 'ticket' ->> 'cajero_nombre');
  BEGIN
    PERFORM mostrador_anular('11111111-1111-4111-8111-111111111111', (r1 -> 'venta' ->> 'id')::uuid, 'error');
    RAISE EXCEPTION 'el cajero pudo anular';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%no_autorizado%' THEN RAISE; END IF;
  END;
  -- el dueño anula la primera
  PERFORM set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","email":"dueno@piloto.test"}', false);
  PERFORM mostrador_anular('11111111-1111-4111-8111-111111111111', (r1 -> 'venta' ->> 'id')::uuid, 'se equivocó de producto');
  ASSERT test_stock(9) = s0 - 250, 'anular no devolvió el stock: ' || test_stock(9);
  ASSERT (SELECT estado FROM ventas WHERE id = (r1 -> 'venta' ->> 'id')::uuid) = 'cancelada';
  res := mostrador_resumen('11111111-1111-4111-8111-111111111111');
  ASSERT (res ->> 'cantidad')::int = 1 AND (res ->> 'anuladas')::int = 1, 'resumen: ' || res;
  ASSERT (res ->> 'efectivo_esperado')::numeric = 0, 'la anulada no cuenta como efectivo';
  ASSERT (res -> 'por_medio' ->> 'Débito')::numeric = (r2 -> 'venta' ->> 'total')::numeric;
  ASSERT (res -> 'por_cajero' -> 'Lucía' ->> 'ventas')::int = 1, 'por cajero: ' || res;
  c := mostrador_cerrar_caja('11111111-1111-4111-8111-111111111111', 500, 'sobraron 500');
  ASSERT (c ->> 'diferencia')::numeric = 500 AND (c ->> 'cantidad')::int = 1, 'cierre: ' || c;
  ASSERT (mostrador_resumen('11111111-1111-4111-8111-111111111111') ->> 'cantidad')::int = 0, 'la caja no quedó vacía';
  BEGIN
    PERFORM mostrador_anular('11111111-1111-4111-8111-111111111111', (r2 -> 'venta' ->> 'id')::uuid, 'tarde');
    RAISE EXCEPTION 'anuló una venta de una caja cerrada';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%venta_en_caja_cerrada%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

\echo 'Zero-Core-Migration: el módulo no agregó columnas al Núcleo'
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ventas') = 14;
  ASSERT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'detalle_venta') = 10;
END $$;

\echo 'Fase 3: todas las pruebas pasaron'
