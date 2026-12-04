"use strict";
// Pedidos: alta desde la tienda, estados, pago, stock y cancelación automática.
// Reglas tomadas de WooCommerce y reforzadas:
//  - El servidor recalcula precios y totales (nunca se confía en lo que manda el navegador).
//  - El stock se descuenta una sola vez por pedido (flag stock_applied, como _order_stock_reduced)
//    y se devuelve si el pedido se cancela o vuelve a "sin confirmar".
//  - Todo pasa dentro de una transacción y con el pedido bloqueado: dos clics a la vez no descuentan dos veces.
//  - No se puede entregar un pedido sin pago registrado.
const crypto = require("node:crypto");
const { query, tx } = require("../db");
const v = require("../validate");
const { bad, notFound, conflict } = require("../errors");
const Pricing = require("../../../js/pricing.js");
const catalog = require("./catalog");

const FLOW = ["sin_confirmar", "nuevo", "preparando", "listo", "entregado"];
const ACTIVE = ["nuevo", "preparando", "listo", "entregado"];   // estados que ocupan stock
const PAY_OPTIONS = ["Transferencia", "Efectivo", "Mercado Pago"];
const PAID_METHODS = ["Transferencia", "Efectivo", "Otro"];

const ORDER_SQL = `
  SELECT o.*,
    COALESCE((SELECT json_agg(json_build_object('id', i.product_id, 'name', i.name, 'variant', i.variant, 'qty', i.qty, 'unit', i.unit, 'grams', i.grams) ORDER BY i.position)
              FROM order_items i WHERE i.order_id = o.id), '[]') AS items,
    COALESCE((SELECT json_agg(json_build_object('status', h.status, 'at', h.at, 'auto', h.auto) ORDER BY h.at, h.id)
              FROM order_history h WHERE h.order_id = o.id), '[]') AS history
  FROM orders o`;

function toOrder(r) {
  return {
    id: r.id, status: r.status, createdAt: r.created_at.toISOString(),
    customer: { name: r.customer_name, phone: r.customer_phone, address: r.customer_address, ref: r.customer_ref },
    delivery: r.delivery, pay: r.pay, notes: r.notes,
    items: r.items.map((i) => { const o = { id: i.id, name: i.name, variant: i.variant, qty: i.qty, unit: i.unit }; if (i.grams) o.grams = i.grams; return o; }),
    subtotal: r.subtotal, discount: r.discount, shipping: r.shipping, total: r.total,
    history: r.history.map((h) => (h.auto ? { status: h.status, at: new Date(h.at).toISOString(), auto: true } : { status: h.status, at: new Date(h.at).toISOString() })),
    stockApplied: r.stock_applied,
    paid: r.paid_method ? { method: r.paid_method, at: r.paid_at.toISOString() } : null,
    internalNote: r.internal_note, packed: r.packed, ...(r.demo ? { demo: true } : {}),
  };
}

async function listOrders() {
  const { rows } = await query(`${ORDER_SQL} ORDER BY o.created_at DESC`);
  return rows.map(toOrder);
}
async function getOrder(id, c = { query }) {
  const { rows } = await c.query(`${ORDER_SQL} WHERE o.id = $1`, [id]);
  return rows[0] ? toOrder(rows[0]) : null;
}

const newCode = () => "S" + crypto.randomBytes(6).toString("base64url").toUpperCase().replace(/[^A-Z0-9]/g, "").padEnd(8, "X").slice(0, 8);

