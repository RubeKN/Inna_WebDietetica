// =============================================================================
// Prueba de integración del adaptador Supabase (js/db.js) contra PostgreSQL
// local con las migraciones y el seed reales, usando tests/lib/supabase_falso.mjs.
//
// Uso:  PGHOST=... PGPORT=... PGUSER=postgres node tests/adaptador_supabase.mjs
// =============================================================================
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { crearClienteFalso } from "./lib/supabase_falso.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DB = process.env.TEST_DB_ADAPTADOR || "inna_adaptador";
const C = "11111111-1111-4111-8111-111111111111";
const psql = (args) => execFileSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

// ---------- Base nueva: stub + migraciones + seed + usuarios ----------
execFileSync("dropdb", ["--if-exists", DB], { stdio: "ignore" });
execFileSync("createdb", [DB]);
psql(["-d", DB, "-f", join(root, "supabase/tests/00_supabase_stub.sql")]);
for (const m of readdirSync(join(root, "supabase/migrations")).sort()) psql(["-d", DB, "-f", join(root, "supabase/migrations", m)]);
psql(["-d", DB, "-f", join(root, "supabase/seed.sql")]);
psql(["-d", DB, "-c", `
  INSERT INTO auth.users (id, email) VALUES
    ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@piloto.test'),
    ('aaaaaaaa-0000-4000-8000-000000000002', 'cajero@piloto.test'),
    ('cccccccc-0000-4000-8000-000000000001', 'intruso@otro.test');
  SELECT vincular_usuario_comercio('dueno@piloto.test', '${C}', 'dueno');
  SELECT vincular_usuario_comercio('cajero@piloto.test', '${C}', 'cajero');`]);

const USUARIOS = {
  "dueno@piloto.test": { id: "aaaaaaaa-0000-4000-8000-000000000001", pass: "clave-dueno", name: "Dueña Piloto" },
  "cajero@piloto.test": { id: "aaaaaaaa-0000-4000-8000-000000000002", pass: "clave-cajero", name: "Cajero" },
  "intruso@otro.test": { id: "cccccccc-0000-4000-8000-000000000001", pass: "x", name: "Intruso" }
};

// ---------- Carga de js/db.js en un "navegador" falso ----------
function cargar(config, cliente) {
  const mem = new Map(); const eventos = [];
  const window = {
    INNA_CONFIG: config,
    supabase: cliente ? { createClient: () => cliente } : undefined,
    addEventListener() {}, dispatchEvent: (e) => eventos.push(e), location: {},
    localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
    sessionStorage: { getItem: () => null, setItem() {} }
  };
  window.window = window;
  const warns = [];
  const ctx = vm.createContext({
    window, localStorage: window.localStorage, sessionStorage: window.sessionStorage, document: { head: { appendChild() {} } },
    console: { ...console, warn: (...a) => warns.push(a.join(" ")) }, setTimeout, clearTimeout, atob, Blob, Uint8Array,
    StorageEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } }
  });
  for (const f of ["js/data.js", "js/db.js"]) vm.runInContext(readFileSync(join(root, f), "utf8"), ctx, { filename: f });
  return { DB: window.DB, Bulk: window.Bulk, eventos, warns };
}

const ok = (m) => console.log("  ok  " + m);
// Los objetos de js/db.js vienen de otro contexto vm (otro Object.prototype): se comparan en plano.
const plano = (o) => JSON.parse(JSON.stringify(o));
const CFG = { mode: "supabase", supabaseUrl: "http://supabase.falso", supabaseAnonKey: "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.x", comercioId: C, storageBucket: "catalogo" };

// ---------- 0. Switch: fallback seguro a demo ----------
{
  const a = cargar({ mode: "demo" });
  assert.equal(a.DB.mode, "demo");
  const b = cargar({ mode: "supabase", supabaseUrl: "", supabaseAnonKey: "", comercioId: C });
  assert.equal(b.DB.mode, "demo"); assert.ok(b.warns.some((w) => w.includes("sin URL")));
  const svc = "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url") + ".x";
  const c = cargar({ ...CFG, supabaseAnonKey: svc });
  assert.equal(c.DB.mode, "demo", "con service_role tiene que volver a demo"); assert.ok(c.warns.some((w) => w.includes("service_role")));
  const d = cargar({ ...CFG, supabaseAnonKey: "sb_secret_abc" });
  assert.equal(d.DB.mode, "demo", "con sb_secret tiene que volver a demo");
  const e = cargar(undefined);
  assert.equal(e.DB.mode, "demo", "sin js/config.js queda en demo");
  ok("switch: demo por defecto; sin credenciales, con service_role o sb_secret vuelve a demo");
}

