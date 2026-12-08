# Tiendas inna · Dietéticas online

Tienda online para dietéticas: catálogo, carrito, pedido por WhatsApp y panel de administración.
**Un solo código para todas las tiendas**: cada dietética es una carpeta en `marcas/`.

| Tienda | Carpeta | En el servidor |
|---|---|---|
| Oui Sano Almacén | `marcas/oui/` | https://oui.inna.com.ar (puerto 3000) |
| Dietética Vital | `marcas/vital/` | https://vital.inna.com.ar (puerto 3001) |
| Dietética Raíces | `marcas/raices/` | https://raices.inna.com.ar (puerto 3002) |

## Cómo está organizado

```
index.html, admin.html    la tienda y el panel (plantillas: lo de la marca se completa al armar)
css/  js/  img/           código y estilos compartidos por todas las tiendas
marcas/<marca>/
  marca.json              nombre, WhatsApp, textos, logos y datos por defecto de la tienda
  head-tienda.html        favicons, color del navegador y fuentes de la tienda
  head-panel.html         lo mismo para el panel
  sitio/                  archivos propios que se copian encima: css/<marca>.css, css/panel-marca.css, img/<marca>/
  despliegue.mk           puerto y dominio en el servidor
scripts/armar-tienda.mjs  arma la tienda de una marca (compartido + marca) en .sitio/<marca>
backend/                  servidor propio (API, base de datos y panel real): ver backend/README.md
```

**Regla de oro:** lo que es de una tienda va en `marcas/<marca>/`; todo lo demás es compartido.
Nunca escribas el nombre, un logo o un texto de una marca en `js/`, `css/` o los `.html` compartidos.

## Ramas y flujo de trabajo

| Rama | Para qué |
|---|---|
| `dev` | **Trabajo.** Todos los cambios van acá (directo o con ramas cortas `feature/...` que se mergean a `dev`). |
| `prod` | **Producción.** Es lo que corre en el servidor y en las demos de Vercel. Solo recibe PRs desde `dev`. |

```
feature/algo ──► dev ──(PR + pruebas en verde)──► prod ──► en el servidor: make update (cada tienda)
```

1. Trabajá en `dev` (o en una rama `feature/...` salida de `dev`).
2. Mirá el cambio en tu compu: `make vista MARCA=vital` → http://localhost:8000 (demo, sin backend).
   Para el backend: `cd backend && npm test` (ver backend/README.md).
3. Subilo: `git push`. En GitHub, **Pull request** de `dev` hacia `prod`. Las pruebas corren solas
   (pestaña *Checks*): arman las tres marcas, prueban la API con cada una y construyen la imagen.
4. Con las pruebas en verde → **Merge**.
5. En el servidor, en la carpeta de cada tienda: `make update` (si el cambio es grande, antes `make backup`).

Un cambio se hace **una vez** y llega a todas las tiendas. Nunca se commitea directo en `prod`
ni se editan archivos dentro del servidor.

## Agregar una tienda nueva

1. Copiá una marca parecida: `cp -r marcas/vital marcas/nueva`.
2. Editá `marcas/nueva/marca.json` (`"id": "nueva"`, nombre, WhatsApp, textos, colores, logos y
   `demo.clave: "nueva_demo_db"`), `head-*.html`, y reemplazá `sitio/img/vital/` por `sitio/img/nueva/`
   y `sitio/css/vital.css` por `sitio/css/nueva.css`. Elegí un puerto libre en `despliegue.mk`.
3. `make vista MARCA=nueva` para verla. `cd backend && node --test test/marcas.test.js` avisa si falta
   un archivo o un dato.
4. PR a `dev` → `prod`. En el servidor: `git clone https://github.com/RubeKN/Inna_WebDietetica.git ~/nueva && cd ~/nueva && git checkout prod && make MARCA=nueva && make admin`,
   y una ruta nueva en el túnel de Cloudflare hacia `http://127.0.0.1:<puerto>`.

## Ver una tienda en tu compu

```bash
make vista MARCA=raices
```

Abrir http://localhost:8000. Es la **demo**: los datos se guardan en tu navegador (no hay backend).
Necesita Node 22 (o Docker) y Python 3.

## Funcionalidades

- Marquesina con promo de envío gratis y descuento por transferencia
- Header con accesos rápidos, botón "Ver ofertas", carrito y menú lateral (móvil)
- Buscador con sugerencias en vivo (navegable con teclado, ignora tildes)
- Barra de categorías tipo "chips"
- Hero "Ofertas de la semana" con cuenta regresiva configurable
- Grillas de ofertas destacadas, categorías y más pedidos
- Catálogo con filtros (Sin TACC, vegano, orgánico, sin azúcar, keto, stock) y orden
- Ficha de producto con presentaciones (250 g / 500 g / 1 kg), cantidad, precio con transferencia
- Carrito persistente (localStorage) con barra flotante "Ver pedido" y progreso de envío gratis
- Checkout: datos, envío o retiro, medio de pago, totales y genera el pedido y lo abre en WhatsApp
- Páginas: Nosotros, Cómo comprar, Envíos, Preguntas frecuentes, Contacto

## Configuración

Todo en `js/data.js`:

