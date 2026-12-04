/* =========================================================================
   Adaptador WooCommerce de la capa de datos de Sinter (reemplaza a js/db.js)
   -------------------------------------------------------------------------
   Lo sirve el contenedor "frontend" (nginx) en lugar de js/db.js, ver
   frontend/nginx.conf. La tienda (js/app.js) no cambia: sigue hablando con window.DB.
   - loadCatalog(): pide el catálogo al backend (GET /wp-json/inna/v1/catalogo,
     ver mu-plugins/inna-tienda-api.php).
   - createOrder(): crea el pedido en WooCommerce (POST /wp-json/inna/v1/pedido).
     El servidor recalcula precios, envío y descuento, descuenta el stock y
     devuelve el número de pedido y el mensaje de WhatsApp.
   La administración (productos, stock, pedidos) se hace en el panel (/wp-admin).
   ========================================================================= */
(() => {
  "use strict";

  const API = "/wp-json/inna/v1";
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const noDisponible = () => Promise.reject(new Error("Se administra desde el panel de WooCommerce"));
  const VACIO = { STORE: {}, CATEGORIES: [], TAGS: {}, PRODUCTS: [], REVIEWS: [] };

  // Si el backend no responde (o WordPress no está instalado), un aviso en vez de la página vacía.
  function avisarSinCatalogo() {
    const app = document.getElementById("app");
    if (!app || app.querySelector(".inna-sin-catalogo")) return;
    app.innerHTML = '<div class="inna-sin-catalogo" style="max-width:32rem;margin:4rem auto;padding:0 1rem;text-align:center">'
      + "<h2>La tienda todavía no está lista</h2>"
      + "<p>No pudimos cargar los productos. Probá de nuevo en unos minutos.</p></div>";
  }

  let pedidoCatalogo = null;
  function catalogo() {
    pedidoCatalogo ??= fetch(API + "/catalogo", { credentials: "same-origin" })
      .then((res) => {
        if (!res.ok) throw new Error("No pudimos cargar la tienda. Probá de nuevo en un rato.");
        return res.json();
      })
      .catch((e) => { pedidoCatalogo = null; avisarSinCatalogo(); throw e; });
    return pedidoCatalogo.then((c) => clone({ ...VACIO, ...c }));
  }

  async function createOrder(o) {
    const res = await fetch(API + "/pedido", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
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
    loadCatalog: catalogo,
    getProducts: () => catalogo().then((c) => c.PRODUCTS),
    getStore: () => catalogo().then((c) => c.STORE),
    getCategories: () => catalogo().then((c) => c.CATEGORIES),
    getTags: () => catalogo().then((c) => c.TAGS),
    getReviews: () => catalogo().then((c) => c.REVIEWS),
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
