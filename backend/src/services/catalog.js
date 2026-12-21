"use strict";
// Catálogo: productos, presentaciones, categorías, etiquetas, tienda, reseñas y stock.
// Devuelve los datos con la misma forma que usa la tienda (js/app.js) y el panel (js/admin.js).
const { query, tx } = require("../db");
const v = require("../validate");
const { image } = require("../uploads");
const { bad, notFound, conflict } = require("../errors");
const Pricing = require("../../../js/pricing.js");

/* ---------- Productos ---------- */
const PRODUCT_SQL = `
  SELECT p.*,
    COALESCE((SELECT json_agg(json_build_object('label', pv.label, 'mult', pv.mult, 'price', pv.price, 'old', pv.old_price) ORDER BY pv.position)
              FROM product_variants pv WHERE pv.product_id = p.id), '[]') AS variants,
    COALESCE((SELECT array_agg(pt.tag_id ORDER BY t.position) FROM product_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.product_id = p.id), '{}') AS tags
  FROM products p`;

function toProduct(r) {
  const p = {
    id: r.id, name: r.name, cat: r.cat_id, desc: r.description, image: r.image,
    price: r.price, oldPrice: r.old_price, stock: r.stock, tags: r.tags || [],
    featured: r.featured, isNew: r.is_new, paused: r.paused,
    perKg: r.per_kg, bulk: r.bulk,
    variants: (r.variants || []).map((x) => {
      const o = { label: x.label, mult: Number(x.mult) };
      if (x.price != null) o.price = x.price;
      if (x.price != null || x.old != null) o.old = x.old ?? null;
      return o;
    }),
  };
  if (r.per_kg) { p.kgPrice = r.kg_price; p.kgOld = r.kg_old; }
  if (r.bulk_min != null) p.bulkMin = r.bulk_min;
  if (r.bulk_step != null) p.bulkStep = r.bulk_step;
  return p;
}

async function listProducts({ publicOnly = false } = {}, c = { query }) {
  const { rows } = await c.query(`${PRODUCT_SQL} ${publicOnly ? "WHERE NOT p.paused" : ""} ORDER BY p.id`);
  return rows.map(toProduct);
}
async function getProduct(id, c = { query }) {
  const { rows } = await c.query(`${PRODUCT_SQL} WHERE p.id = $1`, [id]);
  return rows[0] ? toProduct(rows[0]) : null;
}

// Valida lo que llega del panel
function cleanProduct(input, prev) {
  const p = { ...(prev || {}), ...input };
  const out = {
    name: v.str(p.name, "El nombre", { min: 1, max: 160 }),
    cat: v.slugId(p.cat, "La categoría"),
    desc: v.str(p.desc, "La descripción", { max: 2000 }),
    image: image(p.image),
    price: v.int(p.price, "El precio", { max: 1e8 }),
    oldPrice: v.int(p.oldPrice, "El precio anterior", { max: 1e8, nullable: true }) || null,
    stock: v.int(p.stock ?? 0, "El stock", { max: 1e6 }),
    featured: !!p.featured, isNew: !!p.isNew, paused: !!p.paused,
    perKg: !!p.perKg, bulk: !!p.bulk,
    kgPrice: p.perKg ? v.int(p.kgPrice, "El precio por kg", { max: 1e8, nullable: true }) : null,
    kgOld: p.perKg ? v.int(p.kgOld, "El precio anterior por kg", { max: 1e8, nullable: true }) : null,
    bulkMin: v.int(p.bulkMin, "El mínimo", { min: 10, max: 100000, nullable: true }),
    bulkStep: v.int(p.bulkStep, "El paso", { min: 1, max: 10000, nullable: true }),
    tags: v.arr(p.tags || [], "Las etiquetas", { max: 30 }).map((t) => v.slugId(t, "La etiqueta")),
    variants: v.arr(p.variants || [], "Las presentaciones", { max: 20 }).map((x) => ({
      label: v.str(x?.label, "La presentación", { min: 1, max: 40 }),
      mult: v.num(x?.mult ?? 1, "El multiplicador", { min: 0.0001, max: 10000 }),
      price: x?.price == null ? null : v.int(x.price, "El precio de la presentación", { max: 1e8 }),
      old: x?.old == null || x.old === "" ? null : v.int(x.old, "El precio anterior de la presentación", { max: 1e8 }),
    })),
  };
  if (!out.variants.length) throw bad("El producto necesita al menos una presentación");
  return out;
}

