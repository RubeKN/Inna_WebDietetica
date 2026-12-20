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
| 1 | Cimientos de backend (Core Supabase) | **Completada en código** (falta aplicar en el proyecto real) | `0001` + `0002`, `seed.sql`, pruebas locales en verde |
| 2 | Adaptador `js/db.js` real + Realtime | Pendiente | Próxima fase |
| 3 | Módulo `VentasMostrador` (POS) | Pendiente | Requiere Fase 2 |
| 4 | Módulo `CheckoutWhatsApp` en producción | Pendiente | Requiere Fase 2 |
| 5 | Etapa 2: `PagosOnline` / Mercado Pago | Pendiente | Requiere ventas persistidas |
| 6 | Etapa 2: `FacturacionARCA` | Pendiente | Requiere ventas persistidas |

**Próximo paso:** Fase 2.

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

Automático (requiere `pip install playwright` y Chrome o `playwright install chromium`):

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

## Bitácora

| Fecha | Qué pasó |
| --- | --- |
| 2026-12-20 | Fase 0 ya estaba completa en modo Demo. Se agregó la capa de arquitectura, los manuales para IA y la migración inicial del Núcleo. Fase 1 queda lista para arrancar. |
| 2026-12-20 | Fase 1 completada en código: `0002` (seguridad, catálogo, stock compartido, Storage), seed piloto, pruebas locales en verde. Falta aplicarla en el proyecto Supabase real (paso manual). |
