# Servidor propio de la tienda (backend)

Reemplaza el "modo demo" (datos en el navegador) por una base de datos real.
La tienda y el panel son **los mismos archivos** de siempre: cuando los sirve este
servidor, `js/config.js` activa el adaptador `js/db-api.js` y todo pasa a guardarse
en PostgreSQL. En Vercel la tienda sigue funcionando como demo, sin cambios.

**Stack:** Node.js 22 · Fastify 5 · PostgreSQL 16. Dependencias mínimas: `fastify`,
`@fastify/cookie`, `@fastify/rate-limit` y `pg` (0 vulnerabilidades en `npm audit`).

## Ramas de Oui y cómo se publica un cambio

| Rama | Para qué |
|---|---|
| `oui-backend` | **Trabajo.** Todos los cambios van acá primero. |
| `claude/oui-deploy` | **Producción.** Es lo que corre en `https://oui.inna.com.ar`. Solo recibe merges de `oui-backend`. |

```
oui-backend  ──(probado)──►  merge  ──►  claude/oui-deploy  ──►  en la VM: make update
```

1. Hacer los cambios en `oui-backend` y subirlos (`git push`).
2. Probarlos (`cd backend && npm test`, y mirar la tienda en una compu).
3. En GitHub: **Pull requests → New pull request**, base `claude/oui-deploy` ← compare `oui-backend` → **Merge**.
4. En la VM: `cd ~/oui && make update` (antes: `make backup` si el cambio es grande).

Nunca se commitea directo en `claude/oui-deploy` ni se editan archivos dentro de la VM.

## Levantarlo en una compu (desarrollo)

```bash
cd backend
npm install
# base de datos local: usuario sinter / clave sinter_dev / base sinter_dev
npm run seed -- --demo          # carga el catálogo, pedidos de ejemplo y el usuario de prueba
DEMO=1 npm start                # http://127.0.0.1:3000  ·  panel en /admin
npm test                        # pruebas (usa la base sinter_test)
```

## Ponerlo en el servidor con Docker + Cloudflare Tunnel (recomendado)

**Atajo: `make`** (desde la raíz del repo; en Ubuntu: `sudo apt install -y make`).
`make` prende todo: la primera vez crea `backend/.env` con una clave al azar, construye, espera a que esté sano y
carga el catálogo. Se puede correr las veces que quieran, no duplica nada. Después: `make admin` (cuenta del panel),
`make status`, `make logs`, `make update`, `make backup`, `make down`. Lista completa: `make help`.
Abajo, lo mismo paso a paso.

Dos contenedores (`backend/docker-compose.yml`): **app** (Node) y **db** (PostgreSQL, sin puerto abierto).
La app escucha solo en la propia máquina (`127.0.0.1:3000`) y Cloudflare Tunnel la publica con HTTPS.

```bash
git clone https://github.com/RubeKN/Sinter-Repo-WebDietetica.git oui && cd oui/backend
git checkout claude/oui-deploy
cp .env.docker.example .env
sed -i "s/^DB_PASSWORD=.*/DB_PASSWORD=$(openssl rand -hex 24)/" .env
docker compose up -d --build                                   # levanta (y actualiza, después de git pull)
docker compose run --rm app node backend/src/seed.js            # catálogo inicial (una sola vez)
docker compose run --rm -e ADMIN_PASSWORD='clave-larga' app node backend/src/create-admin.js dueño@tienda.com "Nombre"
```

En Cloudflare Zero Trust → Tunnels → *Public hostname*: `oui.inna.com.ar` → `HTTP` → `localhost:3000`.
El panel (`/admin`) solo deja entrar por HTTPS (cookies seguras): usar el dominio, no `http://ip:3000`.

| Para… | Comando (desde `backend/`) |
| --- | --- |
| Ver qué pasa | `docker compose logs -f app` |
| Actualizar | `git pull && docker compose up -d --build` |
| Backup de la base | `docker compose exec -T db pg_dump -U tienda tienda > backup-$(date +%F).sql` |
| Apagar / prender | `docker compose stop` / `docker compose start` |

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
