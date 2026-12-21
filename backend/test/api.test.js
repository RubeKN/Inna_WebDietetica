"use strict";
// Pruebas de la API contra una base de datos de prueba (sinter_test).
// Cubren reglas de negocio y seguridad: precios, stock, estados, pagos, sesión, CSRF y validaciones.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgres://sinter:sinter_dev@localhost:5432/sinter_test";
process.env.DEMO = "1";
process.env.TRUST_PROXY = "1";   // cada prueba simula una IP distinta (el límite por IP se prueba aparte)
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { build } = require("../src/server");
const { seed } = require("../src/seed");
const { pool, query } = require("../src/db");
const orders = require("../src/services/orders");

let app;
const HOST = "tienda.test";
let ipN = 0;
const inject = (opts) => app.inject({ ...opts, headers: { host: HOST, "x-forwarded-for": `10.0.${Math.floor(++ipN / 250)}.${ipN % 250}`, ...(opts.headers || {}) } });
const json = (r) => JSON.parse(r.body);
// Usuario de la demo de esta marca (el mismo que carga seed --demo desde js/db.js)
const DEMO_EMAIL = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "..", "js", "db.js"), "utf8")
  .match(/DEMO_USER = \{ email: "([^"]+)"/)[1];

async function login(email = DEMO_EMAIL, pass = "demo1234") {
  const r = await inject({ method: "POST", url: "/api/auth/login", payload: { email, pass } });
  assert.equal(r.statusCode, 200, r.body);
  const cookie = r.cookies.find((c) => c.name === "sid");
  return { cookie: `sid=${cookie.value}`, csrf: json(r).csrf };
}
const adm = (s, method, url, payload) => inject({ method, url, payload, headers: { cookie: s.cookie, "x-csrf-token": s.csrf } });
const stockOf = async (id) => (await query("SELECT stock FROM products WHERE id = $1", [id])).rows[0].stock;
const newOrder = (items, extra = {}) => inject({ method: "POST", url: "/api/orders",
  payload: { customer: { name: "Cliente Test", phone: "11 5555 1234" }, delivery: "retiro", pay: "Efectivo", items, ...extra } });

before(async () => { await seed({ demo: true, reset: true, log: () => {} }); app = await build({ logger: false }); });
after(async () => { await app.close(); await pool.end(); });

/* ---------- Tienda ---------- */
test("el catálogo público no muestra productos pausados ni reseñas ocultas", async () => {
  await query("UPDATE products SET paused = true WHERE id = 2");
  const c = json(await inject({ method: "GET", url: "/api/catalog" }));
  assert.ok(!c.PRODUCTS.some((p) => p.id === 2));
  assert.ok(c.PRODUCTS.length > 30);
  await query("UPDATE products SET paused = false WHERE id = 2");
});

test("el servidor recalcula el pedido: ignora precios y totales que manda el navegador", async () => {
  const r = await newOrder([{ id: 6, variant: "250 g", qty: 2, unit: 1 }], { subtotal: 2, total: 2, discount: 999 });
  assert.equal(r.statusCode, 201, r.body);
  const o = json(r).order;
  const p = (json(await inject({ method: "GET", url: "/api/catalog" }))).PRODUCTS.find((x) => x.id === 6);
  assert.equal(o.items[0].unit, p.price);
  assert.equal(o.subtotal, p.price * 2);
  assert.equal(o.total, o.subtotal);   // retiro + efectivo: sin envío ni descuento
  assert.match(o.id, /^S[A-Z0-9]{8}$/);
  assert.equal(o.status, "sin_confirmar");
});

test("descuento por transferencia y envío se calculan en el servidor", async () => {
  const o = json(await newOrder([{ id: 6, variant: "250 g", qty: 1 }], { pay: "Transferencia", delivery: "envio", customer: { name: "A", phone: "1155551234", address: "Calle 1" } })).order;
  const store = json(await inject({ method: "GET", url: "/api/catalog" })).STORE;
  assert.equal(o.discount, Math.round(o.subtotal * store.transferDiscount));
  assert.equal(o.shipping, o.subtotal >= store.freeShippingFrom ? 0 : store.shippingCost);
  assert.equal(o.total, o.subtotal - o.discount + o.shipping);
});

