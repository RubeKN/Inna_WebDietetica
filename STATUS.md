# STATUS: estado vivo del molde INNA

Última actualización: 2026-12-21
Repo: `RubeKN/Inna_WebDietetica`
Producto: molde oficial del software de INNA para dietéticas.

Este archivo es la primera lectura de cada sesión, junto con `SPEC.md`.

---

## Rama `libre-almacen-natural-caja` (demo de la caja, 21/12/2026)

Sale de `libre-almacen-natural` y suma la caja de `local-vs-online`. **No se mergea a ninguna otra rama.** Corre entera en modo Demo: sin servidor, sin ARCA y sin cobros online.

Cómo abrirla: `python3 -m http.server 8000` y entrar a http://localhost:8000/admin.html#/caja. "Completar dueño" o "Completar empleado" cargan el acceso.

**Alcance de la demo**

- Vender por unidad, por gramos o por importe ("$3.000 de almendras"), con buscador y teclado (Enter agrega, F2 cobra).
- Cobrar en efectivo con vuelto, transferencia, Cuenta DNI, QR, débito y crédito.
- Ticket para rollo de 58 u 80 mm con "Documento no válido como factura".
- El stock baja al cobrar. Lo suelto descuenta el peso exacto (antes redondeaba a paquetes de 250 g).
- Pedidos web: entran sujetos a disponibilidad y no tocan el stock. Se cobran desde la caja o desde Pedidos, y recién ahí baja el stock. La venta y el pedido quedan ligados para no contar dos veces.
- Cierre: total por medio de pago, cambio inicial y aviso de cuánto sobra o falta.

**Archivos:** `js/admin.js` (caja, ticket, cierre, pedidos), `js/db.js` (adaptador Demo y `Bulk.units`), `css/caja-libre.css` (nuevo), textos del checkout en `js/app.js`, `tests/regresion_demo.py`.

**Falta para llevarlo a Supabase** (hoy solo existe en el adaptador Demo): columna de cambio inicial en el cierre, `paga` y `vuelto` en la venta, ligar pedido web con venta de mostrador, stock con decimales y que confirmar un pedido no reserve stock. En modo Supabase el botón "Pedidos web" y el cambio inicial no se muestran.

**Segunda vuelta:** pago combinado, retiros de efectivo, devoluciones y ventas en espera.

---

## Fases

| Fase | Nombre | Estado | Notas |
| --- | --- | --- | --- |
| 0 | Demo estática | **Completada** (modo Demo) | Tienda + panel sobre `localStorage` |
| 1 | Cimientos de backend (Core Supabase) | **Completada en código** (falta aplicar en el proyecto real) | `0001` + `0002`, `seed.sql`, pruebas locales en verde |
| 2 | Adaptador `js/db.js` real + Realtime | **Completada en código** (falta probar contra el proyecto real) | Switch en `js/config.js`, adaptador Supabase, `0003`, pruebas de integración |
| 3 | Módulo `VentasMostrador` (POS) | **Completada en código** | Sección "Caja" en `/admin`, `0005`, ticket con leyenda legal, alertas de stock mínimo |
| 4 | Módulo `CheckoutWhatsApp` en producción | **Completada en código** | `0004`, tabla propia `pedidos_whatsapp`, pruebas SQL e integración |
| 5 | Etapa 2: `PagosOnline` / Mercado Pago | **Preparada** (falta sandbox con credenciales) | `0006` + Edge Functions `mp-crear-preferencia` y `mp-webhook` |
| 6 | Etapa 2: `FacturacionARCA` | **Preparada** (falta wsfev1 con certificados) | `0007`: comprobante 1:1, tipo A/B/C e IVA por alícuota |

**Próximo paso:** aplicar todo en el proyecto Supabase real (ver "Pasos manuales en Supabase" al final) y probar con datos reales. Después, Fase 5 / Fase 6 (necesitan credenciales de Mercado Pago y certificados de ARCA).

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

## Fase 1: completada en código

Objetivo: aplicar el Núcleo en Supabase, Auth, RLS, Storage y seed de la dietética piloto.
La UI sigue en modo Demo (esta fase no toca `index.html`, `admin.html`, `css/` ni `js/`).

Checklist:

- [ ] Proyecto Supabase creado o vinculado (paso manual, ver "Pasos manuales en Supabase")
- [x] Migraciones `0001_core_domain.sql` + `0002_catalogo_storage.sql` listas y probadas
- [x] Roles `dueno` / `cajero` en `comercio_usuarios` + `vincular_usuario_comercio()`
- [x] RLS verificado por `comercio_id` (con un segundo comercio de otro rubro)
- [x] Bucket de Storage `catalogo`, path por `comercio_id`, escritura solo del dueño
- [x] Seed de la dietética piloto (`supabase/seed.sql`, generado desde `js/data.js`)
- [x] Demo local intacta (no se tocó la UI)
- [x] `STATUS.md` actualizado

### Qué se agregó

| Archivo | Qué hace |
| --- | --- |
| `supabase/migrations/0002_catalogo_storage.sql` | Seguridad de funciones, campos de catálogo, stock compartido, idempotencia con lock, catálogo público, Storage, alta de usuarios |
| `supabase/seed.sql` | Comercio piloto `11111111-1111-4111-8111-111111111111` + 40 productos y sus variantes. Stock inicial por ledger |
| `supabase/tools/generar_seed.mjs` | Regenera el seed desde `js/data.js` usando `window.Bulk` (mismos precios que la tienda) |
| `supabase/tests/00_supabase_stub.sql` | Imita lo mínimo de Supabase en un PostgreSQL local (roles, `auth.uid()`, Storage, permisos por defecto) |
| `supabase/tests/01_fase1.sql` | 15 pruebas de aceptación |
| `supabase/tests/run_local.sh` | Base nueva + stub + migraciones + seed + pruebas |
| `tests/regresion_demo.py` | Regresión de la demo en Chrome headless (catálogo, presentación, suelto, checkout, WhatsApp, panel), falla con errores de consola |

### Hallazgo de seguridad corregido en 0002

En Supabase, toda función nueva de `public` nace ejecutable por `anon` y `authenticated`.
Con solo `0001`, cualquiera con la `anon` key podía llamar a `nucleo_aplicar_movimiento`
por `/rest/v1/rpc/` (es `SECURITY DEFINER` y no verifica usuario) y mover stock de cualquier comercio.
`0002` revoca la ejecución de todas las funciones internas. La prueba 3 lo verifica con los permisos por defecto de Supabase.

### Decisiones tomadas (pendientes de aprobación de Nahuel)

Cambian el modelo del Núcleo de forma aditiva (columnas nulas o con default, sin romper `0001`):

1. **Stock compartido `variantes.stock_de`**: las presentaciones de un producto fraccionable (250 g, 500 g, 1 kg, suelto) descuentan del mismo bolsón, como hoy en la demo. Sin esto, cada presentación tenía su propio stock y vender 1 kg no bajaba el de 250 g. En ropa no se usa (cada talle tiene su stock).
2. **`productos.numero`**: número corto por comercio. La tienda y el panel usan ids numéricos (`#/productos/12`); así no hay que reescribir la UI.
3. **`productos.atributos` (JSON)**: guarda lo visual de la demo (etiquetas, destacado, novedad, mínimo y paso del suelto, precio por kg de referencia). Precio y stock siguen en `variantes`.
4. **`variantes.orden` y `variantes.precio_anterior`**: orden de presentaciones y precio tachado de ofertas.
5. **`registrar_venta` dividida** en `nucleo_registrar_venta` (interna, sin chequeo de usuario, no expuesta) + la RPC pública de siempre. Permite que un módulo con su propio control de acceso (el checkout público de la Fase 4) registre ventas sin duplicar la lógica.

### Cómo verificar en local (sin Supabase)

```bash
# PostgreSQL 14+ corriendo; el script crea la base inna_test
PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run_local.sh
```

Pruebas en verde (2026-12-20, PostgreSQL 16): tablas, seed, permisos de anon, catálogo público sin costos,
RLS entre comercios, cajero sin edición de catálogo, venta sin stock sin restos, idempotencia,
venta suelta del mismo bolsón, reserva + pago + cancelación, `ajustar_stock`, ledger inmutable,
Zero-Core-Migration, Storage por comercio y dueño, integridad de `stock_de`.

### Notas para revisar antes de producción

- Alícuota de IVA: el seed carga 21% en todo. Revisar por producto antes de activar ARCA (Fase 6).
- Precio del suelto: el Núcleo cobra precio por gramo × gramos (al centavo). La tienda redondea el total a $10. Puede haber unos pesos de diferencia entre el mensaje de WhatsApp y la venta registrada.

---

## Fase 2: completada en código

Objetivo: enchufar Supabase detrás de `window.DB` sin rediseñar la UI.

### Qué se agregó

