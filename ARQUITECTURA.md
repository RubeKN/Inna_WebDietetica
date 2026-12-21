# Arquitectura del producto de software de INNA

Documento de arquitectura modular para la Etapa 1 y la base de la Etapa 2.
Es **agnóstico de stack**: describe el dominio, las operaciones y las reglas de acoplamiento.
Cualquier implementación (Supabase, otro PostgreSQL, otro backend) tiene que respetar este contrato.

El molde actual vive en este repositorio (`Inna_WebDietetica`). La demo estática
(`index.html`, `admin.html`, `css/`, `js/`) es la cara visible de la Etapa 1.
Este documento define el Núcleo que esa cara va a consumir cuando deje el modo Demo.

Lectura recomendada junto con `SPEC.md` (fases), `STATUS.md` (estado vivo) y `CLAUDE.md` (reglas de trabajo).

---

## 1. Principios

1. **Núcleo estable.** Productos, variantes, stock, clientes y ventas viven en un solo modelo. Los módulos no inventan su propia verdad de stock ni de ventas.
2. **Un solo punto de escritura.** Ventas y stock se mutan únicamente con las operaciones atómicas del Núcleo (`registrar_venta`, `confirmar_pago_venta`, `cancelar_venta`, `ajustar_stock`).
3. **Módulos enchufables.** Cada módulo tiene tablas propias, se activa con un feature flag y habla solo con el Núcleo. Los módulos no se llaman entre sí.
4. **Zero-Core-Migration.** Agregar un módulo nuevo no exige columnas nuevas en las tablas del Núcleo.
5. **Idempotencia.** Toda escritura de venta o de pago se puede reintentar sin duplicar efectos.
6. **Minimización de datos.** Clientes guardan lo mínimo necesario. Derechos ARCO según Ley 25.326.
7. **Cero datos de tarjeta.** Ningún módulo almacena PAN, CVV, vencimiento ni tokens de tarjeta.
8. **La demo no se rompe.** El frontend actual sigue funcionando. El adaptador `js/db.js` (`window.DB`) es el único lugar donde se enchufa el backend.

---

## 2. Qué existe hoy (demo estática)

Hoy el producto es una tienda estática de dietética (marca de ejemplo: Sinter Natural), sin build:

| Pieza | Archivo | Rol |
| --- | --- | --- |
| Tienda | `index.html` + `js/app.js` | Catálogo, ficha, carrito, checkout WhatsApp |
| Panel | `admin.html` + `js/admin.js` | Productos, precios, pedidos, clientes, portada, config |
| Datos semilla | `js/data.js` | `STORE`, `CATEGORIES`, `TAGS`, `PRODUCTS`, `REVIEWS` |
| Capa de datos | `js/db.js` (`window.DB`) | Adaptador Demo sobre `localStorage` |
| Venta suelta | `window.Bulk` en `js/db.js` | Precio por kg, gramos, presentaciones |
| Calculadora | `js/calc.js` | Calculadora flotante del panel |
| Escala UI | `js/scale.js` | Ajustes de interfaz |

### 2.1 Funcionalidades ya cubiertas en modo Demo

- Catálogo online con buscador, categorías, filtros y ofertas.
- Presentaciones típicas 250 g / 500 g / 1 kg (y otras según producto).
- Venta suelta por peso: el cliente elige gramos; el precio sale del precio por kg.
- Carrito persistente en el navegador.
- Checkout que arma el pedido y abre WhatsApp con el mensaje prearmado.
- Pedido registrado vía `DB.createOrder` con estado `sin_confirmar`.
- Panel `/admin` (en local: `admin.html`) con ingreso demo.
- Aumentos masivos de precios con historial para deshacer.
- Banners del inicio, portada de novedades, reseñas, categorías y etiquetas.
- Configuración white-label: nombre, logo, colores, WhatsApp, dirección, horarios, envíos.
- Calculadora del panel.
- Stock a nivel **producto** (`p.stock`), con log `adjustStock` / `listStockLog`.
- Al confirmar un pedido, el panel descuenta stock en **unidades de la primera presentación** (`Bulk.base`). Si se cancela, lo devuelve.