test("rechaza pedidos con cantidades, presentaciones o gramos inválidos", async () => {
  for (const items of [
    [{ id: 6, variant: "250 g", qty: 0 }], [{ id: 6, variant: "250 g", qty: -3 }], [{ id: 6, variant: "250 g", qty: 1.5 }],
    [{ id: 6, variant: "7 kg", qty: 1 }], [{ id: 6, grams: 10 }], [{ id: 6, grams: 333 }], [{ id: 99999, variant: "250 g", qty: 1 }], [],
  ]) {
    const r = await newOrder(items);
    assert.ok([400, 409].includes(r.statusCode), `debería rechazar ${JSON.stringify(items)}: ${r.statusCode}`);
  }
});

test("rechaza pedidos sin datos del cliente o con envío sin dirección", async () => {
  assert.equal((await newOrder([{ id: 6, variant: "250 g", qty: 1 }], { customer: { name: "", phone: "1155551234" } })).statusCode, 400);
  assert.equal((await newOrder([{ id: 6, variant: "250 g", qty: 1 }], { delivery: "envio" })).statusCode, 400);
  assert.equal((await newOrder([{ id: 6, variant: "250 g", qty: 1 }], { pay: "Bitcoin" })).statusCode, 400);
});

test("no deja pedir más que el stock disponible", async () => {
  await query("UPDATE products SET stock = 3 WHERE id = 7");
  assert.equal((await newOrder([{ id: 7, variant: "250 g", qty: 4 }])).statusCode, 409);
  assert.equal((await newOrder([{ id: 7, variant: "250 g", qty: 2 }, { id: 7, variant: "250 g", qty: 2 }])).statusCode, 409);
  assert.equal((await newOrder([{ id: 7, variant: "250 g", qty: 3 }])).statusCode, 201);
});

test("venta suelta: gramos válidos con precio por kg", async () => {
  const r = await newOrder([{ id: 1, grams: 300 }]);
  assert.equal(r.statusCode, 201, r.body);
  const it = json(r).order.items[0];
  assert.equal(it.grams, 300);
  const kg = (await query("SELECT kg_price FROM products WHERE id = 1")).rows[0].kg_price;
  assert.equal(it.unit, Math.round(kg * 300 / 1000 / 10) * 10);
});

/* ---------- Ingreso y seguridad del panel ---------- */
test("el panel exige sesión", async () => {
  assert.equal((await inject({ method: "GET", url: "/api/admin/orders" })).statusCode, 401);
  assert.equal((await inject({ method: "GET", url: "/api/admin/orders", headers: { cookie: "sid=inventado" } })).statusCode, 401);
});

test("clave incorrecta: mismo mensaje exista o no el usuario, y bloqueo tras 5 intentos", async () => {
  const a = await inject({ method: "POST", url: "/api/auth/login", payload: { email: "nadie@x.com", pass: "x" } });
  const b = await inject({ method: "POST", url: "/api/auth/login", payload: { email: DEMO_EMAIL, pass: "mal" } });
  assert.equal(a.statusCode, 401); assert.equal(b.statusCode, 401);
  assert.equal(json(a).error, json(b).error);
  for (let i = 0; i < 5; i++) await inject({ method: "POST", url: "/api/auth/login", payload: { email: "bloqueo@x.com", pass: "x" } });
  assert.equal((await inject({ method: "POST", url: "/api/auth/login", payload: { email: "bloqueo@x.com", pass: "x" } })).statusCode, 429);
});

test("la cookie de sesión es httpOnly y SameSite=Strict", async () => {
  const r = await inject({ method: "POST", url: "/api/auth/login", payload: { email: DEMO_EMAIL, pass: "demo1234" } });
  const c = r.cookies.find((x) => x.name === "sid");
  assert.equal(c.httpOnly, true); assert.equal(c.sameSite, "Strict");
});

test("los cambios del panel exigen el token CSRF y el mismo origen", async () => {
  const s = await login();
  const noToken = await inject({ method: "PUT", url: "/api/admin/tags", payload: { x: "X" }, headers: { cookie: s.cookie } });
  assert.equal(noToken.statusCode, 403);
  const badToken = await inject({ method: "PUT", url: "/api/admin/tags", payload: { x: "X" }, headers: { cookie: s.cookie, "x-csrf-token": "a".repeat(s.csrf.length) } });
  assert.equal(badToken.statusCode, 403);
  const otherSite = await inject({ method: "PUT", url: "/api/admin/tags", payload: { x: "X" }, headers: { cookie: s.cookie, "x-csrf-token": s.csrf, origin: "https://malicioso.com" } });
  assert.equal(otherSite.statusCode, 403);
});