async function writeProduct(c, id, p) {
  const cols = [p.name, p.cat, p.desc, p.image, p.price, p.oldPrice, p.perKg, p.kgPrice, p.kgOld, p.bulk, p.bulkMin, p.bulkStep, p.stock, p.featured, p.isNew, p.paused];
  let row;
  if (id) {
    ({ rows: [row] } = await c.query(`UPDATE products SET name=$2, cat_id=$3, description=$4, image=$5, price=$6, old_price=$7, per_kg=$8, kg_price=$9, kg_old=$10,
      bulk=$11, bulk_min=$12, bulk_step=$13, stock=$14, featured=$15, is_new=$16, paused=$17, updated_at=now() WHERE id=$1 RETURNING id`, [id, ...cols]));
  } else {
    ({ rows: [row] } = await c.query(`INSERT INTO products(name, cat_id, description, image, price, old_price, per_kg, kg_price, kg_old, bulk, bulk_min, bulk_step, stock, featured, is_new, paused)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`, cols));
  }
  await c.query("DELETE FROM product_variants WHERE product_id = $1", [row.id]);
  for (const [i, x] of p.variants.entries()) {
    await c.query("INSERT INTO product_variants(product_id, position, label, mult, price, old_price) VALUES ($1,$2,$3,$4,$5,$6)", [row.id, i, x.label, x.mult, x.price, x.old]);
  }
  await c.query("DELETE FROM product_tags WHERE product_id = $1", [row.id]);
  if (p.tags.length) await c.query("INSERT INTO product_tags(product_id, tag_id) SELECT $1, id FROM tags WHERE id = ANY($2::text[])", [row.id, p.tags]);
  return row.id;
}

// Guardar un producto: se combina con lo guardado y se mantienen coherentes los precios (misma regla que la tienda)
async function saveProduct(input, userId, c) {
  if (!c) return tx((cl) => saveProduct(input, userId, cl));
  const id = input?.id != null ? v.int(input.id, "El producto", { min: 1 }) : null;
  const prev = id ? await getProduct(id, c) : null;
  const merged = Pricing.syncPerKg({ ...(prev || {}), ...input, variants: input.variants ?? prev?.variants }, prev);
  const p = cleanProduct(merged, null);
  const { rows } = await c.query("SELECT 1 FROM categories WHERE id = $1", [p.cat]);
  if (!rows.length) throw bad("La categoría no existe");
  const realId = await writeProduct(c, prev ? id : null, p);
  if (prev && prev.stock !== p.stock) {
    await c.query("INSERT INTO stock_movements(product_id, delta, reason, ref, stock_after, user_id) VALUES ($1,$2,'Ajuste manual','',$3,$4)", [realId, p.stock - prev.stock, p.stock, userId || null]);
  }
  return getProduct(realId, c);
}
// Guardar varios (aumentos masivos, ofertas, quitar una etiqueta): todo o nada
async function saveProducts(list, userId) {
  v.arr(list, "Los productos", { max: 5000 });
  return tx(async (c) => { const out = []; for (const p of list) out.push(await saveProduct(p, userId, c)); return out; });
}
async function deleteProduct(id) {
  const { rowCount } = await query("DELETE FROM products WHERE id = $1", [v.int(id, "El producto", { min: 1 })]);
  if (!rowCount) throw notFound("Producto no encontrado");
  return true;
}

/* ---------- Stock ---------- */
async function adjustStock(id, delta, reason, ref, userId, c) {
  if (!c) return tx((cl) => adjustStock(id, delta, reason, ref, userId, cl));
  id = v.int(id, "El producto", { min: 1 }); delta = v.int(delta, "La cantidad", { min: -1e6, max: 1e6 });
  reason = v.str(reason, "El motivo", { min: 1, max: 60 }); ref = v.str(ref || "", "La referencia", { max: 40 });
  const { rows: [r] } = await c.query("SELECT stock FROM products WHERE id = $1 FOR UPDATE", [id]);
  if (!r) return null;
  const after = Math.max(0, r.stock + delta);
  if (after !== r.stock) {
    await c.query("UPDATE products SET stock = $2, updated_at = now() WHERE id = $1", [id, after]);
    await c.query("INSERT INTO stock_movements(product_id, delta, reason, ref, stock_after, user_id) VALUES ($1,$2,$3,$4,$5,$6)", [id, after - r.stock, reason, ref, after, userId || null]);
  }
  return getProduct(id, c);
}
async function listStockLog(productId) {
  const { rows } = await query(
    `SELECT 'm' || id AS id, product_id AS "productId", delta, reason, ref, at, stock_after AS stock FROM stock_movements
     ${productId != null ? "WHERE product_id = $1" : ""} ORDER BY at DESC, id DESC LIMIT 500`, productId != null ? [productId] : []);
  return rows;
}

