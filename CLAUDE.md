# Reglas del proyecto

Este repo tiene dos partes:
- **Raíz** (`index.html`, `css/`, `js/`, `img/`): la web de Sinter. Es **nuestro frontend** y también la demo de Vercel.
- **`woocommerce/`**: la tienda real. **El backend es WooCommerce, tal cual viene.**

## Regla de oro: WooCommerce no se toca, se usa

Cualquier cambio tiene que seguir funcionando cuando se actualicen WordPress o WooCommerce.

1. **Nunca editar archivos de WordPress ni de WooCommerce** (`wp-admin/`, `wp-includes/`, `wp-content/plugins/woocommerce/`).
   Tampoco copiar plantillas de WooCommerce al tema (`tema/.../woocommerce/*.php`): quedan viejas con cada versión.
2. **Nuestro código va en dos lugares:**
   - `woocommerce/mu-plugins/`: lógica y panel. Se engancha **solo con hooks** (`add_action`, `add_filter`)
     y con las funciones y clases públicas de WooCommerce (`wc_get_product`, `wc_get_orders`, `wc_create_order`,
     `WC_Product::set_*`, `WC_Shipping_Zones`, etc.).
   - Raíz del repo + `woocommerce/frontend/`: lo que ve el cliente. Habla con el backend solo por la API (`/wp-json/inna/v1/...`).
3. **Datos siempre en WooCommerce:** productos, precios, stock, pedidos, clientes, envíos.
   - Leer y guardar con su API, **nunca con SQL directo** (`$wpdb`) ni tocando sus tablas, metas internas (`_price`, `_stock`...)
     u opciones internas a mano.
   - Configuración de WooCommerce: con su propio guardado (ej.: envíos con `inna_guardar_envio()`, que usa `process_admin_options()`).
   - Lo que WooCommerce no tiene (reseñas de la portada, color de categoría, datos extra de la tienda) va en
     **opciones o metas propias con prefijo `inna_`**, nunca en campos de WooCommerce.
4. **Lo que no queremos de WooCommerce se oculta, no se borra:** filtros y acciones (`remove_meta_box`, `woocommerce_product_data_tabs`,
   `woocommerce_admin_disabled`, redirección en `admin_init`...). El panel funciona como **lista de permitidos**: si WooCommerce
   agrega pantallas nuevas, quedan bloqueadas solas.
   `INNA_PANEL_COMPLETO=1` en `.env` muestra el panel entero (para nosotros, para soporte y actualizaciones).
5. **Lo que sí queremos de WooCommerce se reviste:** solo CSS y textos (filtro `gettext`). Si una actualización cambia una clase
   o un texto, lo peor que pasa es que se ve distinto; nunca se rompen datos.
6. **Funciones nuevas que WooCommerce no trae:** se hacen como código propio en `mu-plugins/` (o un plugin propio),
   con prefijo `inna_`, enganchado por hooks, guardando sus datos con prefijo `inna_`.
7. **WP-CLI tiene que seguir andando:** nada de bloqueos o redirecciones cuando `WP_CLI` está definido.
8. **Menos de 8 plugins de terceros.** Antes de escribir algo grande, ver si WooCommerce ya lo trae y solo hay que mostrarlo.

## Antes de dar algo por terminado

Con la tienda levantada (`cd woocommerce && docker compose up -d`):

```bash
cd woocommerce/pruebas && node tienda.mjs && node panel.mjs
```

- `tienda.mjs`: compra de punta a punta (pedido real en WooCommerce + WhatsApp).
- `panel.mjs`: abre todas las pantallas del panel y revisa que lo bloqueado siga bloqueado.

Cada sección nueva del panel se agrega a `PANTALLAS` en `pruebas/panel.mjs`.

## Otras reglas

- Nada de claves en el repo (`.env` no se sube). Commits y pushes solo a ramas `claude/...`.
- Textos para el usuario en español rioplatense.
