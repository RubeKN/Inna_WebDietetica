# STATUS: estado vivo del molde INNA

Última actualización: 2026-12-20
Repo: `RubeKN/Inna_WebDietetica`
Producto: molde oficial del software de INNA para dietéticas.

Este archivo es la primera lectura de cada sesión, junto con `SPEC.md`.

---

## Fases

| Fase | Nombre | Estado | Notas |
| --- | --- | --- | --- |
| 0 | Demo estática | **Completada** (modo Demo) | Tienda + panel sobre `localStorage` |
| 1 | Cimientos de backend (Core Supabase) | **Lista para arrancar** | Migración `supabase/migrations/0001_core_domain.sql` ya está en el repo |
| 2 | Adaptador `js/db.js` real + Realtime | Pendiente | No empezar antes de cerrar Fase 1 |
| 3 | Módulo `VentasMostrador` (POS) | Pendiente | Requiere Fase 2 |
| 4 | Módulo `CheckoutWhatsApp` en producción | Pendiente | Requiere Fase 2 |
| 5 | Etapa 2: `PagosOnline` / Mercado Pago | Pendiente | Requiere ventas persistidas |
| 6 | Etapa 2: `FacturacionARCA` | Pendiente | Requiere ventas persistidas |

**Próximo paso:** Fase 1.

---

## Qué ya funciona hoy (Fase 0)

Todo esto corre sin backend. Servidor local:

```bash
python3 -m http.server 8000
```

- Tienda en http://localhost:8000 (`index.html` + `js/app.js`)
- Panel en http://localhost:8000/admin.html
- Ingreso demo: `demo@sinter.com` / `demo1234`

### Tienda

- Marquesina de promo, header, buscador con sugerencias, chips de categoría.
- Hero de ofertas, grillas, catálogo con filtros y orden.
- Ficha con presentaciones (250 g / 500 g / 1 kg y otras).
- Venta suelta por peso (gramos, mínimo y paso).
- Carrito persistente y barra "Ver pedido".
- Checkout: datos, envío o retiro, medio de pago, totales.
- Pedido registrado con `DB.createOrder` (`sin_confirmar`) y apertura de WhatsApp.
- Páginas: Nosotros, Cómo comprar, Envíos, FAQ, Contacto.
- White-label: la tienda toma nombre, logo, colores y datos de `DB.getStore()`.

### Panel

- Ingreso demo y sesión en el navegador.
- Inicio / resumen, productos (alta, edición, pausa, stock, fotos).
- Aumento masivo de precios con vista previa, historial y deshacer.
- Ofertas y descuento por transferencia.
- Pedidos: `sin_confirmar` → `nuevo` → `preparando` → `listo` → `entregado`, más `cancelado`.
- Confirmación de pedido descuenta stock; cancelar lo devuelve.
- Marca de pago (`paid`) antes de entregar.
- Cancelación automática de pedidos sin confirmar (`autoCancelHours`).
- Clientes derivados de pedidos + nota interna.
- Categorías, etiquetas, portada, banners, reseñas.
- Configuración white-label.
- Calculadora flotante.
- Restablecer demo.

### Capa de datos

- `js/db.js` expone `window.DB` (adaptador `mode: "demo"`).
- Semilla en `js/data.js`.
- Persistencia: `localStorage` clave `sinter_demo_db`, `VERSION = 6`.
- Venta suelta: `window.Bulk`.
- Stock actual: un número por **producto**, no por variante.
- Log de stock: `adjustStock` / `listStockLog`.

### Lo que todavía no es real

- No hay proyecto Supabase aplicado desde este molde.
- No hay Auth real ni RLS en producción.
- No hay POS de mostrador.
- El checkout WhatsApp no persiste en un servidor.
- No hay Mercado Pago ni ARCA.
- Los tickets de Etapa 1 todavía no están unificados: cuando existan, deben decir **"Documento no válido como factura"** hasta activar ARCA.

---

## Qué agregó el molde de arquitectura

Sin cambiar el comportamiento de `index.html`, `admin.html`, `css/` ni `js/`:

- `ARQUITECTURA.md`: Núcleo, RPC, módulos, Zero-Core-Migration.
- `CLAUDE.md`: manual para Claude Code y Grok Build.
- `SPEC.md`: fases, entregables y criterios de aceptación.
- `STATUS.md`: este archivo.
- `supabase/migrations/0001_core_domain.sql`: Núcleo PostgreSQL / Supabase.

---

## Fase 1: lista para arrancar

Objetivo: aplicar el Núcleo en Supabase, Auth, RLS, Storage y seed de la dietética piloto.
La UI puede seguir en modo Demo.

Checklist corto:

- [ ] Proyecto Supabase creado o vinculado
- [ ] Migración `0001_core_domain.sql` aplicada
- [ ] Roles `dueno` / `cajero` en `comercio_usuarios`
- [ ] RLS verificado por `comercio_id`
- [ ] Bucket de Storage para fotos
- [ ] Seed de la dietética piloto
- [ ] Demo local intacta
- [ ] `STATUS.md` actualizado al cerrar

---

## Prompts listos para copiar y pegar en Claude Code

### Prompt A: arrancar la Fase 1 completa

```
Arrancá con la Fase 1.

Leé STATUS.md, SPEC.md, ARQUITECTURA.md y CLAUDE.md antes de codear.
No modifiques el comportamiento de index.html, admin.html, css/ ni js/.
La demo tiene que seguir funcionando en modo localStorage.

Objetivo de la Fase 1:
1. Dejar aplicable supabase/migrations/0001_core_domain.sql en un proyecto Supabase.
2. Configurar Auth con roles dueno y cajero (tabla comercio_usuarios).
3. Verificar RLS por comercio_id.
4. Crear Storage para fotos de productos, path por comercio_id.
5. Armar el seed inicial de la dietética piloto (comercio + catálogo mapeado a productos y variantes).
6. Documentar en STATUS.md cómo aplicar la migración y cómo verificar, sin pegar secretos.

No implementes todavía el adaptador Supabase de js/db.js (eso es Fase 2).
No agregues Mercado Pago ni ARCA.
Al terminar: verificá la demo con python3 -m http.server 8000, actualizá STATUS.md y proponé commit y push.
```

### Prompt B: solo aplicar y verificar la migración

```
Arrancá con la Fase 1, solo la parte de base de datos.

Leé STATUS.md, SPEC.md y ARQUITECTURA.md.
Aplicá o dejá lista para aplicar supabase/migrations/0001_core_domain.sql.
Verificá tablas, constraints, RLS y las RPC registrar_venta, confirmar_pago_venta, cancelar_venta y ajustar_stock.
Probá idempotencia y que una venta sin stock no deje filas a medias.
No toques index.html, admin.html, css/ ni js/.
Actualizá STATUS.md con el resultado.
```

### Prompt C: seed de la dietética piloto

```
Seguí con la Fase 1: seed de la dietética piloto.

Leé js/data.js y ARQUITECTURA.md.
Mapeá STORE, CATEGORIES y PRODUCTS al Núcleo: un comercio, productos y al menos una variante por producto.
El stock, el precio y el SKU van en variantes.
Los productos con venta suelta usan venta_fraccionable y una variante es_suelto.
No cambies la demo. El seed vive en supabase/, no en js/data.js.
Actualizá STATUS.md.
```

### Prompt D: no arrancar otra fase

```
No avances a Fase 2 ni posteriores.
Si la Fase 1 no está cerrada en STATUS.md, terminala o reportá qué falta.
```

---

## Cómo verificar la demo (regresión)

1. `python3 -m http.server 8000`
2. Abrir la tienda, agregar un producto y un suelto por gramos.
3. Completar checkout y ver el código de pedido + botón de WhatsApp.
4. Entrar al panel con las credenciales demo.
5. Ver el pedido en Pedidos y un producto en Productos.
6. Confirmar que `index.html`, `admin.html`, `css/` y `js/` no cambiaron si la sesión era solo de documentación o backend.

---

## Rama `dietetica-raices` (cliente: Dietética Raíces)

