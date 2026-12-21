# SPEC: plan por fases del molde INNA

Plan paso a paso para evolucionar `Inna_WebDietetica` sin reescribir la demo.
Nahuel puede decirle a Claude Code o a Grok Build: **"arrancá con la Fase X"**.

Antes de codear: leer `STATUS.md`, este archivo, `ARQUITECTURA.md` y `CLAUDE.md`.
Una sola fase por vez. Al cerrar: verificar, actualizar `STATUS.md`, proponer commit y push.

Verificación local de la UI (siempre):

```bash
python3 -m http.server 8000
```

- Tienda: http://localhost:8000
- Panel: http://localhost:8000/admin.html
- Demo: `demo@sinter.com` / `demo1234`

---

## Fase 0: Demo estática (completada)

**Estado:** completada en modo Demo.

**Qué ya existe:**

- Catálogo online, fichas, presentaciones 250 g / 500 g / 1 kg.
- Venta suelta por peso.
- Carrito persistente.
- Checkout WhatsApp con pedido registrado en `sin_confirmar`.
- Panel `/admin`: productos, aumentos masivos, ofertas, pedidos, clientes, categorías, etiquetas, portada, banners, reseñas.
- Calculadora del panel.
- Configuración white-label.
- Adaptador `js/db.js` sobre `localStorage`.

**Entregable visible:** la tienda y el panel funcionan sin backend.

**Criterios de aceptación (regresión permanente):**

1. El catálogo carga desde `window.DB.loadCatalog()`.
2. Se puede armar un carrito con presentación o con gramos sueltos.
3. El checkout registra el pedido y abre WhatsApp.
4. El panel entra con las credenciales demo y lista productos y pedidos.
5. Un aumento masivo cambia precios y se puede deshacer desde el historial.
6. "Restablecer demo" vuelve a la semilla de `js/data.js`.

No reimplementar la Fase 0.

---

## Fase 1: Cimientos de backend (Core Supabase)

**Objetivo:** dejar el Núcleo corriendo en un proyecto Supabase, sin cambiar todavía la UI.

**Depende de:** Fase 0. Migración ya presente: `supabase/migrations/0001_core_domain.sql`.

**Trabajo:**

1. Crear o vincular el proyecto Supabase del molde.
2. Aplicar `supabase/migrations/0001_core_domain.sql`.
3. Configurar Auth con roles `dueno` y `cajero` (`comercio_usuarios`).
4. Verificar RLS por `comercio_id`: un usuario no ve otro comercio.
5. Crear bucket de Storage para fotos de productos, path por `comercio_id`.
6. Seed inicial de la dietética piloto (comercio, usuario dueño, catálogo equivalente a `js/data.js` mapeado a productos + variantes).
7. Documentar en `STATUS.md` la URL del proyecto (sin secretos), cómo aplicar la migración y cómo entrar.

**Fuera de alcance:** adaptar `js/db.js`, POS, Mercado Pago, ARCA.

**Entregable visible:** en el SQL Editor o Table Editor de Supabase se ven las tablas del Núcleo, el seed y las RPC. La demo local sigue igual.

**Criterios de aceptación:**

1. La migración corre limpia en un proyecto vacío.
2. Existen `comercios`, `proveedores`, `productos`, `variantes`, `movimientos_stock`, `clientes`, `ventas`, `detalle_venta`, `idempotency_keys`, `comercio_usuarios`, `eventos_nucleo`.
3. RLS habilitado. Un usuario autenticado solo lee su `comercio_id`.
4. `registrar_venta` con stock insuficiente falla entera y no deja venta ni movimiento.
5. Reintentar `registrar_venta` con la misma `idempotency_key` no duplica la venta.
6. `ajustar_stock` deja fila en `movimientos_stock` y actualiza `stock_actual`.
7. No hay columnas de Mercado Pago, ARCA ni WhatsApp en las tablas del Núcleo.
8. `index.html` y `admin.html` siguen funcionando en modo Demo.

---

## Fase 2: Adaptador `js/db.js` real + Realtime

**Objetivo:** enchufar Supabase detrás de `window.DB` sin romper la UI.

**Trabajo:**

