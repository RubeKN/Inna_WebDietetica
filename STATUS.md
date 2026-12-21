# STATUS: Dietética Vital (ramas `vital` y `vital-dev`)

Última actualización: 2026-12-21
Publicada en: `https://vital.inna.com.ar` (VM, proyecto Docker `vital`, puerto 3001). Backend propio en `backend/` (ver `backend/README.md`).

## Estética

Desde el 21/12/2026 esta rama usa la identidad visual de `dietetica-vital`, sobre su backend:

- `css/vital.css` (paleta aire, tinta, hoja, brote, lima y pomelo; League Spartan y Caveat locales en `fonts/`) y `css/admin-vital.css`.
- Logo horizontal y versiones en blanco en `img/vital/`; íconos y dibujos (rama, brotes, semillas, flecha).
- Portada: el producto va en un **plato redondo** con un disco verde corrido detrás (pomelo en las ofertas). La forma de hoja de `dietetica-vital` se sacó a pedido de Nahuel.
- Novedades plus (destacada y oferta), banda "Encontrá lo tuyo" y notas escritas a mano.
- La ramita de la portada crece abajo, entre el texto y el producto (en celular, abajo a la derecha), no detrás del botón. "Visitanos" va sin el círculo lima que asomaba sobre los productos.
- Se conserva lo propio de `vital`: sección "Visitanos" con fotos del local, foto de estanterías en Nosotros, dirección y horarios reales, WhatsApp fijo 249 437-1168 y botón Autocompletar del panel.

## Novedades plus

Se guardan en la configuración de la tienda: `store.heroPlus = { idProducto: "destacada" | "oferta" }` (regla en `backend/src/services/catalog.js`, sin migración). Las de ejemplo vienen en `STORE.heroPlus` de `js/data.js`. Demo en `VERSION = 7`.

## Al actualizar la VM

```bash
cd ~/vital && git pull && make update
```

- La base de la VM ya tenía su configuración guardada, así que las novedades plus arrancan vacías: se marcan en el panel, en **Portada**.
- En el panel, **Configuración → Colores**: principal `#7ccf55` y oscuro `#141414` (la base tiene guardados los colores anteriores).

## Verificación (21/12/2026)

- Demo (`python3 -m http.server`): portada con las tres novedades (común, destacada, oferta) en 1440 y 390 px, "Visitanos" y Nosotros; sin errores ni desbordes.
- Backend: `npm test` 25/25 (suma novedades plus guardadas en la tienda y tipografías servidas). Con el servidor real: novedades plus desde la base, tipografías en 200, el panel guarda las novedades.