| Archivo | Qué hace |
| --- | --- |
| `js/config.js` | Switch `mode: "demo"` (por defecto). Sin credenciales. Se carga antes de `js/db.js` |
| `js/config.example.js` | Plantilla para producción con `mode: "supabase"`, URL, anon key y comercio |
| `js/db.js` | `NucleoMap` (mapeo demo <-> productos + variantes) y adaptador Supabase con los 30 miembros de `window.DB`. El adaptador Demo no cambió |
| `supabase/migrations/0003_adaptador_panel.sql` | `guardar_producto`, `eliminar_producto`, `guardar_configuracion`, `mi_comercio` y Realtime (`ventas`, `variantes`, `eventos_nucleo`) |
| `tests/adaptador_supabase.mjs` + `tests/lib/supabase_falso.mjs` | Integración del adaptador contra PostgreSQL local con las migraciones, el seed, RLS y permisos reales |
| `index.html`, `admin.html` | Solo se agregó `<script src="js/config.js">` antes de `db.js` (y versión de caché) |
| `js/admin.js` | 2 líneas: en modo Supabase oculta "Restablecer demo", el cartel "Modo demo" y el recuadro de acceso de demostración |

### Cómo funciona el switch

- `mode: "demo"`: igual que siempre, cero llamadas a Supabase.
- `mode: "supabase"` con URL + anon key + comercio: adaptador real. La librería `supabase-js` se carga sola desde jsDelivr.
- Fallback seguro a demo (con aviso en consola) si falta algo, si quedó el texto de ejemplo, o si la clave es `service_role` / `sb_secret_...`.

### Cómo traduce el adaptador

- Tienda sin sesión: `catalogo_publico` (solo lectura, sin costos). Panel: tablas con RLS + RPC.
- Producto demo <-> producto + variantes (`NucleoMap`): presentaciones en g usan factor en gramos y comparten el bolsón de la principal; el suelto es una variante `es_suelto` con precio por gramo. Lo visual viaja en `atributos.ui`. Si un precio se cambia desde otra herramienta, el panel muestra el del Núcleo.
- Stock: `adjustStock` -> `ajustar_stock` sobre la variante titular (reposición = entrada, ajuste = entrada/salida, sin bajar de 0). Los ajustes que el panel hace al confirmar/cancelar pedidos se ignoran: en Supabase el stock de pedidos lo mueven las RPC de ventas.
- Fotos, logo y banners nuevos (data URL) se suben a Storage en `<comercio_id>/productos/` o `<comercio_id>/tienda/`.
- Configuración de tienda, categorías, etiquetas, reseñas, historial de aumentos y notas de clientes: `comercios.configuracion`, una clave por escritura (`guardar_configuracion`). Las etiquetas se guardan como lista de pares porque `jsonb` no conserva el orden de las claves.
- Pedidos: `listOrders` lee `ventas` + `detalle_venta` (+ datos del módulo CheckoutWhatsApp cuando exista). `createOrder` y `updateOrder` llaman a las RPC del módulo (Fase 4).
- Realtime: con sesión, el panel se suscribe a `ventas`, `variantes` y `pedidos_whatsapp` del comercio y reutiliza el refresco que la demo ya hace con el evento `storage` (sin tocar la UI).
- Login real con Supabase Auth + pertenencia al comercio (`mi_comercio`). Un usuario de otro comercio no entra.

### Verificación (2026-12-20)

- `tests/adaptador_supabase.mjs`: misma interfaz que Demo, switch y fallbacks, catálogo de Supabase idéntico al de la demo en los 40 productos, login, edición y alta de productos (foto a Storage, stock inicial por ledger), ajustes de stock y ledger, aumento masivo, pausa, baja lógica, quitar presentación, configuración, pedidos desde `ventas`, Realtime simulado, cajero sin permisos de catálogo, y que `db.js` no escribe tablas ni stock directo.
- `tests/regresion_demo.py`: demo intacta y sin errores de consola.
- `supabase/tests/run_local.sh`: Fase 1 sigue en verde.

Criterios de aceptación:

1. La interfaz no pierde métodos: **ok**.
2. Modo Demo igual que la Fase 0: **ok** (regresión automática).
3. Modo Supabase: catálogo, productos, pedidos y login: **ok contra PostgreSQL local**; falta repetirlo contra el proyecto real.
4. Pedido de la tienda que aparece en `/admin` por Realtime: **ok** desde la Fase 4 (Realtime sobre `pedidos_whatsapp` y `ventas`).
5. `ajustar_stock` reflejado en el panel por Realtime: **ok** (suscripción a `variantes`; probado con evento simulado).
6. Recargar la tienda no pierde el modo Demo: **ok** (el modo sale de `js/config.js`).