### 2.2 Interfaz actual de `window.DB`

Todos los métodos devuelven promesas. La tienda y el panel no leen `localStorage` por su cuenta.

```
loadCatalog()
getProducts() / saveProduct(p) / saveProducts(list) / deleteProduct(id)
listPriceHistory() / addPriceHistory(e) / removePriceHistory(id)
getStore() / saveStore(patch)
getCategories() / saveCategories(list)
getTags() / saveTags({ clave: "Nombre" })
getReviews() / saveReviews(list)
listOrders() / createOrder(o) / updateOrder(id, patch)
adjustStock(id, delta, reason, ref) / listStockLog(id?)
getCustomerMeta() / saveCustomerMeta(clave, cambios)
login(email, pass) / logout() / currentUser()
reset()
```

Adaptador actual: `mode: "demo"`. Clave `sinter_demo_db`, `VERSION = 6`.
Ingreso demo: `demo@sinter.com` / `demo1234`.

### 2.3 Brecha entre la demo y el Núcleo

La demo y el Núcleo no son el mismo modelo. El adaptador de la Fase 2 traduce:

| Demo hoy | Núcleo objetivo |
| --- | --- |
| Producto con `variants[]` y `stock` único | `productos` + `variantes`; stock siempre en la variante |
| Pedido `sin_confirmar` / `nuevo` / `preparando` / `listo` / `entregado` / `cancelado` | Venta `pendiente` / `pagada` / `preparando` / `entregada` / `cancelada` |
| `createOrder` sin descontar stock | `registrar_venta` (reserva o salida según canal y config) |
| `adjustStock(productId, delta)` | `ajustar_stock` sobre `variante_id` + ledger `movimientos_stock` |
| Cliente embebido en el pedido (`name`, `phone`, `address`) | Tabla `clientes` con minimización y consentimiento |
| Un solo comercio implícito | `comercios` + `comercio_usuarios` + RLS por `comercio_id` |
| Sin CUIT, IVA ni factura | `condicion_iva`, `alicuota_iva`; ARCA queda para Etapa 2 |

Estados de la demo que el adaptador tiene que mapear sin cambiar la UI:

- `sin_confirmar` y `nuevo` de un pedido WhatsApp: venta `pendiente` (el stock puede estar reservado).
- `preparando` y `listo`: venta `preparando`.
- `entregado`: venta `entregada`.
- `cancelado`: venta `cancelada`.
- El flag `paid` de la demo se corresponde con `confirmar_pago_venta` (estado `pagada` o posterior).

---

## 3. Núcleo estable del dominio (Core Domain Model)

El Núcleo es multi-comercio. Toda fila de negocio lleva `comercio_id`.
Un producto tiene **al menos una variante**. Precio de costo, precio de venta, SKU, código de barras, alícuota de IVA, `stock_actual` y `stock_minimo` viven **siempre** en `variantes`.

### 3.1 Diagrama de entidades

