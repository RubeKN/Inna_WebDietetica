"use strict";
// Rutas de la API.
//  /api/catalog, /api/orders          -> públicas (la tienda)
//  /api/auth/*                         -> ingreso al panel
//  /api/admin/*                        -> panel (sesión + CSRF)
const config = require("../config");
const { query } = require("../db");
const auth = require("../auth");
const catalog = require("../services/catalog");
const orders = require("../services/orders");
const { HttpError } = require("../errors");

const audit = (req, action, ref = "", data = null) =>
  query("INSERT INTO audit_log(user_id, action, ref, data, ip) VALUES ($1,$2,$3,$4,$5)", [req.user?.id || null, action, String(ref), data, req.ip]).catch(() => {});

async function publicRoutes(app) {
  app.get("/api/health", async () => ({ ok: true }));

  // Catálogo para la tienda: sin productos pausados ni reseñas ocultas
  app.get("/api/catalog", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const [STORE, CATEGORIES, TAGS, PRODUCTS, REVIEWS] = await Promise.all([
      catalog.getStore(), catalog.listCategories(), catalog.getTags(), catalog.listProducts({ publicOnly: true }), catalog.listReviews({ publicOnly: true })]);
    return { STORE, CATEGORIES, TAGS, PRODUCTS, REVIEWS };
  });

  // Nuevo pedido desde la tienda (limitado por IP para evitar abusos)
  app.post("/api/orders", { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } }, bodyLimit: 64 * 1024 }, async (req, reply) => {
    const order = await orders.createOrder(req.body);
    reply.code(201);
    return { order };
  });

  /* ---------- Ingreso ---------- */
  app.post("/api/auth/login", { config: { rateLimit: { max: 10, timeWindow: "5 minutes" } } }, async (req, reply) => {
    const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 200);
    const pass = String(req.body?.pass || "").slice(0, 200);
    if (await auth.tooManyAttempts(email)) throw new HttpError(429, "Demasiados intentos. Probá de nuevo en 15 minutos.", "locked");
    const { rows: [u] } = await query("SELECT * FROM users WHERE email = $1", [email]);
    const ok = await auth.verifyPassword(pass, u ? u.pass_hash : await auth.getDummy());
    await auth.logAttempt(email, req.ip, !!(u && ok));
    if (!u || !ok) throw new HttpError(401, "Email o contraseña incorrectos", "bad_credentials");
    const csrf = await auth.createSession(reply, u, req);
    await query("INSERT INTO audit_log(user_id, action, ip) VALUES ($1,'login',$2)", [u.id, req.ip]);
    return { user: { email: u.email, name: u.name, role: u.role }, csrf };
  });
  app.post("/api/auth/logout", async (req, reply) => { await auth.endSession(req, reply); return { ok: true }; });
  app.get("/api/auth/me", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const s = await auth.sessionFor(req);
    return s ? { user: { email: s.email, name: s.name, role: s.role }, csrf: s.csrf } : { user: null };
  });
}

async function adminRoutes(app) {
  app.addHook("preHandler", auth.requireUser);
  app.addHook("onSend", async (req, reply, payload) => { reply.header("Cache-Control", "no-store"); return payload; });
  const id = (req) => Number(req.params.id);

  /* Productos */
  app.get("/api/admin/products", async () => catalog.listProducts());
  app.post("/api/admin/products", async (req) => { const p = await catalog.saveProduct(req.body, req.user.id); audit(req, "product.save", p.id); return p; });
  app.put("/api/admin/products", async (req) => { const list = await catalog.saveProducts(req.body, req.user.id); audit(req, "products.bulk", list.length); return list; });
  app.delete("/api/admin/products/:id", async (req) => { await catalog.deleteProduct(id(req)); audit(req, "product.delete", id(req)); return { ok: true }; });
  app.post("/api/admin/products/:id/stock", async (req) => {
    const p = await catalog.adjustStock(id(req), req.body?.delta, req.body?.reason, req.body?.ref, req.user.id);
    audit(req, "stock.adjust", id(req), { delta: req.body?.delta, reason: req.body?.reason });
    return p;
  });
  app.get("/api/admin/stock-log", async (req) => catalog.listStockLog(req.query.product != null ? Number(req.query.product) : null));

  /* Tienda, categorías, etiquetas, reseñas */
  app.get("/api/admin/store", async () => catalog.getStore());
  app.patch("/api/admin/store", { bodyLimit: 12 * 1024 * 1024 }, async (req) => { const s = await catalog.saveStore(req.body); audit(req, "store.save", "", { keys: Object.keys(req.body || {}) }); return s; });
  app.get("/api/admin/categories", async () => catalog.listCategories());
  app.put("/api/admin/categories", async (req) => { const r = await catalog.saveCategories(req.body); audit(req, "categories.save"); return r; });
  app.get("/api/admin/tags", async () => catalog.getTags());
  app.put("/api/admin/tags", async (req) => { const r = await catalog.saveTags(req.body); audit(req, "tags.save"); return r; });
  app.get("/api/admin/reviews", async () => catalog.listReviews());
  app.put("/api/admin/reviews", async (req) => { const r = await catalog.saveReviews(req.body); audit(req, "reviews.save"); return r; });

  /* Historial de precios y clientes */
  app.get("/api/admin/price-history", async () => catalog.listPriceHistory());
  app.post("/api/admin/price-history", { bodyLimit: 2 * 1024 * 1024 }, async (req) => catalog.addPriceHistory(req.body));
  app.delete("/api/admin/price-history/:hid", async (req) => catalog.removePriceHistory(req.params.hid));
  app.get("/api/admin/customer-meta", async () => catalog.getCustomerMeta());
  app.put("/api/admin/customer-meta/:key", async (req) => catalog.saveCustomerMeta(req.params.key, req.body));

  /* Pedidos */
  app.get("/api/admin/orders", async () => orders.listOrders());
  app.patch("/api/admin/orders/:oid", async (req) => { const o = await orders.updateOrder(req.params.oid, req.body); audit(req, "order.update", req.params.oid, { keys: Object.keys(req.body || {}) }); return o; });
  app.post("/api/admin/orders/:oid/status", async (req) => {
    const r = await orders.setStatus(req.params.oid, req.body?.status, { userId: req.user.id });
    audit(req, "order.status", req.params.oid, { status: req.body?.status });
    return r;
  });

  /* Demo: volver a los datos de ejemplo (solo con DEMO=1) */
  app.post("/api/admin/reset", async (req) => {
    if (!config.demo) throw new HttpError(403, "No disponible", "forbidden");
    const { seed } = require("../seed");
    await seed({ demo: true, reset: true, keepUsers: true, log: () => {} });
    return { ok: true };
  });
}

module.exports = { publicRoutes, adminRoutes };