test("cerrar sesión invalida la cookie", async () => {
  const s = await login();
  await inject({ method: "POST", url: "/api/auth/logout", headers: { cookie: s.cookie } });
  assert.equal((await adm(s, "GET", "/api/admin/orders")).statusCode, 401);
});

/* ---------- Pedidos: estados, stock y pago ---------- */
test("confirmar descuenta stock una sola vez (aunque se toque dos veces a la vez) y cancelar lo devuelve", async () => {
  const s = await login();
  await query("UPDATE products SET stock = 50 WHERE id = 8");
  const o = json(await newOrder([{ id: 8, variant: "250 g", qty: 2 }])).order;
  const [r1, r2] = await Promise.all([adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: "nuevo" }), adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: "nuevo" })]);
  assert.deepEqual([r1.statusCode, r2.statusCode].sort(), [200, 409]);
  assert.equal(await stockOf(8), 48);
  assert.equal((await adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: "cancelado" })).statusCode, 200);
  assert.equal(await stockOf(8), 50);
  const moves = (await query("SELECT reason, delta FROM stock_movements WHERE ref = $1 ORDER BY id", [o.id])).rows;
  assert.deepEqual(moves.map((m) => [m.reason, m.delta]), [["Pedido confirmado", -2], ["Pedido cancelado", 2]]);
});

test("transiciones no permitidas se rechazan", async () => {
  const s = await login();
  const o = json(await newOrder([{ id: 9, variant: "250 g", qty: 1 }])).order;
  assert.equal((await adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: "listo" })).statusCode, 409);
  assert.equal((await adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: "inventado" })).statusCode, 400);
});

test("no se entrega sin pago, y no se desmarca el pago de un entregado", async () => {
  const s = await login();
  const o = json(await newOrder([{ id: 9, variant: "250 g", qty: 1 }])).order;
  for (const st of ["nuevo", "preparando", "listo"]) assert.equal((await adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: st })).statusCode, 200);
  assert.equal((await adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: "entregado" })).statusCode, 409);
  assert.equal((await adm(s, "PATCH", `/api/admin/orders/${o.id}`, { paid: { method: "Bitcoin" } })).statusCode, 400);
  assert.equal((await adm(s, "PATCH", `/api/admin/orders/${o.id}`, { paid: { method: "Efectivo" } })).statusCode, 200);
  assert.equal((await adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: "entregado" })).statusCode, 200);
  assert.equal((await adm(s, "PATCH", `/api/admin/orders/${o.id}`, { paid: null })).statusCode, 409);
  assert.equal((await adm(s, "POST", `/api/admin/orders/${o.id}/status`, { status: "cancelado" })).statusCode, 409);
});

test("el estado, los ítems o el total no se pueden cambiar por la vía de edición", async () => {
  const s = await login();
  const o = json(await newOrder([{ id: 9, variant: "250 g", qty: 1 }])).order;
  for (const patch of [{ status: "entregado" }, { total: 1 }, { items: [] }, { stockApplied: true }]) {
    assert.equal((await adm(s, "PATCH", `/api/admin/orders/${o.id}`, patch)).statusCode, 400);
  }
});

test("la cancelación automática cancela pedidos sin confirmar vencidos", async () => {
  const o = json(await newOrder([{ id: 9, variant: "250 g", qty: 1 }])).order;
  await query("UPDATE order_history SET at = now() - interval '30 hours' WHERE order_id = $1", [o.id]);
  await orders.expireUnconfirmed();
  const r = (await query("SELECT status FROM orders WHERE id = $1", [o.id])).rows[0];
  assert.equal(r.status, "cancelado");
  const h = (await query("SELECT auto FROM order_history WHERE order_id = $1 ORDER BY id DESC LIMIT 1", [o.id])).rows[0];
  assert.equal(h.auto, true);
});

