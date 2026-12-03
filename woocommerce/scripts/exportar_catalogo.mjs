// Convierte el catálogo de la web Sinter (js/data.js) a JSON para cargarlo en WooCommerce.
// Uso (desde la raíz del repo):  node woocommerce/scripts/exportar_catalogo.mjs
// Genera woocommerce/datos/sinter.json. Solo hace falta correrlo si cambia js/data.js.
//
// Este JSON tiene el mismo formato que va a devolver la IA en el flujo de n8n,
// así que también sirve de ejemplo para esa etapa.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..", "..");
const codigo = readFileSync(join(raiz, "js", "data.js"), "utf8");

const window = {};
vm.runInNewContext(codigo, { window });

const productos = window.PRODUCTS.map((p) => ({
  ref: `sinter-${p.id}`,
  nombre: p.name,
  categoria: p.cat,
  descripcion: p.desc,
  precio: p.price,
  precio_anterior: p.oldPrice ?? null,
  etiquetas: p.tags ?? [],
  destacado: !!p.featured,
  nuevo: !!p.isNew,
  stock: p.stock ?? 0,
  imagen: p.image ? p.image.replace(/^img\//, "") : null,
  presentaciones: (p.variants ?? []).map((v) => ({
    nombre: v.label,
    precio: v.price ?? Math.round(p.price * v.mult),
    precio_anterior: p.oldPrice ? Math.round(p.oldPrice * v.mult) : null,
  })),
}));

const salida = {
  tienda: {
    nombre: window.STORE.name,
    whatsapp: window.STORE.whatsapp,
    envio_gratis_desde: window.STORE.freeShippingFrom,
    costo_envio: window.STORE.shippingCost,
    descuento_transferencia: window.STORE.transferDiscount,
    ciudad: window.STORE.city ?? "",
    promo_hasta: window.STORE.promoEndsAt ?? null,
  },
  categorias: window.CATEGORIES.map((c) => ({ slug: c.id, nombre: c.name, color: c.color ?? null })),
  etiquetas: window.TAGS,
  productos,
  resenas: (window.REVIEWS ?? []).map((r) => ({ nombre: r.name, estrellas: r.stars, titulo: r.title, texto: r.text, origen: r.source })),
};

const destino = join(aqui, "..", "datos", "sinter.json");
writeFileSync(destino, JSON.stringify(salida, null, 2) + "\n");
console.log(`Listo: ${productos.length} productos en ${destino}`);
