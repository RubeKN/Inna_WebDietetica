# STATUS: Dietética Raíces (rama `dietetica-raices`)

Última actualización: 2026-12-21
Repo: `RubeKN/Inna_WebDietetica` · rama `dietetica-raices`
Publicada en: `https://raices.inna.com.ar` (VM con Cloudflare Tunnel, `~/raices`, puerto `127.0.0.1:3002`)

Primera lectura de cada sesión, junto con `CLAUDE.md`.

---

## Estado actual

| Parte | Estado |
| --- | --- |
| Tienda (estética nueva) | **Lista.** Inicio con portada y novedades plus, catálogo, ficha, carrito, checkout por WhatsApp, Nosotros, sección del local. |
| Panel | **Listo.** Paleta de Raíces, selector de novedades plus en Portada, preset de color "Raíces". |
| Modo demo (`localStorage`) | **Funciona.** Usuario `demo@dieteticaraices.com` / `demo1234`. Ejemplos: Colágeno destacada, Arándanos en oferta. |
| Backend propio (`backend/`) | **Listo, sin usar en producción.** 25 pruebas en verde (`npm test`). |
| Publicación | **Modo estático** (`make web`): nginx sirve la carpeta, modo demo. El modo real (`make up`) queda para cuando la tienda pase a tomar pedidos de verdad. |

---

## Cómo se publica (VM)

```bash
cd ~/raices
make web-update     # trae los cambios (modo estático, el de hoy)
make web-status     # tienda y /admin en 200, archivos internos ocultos, túnel activo
```

Pasar a la tienda real (cuando se decida):

```bash
make web-down
docker volume rm raices_db_data   # SOLO si esa base nunca se usó (la creó un make up de prueba el 21/12)
make up                           # crea backend/.env, base, catálogo
make admin                        # cuenta del panel (dueño)
```

Volver al modo estático: `make down && make web`.

---

## Qué tiene esta rama

**Del lado de `raices`** (backend y contenido):

- `backend/`: API Node + Fastify + PostgreSQL, sesiones con cookie httpOnly, CSRF, límites por IP, stock y estados de pedido, pruebas.
- `js/db-api.js` + `js/config.js`: adaptador real; `js/pricing.js`: reglas de precios compartidas; `js/favicon.js`: favicon claro/oscuro.
- Sección "Visitanos en Alem 575" con fotos del frente y la entrada; "Nosotros" con la foto del interior y texto real.
- Datos de la marca: "Comer bien para vivir mejor", Alem 575, Instagram `dieteticaraicestandil`.

**De la estética nueva:**

- `css/raices.css`: fondo crema manteca, tarjetas en blanco, fotos de producto sobre crema, encabezado casi negro, barra de categorías y buscador en negro, títulos en Lilita One con borde "sellado" (filtro SVG `#sello`), textos en Poppins, ilustraciones de olivo, semillas y trazo en bucle, pie verde con banda de marca.
- `css/admin-raices.css`: solo colores y logo en el panel.
- `fonts/` (Lilita One, Poppins) e `img/raices/` (logo en verde y crema, árbol, ilustraciones).
- Portada: producto recortado en círculo dentro del plato.

**Novedades plus** (portada):

- "Destacada": franja verde bosque con sello giratorio "Elegido por Raíces". "Oferta": acentos pimentón y estrella con el % (necesita precio anterior; si no tiene, se muestra como destacada).
- Quedan 8 s en pantalla (las comunes 5,5 s) y se repiten entre las novedades comunes.
- Se guardan en `store.heroPlus = { idProducto: "destacada" | "oferta" }`: igual en demo y en el servidor (regla en `backend/src/services/catalog.js`, sin migración).

**Publicación:**

- `Makefile`: `make web` / `web-update` / `web-down` / `web-status` (estático) y `make up` / `update` / `down` / `status` / `admin` / `backup` / `logs` (real). Cada modo avisa si el otro está usando el puerto.
- `deploy/nginx.conf`: `/admin` abre el panel (como en Vercel) y esconde `.git`, `.env`, `backend/` y documentos.

---

## Diferencias con `raices-nahue` (respaldo de la versión sin backend)

`raices-nahue` = esta misma estética sobre el molde, sin servidor. Esta rama suma:

- `backend/` completo, `Makefile`, `deploy/`, `.dockerignore`, `.vercelignore`.
- `js/db-api.js`, `js/config.js`, `js/pricing.js`, `js/favicon.js`; `js/db.js` más corto (las reglas de precios pasaron a `pricing.js`).
- Fotos del local (`img/raices/frente.webp`, `entrada.webp`, `interior.webp`) y logos/favicons de la versión anterior.
- Checkout que, con servidor, registra el pedido primero y el servidor recalcula precios y stock.
- Textos reales de la marca (frase, Nosotros, sección del local) y usuario demo `demo@dieteticaraices.com`.
- Novedades plus guardadas en la tienda (en `raices-nahue` estaban en cada producto).

---

## Pendientes

- Confirmar con el cliente: horarios y link de Facebook (WhatsApp ya está: 249 437-1168).
- Reseñas reales en `js/data.js` (hoy son de ejemplo).
- Decidir cuándo pasar al modo real (`make up`) y crear la cuenta del dueño.
- Al pasar al modo real: en el panel, Configuración → Colores → "Raíces", y marcar las novedades plus que quieran.

---

## Documentos del molde

`ARQUITECTURA.md`, `SPEC.md` y `supabase/` describen el plan general de INNA con Supabase. En esta rama el backend real es `backend/`: quedan como referencia.

---

## Bitácora

| Fecha | Qué pasó |
| --- | --- |
| 2026-12-21 | Demo `VERSION = 9`: quien tenía guardado el número de ejemplo del molde (`5491100000000`), el anterior de Raíces o ninguno pasa al 249 437-1168. Se respeta solo un número cargado a mano en el panel. |
| 2026-12-21 | WhatsApp del local: 249 437-1168 (`5492494371168`). Demo en `VERSION = 8`: quien tenía guardado el número anterior pasa al nuevo. |
| 2026-12-21 | Barra de categorías y su buscador en negro (mismo tono del encabezado), también el menú de categorías del celular. Plato de las novedades siempre circular en celular y tablet. |
| 2026-12-21 | Novedades en celular: producto más grande, botón en una línea, título de hasta 3 líneas (todas las diapositivas miden igual), precio anterior tachado en ofertas y sello giratorio en destacadas. En tablet las ramas ya no tapan el precio. Verificado en 320, 360, 390, 800 y 1366 px. |
| 2026-12-21 | `make web` y `deploy/nginx.conf` para la tienda estática en la VM; el backend sirve `fonts/`; prueba de novedades plus en el servidor; CLAUDE.md y STATUS.md de esta rama. |
| 2026-12-21 | `dietetica-raices` pasa a tener el backend y los archivos de `raices` con la estética nueva. Respaldo de la versión anterior: `raices-nahue`. |
| 2026-12-20 | Novedades plus (destacada y oferta) y foto del plato recortada en círculo. |
| 2026-12-20 | Rediseño visual de la tienda con la identidad de Dietética Raíces. |