1. Agregar switch de configuración `demo` | `supabase` (por defecto `demo`).
2. Implementar el adaptador Supabase con **los mismos métodos** que hoy expone `window.DB`.
3. Mapear el modelo demo (producto + `variants[]` + `stock` único + estados de pedido) al Núcleo (productos + variantes + estados de venta).
4. Login real cuando el switch está en `supabase`. El login demo se mantiene en modo Demo.
5. Suscripción Realtime en `/admin` para pedidos entrantes y stock en vivo.
6. Fotos: leer URLs de Storage cuando existan; si no, el fallback actual (ícono o monograma).

**Reglas:**

- `js/app.js` y `js/admin.js` siguen llamando a `window.DB`. No se reescribe la UI.
- En modo `demo`, cero llamadas a Supabase.
- El adaptador no hace `UPDATE` directo de stock: usa RPC del Núcleo.

**Entregable visible:** con el switch en `demo`, todo igual que hoy. Con el switch en `supabase` y sesión válida, el panel lee catálogo y pedidos reales. Un cambio de stock o un pedido nuevo se ve en otra pestaña del panel sin recargar a mano.

**Criterios de aceptación:**

1. La interfaz de `window.DB` no pierde métodos.
2. Modo Demo: catálogo, carrito, checkout WhatsApp y panel iguales a la Fase 0.
3. Modo Supabase: `loadCatalog`, productos, pedidos y login funcionan contra el proyecto.
4. Un pedido creado en la tienda aparece en `/admin` por Realtime.
5. Un `ajustar_stock` se refleja en el panel por Realtime.
6. Recargar la tienda no pierde el modo Demo si el switch sigue en `demo`.

---

## Fase 3: Módulo `VentasMostrador` (POS físico)

**Objetivo:** cobrar en el local desde `/admin`, con stock en vivo.

**Trabajo:**

1. Flag `ventas_mostrador` en `modulos_activos`.
2. Vista rápida de caja / mostrador en `/admin` (búsqueda, cantidad, total, cobrar).
3. Cada cobro llama a `registrar_venta` con `canal = mostrador`, sin reserva, marcada pagada.
4. Comprobante imprimible o digital con la leyenda **"Documento no válido como factura"**.
5. Alertas de stock mínimo (`stock_actual <= stock_minimo` y evento `stock.bajo`).
6. El aumento masivo de precios de la demo sigue disponible y, en modo Supabase, actualiza `variantes.precio_venta`.

**Entregable visible:** el cajero arma una venta de mostrador, cobra, imprime o muestra el ticket, y el stock baja en el acto.

**Criterios de aceptación:**

1. Una venta de mostrador crea `ventas` + `detalle_venta` + movimientos `salida`.
2. El ticket muestra "Documento no válido como factura".
3. Si no hay stock, la venta no se registra.
4. Un producto bajo mínimo aparece en la alerta del panel.
5. El módulo se puede apagar con el flag sin romper pedidos WhatsApp ni la tienda.
6. El POS no llama a CheckoutWhatsApp, PagosOnline ni FacturacionARCA.

---

## Fase 4: Módulo `CheckoutWhatsApp` en producción

**Objetivo:** que el pedido online deje de vivir solo en `localStorage`.

**Trabajo:**

1. Flag `checkout_whatsapp`.
2. Al confirmar el checkout, persistir la venta con `registrar_venta`: `canal = whatsapp`, estado `pendiente`.
3. Reserva de stock configurable (`reservar_stock_whatsapp` en `configuracion`).
4. Seguir abriendo el link `wa.me` con el mensaje prearmado (la UI actual se conserva).
5. En `/admin`: confirmar cobro (`confirmar_pago_venta`) o cancelar (`cancelar_venta`, libera o devuelve stock).
6. Mapear los estados de la UI demo a los del Núcleo sin rediseñar el listado de pedidos.

**Entregable visible:** un pedido hecho en la tienda aparece en el panel de otro dispositivo. Confirmar cobro o cancelar mueve el stock de verdad.

**Criterios de aceptación:**

