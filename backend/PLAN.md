# Plan: backend propio "estilo WooCommerce"

Objetivo: que la tienda tenga una base de datos real y un panel seguro, con la misma
lógica y las mismas lecciones que WooCommerce (sus reglas de pedidos, stock, pagos,
roles y API), pero hecho a medida de nuestra tienda y **sin cambiar cómo se ve**.

## Qué tomamos de WooCommerce (y qué hacemos distinto)

| Tema | WooCommerce | Nosotros |
|---|---|---|
| Pedidos | Tablas propias (HPOS) + notas del pedido | `orders`, `order_items`, `order_history` |
| Totales | Los calcula el servidor | Igual, con las **mismas reglas** que la tienda (`js/pricing.js`) |
| Stock | `_order_stock_reduced` para no descontar dos veces; hubo bugs de carrera | Flag `stock_applied` + transacción con bloqueo (probado con dos clics simultáneos) |
| Pedidos impagos | "Hold stock" + Action Scheduler los cancela | Tarea cada minuto que cancela los sin confirmar vencidos |
| Variaciones | Productos hijos | `product_variants` (presentaciones) con precio por kg o propio |
| Opciones | `wp_options` | `settings` |
| Roles | Administrador / Shop manager | `admin` / `shop_manager` (permisos finos en etapa 3) |
| Seguridad | Nonces, capacidades; superficie enorme por plugins | Sesión + CSRF + validación estricta; sin plugins de terceros |
| Pagos | Pasarelas como plugins | Pago manual registrado; Mercado Pago en etapa 4 |
| API | REST con claves | REST propia (pública + panel); claves para integraciones en etapa 6 |

## Etapas

**Etapa 0 — Base (hecha)**
- Esquema PostgreSQL, migraciones y carga inicial con los mismos datos de la demo.
- Reglas de precios compartidas entre tienda y servidor (`js/pricing.js`).

**Etapa 1 — Tienda y panel sobre la base de datos (hecha)**
- API pública: catálogo y alta de pedidos con recálculo y validación de stock.
- Panel completo sobre la API: productos, presentaciones, venta suelta, stock, categorías,
  etiquetas, tienda, banners, reseñas, aumentos masivos, pedidos, pagos y clientes.
- Ingreso real (scrypt, sesiones, CSRF, bloqueo por intentos), cancelación automática en el servidor.
- 23 pruebas automáticas de reglas y seguridad + prueba de punta a punta en el navegador.

**Etapa 2 — Operación diaria**
- Notificación de pedido nuevo (email o push) y aviso en el panel.
- Zonas de envío por barrio/código postal (tabla `shipping_zones`).
- Importar/exportar productos desde Excel/CSV con vista previa y "deshacer".
- Cupones de descuento (como `wc_coupons`): % o monto, mínimo, vencimiento, usos.

**Etapa 3 — Usuarios y permisos**
- Alta de empleados desde el panel, roles con permisos (ej: el empleado ve pedidos pero no precios).
- Cambio de contraseña, cierre de otras sesiones, 2FA opcional para el dueño.
- Pantalla de "actividad" (lo que ya guarda `audit_log`).

**Etapa 4 — Pagos online**
- Mercado Pago (Checkout Pro): preferencia creada por el servidor, webhook firmado,
  pedido "pagado" automático, conciliación e idempotencia (no cobrar dos veces).
- Reembolsos registrados (WooCommerce: `wc_order_refunds`).

**Etapa 5 — Producción y respaldo**
- Despliegue en VPS con Caddy/Nginx + HTTPS, servicio systemd, logs.
- Backups automáticos diarios de la base y de las imágenes, con prueba de restauración.
- Monitoreo (caída del sitio, errores), actualizaciones de seguridad.

**Etapa 6 — Varias tiendas en el mismo servidor**
- Una base por dietética (Oui, Vital, Raíces...) y el mismo código; tema por tienda.
- Claves de API para integraciones (como las REST API keys de WooCommerce).

## Cómo comparar con WooCommerce

| | WooCommerce | Backend propio |
|---|---|---|
| Costo de arranque | Bajo (plugin gratis + hosting WordPress) | Desarrollo propio (ya avanzado) |
| Diseño | Tema de WordPress: hay que rehacer nuestra tienda | **Queda idéntica** a la que ya tenemos |
| Funciones de nicho (venta suelta, precio por kg, pedidos por WhatsApp) | Plugins pagos o a medida | Ya resueltas |
| Mantenimiento | Actualizar WordPress + plugins (fuente común de hackeos) | Nuestro código, pocas dependencias |
| Ecosistema (integraciones listas, facturación, logística) | Enorme | Hay que programar cada integración |
| Rendimiento en un VPS chico | Pesado (PHP + MySQL + plugins) | Liviano (entran varias tiendas en el KVM 1) |
