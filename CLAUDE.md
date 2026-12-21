# Manual operativo para Claude Code y Grok Build

Este archivo es la guía de trabajo en el repo molde de INNA (`Inna_WebDietetica`).
Leelo entero antes de tocar código. Después leé `STATUS.md` y `SPEC.md`.

Idioma de trabajo: español rioplatense, claro y técnico.
No uses guiones largos. Usá dos puntos o guiones simples.

---

## 1. Qué es este repo

Es el **molde oficial** del producto de software de INNA para dietéticas y comercios similares.

Hoy hay dos capas que conviven:

1. **Demo estática que ya funciona** (Fase 0, completada).
2. **Capa de arquitectura y Núcleo SQL** para evolucionar sin reescribir la demo.

La demo no es un prototipo descartable. Es la UI que hay que conservar.

---

## 2. Qué ya existe hoy

### 2.1 Archivos reales

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Tienda online |
| `admin.html` | Panel de administración (`/admin` en Vercel por `cleanUrls`) |
| `css/styles.css` | Estilos de la tienda |
| `css/admin.css` | Estilos del panel |
| `js/data.js` | Semilla: `STORE`, `CATEGORIES`, `TAGS`, `PRODUCTS`, `REVIEWS` |
| `js/config.js` | Switch `mode: "demo" \| "supabase"` + URL y anon key (por defecto `demo`) |
| `js/config.example.js` | Plantilla documentada de `js/config.js` para producción |
| `js/db.js` | Capa `window.DB` (adaptadores Demo y Supabase) + `window.Bulk` + `window.NucleoMap` |
| `js/app.js` | Lógica de la tienda |
| `js/admin.js` | Lógica del panel |
| `js/calc.js` | Calculadora del panel |
| `js/scale.js` | Escala de interfaz |
| `vercel.json` | Sitio estático, `cleanUrls`, headers |
| `README.md` | Cómo correr y desplegar la demo |

No modifiques `index.html`, `admin.html`, `css/` ni `js/` salvo que la fase en curso lo pida de forma explícita. Este molde de arquitectura **no** cambia el comportamiento de la demo.

### 2.2 Funcionalidades ya implementadas (modo Demo)

- Tienda: marquesina, buscador, categorías, ofertas, fichas, filtros.
- Presentaciones 250 g / 500 g / 1 kg (y otras por producto).
- Venta suelta por peso (`bulk`, `perKg`, `kgPrice`, mínimo y paso en gramos).
- Carrito en `localStorage`.
- Checkout con envío o retiro, medio de pago y mensaje a WhatsApp.
- Pedido guardado con `DB.createOrder` en estado `sin_confirmar`.
- Panel: ingreso, resumen, productos, aumento masivo, ofertas, pedidos, caja de mostrador con ticket, clientes, categorías, etiquetas, portada, banners, reseñas, configuración white-label.
- Calculadora flotante en el panel.
- Stock por producto, log de movimientos, descuento al confirmar pedido, devolución al cancelar.
- Pedidos sin confirmar se cancelan solos según `autoCancelHours`.
- White-label: nombre, logo, colores, WhatsApp, dirección, horarios, envíos.

### 2.3 La capa adaptadora `js/db.js`

La tienda y el panel **nunca** leen ni escriben datos por su cuenta. Todo pasa por `window.DB`.

Adaptadores: Demo (por defecto) y Supabase (Fase 2). Se elige en `js/config.js`.

Demo:

- Arranca con `js/data.js`.
- Guarda cambios en `localStorage` (`sinter_demo_db`, `VERSION = 6`).
- Cada navegador tiene su copia. Sirve para mostrar el producto en la calle.
- "Restablecer demo" vuelve al estado original.
- Ingreso demo: dueño `demo@sinter.com` / `demo1234`; cajero `cajero@sinter.com` / `demo1234`.

Métodos actuales (todos devuelven promesas):

