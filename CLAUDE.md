# Manual operativo: rama `dietetica-raices` (Dietética Raíces, Tandil)

Guía para trabajar en esta rama con Claude Code u otro agente. Leela entera antes de tocar código.
Después leé `STATUS.md` (estado actual y pendientes).

Idioma de trabajo: español rioplatense, claro y técnico.
No uses guiones largos. Usá dos puntos o guiones simples.

---

## 1. Qué es esta rama

La tienda online de **Dietética Raíces** (Alem 575, Tandil), publicada en `https://raices.inna.com.ar`.

Junta dos cosas:

1. **Archivos, backend y configuración de la rama `raices`**: servidor propio (Node + Fastify + PostgreSQL) en `backend/`,
   Docker, `Makefile`, sección del local con fotos, datos reales de la marca.
2. **La estética de Raíces** (crema manteca, salvia y verde raíz, títulos en Lilita One con borde "sellado",
   ilustraciones de olivo y semillas, encabezado oscuro) y las **novedades plus** de la portada.

Otras ramas de Raíces (no se trabajan, quedan de referencia):

| Rama | Qué es |
| --- | --- |
| `raices` | Versión anterior: mismo backend, estética vieja (Cinzel, verde fachada). |
| `raices-nahue` | Versión anterior de esta rama: estética nueva, sin backend. Respaldo. |

`ARQUITECTURA.md`, `SPEC.md` y `supabase/` vienen del molde general de INNA (plan con Supabase).
**En esta rama el backend real es `backend/`**, no Supabase. No mezcles los dos sin aprobación de Nahuel.

---

## 2. Cómo está armada

| Parte | Archivos | Qué hace |
| --- | --- | --- |
| Tienda | `index.html`, `js/app.js` | Catálogo, ficha, carrito, checkout por WhatsApp, páginas informativas |
| Panel | `admin.html`, `js/admin.js`, `js/calc.js` | Productos, precios, ofertas, pedidos, clientes, portada, banners, reseñas, configuración |
| Datos | `js/data.js` | Semilla: tienda, categorías, etiquetas, productos, reseñas |
| Capa de datos (demo) | `js/db.js` | `window.DB` sobre `localStorage` (clave `raices_demo_db`, `VERSION = 9`) |
| Capa de datos (real) | `js/db-api.js` + `js/config.js` | `window.DB` contra la API del servidor. Se activa si `config.js` define `SINTER_BACKEND` (el servidor lo hace solo) |
| Precios | `js/pricing.js` | Reglas compartidas por tienda, panel y servidor (venta suelta, precio por kg) |
| Estética | `css/styles.css` (base) + `css/raices.css` (marca) + `css/admin-raices.css` (panel) | La marca va siempre en `raices.css`, no en `styles.css` |
| Recursos | `fonts/`, `img/raices/`, `img/productos/` | Tipografías locales, logo, ilustraciones, fotos del local y de productos |
| Servidor | `backend/` | API, base de datos, sesiones, CSRF, stock, pedidos. Ver `backend/README.md` |
| Publicación | `Makefile`, `deploy/nginx.conf`, `backend/docker-compose.yml` | Ver sección 4 |

Regla de oro: la tienda y el panel **nunca** leen ni escriben datos por su cuenta. Todo pasa por `window.DB`,
y los dos adaptadores (demo y real) tienen los mismos métodos. Si agregás un dato nuevo, tiene que funcionar en los dos.

Ejemplo: las **novedades plus** se guardan en la configuración de la tienda (`store.heroPlus = { idProducto: "destacada" | "oferta" }`).
En demo viven en `localStorage`; en el servidor, en la tabla `settings` (regla en `backend/src/services/catalog.js`).

---

## 3. Correrlo en una compu

Solo la tienda (modo demo, sin base de datos):

```bash
python3 -m http.server 8000
```

- Tienda: http://localhost:8000
- Panel: http://localhost:8000/admin.html (`demo@dieteticaraices.com` / `demo1234`)

Con el servidor real (necesita PostgreSQL local, ver `backend/README.md`):

```bash
cd backend && npm install
npm run seed -- --demo
DEMO=1 npm start          # http://127.0.0.1:3000
npm test                  # pruebas del servidor (base sinter_test)
```

---

## 4. Publicarlo (la VM con Cloudflare Tunnel)

En la VM el repo está en `~/raices`, en esta rama. Cloudflare Tunnel publica `127.0.0.1:3002` como `raices.inna.com.ar`.
Hay dos formas de servir la tienda en ese puerto, y **solo una puede estar prendida**:

| Modo | Comando | Qué es |
| --- | --- | --- |
| Estático (hoy) | `make web` | nginx sirve la carpeta (`deploy/nginx.conf`). Modo demo: cada visitante guarda en su navegador. Ideal para mostrar. |
| Real | `make up` | Backend + PostgreSQL en Docker. Pedidos, stock y panel compartidos de verdad. |

Actualizar después de un `git push`:

- Modo estático: `make web-update` (hace `git pull`; nginx muestra los cambios al instante).
- Modo real: `make update` (hace `git pull` y reconstruye).

Pasar de un modo al otro: `make web-down && make up`, o `make down && make web`.
Antes de cambios grandes en modo real: `make backup`. Lista completa: `make help`.

`deploy/nginx.conf` esconde todo lo interno (`.git`, `.env`, `backend/`, documentos). No lo saques.

---

## 5. Reglas

1. **No** reescribir el frontend a un framework (HTML + CSS + JS vanilla, sin build).
2. **No** romper el modo demo: `index.html` y `admin.html` tienen que andar con `python3 -m http.server`.
3. **No** tocar stock fuera de las reglas del servidor (`backend/src/services/orders.js`) ni del adaptador demo.
4. **No** guardar datos de tarjetas. **No** commitear secretos: `backend/.env` está ignorado y nunca se sube.
5. Estética: cambios visuales en `css/raices.css` / `css/admin-raices.css`. Tipografías e imágenes, locales (sin CDNs).
6. Todo cambio que toque datos: probar en demo **y** correr `cd backend && npm test`.
7. Cambios de modelo de datos, de stack o de cómo se publica: dejarlos escritos en `STATUS.md` y pedir aprobación a Nahuel.

---

## 6. Antes de cerrar un cambio

1. `python3 -m http.server 8000` y recorrer: inicio (portada y novedades plus), catálogo, ficha, carrito, checkout (botón de WhatsApp), Nosotros.
2. Panel: ingreso demo, productos, pedidos, Portada (selector de novedades plus), Configuración. "Restablecer demo" sigue existiendo.
3. Si tocaste datos o el servidor: `cd backend && npm test` en verde.
4. Revisar en celular (ancho 390 px) además de compu.
5. Actualizar `STATUS.md` (qué se hizo, cómo se verificó, qué falta) y proponer commit y push.

Mensaje de commit: claro, en español, describiendo el porqué.

---

## 7. Contacto de producto

Dueño del producto y de las aprobaciones: **Nahuel**.
