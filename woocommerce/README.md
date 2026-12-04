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
| Ver pedidos al frontend (nginx) | `docker compose logs -f frontend` |
| Regenerar el catálogo si cambia `js/data.js` | `node scripts/exportar_catalogo.mjs` (desde `woocommerce/`) |
| Prueba de punta a punta | `cd pruebas && npm install && npx playwright install chromium && node tienda.mjs` |
| Prueba del panel | `cd pruebas && node panel.mjs` (abre todas las secciones y revisa los bloqueos) |

## Qué hay en cada carpeta

| Carpeta / archivo | Qué es |
| --- | --- |
| `docker-compose.yml` | Tres contenedores: `frontend` (nginx), `wordpress` (backend) y `db` (MariaDB), más WP-CLI |
| `frontend/` | Contenedor de la tienda: `nginx.conf` (sirve la web Sinter y le pasa el resto al backend) y `db-woo.js` (adaptador de datos) |
| `scripts/instalar.sh` | Instala todo: WordPress en español, Kadence, WooCommerce, configuración y catálogo |
| `scripts/configurar_woocommerce.php` | Moneda ARS, inventario, pagos (WhatsApp y transferencia), envíos, atributos |
| `scripts/cargar_catalogo.php` | Carga un catálogo JSON: categorías, productos, presentaciones, fotos |
| `scripts/exportar_catalogo.mjs` | Convierte `js/data.js` de la web Sinter a `datos/sinter.json` |
| `datos/sinter.json` | Catálogo de ejemplo. **Mismo formato que va a devolver la IA en n8n** |
| `tema/inna-tema/` | Tema hijo de Kadence para las páginas de WordPress (Mi cuenta, pedido recibido) |
| `mu-plugins/inna-funciones.php` | Lógica propia, siempre activa: mensaje de WhatsApp, barra de envío gratis, descuento por transferencia |
| `mu-plugins/inna-panel.php` | Panel reducido a las secciones del panel de Sinter, con su estética; bloquea Apariencia, Ajustes, Plugins, etc. |
| `mu-plugins/inna-tienda-api.php` | API para el frontend: `GET /wp-json/inna/v1/catalogo` y `POST /wp-json/inna/v1/pedido` (crea el pedido real) |
| `pruebas/panel.mjs` | Entra al panel, abre todas las secciones y revisa que lo bloqueado siga bloqueado |
| `pruebas/tienda.mjs` | Compra automática de punta a punta con capturas (con `ORIGINAL=...` compara con la web Sinter) |
| `php/inna.ini` | Memoria de PHP (WooCommerce necesita más de 128 MB) |

Los cambios en `tema/`, `mu-plugins/`, `css/` y `js/` se ven al instante recargando el navegador: no hace falta reinstalar.

## Cómo se arma la tienda (B4)

Son tres contenedores conectados por la red interna de Docker. Solo el frontend abre un puerto:

```
navegador ──► frontend (nginx, :8080) ──► wordpress (WooCommerce) ──► db (MariaDB)
              /, /css, /js, /img            /wp-admin, /wp-json,
              (la web Sinter)               /wp-content, /wp-login.php
```

- **frontend**: sirve **la misma web Sinter** (`index.html`, `css/`, `js/`, `img/` de la raíz del repo, una sola copia del código).
  En lugar de `js/data.js` + `js/db.js` (la demo) entrega `frontend/db-woo.js`, que pide el catálogo a
  `GET /wp-json/inna/v1/catalogo` y manda los pedidos a `POST /wp-json/inna/v1/pedido`. Todo lo demás se lo pasa al backend.
- **wordpress**: WordPress + WooCommerce. No tiene puerto propio: se entra por el frontend (`/wp-admin`).
- **db**: MariaDB. Solo la ve el backend.

Como todo pasa por la misma dirección, no hay problemas de CORS ni de cookies. El backend es **solo WooCommerce**:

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

## Actualizar WooCommerce o WordPress

Nuestro código no modifica WooCommerce (ver `CLAUDE.md` en la raíz), así que actualizar no pisa nada. Igual, siempre así:

1. **Primero en una compu, nunca directo en el servidor:**
   `docker compose run --rm cli plugin update woocommerce` (o `cli core update`).
2. Correr las pruebas: `cd pruebas && node tienda.mjs && node panel.mjs`.
3. Si pasan, anotar la versión en `WC_VERSION` (`.env.example` y el `.env` del servidor), y recién ahí actualizar el servidor
   (snapshot de la VM antes).
4. Si algo falla, se arregla en `mu-plugins/` (nunca en WooCommerce) o se vuelve a la versión anterior:
   `docker compose run --rm cli plugin install woocommerce --version=X.Y.Z --force`.

## Reglas

- **Nada de claves en el repo.** Para cambiar valores, copiar `.env.example` a `.env` (está en `.gitignore`).
- **WooCommerce no se toca, se usa:** solo hooks y su API pública. Las reglas completas están en `CLAUDE.md` (raíz).
- **Lógica en `mu-plugins/`, estética en `tema/` y `frontend/`.** Así una tienda sigue funcionando aunque cambie el tema.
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