```mermaid
erDiagram
  comercios ||--o{ comercio_usuarios : tiene
  comercios ||--o{ proveedores : tiene
  comercios ||--o{ productos : tiene
  comercios ||--o{ clientes : tiene
  comercios ||--o{ ventas : registra
  comercios ||--o{ movimientos_stock : audita
  comercios ||--o{ idempotency_keys : garantiza
  comercios ||--o{ eventos_nucleo : emite
  proveedores ||--o{ productos : abastece
  productos ||--|{ variantes : "tiene al menos una"
  variantes ||--o{ movimientos_stock : mueve
  variantes ||--o{ detalle_venta : "se vende como"
  clientes ||--o{ ventas : compra
  ventas ||--|{ detalle_venta : contiene

  comercios {
    uuid id PK
    text razon_social
    text cuit
    text condicion_iva
    jsonb modulos_activos
    jsonb configuracion
  }

  comercio_usuarios {
    uuid comercio_id FK
    uuid user_id FK
    text rol
  }

  proveedores {
    uuid id PK
    uuid comercio_id FK
    text nombre
    text cuit
    boolean activo
  }

  productos {
    uuid id PK
    uuid comercio_id FK
    uuid proveedor_id FK
    text nombre
    boolean venta_fraccionable
    text unidad_stock
    boolean activo
  }

  variantes {
    uuid id PK
    uuid comercio_id FK
    uuid producto_id FK
    text nombre
    text sku
    text codigo_barras
    numeric precio_costo
    numeric precio_venta
    numeric alicuota_iva
    numeric stock_actual
    numeric stock_minimo
    numeric factor_stock
    boolean es_suelto
  }

  movimientos_stock {
    uuid id PK
    uuid comercio_id FK
    uuid variante_id FK
    text tipo
    numeric cantidad
    numeric stock_resultante
    text origen
    uuid referencia_id
    text nota
    timestamptz creado_en
  }

  clientes {
    uuid id PK
    uuid comercio_id FK
    text nombre
    text telefono
    text dni_cuit
    text condicion_iva
    boolean consentimiento_datos
  }

  ventas {
    uuid id PK
    uuid comercio_id FK
    uuid cliente_id FK
    text canal
    text estado
    numeric total
    boolean stock_reservado
    boolean stock_descontado
  }

  detalle_venta {
    uuid id PK
    uuid venta_id FK
    uuid variante_id FK
    numeric cantidad
    numeric precio_unitario
    numeric alicuota_iva
    numeric subtotal
  }

  idempotency_keys {
    uuid comercio_id FK
    text clave
    text operacion
    jsonb resultado
  }

  eventos_nucleo {
    uuid id PK
    uuid comercio_id FK
    text tipo
    jsonb payload
  }
```

`comercio_usuarios`, `idempotency_keys` y `eventos_nucleo` son soporte del Núcleo: pertenencia, reintentos seguros y bus de eventos. No pertenecen a ningún módulo.

### 3.2 `comercios`

| Campo | Tipo | Notas |
| --- | --- | --- |
| `id` | uuid | Identificador del comercio |
| `razon_social` | text | Nombre legal o comercial |
| `cuit` | text | CUIT del comercio, opcional en Etapa 1 |
| `condicion_iva` | `monotributo` \| `responsable_inscripto` | Define el tipo de factura en Etapa 2 |
| `modulos_activos` | JSON | Feature flags: `ventas_mostrador`, `checkout_whatsapp`, `pagos_online`, `facturacion_arca`, etc. |
| `configuracion` | JSON | Marca, WhatsApp, envíos, horarios, reserva de stock, TTL. Equivale al `STORE` de la demo |

La demo white-label (nombre, logo, colores, WhatsApp, envíos) se persiste en `configuracion`. No hace falta una tabla por cada dato de marca.

### 3.3 `proveedores`

Opcional. Siempre acotado por `comercio_id`. Un producto puede apuntar a un proveedor (`proveedor_id` nullable).
Campos mínimos: `nombre`, `cuit`, `telefono`, `email`, `notas`, `activo`.

### 3.4 `productos` y `variantes`

**Regla dura:** no existe producto sin variante. El alta de un producto crea al menos una variante en la misma transacción.

`productos` describe el ítem de catálogo: nombre, descripción, categoría, imagen, si está activo, si admite venta fraccionable y en qué unidad se lleva el stock (`unidad`, `g`, `kg`, `ml`, `l`).

`variantes` concentra lo vendible y lo inventariable:

- `nombre`: etiqueta de presentación (`250 g`, `500 g`, `1 kg`, `Suelto`, `Unidad`).
- `sku`, `codigo_barras`.
- `precio_costo`, `precio_venta`.
- `alicuota_iva`: 0, 10.5, 21 o 27.
- `stock_actual`, `stock_minimo`: en la `unidad_stock` del producto.
- `factor_stock`: cuántas unidades de stock consume **una** unidad de venta de esa variante.
- `es_suelto`: la variante representa venta por peso o fracción.

