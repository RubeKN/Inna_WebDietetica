"use strict";
// Carga inicial: catálogo de la tienda (js/data.js) y, en modo demo, los pedidos de ejemplo.
// Usa el mismo código de la demo (js/db.js) para que los datos sean idénticos.
// Lee la tienda ya armada para la marca (config.siteRoot): así toma el nombre, textos y datos de esa marca.
//   node src/seed.js            -> catálogo
//   node src/seed.js --demo     -> catálogo + pedidos de ejemplo + usuario de prueba
//   node src/seed.js --reset    -> borra todo antes (¡cuidado!)
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pool, tx } = require("./db");
const { migrate } = require("./migrate");
const { hashPassword } = require("./auth");
const config = require("./config");

function loadDemoData() {
  const site = config.siteRoot;
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, val) => mem.set(k, String(val)), removeItem: (k) => mem.delete(k) };
  const ctx = { console, Date, Math, JSON, Promise, Map, Set, setTimeout, localStorage: storage, sessionStorage: storage,
    addEventListener() {}, document: { getElementById: () => null, body: null }, location: { reload() {} } };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ["js/marca.js", "js/data.js", "js/pricing.js", "js/db.js"]) vm.runInContext(fs.readFileSync(path.join(site, f), "utf8"), ctx, { filename: f });
  return ctx.DemoDB;
}

async function seed({ demo = false, reset = false, keepUsers = false, log = console.log } = {}) {
  await migrate({ log });
  const DB = loadDemoData();
  const cat = await DB.loadCatalog();
  const orders = demo ? await DB.listOrders() : [];
  await tx(async (c) => {
    if (reset) {
      await c.query(`TRUNCATE order_history, order_items, orders, stock_movements, product_tags, product_variants, products,
        tags, categories, reviews, price_history, customer_meta, settings, audit_log RESTART IDENTITY CASCADE`);
      if (demo && !keepUsers) await c.query("TRUNCATE sessions, login_attempts, users RESTART IDENTITY CASCADE");
    }
    const { rows } = await c.query("SELECT count(*)::int AS n FROM products");
    if (rows[0].n && !reset) { log("La base ya tiene productos: no se carga nada (usá --reset para empezar de cero)."); return; }

    await c.query("INSERT INTO settings(key, value) VALUES ('store', $1) ON CONFLICT (key) DO UPDATE SET value = $1", [cat.STORE]);
    for (const [i, x] of cat.CATEGORIES.entries()) await c.query("INSERT INTO categories(id, name, color, position) VALUES ($1,$2,$3,$4)", [x.id, x.name, x.color || null, i]);
    for (const [i, [id, name]] of Object.entries(cat.TAGS).entries()) await c.query("INSERT INTO tags(id, name, position) VALUES ($1,$2,$3)", [id, name, i]);
    for (const p of cat.PRODUCTS) {
      await c.query(`INSERT INTO products(id, name, cat_id, description, image, price, old_price, per_kg, kg_price, kg_old, bulk, bulk_min, bulk_step, stock, featured, is_new, paused)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [p.id, p.name, p.cat, p.desc || "", p.image || "", p.price, p.oldPrice || null, !!p.perKg, p.perKg ? p.kgPrice : null, p.perKg ? p.kgOld || null : null,
          !!p.bulk, p.bulkMin || null, p.bulkStep || null, p.stock || 0, !!p.featured, !!p.isNew, !!p.paused]);
      for (const [i, x] of (p.variants || []).entries()) {
        await c.query("INSERT INTO product_variants(product_id, position, label, mult, price, old_price) VALUES ($1,$2,$3,$4,$5,$6)", [p.id, i, x.label, x.mult ?? 1, x.price ?? null, x.old ?? null]);
      }
      for (const t of p.tags || []) await c.query("INSERT INTO product_tags(product_id, tag_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [p.id, t]);
    }
    await c.query("SELECT setval(pg_get_serial_sequence('products','id'), (SELECT COALESCE(max(id), 1) FROM products))");
    for (const [i, r] of cat.REVIEWS.entries()) {
      await c.query("INSERT INTO reviews(position, name, source, stars, title, text, hidden) VALUES ($1,$2,$3,$4,$5,$6,$7)", [i, r.name, r.source || "google", r.stars || 5, r.title || "", r.text, !!r.hidden]);
    }
    for (const o of orders) {
      await c.query(`INSERT INTO orders(id, status, customer_name, customer_phone, customer_address, customer_ref, delivery, pay, notes, subtotal, discount, shipping, total,
          stock_applied, paid_method, paid_at, demo, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,false,$14,$15,true,$16) ON CONFLICT (id) DO NOTHING`,
        [o.id, o.status, o.customer.name, o.customer.phone, o.customer.address || "", o.customer.ref || "", o.delivery, o.pay, o.notes || "",
          o.subtotal, o.discount, o.shipping, o.total, o.paid?.method || null, o.paid?.at || null, o.createdAt]);
      for (const [i, it] of o.items.entries()) {
        await c.query("INSERT INTO order_items(order_id, position, product_id, name, variant, qty, grams, unit) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING",
          [o.id, i, it.id, it.name, it.variant, it.qty, it.grams || null, it.unit]);
      }
      const hist = o.history || (o.status === "sin_confirmar" ? [{ status: "sin_confirmar", at: o.createdAt }] : [{ status: "sin_confirmar", at: o.createdAt }, { status: o.status, at: o.createdAt }]);
      for (const h of hist) await c.query("INSERT INTO order_history(order_id, status, auto, at) VALUES ($1,$2,$3,$4)", [o.id, h.status, !!h.auto, h.at]);
    }
    if (demo) {
      const cred = DB.demoCredentials;
      await c.query("INSERT INTO users(email, name, pass_hash, role) VALUES ($1,'Administrador',$2,'admin') ON CONFLICT (email) DO NOTHING", [cred.email, await hashPassword(cred.pass)]);
    }
    log(`Cargado: ${cat.PRODUCTS.length} productos, ${cat.CATEGORIES.length} categorías, ${Object.keys(cat.TAGS).length} etiquetas, ${orders.length} pedidos de ejemplo.`);
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  seed({ demo: args.includes("--demo"), reset: args.includes("--reset") })
    .then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { seed, loadDemoData };