```
loadCatalog()
getProducts() / saveProduct(p) / saveProducts(list) / deleteProduct(id)
listPriceHistory() / addPriceHistory(e) / removePriceHistory(id)
getStore() / saveStore(patch)
getCategories() / saveCategories(list)
getTags() / saveTags(tags)
getReviews() / saveReviews(list)
listOrders() / createOrder(o) / updateOrder(id, patch)
adjustStock(id, delta, reason, ref) / listStockLog(id?)
getCustomerMeta() / saveCustomerMeta(clave, cambios)
login(email, pass) / logout() / currentUser()
getModules() / registerSale(venta) / voidSale(id, motivo)
getCashSummary() / closeCash({ counted, note }) / listCashCloses()
reset()
```

Supabase está enchufado **detrás** de esta misma interfaz (`crearSupabaseAdapter` en `js/db.js`).
Mientras el switch esté en `demo`, el comportamiento es el de siempre y no hay ninguna llamada a Supabase.
El mapeo producto demo <-> productos + variantes vive en `window.NucleoMap` y lo usan el adaptador y el generador del seed.

`window.Bulk` (también en `js/db.js`) calcula gramos, precio por kg y precio de venta suelta. La tienda y el panel lo usan. No lo dupliques en otro archivo.

### 2.4 Diferencias que vas a encontrar al pasar a backend

- Hoy el stock es un número por producto. En el Núcleo el stock vive en `variantes`.
- Hoy los estados del pedido son `sin_confirmar`, `nuevo`, `preparando`, `listo`, `entregado`, `cancelado`. En el Núcleo: `pendiente`, `pagada`, `preparando`, `entregada`, `cancelada`.
- Hoy confirmar el pedido descuenta stock. En el Núcleo eso es `registrar_venta` / `confirmar_pago_venta` / `cancelar_venta`.
- El adaptador traduce. La UI de la demo no se reescribe para parecerse al SQL.

Detalle del modelo: `ARQUITECTURA.md`.
Plan por fases: `SPEC.md`.
Estado vivo: `STATUS.md`.
Migración inicial: `supabase/migrations/0001_core_domain.sql`.

---

## 3. Stack oficial para evolucionar el molde

- **Frontend:** el actual. HTML + CSS + JS vanilla. Sin framework. Deploy estático gratis en Vercel, sin build complejo.
- **Backend:** Supabase detrás de `js/db.js`: PostgreSQL + RLS + RPC atómicas + Auth + Storage + Realtime + Edge Functions.
- **Modo Demo:** siempre disponible (`localStorage`) para demostraciones sin backend.
- **Switch:** configuración (`demo` vs `supabase`). Por defecto, `demo`, para no romper a quien abre el repo.

No introduzcas React, Vue, Next, bundlers ni un servidor Node propio salvo aprobación explícita de Nahuel.

---

## 4. Documentos que mandan

Orden de lectura al empezar una sesión:

1. `STATUS.md`: qué fase está abierta y qué ya funciona.
2. `SPEC.md`: entregable y criterios de aceptación de esa fase.
3. `ARQUITECTURA.md`: contrato del Núcleo y de los módulos.
4. Este archivo: reglas de trabajo.
5. El código real de la fase (`js/db.js` si vas a tocar datos).

Si un chat o un comentario contradice estos archivos, ganan estos archivos. Si el código de la demo contradice un resumen, gana el código.

---

## 5. Reglas prohibidas

