/* =========================================================================
   Capa de datos de Sinter
   -------------------------------------------------------------------------
   La tienda (js/app.js) y el panel (js/admin.js) NUNCA leen ni escriben los
   datos directamente: siempre pasan por window.DB. Así, para pasar de la
   maqueta a una versión real solo hay que reemplazar el "adaptador".

   Adaptador actual: DEMO
     - Arranca con los datos iniciales de js/data.js
     - Guarda los cambios en el navegador (localStorage): cada navegador
       tiene su propia copia, ideal para mostrar la demo.
     - "Restablecer demo" vuelve todo al estado original.

   Adaptador futuro: REAL (por ejemplo Supabase)
     - Mismos métodos, pero contra una base de datos en la nube, con
       inicio de sesión real y fotos en un almacenamiento.

   Interfaz (todos los métodos devuelven promesas):
     loadCatalog()                 -> { STORE, CATEGORIES, TAGS, PRODUCTS, REVIEWS }
     getProducts() / saveProduct(p) / saveProducts(list) / deleteProduct(id)
     listPriceHistory() / addPriceHistory(e) / removePriceHistory(id)
     getStore() / saveStore(patch)
     getCategories() / saveCategories(list)
     getTags() / saveTags({ clave: "Nombre" })
     getReviews() / saveReviews(list)
     listOrders() / createOrder(o) / updateOrder(id, patch)
     adjustStock(id, delta, reason, ref) / listStockLog(id?)
     getCustomerMeta() / saveCustomerMeta(clave, cambios)
     login(email, pass) / logout() / currentUser()
     reset()                       -> restablece la demo
   ========================================================================= */