Desde el 21/12/2026 combina dos cosas:
- **Archivos, backend y configuración de la rama `raices`**: servidor propio en `backend/` (Docker, Cloudflare Tunnel, `Makefile`), adaptador `js/db-api.js` + `js/config.js`, reglas de precios en `js/pricing.js`, favicon claro/oscuro (`js/favicon.js`), sección del local con fotos (Alem 575) y "Nosotros" con la foto del interior, usuario demo `demo@dieteticaraices.com`, frase "Comer bien para vivir mejor".
- **Estética nueva** (la que tenía esta rama), descripta abajo.
- La versión anterior de esta rama, solo con la estética y sin backend, quedó guardada en `raices-nahue`. La rama `raices` no se tocó.
- Novedades plus: en esta rama se guardan en la configuración de la tienda (`store.heroPlus = { idProducto: "destacada" | "oferta" }`), así funcionan igual con la demo y con el servidor. El backend acepta esa clave en `backend/src/services/catalog.js` (sin migración: va en `settings`). Los ejemplos (Colágeno destacada, Arándanos en oferta) existen solo en la demo.

Lo que sigue describe la capa visual:

- `css/raices.css`: capa de marca que se carga después de `css/styles.css` (fondo crema manteca, tarjetas en blanco, fotos de producto sobre crema, barra de categorías y buscador blancos, salvia y verde raíz, títulos en Lilita One con borde "sellado", textos en Poppins).
- `fonts/`: Lilita One y Poppins servidas desde el sitio (sin Google Fonts).
- `img/raices/`: logo del cliente (árbol y versión horizontal, en verde y crema), favicon e ilustraciones de línea propias (olivo, semillas, bowl, trazo en bucle).
- `index.html`: logo nuevo, filtro SVG de los títulos, banda de marca en el pie con la frase y la dirección.
- `js/db.js` y `js/data.js`: datos por defecto de Raíces (nombre, frase, colores, Alem 575, Tandil) y clave propia de `localStorage` (`raices_demo_db`).
- `js/app.js`: solo textos de botones y el logo de respaldo de la portada.
- Portada: la foto del producto queda recortada en círculo dentro del plato (antes las fotos con fondo propio asomaban como un cuadrado).
- **Novedades plus** (propuesta para mostrar al cliente): en el panel, Portada, cada novedad se puede marcar como "destacada" (franja verde bosque con sello giratorio "Elegido por Raíces") u "oferta" (acentos pimentón, estrella con el % de descuento; usa `oldPrice`). Quedan 8 s en pantalla en vez de 5,5 s y se repiten entre las novedades comunes. Dato nuevo en el producto: `heroPlus` (`""` | `"destacada"` | `"oferta"`); demo en `VERSION = 7` con migración.
  - **Decisión pendiente (Nahuel):** al pasar a Supabase, `heroPlus` es configuración de vitrina, no del Núcleo. Propuesta: guardarlo junto al orden de la portada (configuración de la tienda), sin columnas nuevas en `productos`.
- Pendiente de confirmar con el cliente: ciudad (se puso Tandil), WhatsApp real, horarios y redes.
- Panel (`admin.html`): solo paleta y logo de Raíces vía `css/admin-raices.css`, más el preset de color "Raíces" en Configuración. Tipografías y diseño del molde sin cambios.

Verificado en local (1366 px y 390 px): portada, catálogo, ficha, carrito, checkout con botón de WhatsApp, páginas informativas e ingreso al panel con el usuario demo.

## Bitácora

| Fecha | Qué pasó |
| --- | --- |
| 2026-12-20 | Rama `dietetica-raices`: novedades plus (destacada y oferta) en la portada y foto del plato recortada en círculo. |
| 2026-12-20 | Rama `dietetica-raices`: rediseño visual de la tienda con la identidad de Dietética Raíces. |
| 2026-12-20 | Fase 0 ya estaba completa en modo Demo. Se agregó la capa de arquitectura, los manuales para IA y la migración inicial del Núcleo. Fase 1 queda lista para arrancar. |