// ---------- 1. Tienda sin sesión ----------
const demo = cargar({ mode: "demo" });
const demoCat = await demo.DB.loadCatalog();
const cliente = crearClienteFalso({ db: DB, usuarios: USUARIOS });
const { DB: S, Bulk, eventos } = cargar(CFG, cliente);
assert.equal(S.mode, "supabase");
{
  const faltan = Object.keys(demo.DB).filter((k) => !(k in S));
  assert.deepEqual(faltan, [], "al adaptador Supabase le faltan métodos de window.DB: " + faltan.join(", "));
  ok("misma interfaz que el adaptador Demo (" + Object.keys(demo.DB).length + " miembros)");
}
{
  const cat = await S.loadCatalog();
  assert.equal(cat.PRODUCTS.length, 40);
  const dist = demoCat.PRODUCTS.filter((p) => !isDeepStrictEqual(plano({ ...p, paused: !!p.paused, desc: p.desc || "", image: p.image || "" }), plano(cat.PRODUCTS.find((x) => x.id === p.id))));
  assert.equal(dist.length, 0, "el catálogo de Supabase difiere de la demo en: " + dist.map((p) => p.id).join(","));
  assert.equal(cat.STORE.name, "Sinter Natural");
  assert.equal(cat.CATEGORIES.length, demoCat.CATEGORIES.length);
  assert.deepEqual(plano(cat.TAGS), plano(demoCat.TAGS));
  assert.deepEqual(Object.keys(cat.TAGS), Object.keys(demoCat.TAGS), "las etiquetas tienen que conservar el orden");
  assert.equal(await S.currentUser(), null);
  assert.equal((await S.listOrders()).length, 0, "sin sesión listOrders devuelve vacío (no rompe el panel)");
  ok("tienda sin sesión: catálogo idéntico al de la demo (40 productos, precios, presentaciones, stock)");
}

// ---------- 2. Login ----------
await assert.rejects(S.login("dueno@piloto.test", "mala"), /Email o contraseña incorrectos/);
await assert.rejects(S.login("intruso@otro.test", "x"), /no tiene acceso a este comercio/);
const u = await S.login("dueno@piloto.test", "clave-dueno");
assert.equal(u.rol, "dueno"); assert.equal(u.name, "Dueña Piloto");
assert.equal((await S.currentUser()).email, "dueno@piloto.test");
ok("login real: contraseña mala, usuario de otro comercio y dueño");