### Limitaciones conocidas

- Lo probé con un cliente Supabase falso que corre SQL real (RLS, RPC y permisos de verdad). No se probó la capa HTTP de PostgREST ni Realtime real: hay que hacer una pasada con el proyecto creado.
- Productos con stock propio por variante (ej. talles): el panel actual muestra un solo stock por producto (el de la primera variante). El Núcleo lo soporta; falta UI para editar stock por talle.
- Si Supabase o jsDelivr no responden, la tienda no muestra el catálogo (no cae a la demo a propósito, para no mostrar precios viejos).

## Fase 3: completada en código

Objetivo: cobrar en el local desde `/admin`, con stock en vivo.

### Qué se agregó

| Archivo | Qué hace |
| --- | --- |
| `js/admin.js` | Sección **Caja**: buscador, presentaciones y gramos sueltos, cantidades, descuento, medio de pago, cobrar y ticket imprimible. Alertas de stock bajo. Campo "Avisar con stock bajo en" en el producto. Leyenda legal también en la hoja impresa del pedido |
| `css/admin.css` | Estilos de la caja y del ticket (impresión en ancho de ticketera, 72 mm) |
| `js/db.js` | `getModules()` y `registerSale()` en los dos adaptadores. Stock mínimo en el mapeo |
| `supabase/migrations/0005_modulo_ventas_mostrador.sql` | Tabla del módulo `ventas_mostrador` (ticket, medio de pago, cajero), `mostrador_cobrar` y `fijar_stock_minimo` |
| `supabase/tests/03_fase3.sql` | Pruebas SQL del módulo |

### Cómo funciona

- Cada cobro: `registrar_venta` con `canal = mostrador`, sin reserva y pagada (después pasa a `entregada`: la mercadería sale en el acto). El ticket lleva número correlativo por comercio.
- Reintentar el mismo cobro (doble clic, corte de red) usa la misma clave de idempotencia: no duplica.
- Ticket: nombre y dirección del comercio, ítems, descuento, total, medio de pago y **"Documento no válido como factura"** mientras `facturacion_arca` esté apagado.
- Stock bajo: el comercio carga por producto en qué cantidad quiere el aviso (en Supabase va a `variantes.stock_minimo` de la titular y dispara `stock.bajo`). Si no carga nada, el panel avisa como siempre (menos de 20).
- En modo Demo la caja también anda (todo en el navegador), para mostrarla en la calle.
- El aumento masivo de precios ya existente sigue igual y en Supabase actualiza `variantes.precio_venta` (probado en la Fase 2).

### Verificación (2026-12-20)

1. Una venta de mostrador crea `ventas` + `detalle_venta` + movimientos `salida`: **ok**.
2. El ticket muestra "Documento no válido como factura": **ok** (también en la regresión automática).
3. Sin stock la venta no se registra: **ok**.
4. Un producto bajo mínimo aparece en la alerta del panel (y se emite `stock.bajo`): **ok**.
5. Con el flag apagado la caja se rechaza y el checkout WhatsApp y la tienda siguen andando: **ok**.
6. El POS no llama a CheckoutWhatsApp, PagosOnline ni FacturacionARCA: **ok** (`mostrador_cobrar` solo usa el Núcleo).

### Pendiente

- No hay pantalla para prender o apagar módulos: el seed piloto deja la caja prendida y se cambia en `comercios.modulos_activos` desde Supabase.
- Cierre de caja (arqueo diario por medio de pago) no está pedido en la SPEC; con la tabla `ventas_mostrador` es directo agregarlo.

## Fase 6: preparada sin certificados

**No está cerrada**: falta la integración con ARCA (WSAA + `wsfev1`), que necesita certificado de homologación, CUIT y punto de venta electrónico.

`supabase/migrations/0007_modulo_facturacion_arca.sql` + `supabase/tests/05_fase6.sql`:

- Tabla propia `comprobantes_legales`, `venta_id` único (un reintento no genera dos comprobantes).
- Escucha `venta.pagada` del Núcleo (no llama a PagosOnline ni a WhatsApp) y, con `facturacion_arca` activo, deja el comprobante `pendiente_cae`.
- Tipo: monotributo = **C**; responsable inscripto = **A** si el cliente es RI con CUIT, si no **B**. Importes por alícuota desde el snapshot de `detalle_venta` (precios finales con IVA); el descuento se reparte en proporción y el envío va al 21%.
- `facturacion_registrar_cae` (solo `service_role`): guarda número, CAE, vencimiento y PDF; un CAE otorgado no se pisa.
- Un error de facturación **no bloquea el cobro** (probado).
- Con el módulo apagado no se prepara nada y todo ticket sigue con "Documento no válido como factura".

