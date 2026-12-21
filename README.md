# Sinter Natural · Dietética online

Tienda online para una dietética: catálogo de productos naturales, carrito y pedido por WhatsApp.
Sitio estático (HTML + CSS + JavaScript, sin dependencias ni build).

Este repositorio es el **molde oficial** del producto de software de INNA.
La demo de abajo sigue igual. La arquitectura, las fases y el Núcleo SQL están en:

- [`ARQUITECTURA.md`](ARQUITECTURA.md): modelo de dominio, RPC y módulos
- [`SPEC.md`](SPEC.md): plan por fases y criterios de aceptación
- [`STATUS.md`](STATUS.md): estado vivo y prompts para arrancar la Fase 1
- [`CLAUDE.md`](CLAUDE.md): manual operativo para Claude Code y Grok Build
- [`supabase/migrations/`](supabase/migrations/): Núcleo SQL y migraciones del adaptador, en orden
- [`supabase/seed.sql`](supabase/seed.sql): comercio piloto con el catálogo de la demo

## Cómo correrlo

```bash
python3 -m http.server 8000
```

Abrir http://localhost:8000 (también se puede abrir `index.html` directo en el navegador).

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
- Los datos pasan siempre por la **capa de datos** `js/db.js` (`window.DB`), con dos adaptadores
  que se eligen en `js/config.js`:
  - `mode: "demo"` (por defecto): parte de `js/data.js` y guarda los cambios en el navegador
    (localStorage). "Restablecer demo" vuelve todo al estado original.
  - `mode: "supabase"`: catálogo, stock, pedidos, fotos y login reales en Supabase (ver
    `js/config.example.js` y los pasos en `STATUS.md`). Si faltan credenciales, vuelve solo a demo.
    En `js/config.js` va solo la clave pública `anon`, nunca la `service_role`.
- Los pedidos hechos en la tienda quedan registrados y aparecen en el panel.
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

## Deploy en Vercel

El sitio es estático: Vercel lo sirve tal cual, sin build. `vercel.json` agrega headers de seguridad y caché.

**Desde el panel (recomendado):**
1. Entrá a https://vercel.com/new e importá el repo `Sinter-Repo-WebDietetica` desde GitHub.
2. Framework Preset: **Other**. Build Command y Output Directory: dejalos vacíos. Root Directory: `./`.
3. **Deploy**. Cada push a la rama de producción vuelve a desplegar automáticamente; las otras ramas generan URLs de preview.

**Desde la terminal:**
```bash
npm i -g vercel
vercel        # primer deploy (preview), te pide loguearte y vincular el proyecto
vercel --prod # deploy a producción
```