// ---------- 3. Productos ----------
{
  let ps = await S.getProducts();
  assert.equal(ps.length, 40);
  const p1 = ps.find((p) => p.id === 1);
  await S.saveProduct({ ...p1, name: "Almendras Non Pareil Premium", kgPrice: p1.kgPrice + 1000 });
  ps = await S.getProducts();
  const e1 = ps.find((p) => p.id === 1);
  assert.equal(e1.name, "Almendras Non Pareil Premium");
  assert.equal(e1.kgPrice, p1.kgPrice + 1000);
  assert.equal(e1.stock, p1.stock, "editar no cambia el stock");
  const v1kg = JSON.parse(execFileSync("psql", ["-X", "-At", "-d", DB, "-c", `SELECT json_agg(v.precio_venta ORDER BY v.orden) FROM variantes v JOIN productos p ON p.id=v.producto_id WHERE p.numero=1 AND p.comercio_id='${C}'`], { encoding: "utf8" }));
  assert.equal(Number(v1kg[2]), Bulk.unit(e1, 2), "precio de 1 kg en variantes = el de la tienda");
  ok("editar producto: nombre y precio por kg llegan a variantes.precio_venta; el stock no se toca");

  const foto = "data:image/webp;base64," + Buffer.from("RIFF-falso-webp").toString("base64");
  const nuevo = await S.saveProduct({ id: 41, name: "Pasas Rubias", cat: "frutas-deshidratadas", desc: "", price: 3000, oldPrice: null, stock: 10, tags: ["vegano"], image: foto,
    paused: false, isNew: true, featured: false, bulk: false, variants: [{ label: "Unidad", mult: 1, price: 3000, old: null }] });
  assert.equal(nuevo.id, 41); assert.equal(nuevo.stock, 10);
  assert.match(nuevo.image, /^http:\/\/supabase\.falso\/storage\/v1\/object\/public\/catalogo\/11111111-1111-4111-8111-111111111111\/productos\//);
  assert.equal(cliente._subidos.length, 1);
  const log = await S.listStockLog(41);
  assert.equal(log.length, 1); assert.equal(log[0].delta, 10); assert.equal(log[0].reason, "Stock inicial");
  ok("alta de producto: foto subida a Storage en la carpeta del comercio, stock inicial por el ledger");

  const pAdj = await S.adjustStock(41, 5, "Reposición");
  assert.equal(pAdj.stock, 15);
  const pAdj2 = await S.adjustStock(41, -20, "Ajuste manual");
  assert.equal(pAdj2.stock, 0, "como la demo: no queda negativo");
  const mix = await S.adjustStock(3, -2.5, "Ajuste manual");
  assert.equal(mix.stock, 57.5, "en productos por peso el ajuste va en gramos del bolsón");
  const log2 = await S.listStockLog(41);
  assert.deepEqual(plano(log2.map((m) => m.delta)), [-15, 5, 10]);
  assert.equal((await S.adjustStock(41, -1, "Pedido confirmado", "S123")).stock, 0, "ajuste por pedido: lo resuelven las RPC de ventas");
  ok("adjustStock por ajustar_stock (reposición, ajuste, piso en 0, gramos) y listStockLog");

  const antes = await S.getProducts();
  const subidos = antes.map((p) => (p.cat === "semillas" ? (p.perKg ? { ...p, kgPrice: Math.round(p.kgPrice * 1.1 / 10) * 10 } : { ...p, price: Math.round(p.price * 1.1 / 10) * 10 }) : p));
  await S.saveProducts(subidos);
  const despues = await S.getProducts();
  for (const p of despues.filter((x) => x.cat === "semillas")) {
    const a = antes.find((x) => x.id === p.id);
    assert.ok(Bulk.unit(p, 0) > Bulk.unit(a, 0), "aumento no aplicado a " + p.name);
  }
  ok("aumento masivo (saveProducts) actualiza variantes.precio_venta");

  await S.saveProduct({ ...(await S.getProducts()).find((p) => p.id === 6), paused: true });
  assert.equal((await S.getProducts()).find((p) => p.id === 6).paused, true);
  await S.saveProduct({ ...(await S.getProducts()).find((p) => p.id === 6), paused: false });
  ok("pausar y reactivar producto");

  await S.deleteProduct(41);
  assert.equal((await S.getProducts()).some((p) => p.id === 41), false);
  const fila41 = execFileSync("psql", ["-X", "-At", "-d", DB, "-c", `SELECT activo, atributos->>'eliminado' FROM productos WHERE numero=41`], { encoding: "utf8" }).trim();
  assert.equal(fila41, "f|true", "con movimientos el producto queda con baja lógica");
  ok("eliminar producto con historia: baja lógica (no se pierde el ledger)");

  const p13 = (await S.getProducts()).find((p) => p.id === 12);
  await S.saveProduct({ ...p13, variants: p13.variants.slice(0, 2) });
  const e13 = (await S.getProducts()).find((p) => p.id === 12);
  assert.equal(e13.variants.length, 2);
  ok("quitar una presentación");
}

// ---------- 4. Tienda, categorías, etiquetas, reseñas, historial, clientes ----------
{
  const st = await S.saveStore({ tagline: "Dietética de prueba", logo: "data:image/png;base64," + Buffer.from("png").toString("base64") });
  assert.equal(st.tagline, "Dietética de prueba"); assert.match(st.logo, /\/tienda\//);
  assert.equal((await S.getStore()).name, "Sinter Natural", "saveStore mezcla, no pisa");
  const cats = await S.getCategories(); await S.saveCategories([...cats, { id: "nueva", name: "Nueva", color: "#000" }]);
  assert.equal((await S.getCategories()).length, cats.length + 1);
  await S.saveTags({ ...(await S.getTags()), nuevo: "Nuevo" }); assert.equal((await S.getTags()).nuevo, "Nuevo");
  const rv = await S.getReviews(); await S.saveReviews(rv.slice(1)); assert.equal((await S.getReviews()).length, rv.length - 1);
  await S.addPriceHistory({ id: "h1", date: "2026-12-20", desc: "test", before: [] }); assert.equal((await S.listPriceHistory())[0].id, "h1");
  await S.removePriceHistory("h1"); assert.equal((await S.listPriceHistory()).length, 0);
  await S.saveCustomerMeta("1145238890", { note: "Prefiere retiro" }); assert.equal((await S.getCustomerMeta())["1145238890"].note, "Prefiere retiro");
  const pub = await cargar(CFG, crearClienteFalso({ db: DB, usuarios: USUARIOS })).DB.loadCatalog();
  assert.equal(pub.STORE.tagline, "Dietética de prueba", "la tienda ve la configuración nueva");
  assert.equal(pub.PRODUCTS.find((p) => p.id === 1).name, "Almendras Non Pareil Premium");
  ok("tienda (logo a Storage), categorías, etiquetas, reseñas, historial de precios y notas de clientes");
}

// ---------- 5. Pedidos (ventas del Núcleo) y Realtime ----------
{
  assert.equal((await S.listOrders()).length, 0);
  const vid = execFileSync("psql", ["-X", "-At", "-d", DB, "-c", `SELECT v.id FROM variantes v JOIN productos p ON p.id=v.producto_id WHERE p.numero=3 AND v.es_suelto`], { encoding: "utf8" }).trim();
  const r = await cliente.rpc("registrar_venta", { p_comercio_id: C, p_canal: "mostrador", p_items: [{ variante_id: vid, cantidad: 350 }], p_reservar: false, p_marcar_pagada: true });
  assert.equal(r.error, null, r.error && r.error.message);
  // Sin aviso de Realtime, igual se ve al vencer la caché corta (navegar refresca)
  await new Promise((r) => setTimeout(r, 4100));
  const ords = await S.listOrders();
  assert.equal(ords.length, 1);
  assert.equal(ords[0].status, "nuevo"); assert.ok(ords[0].paid); assert.equal(ords[0].items[0].grams, 350);
  assert.equal(ords[0].items[0].id, 3);
  ok("listOrders mapea ventas del Núcleo al formato del panel (venta suelta en gramos)");

  const canales = cliente._canales.map((c) => c.binds[0].filtro.table).sort();
  assert.deepEqual(canales, ["pedidos_whatsapp", "variantes", "ventas"]);
  assert.ok(cliente._canales.every((c) => c.binds[0].filtro.filter === "comercio_id=eq." + C && c.ok));
  cliente._canales.find((c) => c.binds[0].filtro.table === "ventas").binds[0].cb({ eventType: "INSERT" });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(eventos.length, 1); assert.equal(eventos[0].key, "sinter_demo_db");
  ok("Realtime: suscripción a ventas, variantes y pedidos_whatsapp del comercio; un cambio refresca el panel");
}

// ---------- 5b. Fase 4: pedido de la tienda -> panel (módulo CheckoutWhatsApp) ----------
{
  const tienda = cargar(CFG, crearClienteFalso({ db: DB, usuarios: USUARIOS })).DB;
  const cat = await tienda.loadCatalog();
  const garb = cat.PRODUCTS.find((p) => p.id === 19);
  const stockAntes = (await S.getProducts()).find((p) => p.id === 19).stock;
  // Mismo objeto que arma js/app.js en el checkout
  const pedido = {
    id: "STEST01", customer: { name: "Juana Pérez", phone: "249 155-9876", address: "Mitre 123", ref: "" },
    delivery: "envio", pay: "Efectivo", notes: "",
    items: [{ id: 19, name: garb.name, variant: "500 g", qty: 1, unit: Bulk.unit(garb, 1) }, { id: 19, name: garb.name, variant: "300 g", qty: 1, unit: Bulk.price(garb, 300), grams: 300 }],
    subtotal: Bulk.unit(garb, 1) + Bulk.price(garb, 300), discount: 0, shipping: 2500, total: Bulk.unit(garb, 1) + Bulk.price(garb, 300) + 2500
  };
  await tienda.createOrder(pedido);
  await tienda.createOrder(pedido);   // reintento: no duplica
  await new Promise((r) => setTimeout(r, 4100));
  let o = (await S.listOrders()).find((x) => x.id === "STEST01");
  assert.ok(o, "el pedido de la tienda no llegó al panel");
  assert.equal((await S.listOrders()).filter((x) => x.id === "STEST01").length, 1);
  assert.equal(o.status, "sin_confirmar"); assert.equal(o.customer.name, "Juana Pérez"); assert.equal(o.customer.address, "Mitre 123");
  assert.equal(o.total, pedido.total, "el total del panel coincide con el del mensaje de WhatsApp");
  assert.equal((await S.getProducts()).find((p) => p.id === 19).stock, stockAntes - 800 / 250, "la reserva bajó el disponible");
  ok("checkout de la tienda: pedido en el panel con la reserva hecha y el mismo total que el WhatsApp");

  // El panel hace exactamente esto al confirmar (setStatus en js/admin.js)
  const confirmar = async (status) => {
    await S.adjustStock(19, -3.2, status === "cancelado" ? "Pedido cancelado" : "Pedido confirmado", o.id);
    await S.updateOrder(o.id, { status, history: [...(o.history || []), { status, at: new Date().toISOString() }], stockApplied: status !== "cancelado" });
    o = (await S.listOrders()).find((x) => x.id === "STEST01");
  };
  await confirmar("nuevo");
  assert.equal(o.status, "nuevo"); assert.equal(o.history.length, 2);
  await S.updateOrder(o.id, { paid: { method: "Efectivo", at: new Date().toISOString() } });
  o = (await S.listOrders()).find((x) => x.id === "STEST01");
  assert.equal(o.paid.method, "Efectivo");
  assert.equal((await S.getProducts()).find((p) => p.id === 19).stock, stockAntes - 3.2, "confirmar y cobrar no descuenta dos veces");
  await S.updateOrder(o.id, { packed: [0, 1] }); await S.updateOrder(o.id, { internalNote: "sale 18 hs" });
  o = (await S.listOrders()).find((x) => x.id === "STEST01");
  assert.deepEqual(plano(o.packed), [0, 1]); assert.equal(o.internalNote, "sale 18 hs");
  await confirmar("cancelado");
  assert.equal(o.status, "cancelado");
  assert.equal((await S.getProducts()).find((p) => p.id === 19).stock, stockAntes, "cancelar devuelve el stock");
  ok("panel: confirmar, cobrar, armado, nota y cancelar mueven la venta y el stock por el Núcleo");
}

// ---------- 5c. Fase 3: caja de mostrador ----------
{
  const mods = await S.getModules();
  assert.equal(mods.ventas_mostrador, true); assert.equal(mods.checkout_whatsapp, true);
  assert.equal((await demo.DB.getModules()).ventas_mostrador, true, "la demo tiene la caja prendida");
  const s7 = (await S.getProducts()).find((p) => p.id === 7).stock;
  const t = await S.registerSale({ items: [{ id: 7, v: 1, qty: 2 }, { id: 7, grams: 250 }], pay: "Transferencia", discount: 100, key: "k-test-1" });
  assert.equal(t.id, "M00001"); assert.equal(t.pay, "Transferencia"); assert.equal(t.items.length, 2);
  assert.equal(t.items.find((it) => it.grams)?.grams, 250, "la línea suelta lleva sus gramos");
  const lino = (await S.getProducts()).find((p) => p.id === 7);
  assert.equal(t.subtotal, 2 * Bulk.unit(lino, 1) + Bulk.price(lino, 250), "el ticket coincide con los precios del panel");
  assert.equal(t.total, t.subtotal - 100);
  assert.equal(lino.stock, s7 - 5, "2 x 500 g + 250 g = 1250 g = 5 unidades de 250 g");
  const again = await S.registerSale({ items: [{ id: 7, v: 1, qty: 2 }], pay: "Transferencia", key: "k-test-1" });
  assert.equal(again.id, "M00001", "el reintento del mismo cobro no duplica");
  await assert.rejects(S.registerSale({ items: [{ id: 24, v: 0, qty: 50 }], pay: "Efectivo" }), /No hay stock suficiente/);
  await new Promise((r) => setTimeout(r, 4100));
  const o = (await S.listOrders()).find((x) => x.id === "M00001");
  assert.ok(o, "la venta de mostrador no aparece en Pedidos");
  assert.equal(o.status, "entregado"); assert.equal(o.pay, "Transferencia"); assert.equal(o.paid.method, "Transferencia");
  ok("caja: cobro con presentación y suelto, ticket M00001, reintento sin duplicar, sin stock rechaza, aparece en Pedidos");

  await S.saveProduct({ ...lino, stockMin: 30 });
  assert.equal((await S.getProducts()).find((p) => p.id === 7).stockMin, 30);
  const min = execFileSync("psql", ["-X", "-At", "-d", DB, "-c", `SELECT v.stock_minimo FROM variantes v JOIN productos p ON p.id=v.producto_id WHERE p.numero=7 AND v.orden=0 AND NOT v.es_suelto`], { encoding: "utf8" }).trim();
  assert.equal(Number(min), 30 * 250, "el mínimo llega al Núcleo en gramos");
  ok("stock mínimo del producto se guarda en variantes.stock_minimo de la titular");

  // Local vs online: quién atendió, anular, caja abierta y cierre
  assert.equal(t.cajero, "Dueña Piloto", "el ticket guarda quién atendió");
  const movs7 = await S.listStockLog(7);
  assert.ok(movs7.some((m) => m.canal === "local" && m.delta < 0), "la salida de la caja figura como Local");
  const movs19 = await S.listStockLog(19);
  assert.ok(movs19.some((m) => m.canal === "online"), "la reserva/salida del pedido figura como Online");
  assert.ok(movs7.some((m) => m.canal === "ajuste"), "el stock inicial figura como Ajuste");

  const t2 = await S.registerSale({ items: [{ id: 7, v: 0, qty: 1 }], pay: "Efectivo", key: "k-test-2" });
  let r = await S.getCashSummary();
  assert.equal(r.cantidad, 2); assert.equal(r.efectivoEsperado, t2.total);
  assert.equal(r.porCajero["Dueña Piloto"].ventas, 2);
  const sAntes = (await S.getProducts()).find((p) => p.id === 7).stock;
  const anulada = await S.voidSale(t.id, "error de carga");
  assert.equal(anulada.status, "cancelado"); assert.equal(anulada.anulada.motivo, "error de carga");
  assert.equal((await S.getProducts()).find((p) => p.id === 7).stock, sAntes + 5, "anular devuelve el stock");
  r = await S.getCashSummary();
  assert.equal(r.cantidad, 1); assert.equal(r.anuladas, 1);
  const c = await S.closeCash({ counted: t2.total - 100, note: "faltan 100" });
  assert.equal(c.id, "C0001"); assert.equal(c.diferencia, -100); assert.equal(c.cerradoPor, "Dueña Piloto");
  assert.equal((await S.getCashSummary()).cantidad, 0, "después del cierre la caja arranca vacía");
  assert.equal((await S.listCashCloses())[0].id, "C0001");
  await assert.rejects(S.voidSale(t2.id, "tarde"), /venta_en_caja_cerrada/);
  ok("local vs online: cajero en el ticket, canal en movimientos, anular devuelve stock, caja abierta y cierre con diferencia");
}

// ---------- 6. Cajero: no edita catálogo ----------
{
  await S.logout();
  await S.login("cajero@piloto.test", "clave-cajero");
  const p = (await S.getProducts()).find((x) => x.id === 2);
  await assert.rejects(S.saveProduct({ ...p, name: "x" }), /no tiene permiso/);
  await assert.rejects(S.saveStore({ name: "x" }), /no tiene permiso/);
  await assert.rejects(S.voidSale("M00003", "x"), /no tiene permiso|Venta inexistente/);
  ok("cajero: no puede editar productos ni la configuración");
  await S.logout();
}

// ---------- 7. Reglas de código ----------
{
  const src = readFileSync(join(root, "js/db.js"), "utf8");
  assert.ok(!/stock_actual\s*[:=]/.test(src.replace(/titular\.stock_actual|v\.stock_actual|stock_actual \?\?/g, "")), "db.js no puede escribir stock_actual");
  assert.ok(!/\.update\(|\.insert\(|\.upsert\(|\.delete\(/.test(src), "db.js no escribe tablas directo: solo RPC y Storage");
  assert.ok(!/service_role['"]?\s*:/.test(readFileSync(join(root, "js/config.js"), "utf8")));
  ok("db.js no escribe tablas ni stock directo (solo RPC) y config.js no tiene service_role");
}

console.log("Adaptador Supabase: OK");
