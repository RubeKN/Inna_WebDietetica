# Tienda plantilla WooCommerce de inna

La "Golden Template" del roadmap, armada como código: WordPress + WooCommerce + tema hijo + funciones propias,
con el catálogo de Sinter cargado por script. Corre en la compu de cada uno con Docker, sin servidor ni Cloudflare.
Después se despliega igual en Coolify (que también usa Docker Compose).

## Requisitos (una sola vez)

1. **Docker Desktop** ([docker.com](https://www.docker.com/products/docker-desktop/)) u **OrbStack** en Mac. Abrirlo y dejarlo corriendo.
2. **Git** y el repo clonado.
3. Opcional, para la prueba automática: **Node.js 20+**.

## Levantar la tienda

```bash
cd woocommerce
./scripts/instalar.sh
```

La primera vez tarda unos minutos (baja WordPress, WooCommerce y el tema). Al terminar:

- Tienda: <http://localhost:8080>
- Panel: <http://localhost:8080/wp-admin> — usuario `admin`, contraseña `admin` (solo local)

El script se puede correr de nuevo cuando quieran: no duplica nada.

| Para… | Comando (desde `woocommerce/`) |
| --- | --- |
| Prender / apagar | `docker compose up -d` / `docker compose stop` |
| Empezar de cero (borra todo) | `docker compose down -v` y después `./scripts/instalar.sh` |
| Usar WP-CLI | `docker compose run --rm cli plugin list` |
| Ver errores de PHP | `docker compose logs -f wordpress` |
| Regenerar el catálogo si cambia `js/data.js` | `node scripts/exportar_catalogo.mjs` (desde `woocommerce/`) |
| Prueba de punta a punta | `cd pruebas && npm install && npx playwright install chromium && node tienda.mjs` |

## Qué hay en cada carpeta

| Carpeta / archivo | Qué es |
| --- | --- |
| `docker-compose.yml` | WordPress 7 + MariaDB + WP-CLI |
| `scripts/instalar.sh` | Instala todo: WordPress en español, Kadence, WooCommerce, configuración y catálogo |
| `scripts/configurar_woocommerce.php` | Moneda ARS, inventario, pagos (WhatsApp y transferencia), envíos, atributos |
| `scripts/cargar_catalogo.php` | Carga un catálogo JSON: categorías, productos, presentaciones, fotos |
| `scripts/exportar_catalogo.mjs` | Convierte `js/data.js` de la web Sinter a `datos/sinter.json` |
| `datos/sinter.json` | Catálogo de ejemplo. **Mismo formato que va a devolver la IA en n8n** |
| `tema/inna-tema/` | Tema: la portada es el frontend de Sinter (`tienda.php` + `js/db-woo.js`); Kadence queda para Mi cuenta y páginas sueltas |
| `mu-plugins/inna-funciones.php` | Lógica propia, siempre activa: mensaje de WhatsApp, barra de envío gratis, descuento por transferencia |
| `mu-plugins/inna-panel.php` | Panel reducido a las secciones del panel de Sinter, con su estética; bloquea Apariencia, Ajustes, Plugins, etc. |
| `mu-plugins/inna-tienda-api.php` | Catálogo de WooCommerce para el frontend y `POST /wp-json/inna/v1/pedido` (crea el pedido real) |
| `pruebas/tienda.mjs` | Compra automática de punta a punta con capturas (con `ORIGINAL=...` compara con la web Sinter) |
| `php/inna.ini` | Memoria de PHP (WooCommerce necesita más de 128 MB) |

Los cambios en `tema/`, `mu-plugins/`, `css/` y `js/` se ven al instante recargando el navegador: no hace falta reinstalar.

## Cómo se arma la tienda (B4)

La tienda que ve el cliente es **la misma web Sinter** (`index.html`, `css/styles.css`, `js/app.js` de la raíz del repo).
Docker la monta en `wp-content/sinter/`, así hay una sola copia del código.
El backend es **solo WooCommerce**:

| Qué | Dónde vive |
| --- | --- |
| Productos, presentaciones, precios, ofertas, fotos, categorías | WooCommerce (se leen en cada visita con `inna_catalogo()`) |
| Stock | WooCommerce: se descuenta cuando entra el pedido |
| Envío y envío gratis | Zona de envío de WooCommerce |
| Pedidos | WooCommerce, estado **En espera** hasta que llega el WhatsApp |
| Mensaje de WhatsApp | Lo arma el servidor con el número de pedido real |
| Administración | `/wp-admin` con las mismas secciones que el panel de Sinter (Inicio, Productos, Aumento de precios, Ofertas, Pedidos, Clientes, Categorías, Etiquetas, Portada, Reseñas, Configuración). Para soporte: `INNA_PANEL_COMPLETO=1` en `.env` muestra el panel completo de WordPress |

Diferencias con la demo: no hay venta suelta por gramos (cada presentación tiene su precio en WooCommerce)
y las páginas `/tienda/`, `/producto/...`, `/carrito/` y `/finalizar-compra/` redirigen a la portada.

## Reglas

- **Nada de claves en el repo.** Para cambiar valores, copiar `.env.example` a `.env` (está en `.gitignore`).
- **Lógica en `mu-plugins/`, estética en `tema/`.** Así una tienda sigue funcionando aunque cambie el tema.
- **Plugins de terceros: menos de 8.** Hoy hay 1 (WooCommerce). El pedido por WhatsApp lo hacemos nosotros.
- La carpeta `woocommerce/` no se publica en Vercel (`.vercelignore`).

## Plan del backend (sin servidor)

| Etapa | Qué | Estado |
| --- | --- | --- |
| B0 | Entorno local con Docker y script de instalación | Hecho |
| B1 | Configuración base de WooCommerce (ARS, stock, pagos, envíos) | Hecho |
| B2 | Catálogo de Sinter cargado por script, con fotos y presentaciones | Hecho |
| B3 | Funciones propias: WhatsApp, envío gratis, descuento por transferencia | Hecho (v0.1) |
| B4 | Frontend de Sinter sobre WooCommerce: misma estética y funciones, pedidos reales en Woo | Hecho (v0.2) |
| B5 | Carga de catálogo por API REST (lo que va a hacer n8n), probada contra la tienda local | Pendiente |
| B6 | Más pruebas automáticas y despliegue de esta misma carpeta en Coolify | Pendiente (cuando esté el servidor) |