Falta para cerrarla: Edge Function que tome los `pendiente_cae`, pida el ticket a WSAA, consulte el último número autorizado, llame a `FECAESolicitar` en `wsfev1`, genere el PDF en Storage (`<comercio_id>/comprobantes/`) y llame a `facturacion_registrar_cae`. Revisar las alícuotas de IVA del catálogo (el seed carga 21% en todo) y las percepciones IIBB / ARBA, que no están calculadas.

## Local vs online (mejora de la Fase 3)

Pedido del usuario: distinguir bien lo que se vende online de lo que se vende en el local, y una caja más completa y prolija.

### Qué cambió

- **Menú en bloques:** Inicio · **Local** (Caja, Ventas del local, Cierre de caja) · **Tienda online** (Pedidos, Clientes, Portada, Reseñas) · **Catálogo** (Productos, Aumento de precios, Ofertas, Categorías, Etiquetas) · Configuración. Pedidos muestra solo lo online.
- **Inicio:** ventas de hoy y de 30 días separadas en Online y Local, y una tarjeta por canal con el total del mes y su porcentaje.
- **Movimientos de stock:** cada uno marcado **Local**, **Online** o **Ajuste**.
- **Caja a pantalla completa** (modo mostrador): barra con quién atiende y la hora, buscador grande, categorías, tarjetas con presentaciones y gramos sueltos, ticket fijo a la derecha, medios de pago, cobro con `Ctrl + Enter`. En el celular, una barra fija con el total lleva a la venta.
- **Ticket** con "Atendió: <nombre>".
- **Ventas del local:** caja abierta y todas, reimprimir ticket, **anular** (solo el dueño, antes del cierre; el stock vuelve por `cancelar_venta`).
- **Cierre de caja:** totales por medio de pago y por cajero, efectivo esperado vs contado con la diferencia, nota, comprobante interno imprimible e historial de cierres.
- **Empleados:** rol **cajero**. Entra directo a la caja; ve solo el bloque Local y Pedidos, sin acceso a precios, catálogo ni configuración. En la demo: `cajero@sinter.com` / `demo1234`.

### Datos

- `0005_modulo_ventas_mostrador.sql` (todavía no aplicada en ningún proyecto, se ajustó en el lugar): `ventas_mostrador` guarda quién atendió, cierre y anulación; tabla `cierres_caja`; `mostrador_anular`, `mostrador_resumen`, `mostrador_cerrar_caja`. Las ventas del local quedan `pagada` en el Núcleo (antes `entregada`) para poder anularlas con `cancelar_venta`.
- `js/db.js`: `voidSale`, `getCashSummary`, `closeCash`, `listCashCloses` en los dos adaptadores; `canal` en `listStockLog`; usuario cajero en la demo.

### Decisiones (fáciles de cambiar)

- Anular una venta: solo el dueño, y antes del cierre de caja.
- Cerrar la caja: dueño o cajero. Un cierre a la vez por comercio.

### Verificación (2026-12-20)

SQL (anular, permisos, resumen, cierre, diferencia, venta de caja cerrada no se anula), adaptador Supabase (cajero en el ticket, canal en movimientos, anular devuelve stock, cierre) y regresión de la demo (ventas del local, cierre, cajero sin catálogo): todo en verde.

## Fase 5: preparada sin credenciales

Hecho todo lo que no necesita una cuenta de Mercado Pago. **No está cerrada**: el criterio 7 (sandbox verificado) necesita credenciales de prueba.

| Archivo | Qué hace |
| --- | --- |
| `supabase/migrations/0006_modulo_pagos_online.sql` | Tabla propia `pagos_online`, `pagos_procesar_pago` (idempotente, solo `service_role`), `pagos_datos_venta`, `pagos_registrar_preferencia`. `confirmar_pago_venta` pasa a núcleo interno + RPC (mismo contrato), como `cancelar_venta` en 0002 |
| `supabase/functions/mp-crear-preferencia/index.ts` | Arma el link de pago con el total de la venta del Núcleo (no del navegador); `external_reference` = venta |
| `supabase/functions/mp-webhook/index.ts` | Valida `x-signature`, consulta el pago a la API de Mercado Pago y recién ahí llama a `pagos_procesar_pago` |
| `supabase/functions/_shared/firma_mp.ts` | Validación HMAC de la firma, en tiempo constante, con tolerancia de tiempo |
| `supabase/tests/04_fase5.sql`, `tests/firma_mp.test.mjs` | Pruebas |