1. **No reescribir** el frontend actual a un framework sin aprobación explícita.
2. **No mutar** `stock_actual` (ni el `stock` de la demo en un backend real) fuera de las RPC del Núcleo: `registrar_venta`, `confirmar_pago_venta`, `cancelar_venta`, `ajustar_stock`.
3. **No acoplar** módulos entre sí. Un módulo habla solo con el Núcleo.
4. **No guardar** datos de tarjetas (PAN, CVV, vencimiento, track, token de tarjeta).
5. **No omitir** la leyenda **"Documento no válido como factura"** en tickets o comprobantes mientras ARCA no esté activo.
6. **No agregar** al Núcleo columnas de Mercado Pago, WhatsApp o ARCA (Zero-Core-Migration).
7. **No romper** la demo: `index.html` y `admin.html` tienen que seguir andando en modo Demo.
8. **No ejecutar** dos fases a la vez. Una fase, un entregable, una verificación.
9. **No commitear** secretos, service role keys ni archivos `.env` con credenciales.
10. **No inventar** entidades o flujos que contradigan `ARQUITECTURA.md`.

---

## 6. Flujo obligatorio por sesión

1. Leer `STATUS.md` y `SPEC.md` antes de codear.
2. Confirmar la fase pedida. Si no te dijeron fase, preguntá o tomá la próxima abierta en `STATUS.md`. No adelantes fases.
3. Ejecutar **una sola fase**.
4. Verificar en el navegador local:

```bash
python3 -m http.server 8000
```

Abrir `http://localhost:8000` (tienda) y `http://localhost:8000/admin.html` (panel).
En modo Demo, recorrer el flujo que la fase toque: catálogo, carrito, checkout, panel.

5. Si la fase toca SQL, validar la migración (sintaxis, RLS, RPC) antes de darla por lista.
6. Actualizar `STATUS.md` con lo hecho, lo que falta y cómo se verificó.
7. Al cerrar: proponer commit y push. No dejes la fase a medias sin decir qué falta.

Mensaje de commit: claro, en español o inglés técnico, describiendo el porqué.

---

## 7. Cómo trabajar cada fase (resumen)

- **Fase 0:** ya está. No la reimplementes.
- **Fase 1:** aplicar `0001_core_domain.sql`, proyecto Supabase, Auth, RLS, Storage, seed. La UI puede seguir en Demo.
- **Fase 2:** adaptador Supabase detrás de `window.DB`, switch `demo` | `supabase`, Realtime en `/admin`. La UI no se rediseña.
- **Fase 3:** POS `VentasMostrador` en el panel, `canal = mostrador`, ticket con la leyenda legal de Etapa 1.
- **Fase 4:** pedidos WhatsApp persistidos con `registrar_venta`, confirmar cobro o cancelar desde el panel.
- **Fase 5:** `PagosOnline` con tabla propia, Edge Function, webhook idempotente, sandbox primero.
- **Fase 6:** `FacturacionARCA` con `comprobantes_legales`, `wsfev1`, PDF en Storage.

Criterios de aceptación detallados: `SPEC.md`.

---

## 8. Mapa mental del Núcleo (para no desviarte)

- Todo producto tiene al menos una variante.
- Precio, SKU, IVA y stock viven en la variante.
- Venta suelta = variante `es_suelto` + `cantidad` en gramos (u otra unidad base).
- El ledger `movimientos_stock` no se edita.
- Una venta tiene `canal` y `estado`. El canal no agrega columnas al Núcleo.
- Los módulos se prenden con `modulos_activos`.

---

## 9. Verificación mínima de la demo (siempre)

Aunque la fase sea de backend, antes de cerrar:

1. `http://localhost:8000` carga el catálogo.
2. Se puede abrir una ficha, elegir presentación o gramos, y agregar al carrito.
3. El checkout arma el pedido y el botón de WhatsApp sigue presente.
4. `http://localhost:8000/admin.html` permite entrar con las credenciales demo.
5. El panel lista productos y pedidos.
6. "Restablecer demo" sigue existiendo.

Si algo de esto se rompió, la fase no está terminada.

---

## 10. Contacto de producto

Dueño del producto y de las aprobaciones de stack: **Nahuel**.
Si una decisión cambia el frontend, el modelo del Núcleo o una regla prohibida, no la tomes solo: dejala escrita en `STATUS.md` y pedí aprobación.