#### Venta fraccionable sin romper variantes

La demo vende suelto eligiendo gramos y descuenta stock en paquetes de la primera presentación.
El Núcleo lo modela así, sin un segundo inventario:

1. El producto marca `venta_fraccionable = true` y `unidad_stock = 'g'` (u otra unidad base).
2. Sigue teniendo variantes de presentación: `250 g` con `factor_stock = 250`, `500 g` con `factor_stock = 500`, `1 kg` con `factor_stock = 1000`.
3. Tiene además una variante `Suelto` con `es_suelto = true` y `factor_stock = 1`. En el detalle, `cantidad` son los gramos (ej. 350).
4. El stock vive en **cada variante**. Si el comercio fracciona desde un mismo bolsón, el adaptador puede reflejar el mismo saldo en las variantes del producto, pero el ledger siempre apunta a un `variante_id`.
5. Precio de la variante suelta: precio por kg / 1000, o el precio por gramo que defina el comercio. Las presentaciones pueden derivarse del precio por kg, igual que hoy hace `Bulk.derive`.

Producto envasado (`venta_fraccionable = false`): `unidad_stock = 'unidad'`, `factor_stock = 1`, `cantidad` es cantidad de esa presentación.

#### Stock compartido entre variantes (`stock_de`, migración 0002)

El punto 4 de arriba se resuelve sin copiar saldos: una variante puede tener `stock_de` apuntando a otra variante **del mismo producto**. Esa variante no guarda saldo propio (`stock_actual = 0`) y sus movimientos se asientan sobre la titular.

- Dietética: la presentación principal (`orden = 0`) es la titular del bolsón; `500 g`, `1 kg` y `Suelto` descuentan de ella en gramos.
- Ropa: cada talle o color deja `stock_de` en `NULL` y tiene su propio stock.
- Sin cadenas: la titular no puede depender de otra. El ledger apunta siempre a la titular.

#### Otros campos de catálogo (migración 0002)

- `productos.numero`: número de artículo corto, único por comercio. Es el id que muestran la tienda y el panel.
- `productos.atributos` (JSON): presentación del catálogo (etiquetas, destacado, novedad, mínimo y paso de venta suelta). Nunca precio ni stock.
- `variantes.orden` y `variantes.precio_anterior` (precio tachado de una oferta).
- `catalogo_publico(comercio_id)`: RPC de solo lectura para la tienda sin sesión. No expone costos ni configuración privada.

`stock_actual` es el **disponible**: baja con `reserva` y con `salida`, sube con `liberacion`, `entrada` y `devolucion`. El ledger explica cada cambio.

### 3.5 `movimientos_stock`

Ledger **inmutable y auditable**. No se edita ni se borra una fila. Un error se corrige con un movimiento nuevo.

| Campo | Valores / notas |
| --- | --- |
| `tipo` | `entrada`, `salida`, `ajuste`, `devolucion`, `reserva`, `liberacion` |
| `cantidad` | Siempre positiva. El tipo indica el sentido |
| `stock_resultante` | Saldo de la variante después del movimiento |
| `origen` | Texto libre acotado: `venta`, `ajuste_manual`, `reposicion`, `cancelacion`, `pago` |
| `referencia_id` | Id de la venta u otro origen |
| `nota` | Texto opcional |
| `creado_en` | Marca temporal |

Sentido sobre `stock_actual`:

- Bajan el disponible: `salida`, `reserva`, `ajuste` negativo (se registra la cantidad absoluta del delta).
- Suben el disponible: `entrada`, `devolucion`, `liberacion`, `ajuste` positivo.

Para `ajuste`, la operación `ajustar_stock` recibe el saldo deseado o el delta, calcula la diferencia y asienta un solo movimiento.

### 3.6 `clientes`

Minimización de datos (Ley 25.326):