Criterios:

1. Cero columnas nuevas en el Núcleo: **ok**.
2. Cero datos de tarjeta (se guarda una lista blanca de campos del pago): **ok** (probado con un pago que trae tarjeta y pagador).
3. Webhook repetido no confirma dos veces ni mueve stock: **ok**.
4. Firma inválida se rechaza: **ok** en la prueba de la firma; falta con un webhook real.
5. Consulta a la API del proveedor antes de dar el pago por bueno: **en código** (`mp-webhook`); falta probarlo contra Mercado Pago.
6. Con el flag apagado, WhatsApp y la caja siguen: **ok**.
7. Sandbox verificado: **pendiente** (necesita credenciales de prueba).

Decisiones: un pago **aprobado por menos del total** no confirma la venta (queda registrado como `monto_insuficiente`). Un pago **rechazado** no cancela el pedido (el cliente puede reintentar con otra tarjeta); sí lo cancelan `cancelled` y `expired`. Si llega un pago aprobado de una venta ya cancelada, queda marcado `venta_cancelada_requiere_devolucion` para devolverlo a mano.

Falta para cerrarla: cuenta de Mercado Pago con credenciales de prueba, `supabase secrets set MP_ACCESS_TOKEN=... MP_WEBHOOK_SECRET=... SITE_URL=... MP_SANDBOX=true`, deploy de las dos funciones con `--no-verify-jwt`, configurar el webhook en Mercado Pago apuntando a `.../functions/v1/mp-webhook`, y un botón "Pagar con Mercado Pago" en el checkout de la tienda (cambio de UI a decidir).

## Fase 4: completada en código

Objetivo: que el pedido online deje de vivir solo en `localStorage`.

### Qué se agregó

| Archivo | Qué hace |
| --- | --- |
| `supabase/migrations/0004_modulo_checkout_whatsapp.sql` | Tabla del módulo `pedidos_whatsapp` (sin columnas nuevas en el Núcleo), `whatsapp_crear_pedido` (tienda sin sesión) y `whatsapp_actualizar_pedido` (panel), Realtime |
| `js/db.js` | `createOrder` / `updateOrder` / `listOrders` en modo Supabase usan el módulo. Las ventas de otros canales usan las RPC del Núcleo |
| `supabase/tests/02_fase4.sql` | Pruebas SQL del módulo |
| `tests/adaptador_supabase.mjs` | Flujo tienda -> panel con los mismos objetos que arman `app.js` y `admin.js` |

`js/app.js` y `js/admin.js` no cambiaron para esta fase.

### Flujo

1. Checkout: `whatsapp_crear_pedido` valida datos mínimos, registra el cliente (nombre y teléfono; la dirección queda en el pedido) y, si `reservar_stock_whatsapp` está activo (por defecto sí), registra la venta `pendiente`, `canal = whatsapp`, con reserva de stock por `nucleo_registrar_venta`.
2. El link `wa.me` y el código del pedido se siguen mostrando igual que hoy (la tienda no cambió).
3. Panel: los estados de la demo (`sin_confirmar` ... `entregado`, `cancelado`) los guarda el módulo. El Núcleo se sincroniza solo con sus operaciones: cobrar = `confirmar_pago_venta` (la reserva pasa a salida), preparando/listo = `preparando`, entregado = `entregada`, cancelar = `cancelar_venta` (libera la reserva o devuelve el stock).
4. El descuento por transferencia lo calcula el servidor con la configuración del comercio. El envío se acota al mayor costo configurado. No se confía en los importes del navegador.

### Decisiones tomadas (pendientes de aprobación de Nahuel)

- **Sin stock al hacer el pedido:** el pedido igual llega al panel, sin venta y marcado `sinStock`. La venta (con reserva) se registra cuando el comercio lo confirma; si sigue sin stock, la confirmación falla con "No hay stock suficiente". Así el cliente que ya mandó el WhatsApp no queda invisible para el comercio.
- **Reserva apagada (`reservar_stock_whatsapp = false`):** el Núcleo no tiene "venta pendiente sin mover stock" (registrar sin reserva hace salida). En ese caso la venta se registra al confirmar el pedido, no en el checkout.
- **Reabrir un pedido cancelado** registra una venta nueva; la cancelada queda en la historia (`datos.ventas_anteriores`).
- **Desmarcar el pago:** el Núcleo no vuelve atrás un cobro. El panel lo muestra como pendiente y queda registrado en `datos.pago_desmarcado_en`.
- **Entregar sin cobrar:** el panel lo permite como la demo; en el Núcleo la venta queda `pendiente` (con reserva) hasta que se marque el pago, y ahí pasa directo a `entregada`.
- **Anti abuso del checkout público:** máximo 5 pedidos sin confirmar por teléfono por hora y 30 pedidos por minuto por comercio. Ítems máximo 60.

