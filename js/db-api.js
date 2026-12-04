/* =========================================================================
   Adaptador REAL: la tienda y el panel hablan con el servidor propio (backend/).
   Tiene los mismos métodos que el adaptador DEMO (js/db.js), así la tienda
   y el panel no cambian. Se activa solo si js/config.js define SINTER_BACKEND
   (el servidor lo hace automáticamente).
   ========================================================================= */
(() => {
  "use strict";
  const base = window.SINTER_BACKEND;
  if (!base) return;   // modo demo: se queda el adaptador de js/db.js

  const demo = window.DemoDB || {};
  let csrf = null;

  async function call(method, path, body) {
    const opts = { method, credentials: "same-origin", headers: { Accept: "application/json" } };
    if (body !== undefined) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
    if (method !== "GET" && csrf) opts.headers["X-CSRF-Token"] = csrf;
    let res;
    try { res = await fetch(base + path, opts); }
    catch { throw new Error("No hay conexión con el servidor. Revisá tu internet y probá de nuevo."); }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(data?.error || "Ocurrió un error. Probá de nuevo.");
      err.code = data?.code; err.status = res.status;
      // Sesión vencida en el panel: volver a la pantalla de ingreso
      const shell = document.getElementById("shell");
      if (res.status === 401 && path.startsWith("/admin/") && shell && !shell.hidden) setTimeout(() => location.reload(), 1200);
      throw err;
    }
    return data;
  }
  const get = (p) => call("GET", p), post = (p, b) => call("POST", p, b ?? {}), put = (p, b) => call("PUT", p, b), patch = (p, b) => call("PATCH", p, b), del = (p) => call("DELETE", p);
  const withDefaults = (s) => ({ ...(demo.storeDefaults || {}), ...s });

  const ApiAdapter = {
    mode: "api",
    isDemo: !!window.SINTER_DEMO,
    async loadCatalog() { const c = await get("/catalog"); c.STORE = withDefaults(c.STORE); return c; },

    /* Productos */
    getProducts: () => get("/admin/products"),
    saveProduct: (p) => post("/admin/products", p),
    saveProducts: (list) => put("/admin/products", list),
    deleteProduct: (id) => del(`/admin/products/${encodeURIComponent(id)}`).then(() => true),
    adjustStock: (id, delta, reason, ref) => post(`/admin/products/${encodeURIComponent(id)}/stock`, { delta, reason, ref }),
    listStockLog: (id) => get(id == null ? "/admin/stock-log" : `/admin/stock-log?product=${encodeURIComponent(id)}`),

    /* Tienda, categorías, etiquetas y reseñas */
    getStore: () => get("/admin/store").then(withDefaults),
    saveStore: (patchData) => patch("/admin/store", patchData).then(withDefaults),
    storeDefaults: demo.storeDefaults,
    getCategories: () => get("/admin/categories"),
    saveCategories: (list) => put("/admin/categories", list),
    getTags: () => get("/admin/tags"),
    saveTags: (tags) => put("/admin/tags", tags),
    getReviews: () => get("/admin/reviews"),
    saveReviews: (list) => put("/admin/reviews", list),

    /* Historial de precios y clientes */
    listPriceHistory: () => get("/admin/price-history"),
    addPriceHistory: (e) => post("/admin/price-history", e),
    removePriceHistory: (id) => del(`/admin/price-history/${encodeURIComponent(id)}`),
    getCustomerMeta: () => get("/admin/customer-meta"),
    saveCustomerMeta: (key, data) => put(`/admin/customer-meta/${encodeURIComponent(key)}`, data),

    /* Pedidos */
    listOrders: () => get("/admin/orders"),
    // Desde la tienda: el servidor recalcula precios, valida stock y genera el código
    createOrder: (o) => post("/orders", o).then((r) => r.order),
    updateOrder: (id, data) => patch(`/admin/orders/${encodeURIComponent(id)}`, data),
    // Cambio de estado: el servidor aplica las reglas y mueve el stock
    setOrderStatus: (id, status) => post(`/admin/orders/${encodeURIComponent(id)}/status`, { status }),

    /* Ingreso */
    async login(email, pass) { const r = await post("/auth/login", { email, pass }); csrf = r.csrf; return r.user; },
    async logout() { await post("/auth/logout").catch(() => {}); csrf = null; return true; },
    async currentUser() { const r = await get("/auth/me"); csrf = r.csrf || null; return r.user; },
    demoCredentials: window.SINTER_DEMO ? demo.demoCredentials : null,

    reset: () => post("/admin/reset"),
  };

  window.DB = ApiAdapter;
})();