- `STORE`: número de WhatsApp, ciudad, monto de envío gratis, costo de envío, % de descuento por transferencia y fecha de fin de la promo.
- `CATEGORIES`, `TAGS`, `PRODUCTS`: catálogo. Un producto con `oldPrice` aparece como oferta.

## Fotos de productos

Las fotos van en `img/productos/` (WebP, cuadradas, fondo blanco, 800×800 px como máximo) y se asignan
en `js/data.js` con el campo `image` del producto, por ejemplo:

```js
{ id: 1, image: "img/productos/almendras-non-pareil.webp", name: "Almendras Non Pareil", ... }
```

Los productos sin `image` muestran el ícono de su categoría.

## Comentarios de clientes

La sección "Lo que dicen nuestros clientes" (al final del inicio) lee la lista `REVIEWS` de `js/data.js`.
Hoy tiene reseñas **de ejemplo** (`source: "ejemplo"`). Reemplazarlas por reseñas reales:

```js
{ name: "Nombre A.", stars: 5, title: "Título corto", text: "Comentario del cliente", source: "google" }
```

Con `source: "google"` se muestra "Reseña de Google" debajo de cada una.

## Panel de administración

Disponible en `/admin` (en local: `admin.html`).

- **Demo:** ingreso con `demo@sinter.com` / `demo1234` (se muestran en la pantalla de ingreso).
- Los datos pasan siempre por la **capa de datos** `js/db.js` (`window.DB`). Hoy usa el
  adaptador **demo**: parte de `js/data.js` y guarda los cambios en el navegador (localStorage).
  "Restablecer demo" vuelve todo al estado original.
- Los pedidos hechos en la tienda quedan registrados y aparecen en el panel.
- **Para hacerlo real**, se reemplaza el adaptador de `js/db.js` por uno conectado a una base de
  datos (recomendado: Supabase, con login real y fotos en su almacenamiento). La tienda y el panel
  no cambian.
- Si se modifican los datos iniciales de `js/data.js`, subir `VERSION` en `js/db.js` para que la
  demo los vuelva a cargar.

Etapas: 1) estructura, ingreso y resumen ✔ · 2) productos y aumento masivo de precios ✔ · 3) pedidos ✔ ·
4) ofertas, portada, categorías, reseñas y configuración ✔.

Para adaptar la demo a otra dietética: Panel → Configuración (nombre, logo, colores, WhatsApp,
dirección, horarios y envíos). La tienda toma esos datos al recargar.

## Venta suelta (por peso)

- En la ficha de cada producto, la tarjeta **Venta suelta** permite elegir *Sí* / *No*, el **mínimo** de gramos y de a cuánto sube (en la demo vienen activados frutos secos, semillas, mixes, frutas deshidratadas, harinas y legumbres).
- **¿Cómo se cobra?**: *Por kg* (fraccionable: las presentaciones se calculan solas, se venda suelto o no) o *Por unidad* (envasados: cada presentación con su precio y su precio anterior de oferta).
- Si el producto se vende suelto, en **Precio** se carga el **precio por kg** (y el precio anterior por kg si está en oferta). Las presentaciones (250 g, 500 g, 1 kg…) y la venta suelta se calculan solas con ese precio, así siempre son coherentes. Aumentos masivos y ofertas también actualizan el precio por kg.
- En la tienda aparece la opción *Suelto: elegí los gramos*. Si el cliente pone un peso que ya es una presentación (ej. 250 g), queda elegida esa presentación. El carrito, el mensaje de WhatsApp y el pedido muestran los gramos. El stock se descuenta en paquetes de la primera presentación.

## Banners del inicio

En **Portada → Banners del inicio** se cargan banners que se muestran debajo de "Más vendidos" (si hay varios visibles, rotan). Cada uno puede llevar una imagen propia (compu 1600 × 450 px y, opcional, una para celular) o armarse solo con título, texto destacado, bajada y sellos, usando fotos de los productos de la categoría elegida. Se pueden ordenar, ocultar, editar y eliminar.

## Calculadora del panel

En la barra de arriba del panel, al lado del perfil, hay una calculadora (suma, resta, multiplicación, división y %). Se abre flotando, se mueve arrastrando su barra, se cierra con la × o Esc y funciona con el teclado. *Copiar resultado* la deja lista para pegar en un precio.

## Próximos pasos sugeridos

- Completar las fotos de los productos que todavía usan ícono
- Cargar el catálogo desde un backend / planilla
- Integrar Mercado Pago Checkout Pro

## Demos en Vercel

Cada tienda es un **proyecto de Vercel** distinto, todos conectados a este mismo repo:

1. En Vercel: **Add New → Project** → importar el repo `RubeKN/Inna_WebDietetica` (uno por marca, ej. `inna-vital`).
2. **Settings → Environment Variables**: `MARCA` = `vital` (la carpeta de `marcas/`).
3. **Settings → Git → Production Branch**: `prod`.
4. Build Command y Output Directory ya vienen de `vercel.json` (`node scripts/armar-tienda.mjs "$MARCA" dist` → `dist`).

En Vercel la tienda funciona como **demo** (datos en el navegador): el backend solo corre en el servidor.