1. El checkout crea una venta `pendiente` con `canal = whatsapp`.
2. Si la reserva está activa, `stock_actual` baja con movimiento `reserva`.
3. Confirmar cobro pasa a `pagada` y convierte la reserva en salida.
4. Cancelar deja la venta `cancelada` y restituye el disponible.
5. Reintentar el mismo checkout con la misma clave no duplica la venta.
6. El mensaje de WhatsApp y el código de pedido siguen mostrándose como hoy.
7. La demo, con switch `demo`, sigue registrando pedidos en `localStorage`.

---

## Fase 5: Etapa 2, módulo `PagosOnline` (Mercado Pago)

**Objetivo:** cobrar online sin tocar el Núcleo ni guardar tarjetas.

**Trabajo:**

1. Flag `pagos_online`.
2. Migración **del módulo**: tabla propia `pagos_online` (sin columnas nuevas en `ventas`).
3. Edge Function para crear la preferencia de checkout.
4. Edge Function de webhook: validación criptográfica + consulta a la API del proveedor.
5. Idempotencia por `external_payment_id`.
6. Reserva opcional con TTL; al vencer, `cancelar_venta`.
7. Pago acreditado: `confirmar_pago_venta`.
8. Pruebas en sandbox de Mercado Pago antes de cualquier credencial de producción.

**Entregable visible:** desde un pedido pendiente se puede pagar en el checkout de sandbox y el panel muestra la venta pagada.

**Criterios de aceptación:**

1. Cero columnas nuevas en tablas del Núcleo.
2. Cero almacenamiento de PAN, CVV, vencimiento o token de tarjeta.
3. Un webhook repetido con el mismo `external_payment_id` no confirma dos veces ni duplica stock.
4. Un webhook con firma inválida se rechaza.
5. El módulo consulta la API del proveedor antes de dar el pago por bueno.
6. Con el flag apagado, el checkout WhatsApp y el POS siguen andando.
7. Sandbox verificado y documentado en `STATUS.md` antes de producción.

---

## Fase 6: Etapa 2, módulo `FacturacionARCA`

**Objetivo:** emitir comprobante legal cuando el comercio lo tiene activo.

**Trabajo:**

1. Flag `facturacion_arca`.
2. Migración **del módulo**: tabla propia `comprobantes_legales`, 1:1 con `venta_id`.
3. Adaptador `wsfev1` (directo o vía API intermediaria).
4. Monotributo: Factura C.
5. Responsable inscripto: Factura A o B, neto gravado, IVA 21% / 10.5%, percepciones IIBB / ARBA si aplican.
6. Punto de venta electrónico dedicado.
7. Guardar CAE, vencimiento y PDF en Storage.
8. Disparo al escuchar `venta.pagada`, no al llamar a PagosOnline.

**Entregable visible:** una venta pagada, con el flag activo y certificados de homologación, genera comprobante con CAE y PDF descargable.

**Criterios de aceptación:**

1. Cero columnas ARCA en `ventas` o `detalle_venta`.
2. Relación 1:1: una venta no genera dos comprobantes por un reintento.
3. Factura C para monotributo; A/B para responsable inscripto, según `condicion_iva` del comercio y del cliente.
4. El PDF queda en Storage, path por `comercio_id`.
5. Con el flag apagado, todo ticket sigue diciendo **"Documento no válido como factura"**.
6. El módulo no importa PagosOnline ni CheckoutWhatsApp.
7. Homologación documentada en `STATUS.md` antes de producción.

---

## Orden y dependencias

```
Fase 0 (hecha)
  -> Fase 1 (Núcleo en Supabase)
    -> Fase 2 (adaptador + Realtime)
      -> Fase 3 (POS)
      -> Fase 4 (WhatsApp en producción)
        -> Fase 5 (PagosOnline)
        -> Fase 6 (FacturacionARCA)
```

Fase 3 y Fase 4 pueden ordenarse según prioridad de Nahuel, pero las dos necesitan Fase 2.
Fase 5 y Fase 6 necesitan ventas persistidas (Fase 4 como mínimo; Fase 3 si también se factura mostrador).
Fase 6 no depende de Fase 5: una venta de mostrador pagada también se puede facturar.

---

## Definición de "fase cerrada"

Una fase está cerrada solo si:

1. Cumple todos sus criterios de aceptación.
2. La demo de la Fase 0 sigue pasando su regresión.
3. `STATUS.md` quedó actualizado.
4. Hay commit propuesto o hecho, con mensaje claro.
