/* =========================================================================
   Adaptador WooCommerce de la capa de datos de Sinter (reemplaza a js/db.js)
   -------------------------------------------------------------------------
   La tienda (sinter/js/app.js) no cambia: sigue hablando con window.DB.
   - loadCatalog(): el catálogo lo arma WooCommerce y viene en la página
     (window.INNA.catalogo, ver tienda.php y mu-plugins/inna-tienda-api.php).
   - createOrder(): crea el pedido en WooCommerce (POST /wp-json/inna/v1/pedido).
     El servidor recalcula precios, envío y descuento, descuenta el stock y
     devuelve el número de pedido y el mensaje de WhatsApp.
   La administración (productos, stock, pedidos) se hace en el panel de
   WordPress o en la app de WooCommerce, no desde acá.
   ========================================================================= */
(() => {
  "use strict";

  const INNA = window.INNA || {};
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const noDisponible = () => Promise.reject(new Error("Se administra desde el panel de WooCommerce"));

  async function createOrder(o) {
    const res = await fetch(INNA.pedido, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-WP-Nonce": INNA.nonce || "" },
      body: JSON.stringify({
        customer: o.customer,
        delivery: o.delivery,
        pay: o.pay,
        notes: o.notes,
        items: o.items.map((it) => ({ id: it.id, variant: it.variant, qty: it.qty }))
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "No pudimos enviar el pedido. Probá de nuevo.");
    return data;   // { numero, total, mensaje, whatsapp }
  }

  window.DB = {
    mode: "woocommerce",
    loadCatalog: () => Promise.resolve(clone(INNA.catalogo || { STORE: {}, CATEGORIES: [], TAGS: {}, PRODUCTS: [], REVIEWS: [] })),
    getProducts: () => Promise.resolve(clone(INNA.catalogo?.PRODUCTS || [])),
    getStore: () => Promise.resolve(clone(INNA.catalogo?.STORE || {})),
    getCategories: () => Promise.resolve(clone(INNA.catalogo?.CATEGORIES || [])),
    getTags: () => Promise.resolve(clone(INNA.catalogo?.TAGS || {})),
    getReviews: () => Promise.resolve(clone(INNA.catalogo?.REVIEWS || [])),
    createOrder,
    saveProduct: noDisponible, saveProducts: noDisponible, deleteProduct: noDisponible,
    saveStore: noDisponible, saveCategories: noDisponible, saveTags: noDisponible, saveReviews: noDisponible,
    listOrders: noDisponible, updateOrder: noDisponible, adjustStock: noDisponible,
    login: noDisponible, logout: noDisponible, currentUser: () => Promise.resolve(null)
  };

  /* ---------- Presentaciones (copia de Bulk en js/db.js) ----------
     En WooCommerce cada presentación tiene su precio propio y no hay venta
     suelta por gramos, así que solo se usa la parte de precios y etiquetas. */
  const round10 = (n) => Math.round(n / 10) * 10;
  const Bulk = {
    grams(label) {
      const m = String(label || "").toLowerCase().replace(",", ".").match(/([\d.]+)\s*(kg|g)\b/);
      return m ? Math.round(parseFloat(m[1]) * (m[2] === "kg" ? 1000 : 1)) : 0;
    },
    autoKg() { return 0; },
    kgPrice() { return 0; },
    unit(p, v = 0, old = false) {
      const vv = p.variants?.[v];
      if (vv && vv.price != null) return old ? (vv.old || null) : vv.price;
      const base = old ? p.oldPrice : p.price;
      return base ? round10(base * (vv?.mult ?? 1)) : (old ? null : 0);
    },
    derive(p) { return p; },
    enabled() { return false; },
    min() { return 100; },
    step() { return 50; },
    base(p) { return Bulk.grams(p.variants?.[0]?.label) || 250; },
    price() { return null; },
    label(g) { return g >= 1000 ? `${(g / 1000).toLocaleString("es-AR", { maximumFractionDigits: 3 })} kg` : `${g} g`; }
  };
  window.Bulk = Bulk;
})();