(() => {
  "use strict";

  const KEY = "libre_demo_db";   // rama Libre Almacén + Natural: datos de demo propios
  const VERSION = 7;   // 2: venta suelta · 3: precio por kg · 4: "suelto" por producto · 5: clientes recurrentes · 6: pagos · 7: novedades plus
  const SEED_BULK_CATS = ["frutos-secos", "semillas", "mixes", "frutas-deshidratadas", "harinas", "legumbres"];
  const SESSION = "sinter_admin_session";
  // Credenciales de la DEMO (se muestran en la pantalla de ingreso).
  const DEMO_USER = { email: "demo@sinter.com", pass: "demo1234", name: "Administrador" };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  // Configuración de la tienda por defecto (se completa con lo que haya guardado)
  const STORE_DEFAULTS = {
    name: "Libre Almacén + Natural", shortName: "LIBRE", tagline: "Somos más que un almacén, somos una elección de vida",
    logo: "", colorBrand: "#e2a433", colorDark: "#0f3a31",
    address: "Tandil, Buenos Aires", hours: "Lunes a sábado de 9 a 13 y de 16 a 20 hs",
    instagram: "https://www.instagram.com/librealmacennatural/", facebook: "https://www.facebook.com/",
    showCountdown: true, heroOrder: [],
    // Banners del inicio (después de "Más vendidos"). Si no tiene imagen, se arma solo con texto y fotos de productos.
    banners: [{ id: "b1", visible: true, link: "cat:frutos-secos", title: "Frutos secos", highlight: "seleccionados y frescos",
      subtitle: "Fraccionados en el día, sin conservantes", tags: "Sin TACC, Veganos, Fuente de proteínas", image: "", imageMobile: "" }],
    autoCancelHours: 24   // pedidos sin confirmar se cancelan solos después de X horas (0 = nunca)
  };
  const withDefaults = (store) => ({ ...STORE_DEFAULTS, ...store });
  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ } }
  };


  /* ---------- Precios (misma regla que la tienda) ---------- */
  const round10 = (n) => Math.round(n / 10) * 10;
  const unitPrice = (p, v = 0) => round10(p.price * (p.variants[v]?.mult ?? 1));

  /* ---------- Clientes de demostración (compran varias veces) ---------- */
  const DEMO_CUSTOMERS = [
    ["María González", "11 4523 8890", "Belgrano 1450, 3° B"], ["Lucía Pereyra", "11 5021 3377", "Mitre 820"],
    ["Juan Martínez", "11 3988 1204", "San Martín 2210"], ["Sofía Romero", "11 6234 5512", "Rivadavia 455, PB"],
    ["Martín López", "11 4410 9987", "Moreno 1033"], ["Carla Díaz", "11 5877 2140", "Sarmiento 677"],
    ["Diego Fernández", "11 3302 6655", "Alem 1580"], ["Valentina Sosa", "11 6719 4021", "Pellegrini 342, 1° A"],
    ["Pablo Acosta", "11 4096 7713", "Urquiza 905"], ["Florencia Torres", "11 5560 8834", "Colón 1220"],
    ["Nicolás Benítez", "11 3745 2290", "Güemes 418"], ["Camila Vega", "11 6188 0453", "Belgrano 2004"],
    ["Gabriela Núñez", "11 4632 5578", "9 de Julio 760"], ["Tomás Castro", "11 5249 1186", "Lavalle 1311"],
    ["Paula Echeverría", "11 3871 9042", "España 233"]
  ];
  const demoCustomerByName = (name) => {
    const first = String(name || "").split(" ")[0];
    const c = DEMO_CUSTOMERS.find((x) => x[0] === name || x[0].split(" ")[0] === first);
    return c ? { name: c[0], phone: c[1], address: c[2] } : null;
  };

  // Medio con el que se marca pagado un pedido de demo según lo que eligió el cliente
  const payMethod = (pay) => pay === "Transferencia" ? "Transferencia" : pay === "Efectivo" ? "Efectivo" : "Otro";
  const demoPaid = (o) => o.status === "entregado" ? { method: payMethod(o.pay), at: o.createdAt } : null;

  /* ---------- Pedidos de demostración (fijos y repetibles) ---------- */
  function demoOrders(products) {
    let seed = 20261127;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    // Los primeros clientes compran más seguido (clientes frecuentes)
    const pickCustomer = () => DEMO_CUSTOMERS[Math.floor(Math.pow(rnd(), 1.6) * DEMO_CUSTOMERS.length)];
    const pays = ["Transferencia", "Transferencia", "Mercado Pago", "Efectivo"];
    const inStock = products.filter((p) => p.stock > 0);
    const popular = inStock.filter((p) => p.featured || p.oldPrice);
    const orders = [];
    const now = new Date();
    for (let d = 29; d >= 0; d--) {
      const perDay = 1 + Math.floor(rnd() * 4) + (d < 7 ? 1 : 0);
      for (let k = 0; k < perDay; k++) {
        const date = new Date(now);
        date.setDate(now.getDate() - d);
        date.setHours(9 + Math.floor(rnd() * 11), Math.floor(rnd() * 60), 0, 0);
        if (date > now) date.setTime(now.getTime() - (k + 1) * 3600e3);
        const items = [];
        const n = 1 + Math.floor(rnd() * 4);
        for (let i = 0; i < n; i++) {
          const p = rnd() < .6 ? pick(popular) : pick(inStock);
          if (items.some((it) => it.id === p.id)) continue;
          const v = Math.floor(rnd() * Math.min(p.variants.length, 2));
          const qty = 1 + Math.floor(rnd() * 2);
          items.push({ id: p.id, name: p.name, variant: p.variants[v].label, qty, unit: unitPrice(p, v) });
        }
        const subtotal = items.reduce((a, it) => a + it.unit * it.qty, 0);
        const pay = pick(pays);
        const delivery = rnd() < .65 ? "envio" : "retiro";
        const discount = pay === "Transferencia" ? Math.round(subtotal * .05) : 0;
        const shipping = delivery === "envio" && subtotal < 25000 ? 2500 : 0;
        const status = d === 0 ? pick(["sin_confirmar", "sin_confirmar", "nuevo", "preparando"]) : d === 1 ? pick(["preparando", "listo", "entregado", "sin_confirmar"]) : "entregado";
        orders.push({
          id: "S" + date.getTime().toString(36).toUpperCase().slice(-6),
          createdAt: date.toISOString(), status,
          customer: (() => { const c = pickCustomer(); return { name: c[0], phone: c[1], address: delivery === "envio" ? c[2] : "" }; })(),
          delivery, pay, items, subtotal, discount, shipping, total: subtotal - discount + shipping, demo: true,
          paid: status === "entregado" ? { method: payMethod(pay), at: date.toISOString() } : null
        });
      }
    }
    return orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /* ---------- Estado de la demo ---------- */
  function seed() {
    const products = clone(window.PRODUCTS || []).map((p) => toPerKg(p, window.CATEGORIES || []));
    return {
      version: VERSION,
      store: clone(window.STORE || {}),
      categories: clone(window.CATEGORIES || []),
      tags: clone(window.TAGS || {}),
      products,
      reviews: clone(window.REVIEWS || []),
      orders: demoOrders(products)
    };
  }

  // Actualiza datos guardados de versiones anteriores sin perder lo cargado
  function migrate(saved) {
    if (!saved || !saved.version || saved.version >= VERSION) return saved;
    if (saved.version === 1) {
      saved.categories = (saved.categories || []).map((c) => ("bulk" in c ? c : { ...c, bulk: SEED_BULK_CATS.includes(c.id) }));
      saved.version = 2;
    }
    if (saved.version === 2) {
      saved.products = (saved.products || []).map((p) => toPerKg(p, saved.categories));
      saved.version = 3;
    }
    if (saved.version === 3) {   // la categoría deja de definir si se vende suelto: queda en cada producto
      const cats = saved.categories || [];
      saved.products = (saved.products || []).map((p) => ({ ...p, bulk: p.bulk ?? !!cats.find((c) => c.id === p.cat)?.bulk }));
      saved.categories = cats.map(({ bulk, ...c }) => c);
      saved.version = 4;
    }
    if (saved.version === 4) {   // pedidos de demo: cada nombre pasa a ser un cliente con su teléfono fijo
      saved.orders = (saved.orders || []).map((o) => {
        if (!o.demo) return o;
        const c = demoCustomerByName(o.customer?.name); if (!c) return o;
        return { ...o, customer: { ...o.customer, name: c.name, phone: c.phone, address: o.delivery === "envio" ? (o.customer?.address || c.address) : "" } };
      });
      saved.version = 5;
    }
    if (saved.version === 5) {   // pagos: los pedidos de demo ya entregados quedan pagados
      saved.orders = (saved.orders || []).map((o) => (o.demo && !o.paid ? { ...o, paid: demoPaid(o) } : o));
      saved.version = 6;
    }
    if (saved.version === 6) {   // novedades plus: se suman las de la semilla a los productos que todavía no tienen
      const seedById = new Map((window.PRODUCTS || []).map((p) => [p.id, p]));
      saved.products = (saved.products || []).map((p) => {
        const s0 = seedById.get(p.id);
        if (!s0?.heroPlus || "heroPlus" in p) return p;
        return { ...p, heroPlus: s0.heroPlus, oldPrice: p.oldPrice ?? s0.oldPrice ?? null };
      });
      saved.version = 7;
    }
    return saved;   // lo guarda read() (si corresponde)
  }

  // Productos sueltos: el precio se carga por kg y cada presentación se calcula sola.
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
  // Mantiene coherentes precio por kg y precio principal cuando otra herramienta cambia el precio
  // (aumento masivo, ofertas, edición rápida): se respeta lo que haya cambiado.
  function syncPerKg(p, prev) {
    if (!p.perKg) return syncUnit(p, prev);
    if (!Bulk.grams(p.variants?.[0]?.label)) return p;
    // Solo si la presentación principal es la misma: si cambió, el precio por kg cargado manda
    if (prev && prev.perKg && Bulk.grams(prev.variants?.[0]?.label) === Bulk.grams(p.variants[0].label)) {
      const known = new Map([[prev.price, prev.kgPrice], [prev.oldPrice, prev.kgOld]]);
      if (p.price !== prev.price && p.kgPrice === prev.kgPrice) p.kgPrice = known.get(p.price) ?? round10(prev.kgPrice * p.price / prev.price);
      if (p.oldPrice !== prev.oldPrice && p.kgOld === prev.kgOld) p.kgOld = p.oldPrice ? (known.get(p.oldPrice) ?? round10(p.oldPrice * 1000 / Bulk.grams(p.variants[0].label))) : null;
    }
    return Bulk.derive(p);
  }

  let memory = null;   // copia en memoria (si el navegador no permite guardar)
  // Varias pestañas abiertas (tienda y panel) comparten los datos. Si una tiene una versión
  // vieja de la página, no se pelean: la vieja se recarga sola y la nueva no reescribe nada
  // cuando el cambio viene de otra pestaña.
  let fromOtherTab = false;
  function outdatedPage() {   // los datos son de una versión más nueva que esta página
    try {
      if (sessionStorage.getItem("sinter_reload") === String(VERSION)) return;
      sessionStorage.setItem("sinter_reload", String(VERSION));
    } catch { /* sin almacenamiento */ }
    setTimeout(() => location.reload(), 0);
  }
  function oldTabNotice() {   // otra pestaña con una versión vieja escribió datos viejos
    if (document.getElementById("sinterOldTab")) return;
    const n = document.createElement("div"); n.id = "sinterOldTab";
    n.style.cssText = "position:fixed;left:50%;bottom:1rem;transform:translateX(-50%);z-index:9999;max-width:calc(100% - 2rem);background:#8a5a12;color:#fff;padding:.75rem 1rem;border-radius:.5rem;font:600 .9rem Manrope,system-ui,sans-serif;box-shadow:0 .5rem 1.5rem rgba(0,0,0,.25)";
    n.textContent = "Hay otra pestaña de la tienda o del panel con una versión anterior. Recargala o cerrala.";
    document.body?.appendChild(n); setTimeout(() => n.remove(), 12000);
  }
  // Productos nuevos del catálogo base: se suman a los datos ya guardados una sola vez
  // (si después se borran desde el panel, no vuelven a aparecer)
  const NEW_PRODUCTS = [39, 40];
  function addNewProducts(db) {
    db.addedProducts = db.addedProducts || [];
    let changed = false;
    NEW_PRODUCTS.forEach((id) => {
      if (db.addedProducts.includes(id)) return;
      db.addedProducts.push(id); changed = true;
      const p = (window.PRODUCTS || []).find((x) => x.id === id);
      if (p && !db.products.some((x) => x.id === id)) {
        db.products.push(clone(p));
        if (p.isNew && db.store) db.store.heroOrder = [...(db.store.heroOrder || []), id];
      }
    });
    return changed;
  }
  function read() {
    if (memory) return memory;
    const raw = ls.get(KEY);
    const was = raw?.version;
    const passive = fromOtherTab; fromOtherTab = false;
    if (raw && was > VERSION) { memory = raw; outdatedPage(); return memory; }   // nunca pisar datos más nuevos
    const saved = migrate(raw);
    if (saved && saved.version === VERSION) {
      memory = saved;
      if (was !== VERSION) { if (passive) oldTabNotice(); else ls.set(KEY, memory); }
    } else if (raw && passive) {
      memory = seed();   // no se escribe: evita el ida y vuelta entre pestañas
    } else {
      memory = seed(); ls.set(KEY, memory);
    }
    if (memory && addNewProducts(memory) && !passive) ls.set(KEY, memory);
    return memory;
  }
  function write(db) { memory = db; ls.set(KEY, db); return db; }
  const ok = (v) => Promise.resolve(clone(v));

  // Si otra pestaña (por ejemplo el panel) cambia datos, esta se entera.
  window.addEventListener("storage", (e) => { if (e.key === KEY) { memory = null; fromOtherTab = true; } });

  const DemoAdapter = {
    mode: "demo",
    loadCatalog() {
      const db = read();
      return ok({ STORE: withDefaults(db.store), CATEGORIES: db.categories, TAGS: db.tags, PRODUCTS: db.products, REVIEWS: db.reviews });
    },

    /* Productos */
    getProducts() { return ok(read().products); },
    saveProduct(p) {
      const db = read();
      const i = db.products.findIndex((x) => x.id === p.id);
      if (i >= 0) db.products[i] = syncPerKg({ ...db.products[i], ...clone(p) }, db.products[i]);
      else db.products.push(syncPerKg({ ...clone(p), id: p.id ?? Math.max(0, ...db.products.map((x) => x.id)) + 1 }));
      write(db); return ok(i >= 0 ? db.products[i] : db.products[db.products.length - 1]);
    },
    saveProducts(list) {
      const db = read(); const prev = new Map(db.products.map((x) => [x.id, x]));
      db.products = clone(list).map((p) => syncPerKg(p, prev.get(p.id))); write(db); return ok(db.products);
    },
    deleteProduct(id) { const db = read(); db.products = db.products.filter((p) => p.id !== id); write(db); return ok(true); },

    /* Tienda, categorías y reseñas */
    getStore() { return ok(withDefaults(read().store)); },
    saveStore(patch) { const db = read(); db.store = { ...db.store, ...patch }; write(db); return ok(withDefaults(db.store)); },
    storeDefaults: STORE_DEFAULTS,
    getCategories() { return ok(read().categories); },
    /* Etiquetas: { clave: "Nombre" } en el orden en que se muestran */
    getTags() { return ok(read().tags || {}); },
    saveTags(tags) { const db = read(); db.tags = clone(tags); write(db); return ok(db.tags); },
    saveCategories(list) { const db = read(); db.categories = clone(list); write(db); return ok(list); },
    getReviews() { return ok(read().reviews); },
    saveReviews(list) { const db = read(); db.reviews = clone(list); write(db); return ok(list); },

    /* Historial de cambios masivos de precios (para poder deshacer) */
    listPriceHistory() { return ok(read().priceHistory || []); },
    addPriceHistory(entry) { const db = read(); db.priceHistory = [entry, ...(db.priceHistory || [])].slice(0, 20); write(db); return ok(entry); },
    removePriceHistory(id) { const db = read(); db.priceHistory = (db.priceHistory || []).filter((h) => h.id !== id); write(db); return ok(true); },

    /* Stock: cada cambio queda registrado como movimiento */
    adjustStock(id, delta, reason, ref) {
      const db = read(); const p = db.products.find((x) => x.id === id);
      if (!p) return ok(null);
      const before = Number(p.stock) || 0; p.stock = Math.max(0, before + delta);
      if (p.stock !== before) {
        db.stockLog = [{ id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), productId: id,
          delta: p.stock - before, reason, ref: ref || "", at: new Date().toISOString(), stock: p.stock }, ...(db.stockLog || [])].slice(0, 500);
      }
      write(db); return ok(p);
    },
    listStockLog(id) { const l = read().stockLog || []; return ok(id == null ? l : l.filter((m) => m.productId === id)); },

    /* Clientes: datos propios del cliente (nota interna), por teléfono */
    getCustomerMeta() { return ok(read().customers || {}); },
    saveCustomerMeta(key, patch) { const db = read(); db.customers = db.customers || {}; db.customers[key] = { ...(db.customers[key] || {}), ...patch }; write(db); return ok(db.customers[key]); },

    /* Pedidos */
    listOrders() { return ok(read().orders); },
    createOrder(o) {
      const db = read(); const at = new Date().toISOString();
      // Entra "sin confirmar": se confirma cuando el cliente manda el WhatsApp con el código
      db.orders.unshift({ status: "sin_confirmar", createdAt: at, history: [{ status: "sin_confirmar", at }], ...o });
      write(db); return ok(o);
    },
    updateOrder(id, patch) {
      const db = read(); const o = db.orders.find((x) => x.id === id);
      if (o) Object.assign(o, patch);
      write(db); return ok(o);
    },

    /* Acceso al panel (DEMO: credenciales fijas; REAL: login del proveedor) */
    login(email, pass) {
      const okUser = String(email).trim().toLowerCase() === DEMO_USER.email && pass === DEMO_USER.pass;
      if (!okUser) return Promise.reject(new Error("Email o contraseña incorrectos"));
      const user = { email: DEMO_USER.email, name: DEMO_USER.name };
      ls.set(SESSION, user); return ok(user);
    },
    logout() { ls.del(SESSION); return ok(true); },
    currentUser() { return ok(ls.get(SESSION)); },
    demoCredentials: { email: DEMO_USER.email, pass: DEMO_USER.pass },

    reset() { ls.del(KEY); memory = null; read(); return ok(true); }
  };

  window.DB = DemoAdapter;

  /* ---------- Venta suelta (por peso) ----------
     Un producto se vende suelto si lo dice el producto (bulk: true/false).
     El cliente elige los gramos desde un mínimo. */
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
    // Precio de una presentación: por kg si el producto es suelto, si no precio × multiplicador
    unit(p, v = 0, old = false) {
      const g = p.perKg ? Bulk.grams(p.variants?.[v]?.label) : 0;
      if (g) { const kg = old ? p.kgOld : p.kgPrice; return kg ? round10(kg * g / 1000) : null; }
      // Envasados: cada presentación con su propio precio (y precio anterior opcional)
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
  window.Bulk = Bulk;
})();