- Obligatorios solo si el canal los necesita: `nombre`, `telefono`.
- Opcionales: `email`, dirección de entrega (puede vivir en la venta, no en el cliente).
- `dni_cuit` y `condicion_iva`: solo cuando haga falta facturar (Etapa 2) o identificar al cliente.
- `consentimiento_datos` + `consentimiento_en`: el comercio registra que informó la finalidad.
- Derechos ARCO: acceso, rectificación, cancelación y oposición. La cancelación anonimiza (`nombre`, `telefono`, `email`, `dni_cuit` pasan a valores vacíos o hasheados) y conserva el vínculo histórico de ventas sin datos personales.

La demo hoy identifica clientes por teléfono y guarda una nota interna (`getCustomerMeta`). Esa nota puede vivir en `clientes.notas` o en configuración del comercio. No se piden datos de más en el checkout de Etapa 1.

### 3.7 `ventas` y `detalle_venta`

Una sola tabla de ventas para todos los canales.

| Campo | Notas |
| --- | --- |
| `canal` | Texto del origen: `mostrador`, `whatsapp`, `online`. No hay columnas propias de WhatsApp ni de Mercado Pago |
| `estado` | `pendiente`, `pagada`, `preparando`, `entregada`, `cancelada` |
| `cliente_id` | Nullable (venta de mostrador anónima) |
| `subtotal`, `descuento`, `recargo_envio`, `total` | Totales de la venta |
| `stock_reservado`, `stock_descontado` | Evitan doble reserva o doble salida |
| `notas` | Notas del pedido |

`detalle_venta` guarda **snapshot** al momento de vender:

- `variante_id`
- `descripcion` (nombre + presentación, para reimprimir aunque después cambie el catálogo)
- `cantidad` (puede ser fraccionaria: 350 gramos)
- `precio_unitario` (snapshot)
- `alicuota_iva` (snapshot)
- `subtotal`

Un cambio posterior de precio o de IVA no reescribe ventas ya registradas.

Transiciones válidas de `estado`:

```
pendiente  -> pagada | cancelada
pagada     -> preparando | entregada | cancelada
preparando -> entregada | cancelada
entregada  -> (terminal; una devolución de stock se hace con ajustar_stock / devolucion)
cancelada  -> (terminal)
```

`confirmar_pago_venta` pasa `pendiente` a `pagada`.
`cancelar_venta` pasa a `cancelada` desde cualquier estado no terminal, salvo `entregada` (ahí se usa una devolución explícita).

---

## 4. Operaciones atómicas del Núcleo

Único punto de escritura de ventas y stock. En PostgreSQL se implementan como funciones (RPC) con `SELECT ... FOR UPDATE` sobre las variantes involucradas.

Ningún módulo hace `UPDATE variantes SET stock_actual = ...`.
Ningún módulo inserta en `ventas` o `detalle_venta` por su cuenta.

### 4.1 `registrar_venta`

Entrada mínima:

- `comercio_id`, `canal`, lista de ítems (`variante_id`, `cantidad`)
- `cliente_id` opcional
- `descuento`, `recargo_envio`, `notas`
- `reservar` (bool): si es verdadero, asienta `reserva`; si es falso, asienta `salida`
- `marcar_pagada` (bool): mostrador suele registrar y cobrar en el mismo acto
- `idempotency_key`

Pasos atómicos:

1. Verificar que el usuario pertenece al comercio.
2. Si la clave de idempotencia ya existe para `registrar_venta`, devolver el resultado guardado.
3. Bloquear las variantes (`FOR UPDATE`) en orden estable de `id`.
4. Validar que cada variante pertenece al comercio, está activa y tiene stock suficiente.
5. Tomar snapshot de `precio_venta` y `alicuota_iva`.
6. Insertar `ventas` + `detalle_venta`.
7. Insertar movimientos y actualizar `stock_actual`.
8. Si alguna variante queda en o bajo `stock_minimo`, emitir `stock.bajo`.
9. Emitir `venta.creada`. Si nació pagada, emitir también `venta.pagada`.
10. Guardar la clave de idempotencia con el resultado.