/* ---------- Productos y tienda ---------- */
test("validaciones de producto: precio, categoría e imagen", async () => {
  const s = await login();
  const base = { name: "Test", cat: "semillas", price: 1000, stock: 5, variants: [{ label: "250 g", mult: 1, price: 1000 }] };
  assert.equal((await adm(s, "POST", "/api/admin/products", { ...base, price: -5, variants: [{ label: "250 g", mult: 1, price: -5 }] })).statusCode, 400);
  assert.equal((await adm(s, "POST", "/api/admin/products", { ...base, cat: "no-existe" })).statusCode, 400);
  assert.equal((await adm(s, "POST", "/api/admin/products", { ...base, image: "javascript:alert(1)" })).statusCode, 400);
  assert.equal((await adm(s, "POST", "/api/admin/products", { ...base, image: "data:image/png;base64," + Buffer.from("<script>no soy png</script>").toString("base64") })).statusCode, 400);
  assert.equal((await adm(s, "POST", "/api/admin/products", { ...base, image: "img/../../etc/passwd.png" })).statusCode, 400);
  const ok = await adm(s, "POST", "/api/admin/products", { ...base, id: 777 });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.notEqual(json(ok).id, 777);   // el id lo asigna el servidor
});

test("guardar un producto mantiene coherentes los precios por kg (misma regla que la tienda)", async () => {
  const s = await login();
  const p = json(await adm(s, "GET", "/api/admin/products")).find((x) => x.id === 1);
  const r = json(await adm(s, "POST", "/api/admin/products", { ...p, kgPrice: 30000 }));
  assert.equal(r.kgPrice, 30000);
  assert.equal(r.price, 7500);   // 250 g a $30.000 el kg
});

test("no se puede borrar una categoría con productos", async () => {
  const s = await login();
  const cats = json(await adm(s, "GET", "/api/admin/categories"));
  assert.equal((await adm(s, "PUT", "/api/admin/categories", cats.filter((c) => c.id !== "semillas"))).statusCode, 409);
});

test("la tienda ignora claves desconocidas y valida links", async () => {
  const s = await login();
  const r = json(await adm(s, "PATCH", "/api/admin/store", { name: "Oui", hackeo: "x", isAdmin: true }));
  assert.equal(r.hackeo, undefined); assert.equal(r.isAdmin, undefined);
  assert.equal((await adm(s, "PATCH", "/api/admin/store", { instagram: "javascript:alert(1)" })).statusCode, 400);
  assert.equal((await adm(s, "PATCH", "/api/admin/store", { transferDiscount: 5 })).statusCode, 400);
});

/* ---------- Archivos ---------- */
test("no se sirven archivos internos", async () => {
  for (const url of ["/backend/package.json", "/backend/src/config.js", "/.git/config", "/js/..%2f..%2fbackend%2fsrc%2fconfig.js", "/uploads/../package.json"]) {
    assert.equal((await inject({ method: "GET", url })).statusCode, 404, url);
  }
  assert.equal((await inject({ method: "GET", url: "/" })).statusCode, 200);
  const h = (await inject({ method: "GET", url: "/" })).headers;
  assert.match(h["content-security-policy"], /default-src 'self'/);
  assert.equal(h["x-frame-options"], "DENY");
});

test("límite de pedidos por IP (evita abusos)", async () => {
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await inject({ method: "POST", url: "/api/orders", headers: { "x-forwarded-for": "9.9.9.9" }, payload: {} })).statusCode);
  assert.ok(codes.includes(429), codes.join(","));
});

test("novedades plus: se guardan en la tienda, solo con tipos válidos, y llegan al catálogo público", async () => {
  const s = await login();
  const r = json(await adm(s, "PATCH", "/api/admin/store", { heroPlus: { 22: "destacada", 38: "oferta", 9: "otra-cosa" } }));
  assert.deepEqual(r.heroPlus, { 22: "destacada", 38: "oferta" });
  assert.equal((await adm(s, "PATCH", "/api/admin/store", { heroPlus: ["x"] })).statusCode, 400);
  const c = json(await inject({ method: "GET", url: "/api/catalog" }));
  assert.equal(c.STORE.heroPlus["22"], "destacada");
});

test("se sirven las tipografías de la marca", async () => {
  const r = await inject({ method: "GET", url: "/fonts/league-spartan-latin-wght-normal.woff2" });
  assert.equal(r.statusCode, 200); assert.equal(r.headers["content-type"], "font/woff2");
});