/* ---------- Tienda (opciones) ---------- */
async function getStore() {
  const { rows } = await query("SELECT value FROM settings WHERE key = 'store'");
  return rows[0]?.value || {};
}
const STORE_RULES = {
  name: (x) => v.str(x, "El nombre", { min: 1, max: 80 }), shortName: (x) => v.str(x, "El nombre corto", { min: 1, max: 30 }),
  tagline: (x) => v.str(x, "La bajada", { max: 80 }), logo: (x) => image(x, "El logo"),
  colorBrand: (x) => v.color(x, "El color"), colorDark: (x) => v.color(x, "El color oscuro"),
  address: (x) => v.str(x, "La dirección", { max: 160 }), hours: (x) => v.str(x, "Los horarios", { max: 160 }),
  city: (x) => v.str(x, "La ciudad", { max: 80 }), whatsapp: (x) => { const d = v.phoneDigits(x); if (d && (d.length < 10 || d.length > 15)) throw bad("Revisá el número de WhatsApp"); return d; },
  instagram: (x) => v.url(x, "Instagram"), facebook: (x) => v.url(x, "Facebook"),
  showCountdown: (x) => !!x, autoCancelHours: (x) => v.int(x, "Las horas", { max: 720 }),
  freeShippingFrom: (x) => v.int(x, "El envío gratis desde", { max: 1e8 }), shippingCost: (x) => v.int(x, "El costo de envío", { max: 1e7 }),
  transferDiscount: (x) => v.num(x, "El descuento por transferencia", { min: 0, max: 0.5 }),
  promoEndsAt: (x) => { const d = new Date(x); if (isNaN(d)) throw bad("La fecha no es válida"); return d.toISOString(); },
  heroOrder: (x) => v.arr(x, "El orden", { max: 200 }).map((n) => v.int(n, "El producto", { min: 1 })),
  // Novedades plus de la portada: { idProducto: "destacada" | "oferta" }
  heroPlus: (x) => {
    if (!x || typeof x !== "object" || Array.isArray(x)) throw bad("Las novedades plus no son válidas");
    const out = {};
    for (const [id, kind] of Object.entries(x).slice(0, 200)) {
      if (!["destacada", "oferta"].includes(kind)) continue;
      out[v.int(Number(id), "El producto", { min: 1 })] = kind;
    }
    return out;
  },
  banners: (x) => v.arr(x, "Los banners", { max: 12 }).map((b) => ({
    id: v.str(b?.id, "El banner", { min: 1, max: 40 }), visible: b?.visible !== false,
    link: (() => { const l = v.str(b?.link, "El link", { max: 80 }) || "productos"; if (!/^(productos|ofertas|novedades|cat:[a-z0-9-]+|prod:\d+)$/.test(l)) throw bad("El link del banner no es válido"); return l; })(),
    title: v.str(b?.title, "El título", { max: 80 }), highlight: v.str(b?.highlight, "El destacado", { max: 80 }),
    subtitle: v.str(b?.subtitle, "La bajada", { max: 160 }), tags: v.str(b?.tags, "Los sellos", { max: 160 }),
    image: image(b?.image, "La imagen del banner"), imageMobile: image(b?.imageMobile, "La imagen del banner"),
  })),
  shippingZones: (x) => v.arr(x, "Las zonas", { max: 50 }),
};
async function saveStore(patch) {
  if (!patch || typeof patch !== "object") throw bad("Datos no válidos");
  const clean = {};
  for (const [k, val] of Object.entries(patch)) {
    if (!STORE_RULES[k]) continue;   // se ignoran claves desconocidas
    clean[k] = STORE_RULES[k](val);
  }
  const { rows } = await query(`INSERT INTO settings(key, value) VALUES ('store', $1)
    ON CONFLICT (key) DO UPDATE SET value = settings.value || $1, updated_at = now() RETURNING value`, [clean]);
  return rows[0].value;
}

