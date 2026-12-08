# Servidor propio de la tienda (backend)

Reemplaza el "modo demo" (datos en el navegador) por una base de datos real.
La tienda y el panel son **los mismos archivos** de siempre: cuando los sirve este
servidor, `js/config.js` activa el adaptador `js/db-api.js` y todo pasa a guardarse
en PostgreSQL. En Vercel la tienda sigue funcionando como demo, sin cambios.

**Stack:** Node.js 22 · Fastify 5 · PostgreSQL 16. Dependencias mínimas: `fastify`,
`@fastify/cookie`, `@fastify/rate-limit` y `pg` (0 vulnerabilidades en `npm audit`).

## Ramas y marcas

El backend es **el mismo para todas las tiendas**. Qué tienda es cada instalación lo dice
`MARCA` en `backend/.env` (`oui`, `vital`, `raices`...): de ahí salen el nombre del proyecto de
Docker, su base de datos y sus fotos, y la tienda que se arma con `scripts/armar-tienda.mjs`.
Ramas: `dev` (trabajo) → PR → `prod` (servidor). Ver el README de la raíz.

## Levantarlo en una compu (desarrollo)

```bash
node scripts/armar-tienda.mjs vital     # desde la raíz: arma la tienda de la marca en .sitio/vital
cd backend
npm install
# base de datos local: usuario sinter / clave sinter_dev / base sinter_dev
MARCA=vital npm run seed -- --demo      # catálogo, pedidos de ejemplo y usuario de prueba de esa marca
MARCA=vital DEMO=1 npm start            # http://127.0.0.1:3000  ·  panel en /admin
npm test                                # pruebas (base sinter_test; TEST_MARCA=vital para otra marca)
```

Si cambiás algo de la tienda (`js/`, `css/`, `marcas/`), volvé a correr `armar-tienda.mjs`.

## Ponerlo en el servidor con Docker + Cloudflare Tunnel (recomendado)

Una carpeta por tienda, todas desde la rama `prod`. Desde la raíz del repo (en Ubuntu: `sudo apt install -y make`):

```bash
git clone https://github.com/RubeKN/Sinter-Repo-WebDietetica.git ~/vital && cd ~/vital
git checkout prod
make MARCA=vital      # la primera vez: crea backend/.env (marca, puerto, clave al azar), construye, prende y carga el catálogo
make admin            # cuenta del dueño para el panel
```

Después, en esa carpeta alcanza con `make` (la marca quedó guardada en `backend/.env`).
`make update` (baja `prod` y vuelve a prender), `make status`, `make logs`, `make backup` (base + fotos),
`make down`. Lista completa: `make help`.

Dos contenedores por tienda (`backend/docker-compose.yml`): **app** (Node) y **db** (PostgreSQL, sin
puerto abierto). Cada tienda es un proyecto de Docker con el nombre de la marca, con su propia base y
sus fotos (volúmenes `vital_db_data`, `vital_uploads`). La app escucha solo en la propia máquina
(`127.0.0.1:<puerto>`) y Cloudflare Tunnel la publica con HTTPS:
Zero Trust → Redes → Túneles → *Rutas publicadas*: `vital.inna.com.ar` → `HTTP` → `127.0.0.1:3001`.
El panel (`/admin`) solo deja entrar por HTTPS (cookies seguras): usar el dominio, no `http://ip:puerto`.

## Ponerlo en producción sin Docker (VPS, por ejemplo Hostinger KVM 1)

1. Instalar Node 22, PostgreSQL 16 y Caddy o Nginx (para HTTPS automático).
2. Crear la base y un usuario de PostgreSQL solo para la tienda.
3. Copiar `.env.example` a `.env` y completarlo (`NODE_ENV=production`, `DEMO=0`, `TRUST_PROXY=1`).
4. `npm ci --omit=dev && npm run seed` (carga el catálogo, sin pedidos de ejemplo).
5. Crear el usuario del dueño:
   `ADMIN_PASSWORD='una-clave-larga' npm run create-admin -- dueño@tienda.com "Nombre"`
6. Correrlo como servicio (systemd o pm2) detrás de Caddy/Nginx con HTTPS.
7. Backups: `pg_dump` diario + copia de la carpeta `uploads/` (ver PLAN, etapa 5).

## Cómo está armado

| Archivo | Qué hace |
|---|---|
| `migrations/*.sql` | Esquema de la base (se aplica solo al arrancar) |
| `src/server.js` | Servidor, cabeceras de seguridad, archivos de la tienda, tareas programadas |
| `src/routes/api.js` | Rutas de la API (pública, ingreso y panel) |
| `src/services/catalog.js` | Productos, presentaciones, categorías, etiquetas, tienda, reseñas, stock |
| `src/services/orders.js` | Pedidos: alta, estados, pago, stock y cancelación automática |
| `src/auth.js` | Contraseñas (scrypt), sesiones y CSRF |
| `src/uploads.js` | Imágenes subidas desde el panel (validadas por contenido) |
| `../js/pricing.js` | Reglas de precios **compartidas** con la tienda (una sola fuente de verdad) |
| `test/api.test.js` | Pruebas de reglas de negocio y seguridad |

## Seguridad (resumen)

- El servidor **recalcula** precios, descuentos, envío y total de cada pedido. Lo que manda el navegador no se usa.
- Stock: se valida al comprar, se descuenta **una sola vez** al confirmar (con bloqueo, aunque se toque dos veces a la vez) y vuelve al cancelar.
- Estados: solo las transiciones permitidas; no se entrega sin pago registrado (regla también en la base de datos).
- Panel: sesión con cookie `httpOnly` + `SameSite=Strict`, token CSRF en cada cambio, control de origen.
- Contraseñas con scrypt; bloqueo tras 5 intentos fallidos en 15 minutos; mismo mensaje exista o no el usuario.
- Límite de pedidos y de intentos de ingreso por IP.
- Todo lo que llega se valida (tipos, largos, rangos, links, colores); las claves desconocidas se ignoran.
- Imágenes: solo PNG/JPG/WEBP/GIF verificadas por su contenido real, máximo 3 MB.
- Solo se sirven los archivos de la tienda de una lista cerrada (nunca `backend/`, `.git`, `.env`).
- Cabeceras: CSP estricta, `X-Frame-Options: DENY`, `nosniff`, HSTS en producción.
- Registro de acciones del panel (`audit_log`) y de movimientos de stock.