### Verificación (2026-12-20)

`supabase/tests/02_fase4.sql` y `tests/adaptador_supabase.mjs` en verde:

1. El checkout crea una venta `pendiente` con `canal = whatsapp`: **ok**.
2. Con reserva activa, el disponible baja con movimiento `reserva`: **ok**.
3. Cobrar pasa a `pagada` y convierte la reserva en salida (sin descontar dos veces): **ok**.
4. Cancelar deja la venta `cancelada` y restituye el disponible (también si ya estaba cobrada): **ok**.
5. Reintentar el mismo checkout no duplica la venta: **ok**.
6. Mensaje de WhatsApp y código como hoy: **ok** (la tienda no cambió; regresión automática).
7. Con el switch en `demo` sigue todo en `localStorage`: **ok**.

Extra: anon no lee pedidos ni cambia estados, producto inexistente o teléfono inválido no dejan nada a medias, módulo apagado rechaza el checkout sin romper el catálogo, cero columnas nuevas en el Núcleo.

### Pendiente

- La tienda ignora los errores de `createOrder` (comportamiento de la demo): si el servidor rechaza un pedido (por ejemplo, módulo apagado), el cliente igual ve el WhatsApp. Mostrar ese error es un cambio de UI que conviene decidir.
- La cancelación automática de pedidos sin confirmar corre cuando alguien abre el panel (como en la demo). Una tarea programada en el servidor queda para más adelante.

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

Todas las pruebas juntas (SQL, adaptador, firma de Mercado Pago y demo en el navegador):

```bash
PGHOST=... PGPORT=... PGUSER=postgres tests/correr_todo.sh
```

Solo la demo (requiere `pip install playwright` y Chrome o `playwright install chromium`):

```bash
python3 -m http.server 8000 &
python3 tests/regresion_demo.py
```

A mano:

1. `python3 -m http.server 8000`
2. Abrir la tienda, agregar un producto y un suelto por gramos.
3. Completar checkout y ver el código de pedido + botón de WhatsApp.
4. Entrar al panel con las credenciales demo.
5. Ver el pedido en Pedidos y un producto en Productos.
6. Confirmar que `index.html`, `admin.html`, `css/` y `js/` no cambiaron si la sesión era solo de documentación o backend.

---

## Rama `libre-almacen-natural` (cliente: Libre Almacén + Natural, Tandil)

Sale de `main`. Demo para presentar al cliente: cambia la capa visual y los textos de marca; la lógica, `window.DB` y el Núcleo quedan igual.

- `css/libre.css`: identidad de Libre sobre el molde. Paleta tomada de su pieza de marca (hueso, verde bosque, pino, ola, mostaza). Titulares en Archivo ancho con desgaste (filtro SVG `#gastado`, como el sello del logo) y segunda voz en Fraunces cursiva, como sus historias.
- `fonts/`: Archivo y Fraunces variables, servidas desde el sitio.
- `img/libre/`: logo recortado de su pieza (insignia, palabra LIBRE, versión horizontal, en verde y hueso), favicon e ilustraciones planas propias (pino, ola, montaña, gaviotas, cordillera, borde de ola).
- Portada: el producto va dentro de una insignia con texto en arco ("ALMACÉN + NATURAL" / "NUEVO INGRESO"), entre la ola, el pino y la montaña. La foto queda recortada en círculo.
- Inicio: banda "Somos más que un almacén, somos una elección de vida" (su frase), comentarios con borde de ola y pie con cordillera.
- `js/app.js`: marquesina con sus mensajes, insignia de la portada, banda del manifiesto, texto de "Nosotros" y etiquetas de botones.
- `js/db.js` y `js/data.js`: nombre, frase, colores, Tandil, Instagram real y 10% OFF por transferencia; clave propia de `localStorage` (`libre_demo_db`).
- Panel: solo paleta y logo (`css/admin-libre.css`) y preset de color "Libre".
- **Novedades plus** (igual que en la rama de Raíces): en Portada cada novedad puede ser "destacada" (postal en verde bosque, aro mostaza, "Elegido por Libre") u "oferta" (postal mostaza con el descuento en una estrella y "14% OFF" en el aro). Quedan 8 s y se repiten entre las comunes. Dato nuevo `heroPlus` en el producto; demo `VERSION = 7` con migración.
  - **Decisión pendiente (Nahuel):** al pasar a Supabase, `heroPlus` va con la configuración de la portada, no como columna del Núcleo.
