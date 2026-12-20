-- =============================================================================
-- 05_fase6.sql: módulo FacturacionARCA, parte sin certificados (Fase 6).
-- =============================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
\o /dev/null

\echo '5. Con el módulo apagado no se prepara ningún comprobante'
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
DECLARE r jsonb;
BEGIN
  r := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(8, '250 g'), 'cantidad', 1)), 'Efectivo', 0, 'arca-0');
  ASSERT NOT EXISTS (SELECT 1 FROM comprobantes_legales WHERE venta_id = (r -> 'venta' ->> 'id')::uuid), 'facturó con el módulo apagado';
END $$;
RESET ROLE;

UPDATE comercios SET modulos_activos = modulos_activos || '{"facturacion_arca": true}',
       configuracion = configuracion || '{"arca": {"punto_venta": 3}}'
 WHERE id = '11111111-1111-4111-8111-111111111111';

\echo '3. Monotributo: Factura C al escuchar venta.pagada (sin IVA discriminado)'
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
DECLARE r jsonb; c comprobantes_legales;
BEGIN
  r := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(8, '250 g'), 'cantidad', 2)), 'Efectivo', 0, 'arca-1');
  SELECT * INTO c FROM comprobantes_legales WHERE venta_id = (r -> 'venta' ->> 'id')::uuid;
  ASSERT c.id IS NOT NULL, 'no preparó el comprobante';
  ASSERT c.tipo_comprobante = 'C' AND c.iva = 0 AND c.total = (r -> 'venta' ->> 'total')::numeric AND c.punto_venta = 3, 'comprobante C: ' || to_jsonb(c);
  ASSERT c.estado = 'pendiente_cae';
  -- 2. 1:1: preparar de nuevo no duplica
  PERFORM 1 FROM comprobantes_legales WHERE venta_id = c.venta_id;
  ASSERT (SELECT count(*) FROM comprobantes_legales WHERE venta_id = c.venta_id) = 1;
END $$;
RESET ROLE;
DO $$
DECLARE c uuid;
BEGIN
  SELECT id INTO c FROM comprobantes_legales ORDER BY creado_en DESC LIMIT 1;
  ASSERT facturacion_preparar((SELECT venta_id FROM comprobantes_legales WHERE id = c)) = c, 'el reintento generó otro comprobante';
END $$;

\echo '3. Responsable inscripto: B a consumidor final con IVA por alícuota; A a un RI con CUIT'
UPDATE comercios SET condicion_iva = 'responsable_inscripto' WHERE id = '11111111-1111-4111-8111-111111111111';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
DECLARE r jsonb; c comprobantes_legales; cli uuid;
BEGIN
  r := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(8, '500 g'), 'cantidad', 1)), 'Efectivo', 0, 'arca-2');
  SELECT * INTO c FROM comprobantes_legales WHERE venta_id = (r -> 'venta' ->> 'id')::uuid;
  ASSERT c.tipo_comprobante = 'B', 'esperaba B: ' || c.tipo_comprobante;
  ASSERT c.neto_gravado + c.iva = c.total, 'neto + IVA <> total: ' || to_jsonb(c);
  ASSERT c.neto_gravado = round(c.total / 1.21, 2), 'neto al 21% mal calculado';
  ASSERT jsonb_array_length(c.iva_detalle) = 1 AND (c.iva_detalle -> 0 ->> 'alicuota')::numeric = 21;

  INSERT INTO clientes (comercio_id, nombre, dni_cuit, condicion_iva) VALUES ('11111111-1111-4111-8111-111111111111', 'Empresa SA', '30-71234567-1', 'responsable_inscripto') RETURNING id INTO cli;
  r := registrar_venta('11111111-1111-4111-8111-111111111111', 'mostrador',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(8, '250 g'), 'cantidad', 1)), cli, 0, 0, NULL, false, true, 'arca-3');
  SELECT * INTO c FROM comprobantes_legales WHERE venta_id = (r -> 'venta' ->> 'id')::uuid;
  ASSERT c.tipo_comprobante = 'A' AND c.receptor ->> 'documento' = '30712345671', 'esperaba A: ' || to_jsonb(c);
END $$;
RESET ROLE;

\echo 'Un error de facturación no bloquea el cobro'
ALTER TABLE comprobantes_legales ADD CONSTRAINT test_rompe CHECK (total < 0) NOT VALID;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', false);
DO $$
DECLARE r jsonb;
BEGIN
  r := mostrador_cobrar('11111111-1111-4111-8111-111111111111',
    jsonb_build_array(jsonb_build_object('variante_id', test_var(8, '250 g'), 'cantidad', 1)), 'Efectivo', 0, 'arca-4');
  ASSERT (r -> 'venta' ->> 'estado') = 'entregada', 'el cobro falló por la facturación';
END $$;
RESET ROLE;
ALTER TABLE comprobantes_legales DROP CONSTRAINT test_rompe;

\echo 'CAE: solo service_role, idempotente'
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM facturacion_registrar_cae(gen_random_uuid(), 1, '123', current_date);
    RAISE EXCEPTION 'un usuario del panel registró un CAE';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$
DECLARE c uuid; r jsonb;
BEGIN
  SELECT id INTO c FROM comprobantes_legales WHERE tipo_comprobante = 'C' LIMIT 1;
  r := facturacion_registrar_cae(c, 15, '74123456789012', current_date + 10, '11111111-1111-4111-8111-111111111111/comprobantes/c-15.pdf');
  ASSERT r ->> 'estado' = 'autorizado';
  r := facturacion_registrar_cae(c, 16, 'OTRO', current_date + 10);
  ASSERT r ->> 'cae' = '74123456789012', 'se pisó un CAE otorgado';
END $$;
RESET ROLE;

UPDATE comercios SET condicion_iva = 'monotributo', modulos_activos = modulos_activos || '{"facturacion_arca": false}'
 WHERE id = '11111111-1111-4111-8111-111111111111';

\echo '1. Zero-Core-Migration'
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('ventas', 'detalle_venta')) = 24;
END $$;

\echo 'Fase 6 (parte SQL): todas las pruebas pasaron'
