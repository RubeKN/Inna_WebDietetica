/* =========================================================================
   Reglas de precios y stock (compartidas por la tienda, el panel y el servidor)
   -------------------------------------------------------------------------
   Este archivo es la ÚNICA fuente de verdad de cómo se calcula un precio.
   El navegador lo usa para mostrar precios; el servidor lo usa para
   recalcular cada pedido sin confiar en lo que manda el navegador
   (igual que WooCommerce: el total siempre lo calcula el servidor).
   ========================================================================= */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.SinterPricing = api; root.Bulk = api.Bulk; }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const round10 = (n) => Math.round(n / 10) * 10;

  /* ---------- Venta suelta (por peso) y precio por presentación ---------- */
  const Bulk = {
    grams(label) {
      const m = String(label || "").toLowerCase().replace(",", ".").match(/([\d.]+)\s*(kg|g)\b/);
      return m ? Math.round(parseFloat(m[1]) * (m[2] === "kg" ? 1000 : 1)) : 0;
    },
    // Precio por kg sugerido: el de la presentación más grande (la más conveniente)
    autoKg(price, variants) {
      let g = 0, kg = 0;
      (variants || []).forEach((v) => { const gr = Bulk.grams(v.label); if (gr > g) { g = gr; kg = price * (v.mult ?? 1) * 1000 / gr; } });
      return g ? round10(kg) : 0;
    },
    kgPrice(p) { return p.perKg ? Number(p.kgPrice) || 0 : Bulk.autoKg(p.price, p.variants); },
    // Precio de una presentación: por kg si el producto se cobra por kg, si no precio propio o precio × multiplicador
    unit(p, v = 0, old = false) {
      const g = p.perKg ? Bulk.grams(p.variants?.[v]?.label) : 0;
      if (g) { const kg = old ? p.kgOld : p.kgPrice; return kg ? round10(kg * g / 1000) : null; }
      const vv = p.variants?.[v];
      if (!p.perKg && vv && vv.price != null) return old ? (vv.old || null) : vv.price;
      const base = old ? p.oldPrice : p.price;
      return base ? round10(base * (p.variants?.[v]?.mult ?? 1)) : (old ? null : 0);
    },
    // Recalcula el precio principal (primera presentación) desde el precio por kg
    derive(p) {
      const g0 = Bulk.grams(p.variants?.[0]?.label);
      if (!p.perKg || !g0) return p;
      p.price = round10((p.kgPrice || 0) * g0 / 1000);
      p.oldPrice = p.kgOld ? round10(p.kgOld * g0 / 1000) : null;
      return p;
    },
    enabled(p) { return !!p.bulk && Bulk.kgPrice(p) > 0; },
    min(p) { return Number(p.bulkMin) || 100; },
    step(p) { return Number(p.bulkStep) || 50; },
    base(p) { return Bulk.grams(p.variants?.[0]?.label) || 250; },   // gramos de una unidad de stock
    price(p, g, old = false) {
      let kg = Bulk.kgPrice(p);
      if (old) {
        if (p.perKg) kg = p.kgOld;
        else kg = p.oldPrice && p.price ? kg * p.oldPrice / p.price : 0;
        if (!kg) return null;
      }
      return round10(kg * g / 1000);
    },
    label(g) { return g >= 1000 ? `${(g / 1000).toLocaleString("es-AR", { maximumFractionDigits: 3 })} kg` : `${g} g`; }
  };

  /* ---------- Coherencia de precios al guardar ---------- */
  // Pasa un producto al esquema por kg manteniendo el precio de la presentación principal.
  function toPerKg(p, cats) {
    if (p.perKg !== undefined) return p;
    const on = p.bulk ?? !!(cats || []).find((c) => c.id === p.cat)?.bulk;
    const gs = (p.variants || []).map((v) => Bulk.grams(v.label));
    if (!on || !gs.length || gs.some((g) => !g)) return p;
    const g0 = gs[0];
    const out = { ...p, perKg: true, kgPrice: round10(p.price * 1000 / g0), kgOld: p.oldPrice ? round10(p.oldPrice * 1000 / g0) : null,
      variants: p.variants.map((v, i) => ({ ...v, mult: Math.round(gs[i] / g0 * 10000) / 10000 })) };
    return Bulk.derive(out);
  }
  // Envasados con precio por presentación: si otra herramienta cambia el precio principal
  // (aumento, oferta, edición rápida), cada presentación se ajusta en la misma proporción.
  function syncUnit(p, prev) {
    const vs = p.variants || [];
    if (!vs.length || vs[0].price == null) return p;
    const same = prev && !prev.perKg && JSON.stringify(prev.variants) === JSON.stringify(vs);
    if (same) {
      const pv = prev.variants;
      if (p.price !== prev.price) {
        p.variants = vs.map((v, i) => ({ ...v, price: p.price === prev.oldPrice && pv[i].old ? pv[i].old : round10(pv[i].price * p.price / (prev.price || p.price)) }));
      }
      if (p.oldPrice !== prev.oldPrice) {
        p.variants = p.variants.map((v, i) => ({ ...v, old: !p.oldPrice ? null
          : p.oldPrice === prev.price ? pv[i].price
          : pv[i].old ? round10(pv[i].old * p.oldPrice / (prev.oldPrice || p.oldPrice)) : round10(pv[i].price * p.oldPrice / (prev.price || p.oldPrice)) }));
      }
    }
    p.price = p.variants[0].price; p.oldPrice = p.variants[0].old || null;
    return p;
  }
  // Mantiene coherentes precio por kg y precio principal cuando otra herramienta cambia el precio.
  function syncPerKg(p, prev) {
    if (!p.perKg) return syncUnit(p, prev);
    if (!Bulk.grams(p.variants?.[0]?.label)) return p;
    if (prev && prev.perKg && Bulk.grams(prev.variants?.[0]?.label) === Bulk.grams(p.variants[0].label)) {
      const known = new Map([[prev.price, prev.kgPrice], [prev.oldPrice, prev.kgOld]]);
      if (p.price !== prev.price && p.kgPrice === prev.kgPrice) p.kgPrice = known.get(p.price) ?? round10(prev.kgPrice * p.price / prev.price);
      if (p.oldPrice !== prev.oldPrice && p.kgOld === prev.kgOld) p.kgOld = p.oldPrice ? (known.get(p.oldPrice) ?? round10(p.oldPrice * 1000 / Bulk.grams(p.variants[0].label))) : null;
    }
    return Bulk.derive(p);
  }

  /* ---------- Pedidos ---------- */
  // Precio de una línea del pedido. item: { variant (etiqueta), qty, grams? }
  // Devuelve null si la línea no es válida para ese producto.
  function lineFor(p, item) {
    if (item.grams) {
      const g = Number(item.grams);
      if (!Number.isInteger(g) || !Bulk.enabled(p) || !(g >= Bulk.min(p)) || g % Bulk.step(p) !== 0 || g > 99000) return null;
      return { unit: Bulk.price(p, g), qty: 1, grams: g, variant: `${Bulk.label(g)} suelto` };
    }
    const v = (p.variants || []).findIndex((x) => x.label === item.variant);
    const qty = Number(item.qty);
    if (v < 0 || !Number.isInteger(qty) || qty < 1 || qty > 99) return null;
    const unit = Bulk.unit(p, v);
    if (!unit) return null;
    return { unit, qty, variant: p.variants[v].label };
  }
  // Unidades de stock que ocupa una línea (los gramos sueltos en paquetes de la primera presentación)
  function stockUnits(p, item) {
    if (item.grams) return Math.max(1, Math.round(item.grams / (p ? Bulk.base(p) : 250)));
    const v = p?.variants?.find((x) => x.label === item.variant);
    return item.qty * Math.max(1, Math.round(v?.mult || 1));
  }
  // Totales del pedido: misma regla que el checkout de la tienda
  function totals(store, subtotal, delivery, pay) {
    const ship = delivery === "retiro" || subtotal >= (store.freeShippingFrom || 0) ? 0 : (store.shippingCost || 0);
    const disc = pay === "Transferencia" ? Math.round(subtotal * (store.transferDiscount || 0)) : 0;
    return { subtotal, discount: disc, shipping: ship, total: Math.round(subtotal - disc + ship) };
  }

  return { round10, Bulk, toPerKg, syncUnit, syncPerKg, lineFor, stockUnits, totals };
});