- Pendiente de confirmar con el cliente: dirección exacta, horarios, WhatsApp real y si el 10% también aplica en efectivo en la web (hoy el checkout lo descuenta solo por transferencia).

Verificado en local (1366 px y 390 px): portada, catálogo, ficha, carrito, checkout con botón de WhatsApp, "Nosotros" e ingreso al panel con el usuario demo.

## Bitácora

| Fecha | Qué pasó |
| --- | --- |
| 2026-12-21 | WhatsApp fijo al 249 437-1168 (`5492494371168`) en toda la tienda; antes estaba el número de ejemplo del molde. |
| 2026-12-20 | Rama `libre-almacen-natural`: identidad visual de Libre Almacén + Natural para la demo. |
| 2026-12-20 | Fase 0 ya estaba completa en modo Demo. Se agregó la capa de arquitectura, los manuales para IA y la migración inicial del Núcleo. Fase 1 queda lista para arrancar. |
| 2026-12-20 | Fase 1 completada en código: `0002` (seguridad, catálogo, stock compartido, Storage), seed piloto, pruebas locales en verde. Falta aplicarla en el proyecto Supabase real (paso manual). |
| 2026-12-20 | Fase 2 completada en código: switch `js/config.js`, adaptador Supabase en `js/db.js`, `0003`, pruebas de integración y regresión de la demo en verde. El criterio 4 se cierra con la Fase 4. |
| 2026-12-20 | Fase 4 completada en código: módulo CheckoutWhatsApp (`0004`), pedidos de la tienda persistidos con reserva, cobro y cancelación desde el panel por el Núcleo. |
| 2026-12-20 | Fase 3 completada en código: Caja de mostrador en `/admin` (`0005`), ticket con leyenda legal, alertas de stock mínimo. Funciona en Demo y en Supabase. |
| 2026-12-20 | Fase 5 preparada sin credenciales: `0006`, Edge Functions de Mercado Pago y pruebas; falta el sandbox. |
| 2026-12-20 | Fase 6 preparada sin certificados: `0007`, comprobante 1:1 al escuchar `venta.pagada`; falta wsfev1. |
| 2026-12-20 | Local vs online: menú en bloques, inicio y movimientos por canal, caja a pantalla completa, ventas del local con anulación, cierre de caja, rol cajero. |

---

## Pasos manuales en Supabase (para prender producción real)

Son los únicos pasos que no se pueden hacer desde el repo. Unos 10 minutos.

1. **Crear el proyecto** en supabase.com (región São Paulo). Guardar la contraseña de la base.
2. **Correr las migraciones y el seed**: en *SQL Editor*, pegar y ejecutar uno por uno, en este orden, el contenido de
   `supabase/migrations/0001_core_domain.sql` ... `0007_modulo_facturacion_arca.sql`, y después `supabase/seed.sql`.
   (Con la CLI: `supabase link` + `supabase db push` + `psql "<cadena de conexión>" -f supabase/seed.sql`.)
3. **Cerrar el alta pública de usuarios**: *Authentication > Sign In / Providers > Email*: desactivar "Allow new users to sign up".
   Nadie entra sin estar vinculado a un comercio, pero así no se crean cuentas sueltas.
4. **Crear el usuario dueño**: *Authentication > Users > Add user* (email + contraseña, marcar "Auto Confirm User").
   Después, en *SQL Editor*:
   `SELECT vincular_usuario_comercio('tu-email@ejemplo.com', '11111111-1111-4111-8111-111111111111', 'dueno');`
5. **Pegar URL y anon key**: *Project Settings > API*: copiar *Project URL* y la clave **anon public** (o *publishable*).
   En `js/config.js`: `mode: "supabase"`, `supabaseUrl` y `supabaseAnonKey`. **Nunca** la `service_role`.
6. **Probar**: abrir `/admin`, entrar con el usuario dueño, hacer un pedido desde la tienda y verlo llegar al panel.

Para volver a la demo en cualquier momento: `mode: "demo"` en `js/config.js`.
