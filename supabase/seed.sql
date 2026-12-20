-- =============================================================================
-- seed.sql  (Fase 1)  GENERADO: no editar a mano.
-- Regenerar con:  node supabase/tools/generar_seed.mjs > supabase/seed.sql
--
-- Comercio piloto (dietética de ejemplo) con el catálogo de js/data.js mapeado
-- al Núcleo: productos + variantes, precio y stock en las variantes.
-- Correr DESPUÉS de las migraciones 0001 y 0002, con un usuario con permisos de
-- dueño de la base (SQL Editor de Supabase o psql con la conexión directa).
--
-- El stock inicial entra por el ledger (movimientos_stock, tipo entrada), igual
-- que cualquier reposición: nunca con UPDATE directo de stock_actual.
-- Si el comercio ya existe, el seed no hace nada (se puede correr dos veces).
-- =============================================================================

DO $seed$
DECLARE
  v_comercio uuid := '11111111-1111-4111-8111-111111111111';
  v_producto uuid;
  v_pool uuid;
  v_var uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM comercios WHERE id = v_comercio) THEN
    RAISE NOTICE 'seed: el comercio % ya existe, no se hace nada', v_comercio;
    RETURN;
  END IF;

  INSERT INTO comercios (id, razon_social, condicion_iva, modulos_activos, configuracion)
  VALUES (
    v_comercio,
    'Sinter Natural',
    'monotributo',
    '{"ventas_mostrador":false,"checkout_whatsapp":true,"pagos_online":false,"facturacion_arca":false}'::jsonb,
    '{"tienda":{"name":"Sinter Natural","shortName":"SINTER","tagline":"Dietética natural","logo":"","colorBrand":"#c9d58b","colorDark":"#213f2f","address":"Av. Ejemplo 1234","hours":"Lunes a sábado de 9 a 13 y de 16 a 20 hs","instagram":"https://www.instagram.com/","facebook":"https://www.facebook.com/","showCountdown":true,"heroOrder":[],"banners":[{"id":"b1","visible":true,"link":"cat:frutos-secos","title":"Frutos secos","highlight":"seleccionados y frescos","subtitle":"Fraccionados en el día, sin conservantes","tags":"Sin TACC, Veganos, Fuente de proteínas","image":"","imageMobile":""}],"autoCancelHours":24,"whatsapp":"5491100000000","city":"tu ciudad","freeShippingFrom":25000,"shippingCost":2500,"transferDiscount":0.05,"promoEndsAt":"2026-11-28T23:59:59-03:00","shippingZones":[{"name":"CABA","from":1000,"to":1499,"price":4500,"days":"24 a 48 hs"},{"name":"GBA","from":1600,"to":1999,"price":6200,"days":"2 a 3 días hábiles"},{"name":"Interior","from":2000,"to":9999,"price":8900,"days":"3 a 6 días hábiles"}]},"categorias":[{"id":"frutos-secos","name":"Frutos secos","color":"#c98b4b"},{"id":"semillas","name":"Semillas","color":"#d9b44a"},{"id":"mixes","name":"Mixes y granolas","color":"#b5884f"},{"id":"frutas-deshidratadas","name":"Frutas deshidratadas","color":"#d0763a"},{"id":"harinas","name":"Harinas y premezclas","color":"#c7a873"},{"id":"legumbres","name":"Legumbres","color":"#8f5f3a"},{"id":"suplementos","name":"Suplementos","color":"#5f8c6a"},{"id":"infusiones","name":"Infusiones y yerbas","color":"#6f9a52"},{"id":"almacen","name":"Almacén natural","color":"#d08a2e"},{"id":"sin-tacc","name":"Sin TACC","color":"#4f8f6b"}],"etiquetas":[["sin-tacc","Sin TACC"],["vegano","Vegano"],["organico","Orgánico"],["sin-azucar","Sin azúcar"],["keto","Keto"]],"resenas":[{"name":"Cliente de ejemplo","stars":5,"title":"Productos frescos y buena atención","source":"ejemplo","text":"Acá va el comentario real de un cliente. Por ejemplo, qué le gustó de los productos, de la atención o de la entrega."},{"name":"Cliente de ejemplo","stars":5,"title":"Siempre encuentro lo que busco","source":"ejemplo","text":"Acá va otra reseña real. Conviene copiarla tal cual la escribió la persona, con su nombre y la cantidad de estrellas."},{"name":"Cliente de ejemplo","stars":5,"title":"Pedido rápido por WhatsApp","source":"ejemplo","text":"Texto de ejemplo para ver cómo queda una reseña de largo medio dentro de la tarjeta."},{"name":"Cliente de ejemplo","stars":4,"title":"Muy buena variedad","source":"ejemplo","text":"Las reseñas pueden tener de 1 a 5 estrellas. Esta es de ejemplo y hay que reemplazarla por una real."},{"name":"Cliente de ejemplo","stars":5,"title":"Recomendado","source":"ejemplo","text":"Texto de ejemplo. Cuando tengas las reseñas reales, se cargan en js/data.js en la lista REVIEWS."}],"historial_precios":[],"clientes_notas":{},"reservar_stock_whatsapp":true}'::jsonb
  );

  -- 1. Almendras Non Pareil
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 1, 'Almendras Non Pareil', 'Almendras californianas enteras, crocantes y sin sal. Ideales para snack, leches vegetales o repostería.', 'frutos-secos', 'img/productos/almendras-non-pareil.webp', true, 'g', true, '{"ui":{"price":6200,"oldPrice":7100,"tags":["sin-tacc","vegano","keto"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"featured":true,"bulk":true,"perKg":true,"kgPrice":24800,"kgOld":28400}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 6200, 7100, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 12400, 14200, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 24800, 28400, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 24.8, 28.4, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 10000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 2. Nueces Mariposa Extra Light
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 2, 'Nueces Mariposa Extra Light', 'Mariposas de nuez de color claro, seleccionadas. Fuente de omega 3.', 'frutos-secos', 'img/productos/nueces-mariposa.webp', true, 'g', true, '{"ui":{"price":7400,"tags":["sin-tacc","vegano","keto"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"featured":true,"bulk":true,"perKg":true,"kgPrice":29600,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 7400, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 14800, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 29600, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 29.6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 6250, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 3. Mix Energético
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 3, 'Mix Energético', 'Maní, almendras, pasas de uva, nueces y banana chips. El clásico para llevar a todos lados.', 'mixes', 'img/productos/mix-energetico.webp', true, 'g', true, '{"ui":{"price":5300,"oldPrice":5900,"tags":["vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":21200,"kgOld":23600}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 5300, 5900, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 10600, 11800, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 21200, 23600, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 21.2, 23.6, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 15000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 4. Castañas de Cajú
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 4, 'Castañas de Cajú', 'Cajú W320 enteras, sin sal. Perfectas para quesos veganos o salteados.', 'frutos-secos', 'img/productos/castanas-caju.webp', true, 'g', true, '{"ui":{"price":8100,"tags":["sin-tacc","vegano","keto"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":32400,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 8100, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 16200, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 32400, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 32.4, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 4500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 5. Pasas de Uva Morochas
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 5, 'Pasas de Uva Morochas', 'Pasas de uva sin semilla, dulces y tiernas.', 'frutas-deshidratadas', 'img/productos/pasas-uva.webp', true, 'g', true, '{"ui":{"price":2900,"tags":["vegano","sin-tacc"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":11600,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 2900, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 5800, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 11600, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 11.6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 20000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 35. Dátiles Medjool
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 35, 'Dátiles Medjool', 'Dátiles grandes, carnosos y bien dulces. Endulzante natural para licuados y bocaditos.', 'frutas-deshidratadas', 'img/productos/datiles-medjool.webp', true, 'g', true, '{"ui":{"price":4790,"oldPrice":5400,"tags":["sin-tacc","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"featured":true,"bulk":true,"perKg":true,"kgPrice":19160,"kgOld":21600}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 4790, 5400, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 9580, 10800, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 19160, 21600, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 19.16, 21.6, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 7500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 36. Ciruelas Pasa Sin Carozo
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 36, 'Ciruelas Pasa Sin Carozo', 'Ciruelas tiernas descarozadas, ideales para snack o compotas.', 'frutas-deshidratadas', 'img/productos/ciruelas-pasa.webp', true, 'g', true, '{"ui":{"price":3200,"tags":["sin-tacc","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":12800,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 3200, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 6400, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 12800, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 12.8, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 10000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 37. Banana Chips
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 37, 'Banana Chips', 'Rodajas de banana crocantes, apenas endulzadas.', 'frutas-deshidratadas', 'img/productos/banana-chips.webp', true, 'g', true, '{"ui":{"price":2600,"oldPrice":2950,"tags":["vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":10400,"kgOld":11800}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 2600, 2950, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 5200, 5900, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 10400, 11800, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 10.4, 11.8, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 12500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 38. Arándanos Deshidratados
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 38, 'Arándanos Deshidratados', 'Arándanos rojos tiernos, perfectos para granolas y ensaladas.', 'frutas-deshidratadas', 'img/productos/arandanos-deshidratados.webp', true, 'g', true, '{"ui":{"isNew":true,"price":5900,"tags":["sin-tacc","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":23600,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 5900, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 11800, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 23600, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 23.6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 5500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 6. Semillas de Chía
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 6, 'Semillas de Chía', 'Chía negra seleccionada. Rica en fibra y omega 3. Ideal para puddings y panificados.', 'semillas', 'img/productos/semillas-chia.webp', true, 'g', true, '{"ui":{"price":2600,"oldPrice":3100,"tags":["sin-tacc","vegano","organico","keto"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"featured":true,"bulk":true,"perKg":true,"kgPrice":10400,"kgOld":12400}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 2600, 3100, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 5200, 6200, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 10400, 12400, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 10.4, 12.4, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 25000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 7. Semillas de Lino Dorado
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 7, 'Semillas de Lino Dorado', 'Lino dorado limpio. Molelo antes de consumir para aprovechar sus nutrientes.', 'semillas', 'img/productos/semillas-lino.webp', true, 'g', true, '{"ui":{"price":1900,"tags":["sin-tacc","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":7600,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 1900, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 3800, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 7600, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 7.6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 17500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 8. Mix de Semillas
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 8, 'Mix de Semillas', 'Girasol, zapallo, sésamo, lino y chía. Para ensaladas, yogures y panes.', 'semillas', 'img/productos/mix-semillas.webp', true, 'g', true, '{"ui":{"price":2800,"tags":["sin-tacc","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":11200,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 2800, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 5600, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 11200, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 11.2, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 13750, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 9. Semillas de Zapallo Peladas
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 9, 'Semillas de Zapallo Peladas', 'Pepitas verdes peladas, crocantes y nutritivas.', 'semillas', 'img/productos/semillas-zapallo.webp', true, 'g', true, '{"ui":{"isNew":true,"price":4900,"tags":["sin-tacc","vegano","keto"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":19600,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 4900, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 9800, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 19600, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 19.6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 7500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 10. Granola Crocante de Miel
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 10, 'Granola Crocante de Miel', 'Avena, miel, coco, almendras y pasas horneadas. Receta de la casa.', 'mixes', 'img/productos/granola-miel.webp', true, 'g', true, '{"ui":{"price":3900,"tags":[],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"featured":true,"bulk":true,"perKg":true,"kgPrice":15600,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 3900, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 7800, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 15600, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 15.6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 11250, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 11. Granola Sin Azúcar
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 11, 'Granola Sin Azúcar', 'Endulzada con dátiles. Sin azúcar agregada.', 'mixes', 'img/productos/granola-sin-azucar.webp', true, 'g', true, '{"ui":{"price":4500,"oldPrice":5000,"tags":["sin-azucar","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":18000,"kgOld":20000}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 4500, 5000, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 9000, 10000, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 18000, 20000, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 18, 20, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 8750, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 12. Avena Arrollada Instantánea
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 12, 'Avena Arrollada Instantánea', 'Copos finos de rápida cocción. Para porridge, licuados y galletas.', 'mixes', 'img/productos/avena-arrollada.webp', true, 'g', true, '{"ui":{"price":1500,"tags":["vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":6000,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 1500, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 3000, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 6000, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 30000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 13. Quinoa Blanca Lavada
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 13, 'Quinoa Blanca Lavada', 'Quinoa lista para cocinar, sin saponinas.', 'mixes', 'img/productos/quinoa.webp', true, 'g', true, '{"ui":{"price":3200,"tags":["sin-tacc","vegano","organico"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":12800,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 3200, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 6400, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 12800, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 12.8, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 10000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 14. Harina de Almendras
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 14, 'Harina de Almendras', 'Almendras blanqueadas finamente molidas. Base de la repostería keto.', 'harinas', 'img/productos/harina-almendras.webp', true, 'g', true, '{"ui":{"price":7900,"tags":["sin-tacc","keto","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"featured":true,"bulk":true,"perKg":true,"kgPrice":31600,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 7900, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 15800, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 31600, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 31.6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 5500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 15. Harina de Garbanzo
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 15, 'Harina de Garbanzo', 'Para fainá, rebozados y panqueques salados.', 'harinas', 'img/productos/harina-garbanzo.webp', true, 'g', true, '{"ui":{"price":1800,"tags":["sin-tacc","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":7200,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 1800, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 3600, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 7200, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 7.2, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 12500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 16. Premezcla Universal Sin TACC
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 16, 'Premezcla Universal Sin TACC', 'Premezcla apta celíacos para panes, tortas y pizzas.', 'harinas', 'img/productos/premezcla-sin-tacc.webp', true, 'g', true, '{"ui":{"price":2700,"tags":["sin-tacc"],"variants":[{"label":"1 kg","mult":1}],"bulk":true,"perKg":true,"kgPrice":2700,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 2700, NULL, 21, 1000, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 2.7, NULL, 21, 1, true, 1, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 30000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 17. Harina Integral Agroecológica
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 17, 'Harina Integral Agroecológica', 'Molienda a piedra de trigo agroecológico.', 'harinas', 'img/productos/harina-integral.webp', true, 'g', true, '{"ui":{"price":1400,"tags":["organico","vegano"],"variants":[{"label":"1 kg","mult":1},{"label":"5 kg","mult":5}],"bulk":true,"perKg":true,"kgPrice":1400,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 1400, NULL, 21, 1000, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '5 kg', 7000, NULL, 21, 5000, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 1.4, NULL, 21, 1, true, 2, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 60000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 18. Lentejas Turcas
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 18, 'Lentejas Turcas', 'Lentejas rojas peladas, cocción rápida. Ideales para dhal y hamburguesas.', 'legumbres', 'img/productos/lentejas-turcas.webp', true, 'g', true, '{"ui":{"price":2400,"tags":["sin-tacc","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":9600,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 2400, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 4800, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 9600, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 9.6, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 17500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 19. Garbanzos
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 19, 'Garbanzos', 'Garbanzos calibre 9. Para hummus, guisos y ensaladas.', 'legumbres', 'img/productos/garbanzos.webp', true, 'g', true, '{"ui":{"price":1700,"tags":["sin-tacc","vegano"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":6800,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 1700, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 3400, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 6800, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 6.8, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 22500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 20. Porotos Aduki
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 20, 'Porotos Aduki', 'Porotos japoneses de cocción rápida y sabor suave.', 'legumbres', 'img/productos/porotos-aduki.webp', true, 'g', true, '{"ui":{"isNew":true,"price":2600,"tags":["sin-tacc","vegano","organico"],"variants":[{"label":"250 g","mult":1},{"label":"500 g","mult":2},{"label":"1 kg","mult":4}],"bulk":true,"perKg":true,"kgPrice":10400,"kgOld":null,"oldPrice":null}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 2600, NULL, 21, 250, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 5200, NULL, 21, 500, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 10400, NULL, 21, 1000, false, 2, true, v_pool)
  RETURNING id INTO v_var;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Suelto', 10.4, NULL, 21, 1, true, 3, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 7000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 21. Proteína Vegetal de Arveja
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 21, 'Proteína Vegetal de Arveja', 'Aislado de arveja sabor vainilla. 22 g de proteína por porción.', 'suplementos', 'img/productos/proteina-arveja.webp', false, 'g', true, '{"ui":{"price":21500,"oldPrice":24900,"tags":["vegano","sin-tacc"],"variants":[{"label":"500 g","mult":1},{"label":"1 kg","mult":1.85}],"featured":true,"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 21500, 24900, 21, 500, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 39780, 46070, 21, 1000, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 6000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 22. Colágeno Hidrolizado
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 22, 'Colágeno Hidrolizado', 'Colágeno bovino hidrolizado con vitamina C. Sin sabor.', 'suplementos', 'img/productos/colageno-hidrolizado.webp', false, 'g', true, '{"ui":{"isNew":true,"price":16800,"tags":["sin-tacc","sin-azucar"],"variants":[{"label":"300 g","mult":1}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '300 g', 16800, NULL, 21, 300, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 4500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 23. Magnesio Citrato
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 23, 'Magnesio Citrato', 'Citrato de magnesio de alta absorción.', 'suplementos', 'img/productos/magnesio-citrato.webp', false, 'unidad', true, '{"ui":{"price":9900,"tags":["vegano","sin-tacc"],"variants":[{"label":"60 cápsulas","mult":1},{"label":"120 cápsulas","mult":1.8}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '60 cápsulas', 9900, NULL, 21, 1, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '120 cápsulas', 17820, NULL, 21, 2, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 40, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 24. Spirulina en Polvo
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 24, 'Spirulina en Polvo', 'Alga spirulina pura, rica en proteínas y hierro.', 'suplementos', 'img/productos/spirulina.webp', false, 'g', true, '{"ui":{"price":8700,"tags":["vegano","sin-tacc","organico"],"variants":[{"label":"100 g","mult":1},{"label":"250 g","mult":2.3}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '100 g', 8700, NULL, 21, 100, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '250 g', 20010, NULL, 21, 250, false, 1, true, v_pool)
  RETURNING id INTO v_var;

  -- 25. Yerba Mate Orgánica
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 25, 'Yerba Mate Orgánica', 'Yerba con palo, estacionamiento natural, cultivo orgánico certificado.', 'infusiones', 'img/productos/yerba-mate.webp', false, 'g', true, '{"ui":{"price":4200,"tags":["organico","sin-tacc","vegano"],"variants":[{"label":"500 g","mult":1},{"label":"1 kg","mult":1.9}],"featured":true,"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 4200, NULL, 21, 500, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 7980, NULL, 21, 1000, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 25000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 26. Té Verde Sencha
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 26, 'Té Verde Sencha', 'Hebras de té verde japonés estilo sencha.', 'infusiones', 'img/productos/te-verde-sencha.webp', false, 'g', true, '{"ui":{"isNew":true,"price":3600,"tags":["organico","vegano"],"variants":[{"label":"100 g","mult":1}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '100 g', 3600, NULL, 21, 100, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 3500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 27. Cúrcuma con Jengibre (blend)
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 27, 'Cúrcuma con Jengibre (blend)', 'Blend para golden milk: cúrcuma, jengibre, canela y pimienta.', 'infusiones', 'img/productos/curcuma-jengibre.webp', false, 'g', true, '{"ui":{"price":3100,"oldPrice":3500,"tags":["vegano","sin-tacc"],"variants":[{"label":"100 g","mult":1}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '100 g', 3100, 3500, 21, 100, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 2500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 28. Miel Pura de Monte
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 28, 'Miel Pura de Monte', 'Miel cruda de productores de Entre Ríos.', 'almacen', 'img/productos/miel-monte.webp', false, 'g', true, '{"ui":{"price":5200,"tags":["sin-tacc"],"variants":[{"label":"500 g","mult":1},{"label":"1 kg","mult":1.85}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 5200, NULL, 21, 500, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 9620, NULL, 21, 1000, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 15000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 29. Mantequilla de Maní
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 29, 'Mantequilla de Maní', '100% maní tostado. Sin azúcar, sin sal, sin aceites agregados.', 'almacen', 'img/productos/mantequilla-mani.webp', false, 'g', true, '{"ui":{"price":3800,"tags":["sin-tacc","vegano","sin-azucar"],"variants":[{"label":"380 g","mult":1}],"featured":true,"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '380 g', 3800, NULL, 21, 380, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 17100, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 30. Aceite de Coco Neutro
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 30, 'Aceite de Coco Neutro', 'Aceite de coco desodorizado, ideal para cocinar a altas temperaturas.', 'almacen', 'img/productos/aceite-coco.webp', false, 'unidad', true, '{"ui":{"isNew":true,"price":6900,"tags":["vegano","sin-tacc","keto"],"variants":[{"label":"360 ml","mult":1}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '360 ml', 6900, NULL, 21, 1, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 20, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 31. Stevia Líquida
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 31, 'Stevia Líquida', 'Endulzante natural sin calorías.', 'almacen', 'img/productos/stevia-liquida.webp', false, 'unidad', true, '{"ui":{"price":2300,"tags":["sin-azucar","keto","sin-tacc","vegano"],"variants":[{"label":"100 ml","mult":1}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '100 ml', 2300, NULL, 21, 1, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 60, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 32. Galletitas de Arroz Sin TACC
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 32, 'Galletitas de Arroz Sin TACC', 'Galletas de arroz integral infladas, con sal marina.', 'sin-tacc', 'img/productos/galletitas-arroz.webp', false, 'g', true, '{"ui":{"price":1600,"tags":["sin-tacc","vegano"],"variants":[{"label":"Paquete 150 g","mult":1}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Paquete 150 g', 1600, NULL, 21, 150, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 12000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 33. Fideos de Arroz Sin TACC
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 33, 'Fideos de Arroz Sin TACC', 'Fideos tipo tallarín de arroz, aptos celíacos.', 'sin-tacc', 'img/productos/fideos-arroz.webp', false, 'g', true, '{"ui":{"price":2100,"tags":["sin-tacc","vegano"],"variants":[{"label":"500 g","mult":1}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 2100, NULL, 21, 500, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 20000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 34. Budín de Limón Sin TACC
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 34, 'Budín de Limón Sin TACC', 'Budín húmedo de limón con glaseado, elaborado en planta libre de gluten.', 'sin-tacc', 'img/productos/budin-limon.webp', false, 'g', true, '{"ui":{"price":3400,"oldPrice":3900,"tags":["sin-tacc"],"variants":[{"label":"Unidad 300 g","mult":1}],"bulk":false}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, 'Unidad 300 g', 3400, 3900, 21, 300, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 4500, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 39. Granola Horneada Premium con Pasta de Maní
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 39, 'Granola Horneada Premium con Pasta de Maní', 'Granola premium horneada con avena, pasta de maní, maní, almendras, nueces y castañas de cajú. Libre de sellos. Ideal para el desayuno con yogur o leche.', 'mixes', 'img/productos/granola-pasta-mani.webp', false, 'g', true, '{"ui":{"isNew":true,"featured":true,"price":4800,"tags":[],"bulk":false,"variants":[{"label":"500 g","mult":1,"price":4800},{"label":"1 kg","mult":2,"price":8900}]}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 4800, NULL, 21, 500, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 8900, NULL, 21, 1000, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 15000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- 40. Granola Horneada Premium con Chocolate
  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)
  VALUES (v_comercio, 40, 'Granola Horneada Premium con Chocolate', 'Granola premium horneada con avena, maní, copos de maíz sabor chocolate, chips de maíz y cacao amargo. Libre de sellos. Ideal para el desayuno o la merienda.', 'mixes', 'img/productos/granola-chocolate.webp', false, 'g', true, '{"ui":{"isNew":true,"featured":true,"price":4900,"tags":[],"bulk":false,"variants":[{"label":"500 g","mult":1,"price":4900},{"label":"1 kg","mult":2,"price":9100}]}}'::jsonb)
  RETURNING id INTO v_producto;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '500 g', 4900, NULL, 21, 500, false, 0, true, NULL)
  RETURNING id INTO v_pool;
  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)
  VALUES (v_comercio, v_producto, '1 kg', 9100, NULL, 21, 1000, false, 1, true, v_pool)
  RETURNING id INTO v_var;
  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', 15000, 'reposicion', NULL, 'Stock inicial (seed)');

  -- El próximo producto creado desde el panel sigue la numeración.
  PERFORM setval('productos_numero_seq', GREATEST((SELECT max(numero) FROM productos), 1));

  RAISE NOTICE 'seed: comercio % creado con % productos', v_comercio, (SELECT count(*) FROM productos WHERE comercio_id = v_comercio);
END
$seed$;

-- Paso siguiente (manual, una sola vez): crear el usuario dueño en
-- Authentication > Users y vincularlo al comercio:
--   SELECT vincular_usuario_comercio('tu-email@ejemplo.com', '11111111-1111-4111-8111-111111111111', 'dueno');
