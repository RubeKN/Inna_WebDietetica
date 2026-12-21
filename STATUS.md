# STATUS: Tandiet Dietéticas (rama `dietetica-tandiet`)

Última actualización: 2026-12-21
Tienda de demostración para Tandiet (Tandil). Sale de `vital` (b294328): mismo backend propio en `backend/` (ver `backend/README.md`), con otra marca.
En la VM: proyecto Docker `tandiet`, puerto **3003**, dominio pensado `tandiet.inna.com.ar` (convive con Vital en 3001 y Raíces en 3002).

## De dónde salió la identidad

Instagram (`@tandiet1`) pide iniciar sesión, así que se tomó de su página pública de Facebook:
- Logo: sello con aro ondulado naranja, centro carbón, "TANDIET" en blanco grueso, "DIETÉTICAS" en naranja y tres hojas.
- Portada: fondo de frutos secos con dibujos a línea en blanco, "En la variedad está el gusto" en letras gruesas inclinadas
  y una mancha naranja con "Productos fraccionados y por kg al alcance de todos".
- Locales: Sarmiento 615 y Panamá 351, local 10 (Galería Carrefour).

El sello está **redibujado en vector** (`img/tandiet/sello.svg`, generado con un script a partir de la foto de perfil).
Cuando Tandiet pase su logo original, reemplazar `sello.svg`, `sello-t.svg`, `logo-horizontal*.svg` y los favicon.

## Estética (`css/tandiet.css`)

- Paleta: carbón `#262523`, madera `#3d2a1e`, naranja `#ef8a1f` (texto chico `#b85d0c`), harina `#faf6f0`, papel `#f3ebe0`, pistacho `#a2b84c` para "Nuevo".
- Letras: Barlow Condensed 800 itálica para títulos y precios, Barlow para el resto (locales en `fonts/`, licencia OFL).
- Portada: mostrador de madera con frutos dibujados; el producto va dentro del **sello ondulado** con las hojas asomando, y el precio en la mancha naranja.
  Destacada en carbón ("Elegido por Tandiet"); oferta en naranja con el descuento en un sello carbón.
- Marquesina naranja, barra de categorías carbón, atajos y beneficios como sellitos, banner carbón con la mancha, pie con borde ondulado.
- Sección **"Dos locales en Tandil"** en lugar de "Visitanos": sale de la dirección de la tienda, separada con `|` y con el nombre del local entre paréntesis
  (`Sarmiento 615 (Centro) | Panamá 351, local 10 (Galería Carrefour)`). Se edita desde el panel, en Configuración.
- Panel: `css/admin-tandiet.css` (carbón y naranja) y el sello en el ingreso y la barra lateral.

## Datos

- `js/db.js`: `KEY = "tandiet_demo_db"`, usuario demo `demo@tandiet.com` / `demo1234`, datos de la tienda (nombre, lema, locales, Instagram y Facebook).
- Horarios: **falta el dato real** (dice "Consultá los horarios por WhatsApp").
- WhatsApp: fijo al de INNA (249 437-1168), como en las otras demos. El teléfono de Tandiet que figura en Facebook es +54 249 451-6507.
- El botón Autocompletar del panel solo completa la cuenta de demostración (no se trajeron las credenciales del equipo de `vital`).
- Catálogo, fotos de productos y reseñas: los de ejemplo del molde.

## En la VM

```bash
git clone -b dietetica-tandiet https://github.com/RubeKN/Inna_WebDietetica.git ~/tandiet
cd ~/tandiet && make          # crea backend/.env, levanta en 127.0.0.1:3003 y carga el catálogo
make admin                    # cuenta del panel
```
Cloudflare Tunnel: `tandiet.inna.com.ar` → `http://127.0.0.1:3003`. Para actualizar: `cd ~/tandiet && make update`.

## Verificación (21/12/2026)

- Demo (`python3 -m http.server`): inicio (novedad común, destacada y oferta), catálogo, ficha, carrito, Nosotros, Contacto, Preguntas frecuentes y panel, en 1440 y 390 px. Sin errores en la consola.
- Backend: `npm test` 25/25. Con el servidor real (`DEMO=1`): la tienda carga desde la base, las tipografías responden 200, el panel guarda las novedades plus y `backend/.env` y `Makefile` dan 404.