Si falta stock, la transacción entera se aborta. No hay venta a medias.

### 4.2 `confirmar_pago_venta`

- Idempotente por `idempotency_key` y por estado: si ya está `pagada` (o posterior, no cancelada), devuelve la venta.
- Pasa `pendiente` a `pagada`.
- Si había reserva, asienta `liberacion` y después `salida` (el disponible no cambia: la reserva ya lo había bajado). Marca `stock_reservado = false`, `stock_descontado = true`.
- Si el stock ya estaba descontado, solo cambia el estado.
- Emite `venta.pagada`.

El módulo de pagos **no** confirma el cobro escribiendo la tabla. Llama a esta operación después de validar el pago.

### 4.3 `cancelar_venta`

- Idempotente: si ya está `cancelada`, devuelve la venta.
- No cancela una venta `entregada`.
- Si había reserva: `liberacion`.
- Si el stock ya estaba descontado: `devolucion`.
- Pasa a `cancelada` y emite `venta.cancelada`.

### 4.4 `actualizar_estado_venta`

No mueve stock. Pasa una venta `pagada` a `preparando` o `entregada`.
Sirve para que el avance de armado no abra un segundo punto de escritura sobre `ventas`.
Cancelar y cobrar siguen en `cancelar_venta` y `confirmar_pago_venta`.

### 4.5 `ajustar_stock`

- Bloquea la variante.
- Tipos permitidos: `entrada`, `salida`, `ajuste`, `devolucion`.
- `reserva` y `liberacion` quedan reservadas a las operaciones de venta.
- Asienta el movimiento y actualiza `stock_actual`.
- Si el saldo queda en o bajo el mínimo, emite `stock.bajo`.

El `adjustStock` de la demo (delta sobre el producto) se mapea a esta operación sobre la variante correspondiente.

### 4.6 Eventos del Núcleo

El Núcleo publica eventos. Los módulos pueden escucharlos. Un módulo no publica eventos en nombre de otro.

| Evento | Cuándo |
| --- | --- |
| `venta.creada` | Se registró una venta |
| `venta.pagada` | Se confirmó el pago |
| `venta.cancelada` | Se canceló la venta |
| `stock.bajo` | `stock_actual <= stock_minimo` después de un movimiento |

Implementación de referencia: tabla `eventos_nucleo` (outbox) más Realtime de Supabase sobre esa tabla o sobre `ventas` / `variantes`. El contrato es el nombre del evento y el payload (`comercio_id`, ids, saldos). El transporte puede cambiar.

---

## 5. Módulos enchufables (Plug-in Modules)

Todos los módulos tocan **únicamente** el Núcleo. Nunca se hablan entre sí.

```mermaid
flowchart TB
  subgraph Nucleo["Núcleo estable"]
    CAT["Catálogo: productos y variantes"]
    STK["Stock: variantes + movimientos_stock"]
    VTA["Ventas: ventas + detalle_venta"]
    CLI["Clientes"]
    RPC["Operaciones atómicas"]
    EVT["Eventos del Núcleo"]
    RPC --> CAT
    RPC --> STK
    RPC --> VTA
    RPC --> CLI
    RPC --> EVT
  end

  VM["VentasMostrador"] --> RPC
  CW["CheckoutWhatsApp"] --> RPC
  PO["PagosOnline"] --> RPC
  FA["FacturacionARCA"] --> RPC

  EVT --> VM
  EVT --> CW
  EVT --> PO
  EVT --> FA
```

No hay flechas entre `VentasMostrador`, `CheckoutWhatsApp`, `PagosOnline` y `FacturacionARCA`.
Si Facturación necesita saber que una venta se pagó, escucha `venta.pagada`. No llama a PagosOnline.
Si PagosOnline confirma un cobro, llama a `confirmar_pago_venta`. No llama a Facturación ni a WhatsApp.

Cada módulo:

- Tiene feature flag en `comercios.modulos_activos`.
- Tiene tablas propias, ligadas solo por `comercio_id`, `venta_id`, `variante_id` o `cliente_id`.
- Es idempotente.
- Puede estar apagado sin romper el Núcleo ni la demo.

### 5.1 `VentasMostrador` (POS físico)

Etapa 1, después de tener el Núcleo y el adaptador.

- Vista rápida de caja dentro de `/admin`.
- Descuento de stock en vivo: `registrar_venta` con `canal = mostrador`, `reservar = false`, `marcar_pagada = true`.
- Aumento masivo de precios: ya existe en la demo (`#/precios`). En producción actualiza `variantes.precio_venta` (el stock no se toca).
- Alertas de stock mínimo: lee `variantes` y escucha `stock.bajo`.
- Comprobante imprimible o digital. Mientras `facturacion_arca` esté apagado, el comprobante lleva la leyenda **"Documento no válido como factura"**.

No habla con CheckoutWhatsApp ni con PagosOnline. Si el cliente pagó por transferencia, el cajero lo registra como medio interno de la venta de mostrador; el detalle del medio puede vivir en una tabla del módulo, no en el Núcleo.

### 5.2 `CheckoutWhatsApp` (Etapa 1)

Es el flujo que la demo ya muestra:

1. Catálogo + carrito.
2. Checkout con datos mínimos.
3. Pedido `canal = whatsapp`, estado `pendiente`, vía `registrar_venta`.
4. Link `wa.me` con el mensaje prearmado.

La demo hoy llama a `DB.createOrder` y **no** descuenta stock hasta que el panel confirma el pedido.
En producción, la reserva de stock es configurable en `comercios.configuracion` (`reservar_stock_whatsapp`).

Desde `/admin`:

- Confirmar cobro: `confirmar_pago_venta`.
- Cancelar: `cancelar_venta` (libera o devuelve stock).
- Avance de preparación: el módulo puede guardar su propio estado de armado; el Núcleo usa `preparando` / `entregada`.

El mensaje de WhatsApp, el código visible y el teléfono del comercio viven en `configuracion` o en tablas del módulo. El Núcleo solo ve `canal = whatsapp`.

### 5.3 `PagosOnline` (Etapa 2, ej. Mercado Pago)

- Checkout externo: el cliente paga en el proveedor. INNA no ve la tarjeta.
- Reserva opcional de stock con TTL: `registrar_venta` con `reservar = true`. Un job o la cancelación libera al vencer.
- Webhook validado criptográficamente **y** consulta directa a la API del proveedor. No se confía solo en el body del webhook.
- Idempotencia por `external_payment_id` en la tabla propia `pagos_online`.
- Al acreditar: `confirmar_pago_venta`.
- Al rechazar o vencer: `cancelar_venta` si la venta sigue pendiente.
- **Regla dura:** cero almacenamiento de tarjetas (ni PAN, ni CVV, ni vencimiento, ni track).

Tabla propia sugerida (migración del módulo, no del Núcleo):

```
pagos_online (
  id, comercio_id, venta_id,
  proveedor,              -- ej. mercado_pago
  external_payment_id,    -- único por comercio + proveedor
  estado, monto, moneda,
  payload_webhook,        -- sin datos de tarjeta
  creado_en, actualizado_en
)
```

### 5.4 `FacturacionARCA` (Etapa 2)

- Tabla propia `comprobantes_legales`, relación 1:1 con `venta_id`.
- Monotributo: Factura C.
- Responsable inscripto: Factura A o B, con neto gravado, IVA 21% / 10.5% y percepciones IIBB / ARBA cuando correspondan.
- Punto de venta electrónico `wsfev1` dedicado.
- Guarda CAE, vencimiento del CAE y PDF (Storage).
- Se dispara al escuchar `venta.pagada` si el flag `facturacion_arca` está activo. No llama a PagosOnline.

**Invariante de Etapa 1:** mientras ARCA no esté activo, todo ticket o comprobante (mostrador, WhatsApp o pedido) muestra la leyenda obligatoria **"Documento no válido como factura"**.

Tabla propia sugerida:

```
comprobantes_legales (
  id, comercio_id, venta_id UNIQUE,
  tipo_comprobante, punto_venta, numero,
  cae, cae_vencimiento, pdf_path,
  neto_gravado, iva, percepciones, total,
  estado, creado_en
)
```

Nada de esto entra en `ventas`.

---

## 6. Zero-Core-Migration Rule

Agregar un módulo nuevo **no** requiere migrar las tablas del Núcleo.

### 6.1 Cómo se agrega un módulo

1. Tablas propias del módulo, vinculadas solo por `comercio_id`, `venta_id`, `variante_id` o `cliente_id`.
2. Feature flag en `comercios.modulos_activos`.
3. El módulo escribe ventas y stock solo con las RPC del Núcleo.
4. Idempotencia obligatoria (clave propia o `idempotency_keys` del Núcleo).
5. El módulo no importa código de otro módulo ni lee sus tablas.
6. Si necesita reaccionar a un hecho de negocio, escucha un evento del Núcleo.

Columnas prohibidas en el Núcleo (ejemplos): `mercado_pago_id`, `cae`, `whatsapp_message_id`, `nro_factura`, `preference_id`. Esos datos viven en el módulo.

### 6.2 Checklist de 6 puntos (devs e IA)

Antes de dar por cerrado un módulo:

1. ¿El flag en `modulos_activos` alcanza para apagarlo sin romper el resto?
2. ¿Todas sus tablas nuevas son propias y solo referencian ids del Núcleo?
3. ¿Ventas y stock pasan únicamente por `registrar_venta`, `confirmar_pago_venta`, `cancelar_venta` o `ajustar_stock`?
4. ¿Un reintento con la misma clave de idempotencia no duplica venta, pago ni movimiento?
5. ¿El módulo funciona con los demás módulos apagados y no los importa?
6. ¿Si emite comprobante y ARCA está apagado, muestra "Documento no válido como factura"? ¿Y si cobra online, hay cero datos de tarjeta?

Si alguna respuesta es no, el módulo no está listo.

---

## 7. Seguridad y multi-comercio

- Auth real en Fase 1. Roles: `dueno` y `cajero` en `comercio_usuarios`.
- RLS: un usuario solo ve filas de los comercios a los que pertenece.
- El `cajero` opera ventas y consulta catálogo. El `dueno` además administra catálogo, configuración y usuarios.
- Las RPC del Núcleo son `SECURITY DEFINER`, verifican pertenencia y no confían en un `comercio_id` enviado sin chequear.
- Escritura directa de `stock_actual`, `ventas` y `movimientos_stock` denegada para el rol autenticado: solo las RPC.
- Fotos de productos: Storage con path por `comercio_id`.
- Secretos de Mercado Pago y ARCA: nunca en el frontend ni en `configuracion` pública.

---

## 8. Stack de referencia (no es el contrato)

El contrato es este documento. El stack elegido para evolucionar **este** molde está en `CLAUDE.md`:

- Frontend actual: HTML + CSS + JS vanilla, deploy estático en Vercel.
- Backend de referencia: Supabase (PostgreSQL, RLS, RPC, Auth, Storage, Realtime, Edge Functions).
- Adaptador: `js/db.js`, con switch `demo` | `supabase`.
- Modo Demo siempre disponible para mostrar el producto sin backend.

Otra implementación puede cambiar el stack si respeta Núcleo, RPC, eventos, RLS equivalente y Zero-Core-Migration.

---

## 9. Qué no hacer

- No reescribir `index.html` / `admin.html` a un framework para "ordenar" el molde.
- No mutar stock fuera de las operaciones del Núcleo.
- No acoplar módulos entre sí.
- No guardar datos de tarjetas.
- No omitir "Documento no válido como factura" mientras ARCA no esté activo.
- No agregar al Núcleo columnas de un proveedor de pago, de WhatsApp o de ARCA.
- No tratar el stock de la demo (un número por producto) como el modelo final: el modelo final es por variante.