// Alta desde la tienda (pública)
async function createOrder(input) {
  if (!input || typeof input !== "object") throw bad("Pedido no válido");
  const cu = input.customer || {};
  const delivery = v.oneOf(input.delivery, ["envio", "retiro"], "La forma de entrega");
  const pay = v.oneOf(input.pay, PAY_OPTIONS, "El medio de pago");
  const customer = {
    name: v.str(cu.name, "El nombre", { min: 1, max: 80 }),
    phone: v.str(cu.phone, "El teléfono", { min: 6, max: 30 }),
    address: delivery === "envio" ? v.str(cu.address, "La dirección", { min: 1, max: 160 }) : "",
    ref: v.str(cu.ref, "La referencia", { max: 160 }),
  };
  if (v.phoneDigits(customer.phone).length < 6) throw bad("Revisá el teléfono");
  const notes = v.str(input.notes, "Las notas", { max: 500 });
  const items = v.arr(input.items, "Los productos", { max: 60 });
  if (!items.length) throw bad("El pedido está vacío");

  return tx(async (c) => {
    const store = await catalogStore(c);
    const ids = [...new Set(items.map((i) => v.int(i?.id, "El producto", { min: 1 })))];
    const products = new Map((await catalog.listProducts({}, c)).filter((p) => ids.includes(p.id)).map((p) => [p.id, p]));
    const lines = []; const used = new Map();
    for (const it of items) {
      const p = products.get(Number(it.id));
      if (!p || p.paused) throw conflict("Un producto del pedido ya no está disponible. Revisá tu carrito.", "unavailable");
      const line = Pricing.lineFor(p, { variant: it.variant, qty: it.qty, grams: it.grams });
      if (!line) throw bad(`Revisá la cantidad de ${p.name}`);
      const units = Pricing.stockUnits(p, line);
      used.set(p.id, (used.get(p.id) || 0) + units);
      lines.push({ p, ...line });
    }
    for (const [id, units] of used) {
      const p = products.get(id);
      if (units > p.stock) throw conflict(p.stock > 0 ? `No hay suficiente stock de ${p.name}` : `${p.name} está sin stock`, "stock");
    }
    const subtotal = lines.reduce((a, l) => a + l.unit * l.qty, 0);
    const t = Pricing.totals(store, subtotal, delivery, pay);
    let id = newCode();
    for (let k = 0; k < 5 && (await c.query("SELECT 1 FROM orders WHERE id = $1", [id])).rows.length; k++) id = newCode();
    await c.query(`INSERT INTO orders(id, customer_name, customer_phone, customer_address, customer_ref, delivery, pay, notes, subtotal, discount, shipping, total)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, customer.name, customer.phone, customer.address, customer.ref, delivery, pay, notes, t.subtotal, t.discount, t.shipping, t.total]);
    for (const [i, l] of lines.entries()) {
      await c.query("INSERT INTO order_items(order_id, position, product_id, name, variant, qty, grams, unit) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [id, i, l.p.id, l.p.name, l.variant, l.qty, l.grams || null, l.unit]);
    }
    await c.query("INSERT INTO order_history(order_id, status) VALUES ($1, 'sin_confirmar')", [id]);
    return getOrder(id, c);
  });
}
async function catalogStore(c) {
  const { rows } = await c.query("SELECT value FROM settings WHERE key = 'store'");
  return rows[0]?.value || {};
}

// Transiciones permitidas (como en el panel): un paso adelante o atrás, cancelar, o reabrir un cancelado
function canMove(from, to) {
  if (from === to) return false;
  if (to === "cancelado") return from !== "entregado";
  if (from === "cancelado") return to === "sin_confirmar";
  const a = FLOW.indexOf(from), b = FLOW.indexOf(to);
  return a >= 0 && b >= 0 && Math.abs(a - b) === 1;
}

async function setStatus(id, to, { auto = false, userId = null } = {}) {
  to = v.oneOf(to, [...FLOW, "cancelado"], "El estado");
  return tx(async (c) => {
    const { rows: [o] } = await c.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [id]);
    if (!o) throw notFound("Pedido no encontrado");
    if (!canMove(o.status, to)) throw conflict("Ese cambio de estado no está permitido", "transition");
    if (to === "entregado" && !o.paid_method) throw conflict("Primero marcá el pedido como pagado", "unpaid");

    // Stock: se descuenta al confirmar y se devuelve al cancelar (una sola vez)
    let stock = null;
    const wants = ACTIVE.includes(to);
    if (wants !== o.stock_applied) {
      const { rows: items } = await c.query("SELECT product_id, variant, qty, grams FROM order_items WHERE order_id = $1 ORDER BY position", [id]);
      const sign = wants ? -1 : 1; let units = 0; const empty = [];
      for (const it of items) {
        if (!it.product_id) continue;   // el producto se borró: no hay stock que mover
        const p = await catalog.getProduct(it.product_id, c);
        const n = Pricing.stockUnits(p, { variant: it.variant, qty: it.qty, grams: it.grams });
        units += n;
        const after = await catalog.adjustStock(it.product_id, sign * n, wants ? "Pedido confirmado" : "Pedido cancelado", id, userId, c);
        if (wants && after && after.stock <= 0) empty.push(after.name);
      }
      stock = { units, back: !wants, empty, stockApplied: wants };
      await c.query("UPDATE orders SET stock_applied = $2 WHERE id = $1", [id, wants]);
    }
    await c.query("UPDATE orders SET status = $2, updated_at = now() WHERE id = $1", [id, to]);
    await c.query("INSERT INTO order_history(order_id, status, auto, user_id) VALUES ($1,$2,$3,$4)", [id, to, auto, userId]);
    return { order: await getOrder(id, c), stock };
  });
}

// Cambios del panel que no son de estado: armado, nota interna y pago
async function updateOrder(id, patch) {
  if (!patch || typeof patch !== "object") throw bad("Datos no válidos");
  if ("status" in patch || "history" in patch || "stockApplied" in patch || "items" in patch || "total" in patch) {
    throw bad("Ese cambio se hace con el botón de estado del pedido");
  }
  return tx(async (c) => {
    const { rows: [o] } = await c.query("SELECT o.status, (SELECT count(*)::int FROM order_items WHERE order_id = o.id) AS n FROM orders o WHERE o.id = $1 FOR UPDATE", [id]);
    if (!o) throw notFound("Pedido no encontrado");
    if ("packed" in patch) {
      const list = v.arr(patch.packed, "El armado", { max: 100 }).map((i) => v.int(i, "El ítem", { max: o.n - 1 }));
      await c.query("UPDATE orders SET packed = $2, updated_at = now() WHERE id = $1", [id, [...new Set(list)]]);
    }
    if ("internalNote" in patch) {
      await c.query("UPDATE orders SET internal_note = $2, updated_at = now() WHERE id = $1", [id, v.str(patch.internalNote, "La nota", { max: 2000 })]);
    }
    if ("paid" in patch) {
      if (patch.paid == null) {
        if (o.status === "entregado") throw conflict('Para desmarcar el pago, primero volvé el pedido a "Listo"', "delivered");
        await c.query("UPDATE orders SET paid_method = NULL, paid_at = NULL, updated_at = now() WHERE id = $1", [id]);
      } else {
        const method = v.oneOf(patch.paid?.method, PAID_METHODS, "El medio de pago");
        await c.query("UPDATE orders SET paid_method = $2, paid_at = now(), updated_at = now() WHERE id = $1", [id, method]);
      }
    }
    return getOrder(id, c);
  });
}

// Cancelación automática de pedidos sin confirmar (WooCommerce: "hold stock" + Action Scheduler)
async function expireUnconfirmed() {
  const store = await catalog.getStore();
  const hours = Number(store.autoCancelHours) || 0;
  if (!hours) return 0;
  const { rows } = await query(`
    SELECT o.id FROM orders o
    WHERE o.status = 'sin_confirmar'
      AND COALESCE((SELECT max(at) FROM order_history h WHERE h.order_id = o.id AND h.status = 'sin_confirmar'), o.created_at)
          < now() - make_interval(hours => $1)`, [hours]);
  let n = 0;
  for (const r of rows) {
    try { await setStatus(r.id, "cancelado", { auto: true }); n++; } catch { /* otro proceso ya lo cambió */ }
  }
  return n;
}

module.exports = { listOrders, getOrder, createOrder, setStatus, updateOrder, expireUnconfirmed, toOrder, canMove, FLOW, ACTIVE };
