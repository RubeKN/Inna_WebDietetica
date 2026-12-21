-- =============================================================================
-- 04_fase5.sql: módulo PagosOnline, parte sin credenciales (Fase 5).
-- Simula lo que hace el webhook DESPUÉS de consultar el pago a Mercado Pago.
-- =============================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

RESET ROLE;
UPDATE comercios SET modulos_activos = modulos_activos || '{"pagos_online": true}' WHERE id = '11111111-1111-4111-8111-111111111111';

-- Pedido pendiente con reserva, hecho desde la tienda
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
SELECT whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', test_pedido_json('SMP0001', '2498888888'));
RESET ROLE;

\echo '2 y 3. Pago aprobado: confirma una sola vez, sin datos de tarjeta'
SET ROLE service_role;
DO $$
DECLARE v ventas; pago jsonb; r jsonb; s19 numeric; n_ev int;
BEGIN
  v := test_venta_de('SMP0001');
  s19 := test_stock(19);
  pago := jsonb_build_object(
    'id', 9001, 'status', 'approved', 'status_detail', 'accredited',
    'transaction_amount', v.total, 'currency_id', 'ARS', 'external_reference', v.id::text,
    'payment_method_id', 'visa', 'payment_type_id', 'credit_card',
    'card', jsonb_build_object('first_six_digits', '450995', 'last_four_digits', '3704', 'expiration_month', 11, 'cardholder', jsonb_build_object('name', 'APRO')),
    'payer', jsonb_build_object('email', 'x@y.com')
  );
  r := pagos_procesar_pago('mercado_pago', pago);
  ASSERT r ->> 'accion' = 'venta_pagada', 'acción: ' || r;
  ASSERT (test_venta_de('SMP0001')).estado = 'pagada';
  SELECT count(*) INTO n_ev FROM eventos_nucleo WHERE tipo = 'venta.pagada' AND payload ->> 'venta_id' = v.id::text;
  -- Webhook repetido (Mercado Pago reintenta): no confirma dos veces ni mueve stock
  r := pagos_procesar_pago('mercado_pago', pago);
  r := pagos_procesar_pago('mercado_pago', pago);
  ASSERT (SELECT count(*) FROM pagos_online WHERE external_payment_id = '9001') = 1, 'pago duplicado';
  ASSERT (SELECT count(*) FROM eventos_nucleo WHERE tipo = 'venta.pagada' AND payload ->> 'venta_id' = v.id::text) = n_ev, 'confirmó dos veces';
  ASSERT test_stock(19) = s19, 'el pago movió el disponible';
  -- Cero datos de tarjeta guardados
  ASSERT (SELECT NOT (payload_webhook ? 'card' OR payload_webhook ? 'payer')
            AND payload_webhook::text !~ '(450995|3704|cardholder|expiration|APRO|x@y\.com)'
          FROM pagos_online WHERE external_payment_id = '9001'),
    'se guardaron datos de tarjeta o del pagador';
END $$;

\echo 'Monto menor al total: no confirma; pago cancelado: libera la reserva'
RESET ROLE;
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
SELECT whatsapp_crear_pedido('11111111-1111-4111-8111-111111111111', test_pedido_json('SMP0002', '2498888889'));
RESET ROLE;
SET ROLE service_role;
DO $$
DECLARE v ventas; r jsonb;
BEGIN
  v := test_venta_de('SMP0002');
  r := pagos_procesar_pago('mercado_pago', jsonb_build_object('id', 9002, 'status', 'approved', 'transaction_amount', v.total - 1, 'external_reference', v.id::text));
  ASSERT r ->> 'accion' = 'monto_insuficiente', 'acción: ' || r;
  ASSERT (test_venta_de('SMP0002')).estado = 'pendiente';
  r := pagos_procesar_pago('mercado_pago', jsonb_build_object('id', 9003, 'status', 'cancelled', 'transaction_amount', v.total, 'external_reference', v.id::text));
  ASSERT r ->> 'accion' = 'venta_cancelada', 'acción: ' || r;
  ASSERT (test_venta_de('SMP0002')).estado = 'cancelada';
END $$;
RESET ROLE;

\echo 'Seguridad: anon y usuarios del panel no pueden procesar pagos'
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
BEGIN
  BEGIN
    PERFORM pagos_procesar_pago('mercado_pago', '{"id":1,"status":"approved"}');
    RAISE EXCEPTION 'un usuario del panel pudo procesar un pago';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SET ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM pagos_procesar_pago('mercado_pago', '{"id":1,"status":"approved"}');
    RAISE EXCEPTION 'anon pudo procesar un pago';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

\echo '6. Módulo apagado: rechaza pagos y el resto sigue'
UPDATE comercios SET modulos_activos = modulos_activos || '{"pagos_online": false}' WHERE id = '11111111-1111-4111-8111-111111111111';
SET ROLE service_role;
DO $$
BEGIN
  BEGIN
    PERFORM pagos_procesar_pago('mercado_pago', jsonb_build_object('id', 9010, 'status', 'approved', 'transaction_amount', 1, 'external_reference', (test_venta_de('SMP0001')).id::text));
    RAISE EXCEPTION 'procesó un pago con el módulo apagado';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%modulo_inactivo%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

\echo '1. Zero-Core-Migration'
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ventas') = 14;
END $$;

\echo 'Fase 5 (parte SQL): todas las pruebas pasaron'