/* ---------- Categorías y etiquetas ---------- */
async function listCategories() {
  const { rows } = await query("SELECT id, name, color FROM categories ORDER BY position, name");
  return rows.map((r) => ({ id: r.id, name: r.name, color: r.color || undefined }));
}
async function saveCategories(list) {
  v.arr(list, "Las categorías", { max: 100 });
  const clean = list.map((c) => ({ id: v.slugId(c?.id, "La categoría"), name: v.str(c?.name, "El nombre", { min: 1, max: 60 }), color: v.color(c?.color, "El color") }));
  if (new Set(clean.map((c) => c.id)).size !== clean.length) throw bad("Hay categorías repetidas");
  return tx(async (c) => {
    const { rows } = await c.query("SELECT DISTINCT cat_id FROM products WHERE NOT (cat_id = ANY($1::text[]))", [clean.map((x) => x.id)]);
    if (rows.length) throw conflict("No se puede borrar una categoría que tiene productos");
    await c.query("DELETE FROM categories WHERE NOT (id = ANY($1::text[]))", [clean.map((x) => x.id)]);
    for (const [i, x] of clean.entries()) {
      await c.query(`INSERT INTO categories(id, name, color, position) VALUES ($1,$2,$3,$4)
        ON CONFLICT (id) DO UPDATE SET name = $2, color = $3, position = $4`, [x.id, x.name, x.color, i]);
    }
    return clean;
  });
}
async function getTags() {
  const { rows } = await query("SELECT id, name FROM tags ORDER BY position, name");
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}
async function saveTags(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw bad("Etiquetas no válidas");
  const list = Object.entries(obj).map(([id, name]) => ({ id: v.slugId(id, "La etiqueta"), name: v.str(name, "El nombre", { min: 1, max: 40 }) }));
  if (list.length > 100) throw bad("Demasiadas etiquetas");
  return tx(async (c) => {
    await c.query("DELETE FROM tags WHERE NOT (id = ANY($1::text[]))", [list.map((x) => x.id)]);
    for (const [i, x] of list.entries()) {
      await c.query("INSERT INTO tags(id, name, position) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET name = $2, position = $3", [x.id, x.name, i]);
    }
    return Object.fromEntries(list.map((x) => [x.id, x.name]));
  });
}

/* ---------- Reseñas ---------- */
const SOURCES = ["google", "instagram", "whatsapp", "local", "ejemplo"];
async function listReviews({ publicOnly = false } = {}) {
  const { rows } = await query(`SELECT name, source, stars, title, text, hidden FROM reviews ${publicOnly ? "WHERE NOT hidden" : ""} ORDER BY position, id`);
  return rows.map((r) => ({ name: r.name, source: r.source, stars: r.stars, title: r.title, text: r.text, ...(r.hidden ? { hidden: true } : {}) }));
}
async function saveReviews(list) {
  v.arr(list, "Las reseñas", { max: 200 });
  const clean = list.map((r) => ({ name: v.str(r?.name, "El nombre", { min: 1, max: 60 }), source: v.oneOf(r?.source || "google", SOURCES, "El origen"),
    stars: v.int(r?.stars ?? 5, "Las estrellas", { min: 1, max: 5 }), title: v.str(r?.title, "El título", { max: 120 }),
    text: v.str(r?.text, "El comentario", { min: 1, max: 1500 }), hidden: !!r?.hidden }));
  return tx(async (c) => {
    await c.query("DELETE FROM reviews");
    for (const [i, r] of clean.entries()) {
      await c.query("INSERT INTO reviews(position, name, source, stars, title, text, hidden) VALUES ($1,$2,$3,$4,$5,$6,$7)", [i, r.name, r.source, r.stars, r.title, r.text, r.hidden]);
    }
    return clean;
  });
}

/* ---------- Historial de precios y datos de clientes ---------- */
async function listPriceHistory() {
  const { rows } = await query("SELECT data FROM price_history ORDER BY created_at DESC LIMIT 20");
  return rows.map((r) => r.data);
}
async function addPriceHistory(entry) {
  if (!entry || typeof entry !== "object") throw bad("Datos no válidos");
  const id = v.str(entry.id, "El registro", { min: 1, max: 40 });
  if (JSON.stringify(entry).length > 500000) throw bad("Registro demasiado grande");
  await query("INSERT INTO price_history(id, data) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING", [id, entry]);
  await query("DELETE FROM price_history WHERE id NOT IN (SELECT id FROM price_history ORDER BY created_at DESC LIMIT 20)");
  return entry;
}
async function removePriceHistory(id) { await query("DELETE FROM price_history WHERE id = $1", [String(id)]); return true; }

async function getCustomerMeta() {
  const { rows } = await query("SELECT key, note FROM customer_meta");
  return Object.fromEntries(rows.map((r) => [r.key, { note: r.note }]));
}
async function saveCustomerMeta(key, patch) {
  key = v.phoneDigits(key); if (key.length < 8 || key.length > 15) throw bad("Cliente no válido");
  const note = v.str(patch?.note, "La nota", { max: 2000 });
  await query("INSERT INTO customer_meta(key, note) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET note = $2, updated_at = now()", [key, note]);
  return { note };
}

module.exports = {
  listProducts, getProduct, saveProduct, saveProducts, deleteProduct, adjustStock, listStockLog,
  getStore, saveStore, listCategories, saveCategories, getTags, saveTags, listReviews, saveReviews,
  listPriceHistory, addPriceHistory, removePriceHistory, getCustomerMeta, saveCustomerMeta, toProduct,
};
