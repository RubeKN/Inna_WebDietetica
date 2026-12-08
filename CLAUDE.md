# Reglas del repo (para personas y para Claude)

## Un solo código, varias tiendas
- Todo lo que es de UNA tienda va en `marcas/<marca>/` (marca.json, head-*.html, sitio/, despliegue.mk).
- `index.html`, `admin.html`, `css/`, `js/`, `img/` y `backend/` son compartidos: nunca escribir ahí
  el nombre, un logo, un color, un texto o un dato de una marca. Si hace falta algo nuevo por marca,
  se agrega un campo a `marca.json` (en las tres marcas) y el código lo lee de `window.MARCA`.
- La tienda de una marca se arma con `node scripts/armar-tienda.mjs <marca>` (lo usan Docker, Vercel y las pruebas).

## Ramas
- `dev`: trabajo. `prod`: lo que corre en el servidor y en Vercel. A `prod` solo se llega por PR desde `dev`,
  con las pruebas en verde (`.github/workflows/pruebas.yml`).
- No commitear directo en `prod`. No editar archivos dentro del servidor: todo cambio pasa por el repo.

## Antes de subir un cambio
- `cd backend && node --test test/marcas.test.js` (todas las marcas se arman sin referencias rotas).
- `TEST_MARCA=<marca> npm test` con una base de prueba (ver backend/README.md).
- Si cambia algo visible, mirarlo en las tres marcas: `make vista MARCA=<marca>`.

## Servidor
- Cada tienda es una carpeta (`~/oui`, `~/vital`, `~/raices`) en la rama `prod`, con `MARCA=` en `backend/.env`.
- El nombre del proyecto de Docker es la marca: sus volúmenes (`<marca>_db_data`, `<marca>_uploads`) son
  los datos reales de la tienda. Nunca `docker compose down -v` en el servidor.
- Secretos (`backend/.env`, claves, tokens) nunca al repo ni al chat.
