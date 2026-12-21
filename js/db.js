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
     getModules()                  -> módulos activos { ventas_mostrador, checkout_whatsapp, ... }
     registerSale(venta)           -> cobro de mostrador (módulo VentasMostrador)
     voidSale(id, motivo)          -> anula una venta del local (solo dueño; devuelve stock)
     getCashSummary()              -> caja abierta: ventas desde el último cierre
     closeCash({ counted, note })  -> cierre de caja / listCashCloses() -> cierres anteriores
     reset()                       -> restablece la demo
   ========================================================================= */
(() => {
  "use strict";

  const KEY = "libre_caja_demo_db";   // rama Libre con caja: datos de demo propios (no se mezclan con la demo solo web)
  const VERSION = 7;   // 2: venta suelta · 3: precio por kg · 4: "suelto" por producto · 5: clientes recurrentes · 6: pagos · 7: novedades plus
  const SEED_BULK_CATS = ["frutos-secos", "semillas", "mixes", "frutas-deshidratadas", "harinas", "legumbres"];
  const SESSION = "sinter_admin_session";
  // Credenciales de la DEMO (se muestran en la pantalla de ingreso).
  const DEMO_USER = { email: "demo@libre.com", pass: "demo1234", name: "Dueño", rol: "dueno" };
  // Empleado de mostrador: ve la caja y los pedidos, no precios ni configuración
  const DEMO_CAJERO = { email: "caja@libre.com", pass: "demo1234", name: "Empleado", rol: "cajero" };
  const ALIAS = { "demo@sinter.com": DEMO_USER.email, "cajero@sinter.com": DEMO_CAJERO.email };   // accesos viejos: siguen entrando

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
  // Resumen de la caja abierta (ventas del local sin cierre). Mismo formato en Demo y Supabase.
  function resumenDe(ventas, desde) {
    const ok_ = ventas.filter((o) => !o.anulada);
    const porMedio = {}; const porCajero = {};
    ok_.forEach((o) => {
      porMedio[o.pay] = (porMedio[o.pay] || 0) + o.total;
      const k = o.cajero || "Sin nombre";
      porCajero[k] = porCajero[k] || { ventas: 0, total: 0 };
      porCajero[k].ventas++; porCajero[k].total += o.total;
    });
    return {
      desde: desde || (ventas.length ? ventas[ventas.length - 1].createdAt : null),
      ventas, cantidad: ok_.length, anuladas: ventas.length - ok_.length,
      total: ok_.reduce((a, o) => a + o.total, 0), porMedio, porCajero, efectivoEsperado: porMedio.Efectivo || 0
    };
  }
  function resumenCaja(db) {
    const ventas = db.orders.filter((o) => o.canal === "mostrador" && !o.cierreId);
    return clone(resumenDe(ventas, (db.cierres || [])[0]?.hasta));
  }
  const MODULOS_DEMO = { ventas_mostrador: true, checkout_whatsapp: true, pagos_online: false, facturacion_arca: false };
  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ } }
  };


  /* ---------- Precios (misma regla que la tienda) ---------- */
  const round10 = (n) => Math.round(n / 10) * 10;
  const round3 = (n) => Math.round(n * 1000) / 1000;   // stock de sueltos: fracción de la primera presentación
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
        rnd(); const status = "entregado";   // los pedidos por atender son los de demoPedidosNuevos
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

  // Tres pedidos que acaban de entrar por la web, para cobrarlos en la caja durante la demo
  function demoPedidosNuevos(products) {
    const hace = (min) => new Date(Date.now() - min * 60000).toISOString();
    const linea = (id, x) => {
      const p = products.find((y) => y.id === id); if (!p) return null;
      return x.grams ? { id, name: p.name, variant: Bulk.label(x.grams), qty: 1, unit: Bulk.price(p, x.grams), grams: x.grams }
        : { id, name: p.name, variant: p.variants[x.v || 0].label, qty: x.qty || 1, unit: Bulk.unit(p, x.v || 0) };
    };
    const armar = (id, min, status, name, phone, delivery, pay, notes, items) => {
      const its = items.map(([pid, x]) => linea(pid, x)).filter(Boolean);
      const subtotal = its.reduce((a, it) => a + it.unit * it.qty, 0); const at = hace(min);
      return { id, createdAt: at, status, history: [{ status: "sin_confirmar", at }], customer: { name, phone, address: delivery === "envio" ? "Rodríguez 845" : "" },
        delivery, pay, notes, items: its, subtotal, discount: 0, shipping: delivery === "envio" ? 2500 : 0,
        total: subtotal + (delivery === "envio" ? 2500 : 0), paid: null, demo: true };
    };
    return [
      armar("SWEB03", 6, "sin_confirmar", "Marina Etcheverry", "249 000 0101", "retiro", "Efectivo", "Paso después de las 18", [[1, { grams: 350 }], [3, { v: 1 }]]),
      armar("SWEB02", 24, "sin_confirmar", "Julián Ferreyra", "249 000 0102", "retiro", "Transferencia", "", [[2, { grams: 200 }], [5, { v: 0, qty: 2 }]]),
      armar("SWEB01", 52, "nuevo", "Rocío Miguens", "249 000 0103", "envio", "Transferencia", "", [[4, { v: 0 }], [35, { v: 0 }]])
    ];
  }

  // Ventas de mostrador de los días anteriores, cada día con su cierre (el de hoy arranca vacío)
  function demoLocal(products) {
    let seed = 777; const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const medios = ["Efectivo", "Efectivo", "Cuenta DNI", "Transferencia", "Débito", "QR", "Crédito"];
    const ventas = []; const cierres = []; let ticket = 0;
    for (let d = 6; d >= 1; d--) {
      const dia = new Date(); dia.setDate(dia.getDate() - d);
      if (dia.getDay() === 0) continue;   // domingo cerrado
      const cid = "C" + String(cierres.length + 1).padStart(4, "0"); const delDia = [];
      const n = 9 + Math.floor(rnd() * 7);
      for (let k = 0; k < n; k++) {
        const at = new Date(dia); at.setHours(9 + Math.floor(k * 10 / n), Math.floor(rnd() * 60), 0, 0);
        const items = [];
        for (let i = 0; i < 1 + Math.floor(rnd() * 3); i++) {
          const p = pick(products); if (items.some((x) => x.id === p.id)) continue;
          if (Bulk.enabled(p)) { const g = pick([150, 200, 250, 300, 400, 500]); items.push({ id: p.id, name: p.name, variant: Bulk.label(g), qty: 1, unit: Bulk.price(p, g), grams: g }); }
          else items.push({ id: p.id, name: p.name, variant: p.variants[0].label, qty: 1, unit: Bulk.unit(p, 0) });
        }
        const total = items.reduce((a, it) => a + it.unit * it.qty, 0); const pay = pick(medios); ticket++;
        delDia.push({ id: "M" + String(ticket).padStart(5, "0"), canal: "mostrador", ticket, createdAt: at.toISOString(), status: "entregado",
          cajero: rnd() < .6 ? DEMO_CAJERO.name : DEMO_USER.name, stockUnits: {}, cierreId: cid, customer: { name: "Venta de mostrador", phone: "", address: "" },
          delivery: "retiro", pay, notes: "", items, subtotal: total, discount: 0, shipping: 0, total, paid: { method: pay, at: at.toISOString() }, stockApplied: true, demo: true });
      }
      const hasta = new Date(dia); hasta.setHours(20, 5, 0, 0);
      const r = resumenDe([...delDia].reverse()); delete r.ventas;
      const dif = pick([0, 0, 0, -200, 100]); const inicial = 20000;
      cierres.unshift({ id: cid, numero: cierres.length + 1, ...r, hasta: hasta.toISOString(), inicial, efectivoVentas: r.efectivoEsperado,
        efectivoEsperado: r.efectivoEsperado + inicial, contado: r.efectivoEsperado + inicial + dif, diferencia: dif, nota: "", cerradoPor: DEMO_USER.name });
      ventas.push(...delDia);
    }
    return { ventas, cierres, ticketSeq: ticket };
  }

  /* ---------- Estado de la demo ---------- */
  function seed() {
    const products = clone(window.PRODUCTS || []).map((p) => toPerKg({ ...p, bulk: p.bulk ?? SEED_BULK_CATS.includes(p.cat) }, window.CATEGORIES || []));
    const local = demoLocal(products);
    const orders = [...demoPedidosNuevos(products), ...demoOrders(products), ...local.ventas].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      version: VERSION, cierres: local.cierres, ticketSeq: local.ticketSeq,
      store: clone(window.STORE || {}),
      categories: clone(window.CATEGORIES || []),
      tags: clone(window.TAGS || {}),
      products,
      reviews: clone(window.REVIEWS || []),
      orders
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
      const before = Number(p.stock) || 0; p.stock = round3(Math.max(0, before + delta));
      if (p.stock !== before) {
        db.stockLog = [{ id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), productId: id,
          delta: round3(p.stock - before), reason, ref: ref || "", at: new Date().toISOString(), stock: p.stock }, ...(db.stockLog || [])].slice(0, 500);
      }
      write(db); return ok(p);
    },
    listStockLog(id) {
      // canal: "local" (caja), "online" (pedidos de la tienda) o "ajuste" (reposición, conteo)
      const canalDe = (m) => (/^M\d/.test(m.ref || "") ? "local" : /^Pedido/.test(m.reason || "") ? "online" : "ajuste");
      const l = (read().stockLog || []).map((m) => ({ ...m, canal: m.canal || canalDe(m) }));
      return ok(id == null ? l : l.filter((m) => m.productId === id));
    },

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

    /* Módulos (en la demo están todos los de la Etapa 1 prendidos) */
    getModules() { return ok({ ...MODULOS_DEMO, ...(read().modules || {}) }); },

    /* Caja de mostrador: cobra en el acto, descuenta stock y deja la venta en Pedidos */
    registerSale(sale) {
      const db = read(); const lines = []; const need = new Map();
      for (const it of (sale && sale.items) || []) {
        const p = db.products.find((x) => x.id === it.id);
        if (!p || p.paused) return Promise.reject(new Error("Producto no disponible"));
        const g = Number(it.grams) || 0; const vi = Number(it.v) || 0;
        const qty = g ? 1 : Math.max(1, Math.round(Number(it.qty) || 1));
        const unit = g ? Bulk.price(p, g) : Bulk.unit(p, vi);
        // Lo suelto descuenta el peso exacto; lo envasado, unidades
        const units = Bulk.units(p, { grams: g, v: vi, qty });
        need.set(p.id, round3((need.get(p.id) || 0) + units));
        lines.push({ id: p.id, name: p.name, variant: g ? Bulk.label(g) : p.variants?.[vi]?.label || "", qty, unit, ...(g ? { grams: g } : {}) });
      }
      if (!lines.length) return Promise.reject(new Error("La venta no tiene productos"));
      for (const [id, n] of need) {
        const p = db.products.find((x) => x.id === id);
        if ((Number(p.stock) || 0) < n) return Promise.reject(new Error(`No hay stock suficiente de ${p.name}`));
      }
      const at = new Date().toISOString();
      db.ticketSeq = (db.ticketSeq || 0) + 1;
      const id = "M" + String(db.ticketSeq).padStart(5, "0");
      for (const [pid, n] of need) {
        const p = db.products.find((x) => x.id === pid); const before = Number(p.stock) || 0; p.stock = round3(before - n);
        db.stockLog = [{ id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), productId: pid,
          delta: -n, reason: "Venta de mostrador", ref: id, at, stock: p.stock }, ...(db.stockLog || [])].slice(0, 500);
      }
      const subtotal = lines.reduce((a, l) => a + l.unit * l.qty, 0);
      const discount = Math.min(subtotal, Math.max(0, Math.round(Number(sale.discount) || 0)));
      const pay = String(sale.pay || "Efectivo");
      const yo = ls.get(SESSION) || {};
      const o = { id, canal: "mostrador", ticket: db.ticketSeq, createdAt: at, status: "entregado", history: [{ status: "entregado", at }],
        cajero: yo.name || yo.email || "", stockUnits: Object.fromEntries(need), cierreId: null,
        customer: { name: "Venta de mostrador", phone: "", address: "" }, delivery: "retiro", pay, notes: "", items: lines,
        subtotal, discount, shipping: 0, total: subtotal - discount, paid: { method: pay, at }, stockApplied: true };
      // Efectivo: con cuánto pagó y el vuelto (salen en el ticket)
      const paga = Math.round(Number(sale.paga) || 0);
      if (pay === "Efectivo" && paga >= o.total) { o.paga = paga; o.vuelto = paga - o.total; }
      // Pedido de la web cobrado en la caja: recién acá baja el stock. El pedido queda entregado
      // y apunta a esta venta, así no se cuenta dos veces.
      const web = sale.pedidoId && db.orders.find((x) => x.id === sale.pedidoId && x.canal !== "mostrador");
      if (web) {
        o.pedidoId = web.id; o.customer = { ...o.customer, name: web.customer?.name || "", phone: web.customer?.phone || "" };
        web.status = "entregado"; web.paid = { method: pay, at }; web.ventaLocal = id;
        web.history = [...(web.history || [{ status: "sin_confirmar", at: web.createdAt }]), { status: "entregado", at }];
      }
      db.orders.unshift(o); write(db); return ok(o);
    },

    /* Anular una venta del local: solo el dueño, antes del cierre de caja. Devuelve el stock. */
    voidSale(id, motivo) {
      const yo = ls.get(SESSION) || {};
      if (yo.rol !== "dueno") return Promise.reject(new Error("Solo el dueño puede anular ventas"));
      const db = read(); const o = db.orders.find((x) => x.id === id && x.canal === "mostrador");
      if (!o) return Promise.reject(new Error("Venta inexistente"));
      if (o.anulada) return ok(clone(o));
      if (o.cierreId) return Promise.reject(new Error("Esa venta ya está en una caja cerrada"));
      const at = new Date().toISOString();
      Object.entries(o.stockUnits || {}).forEach(([pid, n]) => {
        const p = db.products.find((x) => x.id === Number(pid)); if (!p) return;
        p.stock = round3((Number(p.stock) || 0) + n);
        db.stockLog = [{ id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), productId: p.id,
          delta: n, reason: "Anulación de venta del local", ref: o.id, at, stock: p.stock }, ...(db.stockLog || [])].slice(0, 500);
      });
      const web = o.pedidoId && db.orders.find((x) => x.id === o.pedidoId);   // el pedido web vuelve a quedar para cobrar
      if (web) { web.status = "listo"; web.paid = null; delete web.ventaLocal; web.history = [...(web.history || []), { status: "listo", at }]; }
      o.status = "cancelado"; o.anulada = { at, by: yo.name || yo.email, motivo: String(motivo || "").slice(0, 200) };
      o.history = [...(o.history || []), { status: "cancelado", at }];
      write(db); return ok(clone(o));
    },

    /* Caja abierta: ventas del local desde el último cierre */
    getCashSummary() { return ok(resumenCaja(read())); },
    closeCash({ counted, note, inicial } = {}) {
      const db = read(); const r = resumenCaja(db);
      // El cambio con el que se abrió también está en el cajón
      r.inicial = Math.max(0, Math.round(Number(inicial) || 0)); r.efectivoVentas = r.efectivoEsperado; r.efectivoEsperado += r.inicial; const yo = ls.get(SESSION) || {};
      const at = new Date().toISOString(); const contado = Math.max(0, Math.round(Number(counted) || 0));
      const c = { id: "C" + String((db.cierres || []).length + 1).padStart(4, "0"), numero: (db.cierres || []).length + 1,
        desde: r.desde, hasta: at, ...r, contado, diferencia: contado - r.efectivoEsperado, nota: String(note || "").slice(0, 300),
        cerradoPor: yo.name || yo.email || "" };
      delete c.ventas;
      db.orders.forEach((o) => { if (o.canal === "mostrador" && !o.cierreId) o.cierreId = c.id; });
      db.cierres = [c, ...(db.cierres || [])];
      write(db); return ok(clone(c));
    },
    listCashCloses() { return ok(clone(read().cierres || [])); },

    /* Acceso al panel (DEMO: credenciales fijas; REAL: login del proveedor) */
    login(email, pass) {
      const mail = String(email).trim().toLowerCase();
      const u = [DEMO_USER, DEMO_CAJERO].find((x) => (ALIAS[mail] || mail) === x.email && pass === x.pass);
      if (!u) return Promise.reject(new Error("Email o contraseña incorrectos"));
      const user = { email: u.email, name: u.name, rol: u.rol };
      ls.set(SESSION, user); return ok(user);
    },
    logout() { ls.del(SESSION); return ok(true); },
    currentUser() { const u = ls.get(SESSION); return ok(u ? { rol: "dueno", ...u } : null); },
    demoCredentials: { email: DEMO_USER.email, pass: DEMO_USER.pass, cajero: { email: DEMO_CAJERO.email, pass: DEMO_CAJERO.pass } },

    reset() { ls.del(KEY); memory = null; read(); return ok(true); }
  };

  /* =========================================================================
     Mapeo demo <-> Núcleo (productos + variantes)
     -------------------------------------------------------------------------
     La UI trabaja con el producto de la demo (precio, presentaciones con
     multiplicador, precio por kg, stock único). El Núcleo guarda productos y
     variantes, con precio y stock en cada variante:
       - Presentaciones en g/kg: unidad_stock "g", factor = gramos.
       - Otras (unidad, cápsulas, ml): unidad_stock "unidad", factor = mult.
       - Venta suelta: variante "Suelto" (es_suelto, factor 1, precio por g).
       - La presentación principal (orden 0) guarda el stock; el resto lo
         comparte con stock_de (el "bolsón").
       - Lo visual de la demo viaja en productos.atributos.ui.
     Lo usan el adaptador Supabase y supabase/tools/generar_seed.mjs.
     ========================================================================= */
  const round2 = (n) => Math.round(n * 100) / 100;
  const UI_FUERA = ["id", "name", "desc", "cat", "image", "stock", "paused"];
  const NucleoMap = {
    productoANucleo(p) {
      const vs = p.variants && p.variants.length ? p.variants : [{ label: "Unidad", mult: 1 }];
      const enGramos = vs.every((v) => Bulk.grams(v.label));
      const suelto = !!p.bulk && enGramos && Bulk.kgPrice(p) > 0;
      const variantes = vs.map((v, i) => ({
        clave: "p" + i,
        nombre: String(v.label || "Unidad").trim() || "Unidad",
        orden: i,
        precio_venta: Number(Bulk.unit(p, i)) || 0,
        precio_anterior: Number(Bulk.unit(p, i, true)) || null,
        factor_stock: enGramos ? Bulk.grams(v.label) : Math.max(1, Math.round(v.mult || 1)),
        es_suelto: false,
        activo: true,
        stock_de: i === 0 ? null : "p0"
      }));
      if (suelto) {
        const kgOld = Bulk.price(p, 1000, true);
        variantes.push({
          clave: "suelto", nombre: "Suelto", orden: variantes.length,
          precio_venta: round2(Bulk.kgPrice(p) / 1000),
          precio_anterior: kgOld ? round2(kgOld / 1000) : null,
          factor_stock: 1, es_suelto: true, activo: true, stock_de: "p0"
        });
      }
      const ui = {};
      Object.keys(p).forEach((k) => { if (!UI_FUERA.includes(k)) ui[k] = p[k]; });
      return {
        numero: p.id ?? null,
        nombre: String(p.name || "").trim(),
        descripcion: p.desc || null,
        categoria: p.cat || null,
        imagen_url: p.image || null,
        venta_fraccionable: suelto,
        unidad_stock: enGramos ? "g" : "unidad",
        activo: !p.paused,
        atributos: { ui: clone(ui) },
        variantes,
        stock_inicial: (Number(p.stock) || 0) * variantes[0].factor_stock
      };
    },

    // row: producto del Núcleo con sus variantes (tabla o catalogo_publico)
    nucleoAProducto(row) {
      const vs = (row.variantes || []).filter((v) => v.activo !== false);
      const pres = vs.filter((v) => !v.es_suelto).sort((a, b) => a.orden - b.orden);
      const suelto = vs.find((v) => v.es_suelto) || null;
      const titular = pres.find((v) => !v.stock_de) || pres[0] || suelto;
      const saldo = titular ? Number(titular.stock_disponible ?? titular.stock_actual ?? 0) : 0;
      const factor = titular ? Number(titular.factor_stock) || 1 : 1;
      const num = (x) => (x == null ? null : Number(x));
      const ui = row.atributos && row.atributos.ui;
      let p;
      if (ui && Array.isArray(ui.variants) && ui.variants.length === pres.length) {
        p = clone(ui);
      } else {
        // Producto cargado por fuera del panel (SQL, otra herramienta): se arma con sus variantes
        const enGramos = pres.length && pres.every((v) => Bulk.grams(v.nombre));
        const g0 = enGramos ? Bulk.grams(pres[0].nombre) : 0;
        p = {
          tags: [], featured: false, isNew: false, bulk: !!(row.venta_fraccionable && suelto), perKg: false,
          variants: pres.map((v) => ({ label: v.nombre, mult: g0 ? Math.round(Bulk.grams(v.nombre) / g0 * 10000) / 10000 : Number(v.factor_stock) || 1,
            price: num(v.precio_venta), old: num(v.precio_anterior) })),
          price: num(pres[0]?.precio_venta) || 0, oldPrice: num(pres[0]?.precio_anterior)
        };
        if (!p.variants.length) p.variants = [{ label: "Unidad", mult: 1, price: num(suelto?.precio_venta) || 0, old: null }];
        if (p.bulk && g0) {
          p.perKg = true;
          p.variants = p.variants.map(({ label, mult }) => ({ label, mult }));
          p.kgPrice = round10(Number(suelto.precio_venta) * 1000);
          p.kgOld = suelto.precio_anterior != null ? round10(Number(suelto.precio_anterior) * 1000) : null;
          Bulk.derive(p);
        }
      }
      // El precio que manda es el del Núcleo. Se compara con lo que daría el mismo mapeo:
      // si coincide no se toca nada; si alguien lo cambió desde otra herramienta, se refleja.
      const esperado = NucleoMap.productoANucleo({ ...p, id: row.numero, name: row.nombre }).variantes;
      const real = [...pres, ...(suelto ? [suelto] : [])];
      const igual = (a, b) => (a == null ? null : Number(a)) === (b == null ? null : Number(b));
      const distinto = esperado.length !== real.length ||
        esperado.some((e, i) => !igual(e.precio_venta, real[i].precio_venta) || !igual(e.precio_anterior, real[i].precio_anterior));
      if (distinto && p.perKg) {
        const g0 = Bulk.grams(p.variants?.[0]?.label);
        if (suelto) {
          p.kgPrice = round10(Number(suelto.precio_venta) * 1000);
          p.kgOld = suelto.precio_anterior != null ? round10(Number(suelto.precio_anterior) * 1000) : null;
        } else if (g0 && pres[0]) {
          p.kgPrice = round10(Number(pres[0].precio_venta) * 1000 / g0);
          p.kgOld = pres[0].precio_anterior != null ? round10(Number(pres[0].precio_anterior) * 1000 / g0) : null;
        }
        Bulk.derive(p);
      } else if (distinto) {
        p.variants = p.variants.map((v, i) => ({ ...v, price: num(pres[i]?.precio_venta) || 0, old: num(pres[i]?.precio_anterior) }));
        p.price = p.variants[0].price; p.oldPrice = p.variants[0].old || null;
      }
      // Umbral de alerta: stock_minimo de la titular (en unidades de la presentación principal)
      if (titular && Number(titular.stock_minimo) > 0) p.stockMin = round2(Number(titular.stock_minimo) / factor);
      return Object.assign(p, {
        id: Number(row.numero), name: row.nombre, desc: row.descripcion || "", cat: row.categoria || "",
        image: row.imagen_url || "", paused: row.activo === false, stock: round2(saldo / factor),
        tags: Array.isArray(p.tags) ? p.tags : []
      });
    }
  };
  window.NucleoMap = NucleoMap;

  /* =========================================================================
     Adaptador SUPABASE
     -------------------------------------------------------------------------
     Mismos métodos que el adaptador Demo, contra el Núcleo en Supabase.
     - Tienda sin sesión: catalogo_publico (RPC de solo lectura).
     - Panel: login real, tablas con RLS y RPC del Núcleo.
     - Stock: SOLO con ajustar_stock / ventas (nunca UPDATE de stock_actual).
     - Fotos: las imágenes nuevas (data URL) se suben a Storage.
     - Realtime: un cambio en ventas o stock refresca el panel solo.
     Usa únicamente la clave pública (anon/publishable) + RLS.
     ========================================================================= */
  // Las etiquetas tienen orden (así se muestran) y jsonb no conserva el orden de las
  // claves de un objeto: en Supabase se guardan como lista de pares [clave, nombre].
  const etiquetasDe = (e) => (Array.isArray(e) ? Object.fromEntries(e) : e || {});
  const SB_LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js";
  const ESTADO_A_DEMO = { pendiente: "sin_confirmar", pagada: "nuevo", preparando: "preparando", entregada: "entregado", cancelada: "cancelado" };
  const ERRORES = {
    no_autorizado: "Tu usuario no tiene permiso para esta acción",
    stock_insuficiente: "No hay stock suficiente",
    variante_con_stock: "No se puede quitar una presentación que tiene stock. Pasá el stock a cero primero.",
    nombre_requerido: "Poné un nombre",
    "Invalid login credentials": "Email o contraseña incorrectos"
  };

  function rolDeClave(key) {
    if (/^sb_secret_/.test(key)) return "service_role";
    if (/^sb_publishable_/.test(key)) return "anon";
    try {
      const b64 = String(key).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4))).role || "";
    } catch { return ""; }
  }

  function configSupabase() {
    const c = window.INNA_CONFIG || {};
    if (c.mode !== "supabase") return null;
    if (!c.supabaseUrl || !c.supabaseAnonKey || !c.comercioId || /TU-PROYECTO|PEGAR-ACA/.test(c.supabaseUrl + c.supabaseAnonKey)) {
      console.warn("[INNA] mode \"supabase\" sin URL, anon key o comercio cargados en js/config.js: se usa el modo demo.");
      return null;
    }
    const rol = rolDeClave(c.supabaseAnonKey);
    if (rol === "service_role") {
      console.warn("[INNA] js/config.js tiene una clave service_role. Esa clave NUNCA va en el navegador: se usa el modo demo. Cargá la anon key pública.");
      return null;
    }
    return c;
  }

  function crearSupabaseAdapter(cfg) {
    const C = cfg.comercioId;
    const BUCKET = cfg.storageBucket || "catalogo";
    let sbP = null;
    // Caché corta: agrupa las lecturas en paralelo del panel, pero no depende de
    // Realtime para ver datos nuevos (si Realtime falla, navegar igual refresca).
    const TTL = 4000;
    const cache = {}; const cacheEn = {};
    const fresco = (k) => cache[k] != null && Date.now() - cacheEn[k] < TTL;
    const guardar = (k, v) => { cache[k] = v; cacheEn[k] = Date.now(); return v; };
    const invalidar = (...k) => { (k.length ? k : ["conf", "rows", "orders"]).forEach((x) => { cache[x] = null; }); };

    function cargarLib(url) {
      if (window.supabase && window.supabase.createClient) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = url; s.async = true;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error("No se pudo cargar la librería de Supabase"));
        document.head.appendChild(s);
      });
    }
    function sb() {
      if (!sbP) {
        sbP = cargarLib(cfg.supabaseJsUrl || SB_LIB).then(() => window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
          auth: { persistSession: true, autoRefreshToken: true, storageKey: "inna_auth_" + C }
        }));
        sbP.catch(() => { sbP = null; });
      }
      return sbP;
    }
    const fallo = (error) => {
      const m = String(error?.message || error || "Error");
      const k = Object.keys(ERRORES).find((x) => m.includes(x));
      return new Error(k ? ERRORES[k] : m);
    };
    async function q(fn) { const r = await fn(await sb()); if (r.error) throw fallo(r.error); return r.data; }
    const rpc = (name, args) => q((s) => s.rpc(name, args));
    async function sesion() { const s = await sb(); const { data } = await s.auth.getSession(); return data.session; }

    /* ---------- Configuración del comercio ---------- */
    async function conf() {
      if (fresco("conf")) return cache.conf;
      if (await sesion()) {
        const row = await q((s) => s.from("comercios").select("configuracion, modulos_activos").eq("id", C).maybeSingle());
        if (row) return guardar("conf", { ...(row.configuracion || {}), _modulos: row.modulos_activos || {} });
      }
      const pub = await catalogoPublico();
      return guardar("conf", { tienda: pub.tienda, categorias: pub.categorias, etiquetas: pub.etiquetas, resenas: pub.resenas, _modulos: pub.modulos || {} });
    }
    async function guardarConf(clave, valor) {
      await rpc("guardar_configuracion", { p_comercio_id: C, p_clave: clave, p_valor: valor });
      if (cache.conf) cache.conf[clave] = clone(valor);   // la escritura ya está confirmada
      return valor;
    }
    let pubP = null;
    function catalogoPublico() {
      if (!pubP) {
        pubP = rpc("catalogo_publico", { p_comercio_id: C }).then((d) => {
          if (!d) throw new Error("El comercio configurado en js/config.js no existe en Supabase");
          return d;
        });
        pubP.catch(() => { pubP = null; });
      }
      return pubP;
    }

    /* ---------- Productos ---------- */
    const SEL_PROD = "id,numero,nombre,descripcion,categoria,imagen_url,venta_fraccionable,unidad_stock,activo,atributos," +
      "variantes(id,nombre,precio_venta,precio_anterior,factor_stock,es_suelto,orden,stock_de,stock_actual,stock_minimo,activo)";
    async function filas() {
      if (fresco("rows")) return cache.rows;
      let rows;
      if (await sesion()) {
        rows = await q((s) => s.from("productos").select(SEL_PROD).eq("comercio_id", C).order("numero"));
        rows = rows.filter((r) => !(r.atributos && r.atributos.eliminado));
      } else {
        rows = (await catalogoPublico()).productos || [];
      }
      return guardar("rows", new Map(rows.map((r) => [Number(r.numero), r])));
    }
    async function productos() { return [...(await filas()).values()].map((r) => NucleoMap.nucleoAProducto(r)); }
    async function producto(id) { const r = (await filas()).get(Number(id)); return r ? NucleoMap.nucleoAProducto(r) : null; }
    const titularDe = (row) => {
      const vs = (row.variantes || []).filter((v) => v.activo !== false && !v.es_suelto).sort((a, b) => a.orden - b.orden);
      return vs.find((v) => !v.stock_de) || vs[0] || (row.variantes || [])[0];
    };

    // Sube una imagen en data URL a Storage y devuelve la URL pública
    async function subirImagen(dataUrl, carpeta) {
      if (!dataUrl || !/^data:image\//.test(dataUrl)) return dataUrl;
      const [meta, b64] = dataUrl.split(",");
      const tipo = (meta.match(/^data:([^;]+)/) || [])[1] || "image/webp";
      const bin = atob(b64); const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const ext = (tipo.split("/")[1] || "webp").replace("jpeg", "jpg").replace("svg+xml", "svg");
      const path = `${C}/${carpeta}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const s = await sb();
      const up = await s.storage.from(BUCKET).upload(path, new Blob([bytes], { type: tipo }), { contentType: tipo, upsert: false });
      if (up.error) throw fallo(up.error);
      return s.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    }

    async function guardarProducto(p) {
      const prev = (await filas()).get(Number(p.id));
      const image = await subirImagen(p.image, "productos");
      const n = NucleoMap.productoANucleo({ ...p, image });
      if (!prev) n.numero = p.id ?? null;
      const r = await rpc("guardar_producto", { p_comercio_id: C, p_producto: n });
      // Alta con stock inicial: entra por el ledger como reposición
      if (r.creado && n.stock_inicial > 0) {
        await rpc("ajustar_stock", { p_variante_id: r.variantes.p0, p_tipo: "entrada", p_cantidad: n.stock_inicial, p_nota: "Stock inicial", p_origen: "reposicion" });
      }
      // Umbral de alerta de stock bajo (en la variante titular, en unidades de stock)
      const minimo = Math.max(0, Number(p.stockMin) || 0) * n.variantes[0].factor_stock;
      const minPrevio = prev ? Number(titularDe(prev)?.stock_minimo) || 0 : 0;
      if (minimo !== minPrevio) await rpc("fijar_stock_minimo", { p_variante_id: r.variantes.p0, p_minimo: minimo });
      invalidar("rows"); pubP = null;
      return producto(r.numero);
    }

    /* ---------- Pedidos (ventas del Núcleo + datos del módulo de canal) ---------- */
    async function pedidos() {
      if (fresco("orders")) return cache.orders;
      const ventas = await q((s) => s.from("ventas")
        .select("id,canal,estado,subtotal,descuento,recargo_envio,total,notas,creado_en,actualizado_en,cliente:clientes(nombre,telefono)," +
          "detalle_venta(variante_id,descripcion,cantidad,precio_unitario,subtotal,variante:variantes(nombre,es_suelto,producto:productos(numero,nombre)))")
        .eq("comercio_id", C).order("creado_en", { ascending: false }).limit(1000));
      // Datos propios del canal (código, envío, pago, armado, historial): módulo CheckoutWhatsApp.
      // Si el módulo no está instalado, la consulta falla y se muestran solo las ventas.
      const mod = await (await sb()).from("pedidos_whatsapp").select("*,cliente:clientes(nombre,telefono)")
        .eq("comercio_id", C).order("creado_en", { ascending: false }).limit(1000);
      const filas = mod.error ? [] : mod.data;
      // Tickets de mostrador (módulo VentasMostrador), si está instalado
      const tk = await (await sb()).from("ventas_mostrador")
        .select("venta_id,numero_ticket,medio_pago,cajero_nombre,cierre_id,anulada_en,motivo_anulacion").eq("comercio_id", C);
      const tickets = new Map(tk.error ? [] : tk.data.map((t) => [t.venta_id, t]));
      const porVenta = new Map(filas.filter((m) => m.venta_id).map((m) => [m.venta_id, m]));
      const out = ventas.map((v) => {
        const o = ventaAPedido(v, porVenta.get(v.id)); const t = tickets.get(v.id);
        return t ? { ...o, canal: "mostrador", id: "M" + String(t.numero_ticket).padStart(5, "0"), ticket: Number(t.numero_ticket), pay: t.medio_pago,
          customer: { name: "Venta de mostrador", phone: "", address: "" }, cajero: t.cajero_nombre || "", cierreId: t.cierre_id || null,
          status: t.anulada_en ? "cancelado" : "entregado",
          anulada: t.anulada_en ? { at: t.anulada_en, motivo: t.motivo_anulacion || "" } : null,
          paid: { method: t.medio_pago, at: o.createdAt } } : o;
      });
      // Pedidos sin venta todavía (sin stock al hacerlo, o con la reserva apagada)
      filas.filter((m) => !m.venta_id).forEach((m) => out.push(ventaAPedido(null, m)));
      out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return guardar("orders", out);
    }
    const ACTIVOS = ["nuevo", "preparando", "listo", "entregado"];
    function ventaAPedido(v, m) {
      const items = ((v && v.detalle_venta) || []).map((d) => {
        const suelto = d.variante?.es_suelto;
        return {
          id: Number(d.variante?.producto?.numero), name: d.variante?.producto?.nombre || d.descripcion,
          variant: suelto ? Bulk.label(Number(d.cantidad)) : d.variante?.nombre || "",
          qty: suelto ? 1 : Number(d.cantidad), unit: suelto ? Number(d.subtotal) : Number(d.precio_unitario),
          ...(suelto ? { grams: Number(d.cantidad) } : {})
        };
      });
      if (!m) {
        const pagado = ["pagada", "preparando", "entregada"].includes(v.estado);
        return {
          id: "V" + v.id.replace(/-/g, "").slice(0, 6).toUpperCase(), ventaId: v.id, canal: v.canal,
          createdAt: v.creado_en, status: ESTADO_A_DEMO[v.estado] || v.estado,
          customer: { name: v.cliente?.nombre || (v.canal === "mostrador" ? "Venta de mostrador" : "Cliente"), phone: v.cliente?.telefono || "", address: "" },
          delivery: "retiro", pay: "", notes: v.notas || "", items,
          subtotal: Number(v.subtotal), discount: Number(v.descuento), shipping: Number(v.recargo_envio), total: Number(v.total),
          paid: pagado ? { method: "Registrado", at: v.actualizado_en } : null, stockApplied: v.estado !== "cancelada"
        };
      }
      // Pedido del módulo: el estado de armado y el pago los lleva el módulo;
      // los importes, la venta del Núcleo (si ya existe).
      const d = m.datos || {};
      const t = d.tienda_totales || {};
      return {
        id: m.codigo, ventaId: m.venta_id || null, canal: "whatsapp", createdAt: m.creado_en, status: m.estado_ui,
        customer: { name: m.cliente?.nombre || "Cliente", phone: m.cliente?.telefono || "", address: d.customer?.address || "", ref: d.customer?.ref || "" },
        delivery: d.delivery || "retiro", pay: d.pay || "", notes: d.notes || "",
        items: Array.isArray(d.items) && d.items.length ? d.items : items,
        subtotal: v ? Number(v.subtotal) : Number(t.subtotal) || 0,
        discount: v ? Number(v.descuento) : Number(t.discount) || 0,
        shipping: v ? Number(v.recargo_envio) : Number(d.shipping) || 0,
        total: v ? Number(v.total) : Number(t.total) || 0,
        history: d.history, packed: d.packed, internalNote: d.internalNote,
        paid: m.pago || null, stockApplied: ACTIVOS.includes(m.estado_ui), sinStock: !!d.sin_stock
      };
    }

    const numeros = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, Number(v)]));
    const cajeros = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, { ventas: Number(v.ventas), total: Number(v.total) }]));
    const cierreDe = (c) => ({
      id: "C" + String(c.numero).padStart(4, "0"), numero: Number(c.numero), desde: c.desde, hasta: c.hasta,
      cantidad: Number(c.cantidad), anuladas: Number(c.anuladas), total: Number(c.total),
      porMedio: numeros(c.por_medio), porCajero: cajeros(c.por_cajero), efectivoEsperado: Number(c.efectivo_esperado),
      contado: Number(c.efectivo_contado), diferencia: Number(c.diferencia), nota: c.nota || "", cerradoPor: c.cerrado_por_nombre || ""
    });

    /* ---------- Realtime (solo con sesión: el panel) ---------- */
    let canales = []; let aviso = null;
    function avisarCambio() {
      invalidar("rows", "orders"); pubP = null;
      clearTimeout(aviso);
      // El panel ya escucha el evento "storage" de la demo para refrescarse: se reutiliza.
      aviso = setTimeout(() => {
        try { window.dispatchEvent(new StorageEvent("storage", { key: KEY })); } catch { /* navegador viejo */ }
      }, 300);
    }
    async function escuchar() {
      if (canales.length || !(await sesion())) return;
      const s = await sb();
      // Un canal por tabla: si una tabla no está publicada (ej. un módulo apagado), las otras siguen.
      canales = ["ventas", "variantes", "pedidos_whatsapp"].map((t) => s.channel(`inna-${C}-${t}`)
        .on("postgres_changes", { event: "*", schema: "public", table: t, filter: "comercio_id=eq." + C }, avisarCambio)
        .subscribe());
    }

    /* ---------- Sesión ---------- */
    let yo = null;
    async function usuarioActual() {
      const ses = await sesion();
      if (!ses) { yo = null; return null; }
      if (yo && yo.uid === ses.user.id) return yo;
      const m = await rpc("mi_comercio", { p_comercio_id: C });
      if (!m) return null;
      const meta = ses.user.user_metadata || {};
      yo = { uid: ses.user.id, email: ses.user.email, name: meta.name || meta.nombre || ses.user.email, rol: m.rol };
      invalidar();
      escuchar();
      return yo;
    }
    const publico = (u) => (u ? { email: u.email, name: u.name, rol: u.rol } : null);

    return {
      mode: "supabase",
      comercioId: C,
      async loadCatalog() {
        const pub = await catalogoPublico();
        const PRODUCTS = (pub.productos || []).map((r) => NucleoMap.nucleoAProducto(r));
        return clone({ STORE: withDefaults(pub.tienda || {}), CATEGORIES: pub.categorias || [], TAGS: etiquetasDe(pub.etiquetas), PRODUCTS, REVIEWS: pub.resenas || [] });
      },

      /* Productos */
      async getProducts() { return clone(await productos()); },
      async saveProduct(p) { return clone(await guardarProducto(clone(p))); },
      async saveProducts(list) {
        const antes = new Map((await productos()).map((x) => [x.id, JSON.stringify(x)]));
        for (const p of list) { if (antes.get(p.id) !== JSON.stringify(p)) await guardarProducto(clone(p)); }
        return clone(await productos());
      },
      async deleteProduct(id) {
        await rpc("eliminar_producto", { p_comercio_id: C, p_numero: Number(id) });
        invalidar("rows"); pubP = null; return true;
      },

      /* Tienda, categorías, etiquetas y reseñas */
      async getStore() { return clone(withDefaults((await conf()).tienda || {})); },
      async saveStore(patch) {
        const t = { ...((await conf()).tienda || {}), ...clone(patch) };
        if (t.logo) t.logo = await subirImagen(t.logo, "tienda");
        if (Array.isArray(t.banners)) {
          for (const b of t.banners) {
            if (b.image) b.image = await subirImagen(b.image, "tienda");
            if (b.imageMobile) b.imageMobile = await subirImagen(b.imageMobile, "tienda");
          }
        }
        await guardarConf("tienda", t); pubP = null;
        return clone(withDefaults(t));
      },
      storeDefaults: STORE_DEFAULTS,
      async getCategories() { return clone((await conf()).categorias || []); },
      async saveCategories(list) { await guardarConf("categorias", clone(list)); pubP = null; return clone(list); },
      async getTags() { return clone(etiquetasDe((await conf()).etiquetas)); },
      async saveTags(tags) { await guardarConf("etiquetas", Object.entries(clone(tags))); pubP = null; return clone(tags); },
      async getReviews() { return clone((await conf()).resenas || []); },
      async saveReviews(list) { await guardarConf("resenas", clone(list)); pubP = null; return clone(list); },

      /* Historial de aumentos masivos */
      async listPriceHistory() { return clone((await conf()).historial_precios || []); },
      async addPriceHistory(entry) {
        const l = [entry, ...((await conf()).historial_precios || [])].slice(0, 20);
        await guardarConf("historial_precios", l); return clone(entry);
      },
      async removePriceHistory(id) {
        await guardarConf("historial_precios", ((await conf()).historial_precios || []).filter((h) => h.id !== id)); return true;
      },

      /* Stock: siempre por ajustar_stock (queda en el ledger) */
      async adjustStock(id, delta, reason, ref) {
        const row = (await filas()).get(Number(id));
        if (!row) return null;
        // Los pedidos mueven stock con las RPC de ventas (registrar / confirmar / cancelar):
        // el panel no tiene que volver a descontarlo.
        if (ref && /^Pedido/.test(String(reason || ""))) return producto(id);
        const t = titularDe(row);
        const factor = Number(t.factor_stock) || 1;
        const saldo = Number(t.stock_actual) || 0;
        let cant = Math.abs(Number(delta) || 0) * factor;
        if (delta < 0) cant = Math.min(cant, saldo);   // como la demo: el stock no queda negativo
        if (cant > 0) {
          await rpc("ajustar_stock", {
            p_variante_id: t.id, p_tipo: delta > 0 ? "entrada" : "salida", p_cantidad: Math.round(cant * 1000) / 1000,
            p_nota: reason || null, p_origen: /reposici/i.test(reason || "") ? "reposicion" : "ajuste_manual"
          });
        }
        invalidar("rows"); pubP = null;
        return producto(id);
      },
      async listStockLog(id) {
        const rows = await filas();
        const titulares = new Map();
        rows.forEach((r) => { const t = titularDe(r); if (t) titulares.set(t.id, { num: Number(r.numero), factor: Number(t.factor_stock) || 1 }); });
        let qy = (s) => s.from("movimientos_stock").select("id,variante_id,tipo,cantidad,stock_resultante,origen,referencia_id,nota,creado_en")
          .eq("comercio_id", C).order("creado_en", { ascending: false }).limit(500);
        if (id != null) {
          const t = titularDe(rows.get(Number(id)) || {});
          if (!t) return [];
          const base = qy; qy = (s) => base(s).eq("variante_id", t.id);
        }
        const signo = { entrada: 1, devolucion: 1, liberacion: 1, salida: -1, reserva: -1, ajuste: 0 };
        const movs = await q(qy);
        // Canal de cada movimiento: el de la venta que lo generó (local = mostrador)
        const refs = [...new Set(movs.map((m) => m.referencia_id).filter(Boolean))];
        const canalVenta = new Map(refs.length ? (await q((s) => s.from("ventas").select("id,canal").in("id", refs))).map((v) => [v.id, v.canal]) : []);
        return movs.map((m) => {
          const t = titulares.get(m.variante_id) || { num: null, factor: 1 };
          const cant = Number(m.cantidad) / t.factor;
          const s = signo[m.tipo];
          return {
            id: m.id, productId: t.num, at: m.creado_en, stock: round2(Number(m.stock_resultante) / t.factor),
            delta: round2(s === 0 ? cant : s * cant), reason: m.nota || m.origen, ref: m.referencia_id || "", tipo: m.tipo,
            canal: canalVenta.has(m.referencia_id) ? (canalVenta.get(m.referencia_id) === "mostrador" ? "local" : "online") : "ajuste"
          };
        });
      },

      /* Clientes: nota interna por cliente */
      async getCustomerMeta() { return clone((await conf()).clientes_notas || {}); },
      async saveCustomerMeta(key, patch) {
        const all = { ...((await conf()).clientes_notas || {}) };
        all[key] = { ...(all[key] || {}), ...clone(patch) };
        await guardarConf("clientes_notas", all); return clone(all[key]);
      },

      /* Pedidos */
      async listOrders() { if (!(await usuarioActual())) return []; return clone(await pedidos()); },
      async createOrder(o) {
        // Checkout público: módulo CheckoutWhatsApp (migración 0004, Fase 4)
        const r = await rpc("whatsapp_crear_pedido", { p_comercio_id: C, p_pedido: clone(o) });
        invalidar("orders", "rows"); pubP = null;
        return { ...o, ...(r && r.codigo ? { id: r.codigo } : {}) };
      },
      async updateOrder(id, patch) {
        const o = (await pedidos()).find((x) => x.id === id);
        if (!o) return null;
        if (o.canal === "whatsapp") {
          await rpc("whatsapp_actualizar_pedido", { p_comercio_id: C, p_codigo: id, p_cambios: clone(patch) });
        } else if (o.ventaId) {
          // Venta de otro canal (ej. mostrador): directo con las operaciones del Núcleo
          if (patch.status === "cancelado") await rpc("cancelar_venta", { p_venta_id: o.ventaId, p_idempotency_key: "panel-cancelar:" + o.ventaId });
          else {
            if (patch.paid) await rpc("confirmar_pago_venta", { p_venta_id: o.ventaId, p_idempotency_key: "panel-pago:" + o.ventaId });
            if (["preparando", "listo"].includes(patch.status)) await rpc("actualizar_estado_venta", { p_venta_id: o.ventaId, p_estado: "preparando" });
            if (patch.status === "entregado") await rpc("actualizar_estado_venta", { p_venta_id: o.ventaId, p_estado: "entregada" });
          }
        }
        invalidar("orders", "rows"); pubP = null;
        return clone((await pedidos()).find((x) => x.id === id) || null);
      },

      /* Módulos activos del comercio (feature flags del Núcleo) */
      async getModules() { return clone((await conf())._modulos || {}); },

      /* Caja de mostrador: módulo VentasMostrador (registrar_venta canal mostrador, pagada) */
      async registerSale(sale) {
        const rows = await filas();
        const items = ((sale && sale.items) || []).map((it) => {
          const row = rows.get(Number(it.id));
          if (!row || row.activo === false) throw new Error("Producto no disponible");
          const vs = (row.variantes || []).filter((v) => v.activo !== false);
          if (Number(it.grams) > 0) {
            const su = vs.find((v) => v.es_suelto);
            if (!su) throw new Error(`${row.nombre} no se vende suelto`);
            return { variante_id: su.id, cantidad: Number(it.grams) };
          }
          const v = vs.filter((x) => !x.es_suelto).sort((a, b) => a.orden - b.orden)[Number(it.v) || 0];
          if (!v) throw new Error("Presentación no disponible");
          return { variante_id: v.id, cantidad: Math.max(1, Math.round(Number(it.qty) || 1)) };
        });
        if (!items.length) throw new Error("La venta no tiene productos");
        const r = await rpc("mostrador_cobrar", {
          p_comercio_id: C, p_items: items, p_medio_pago: String(sale.pay || "Efectivo"),
          p_descuento: Math.max(0, Math.round(Number(sale.discount) || 0)),
          p_idempotency_key: sale.key || Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
        });
        invalidar("rows", "orders"); pubP = null;
        const porVar = new Map(); rows.forEach((row) => (row.variantes || []).forEach((v) => porVar.set(v.id, { row, v })));
        const t = r.ticket; const v = r.venta;
        return clone({
          id: "M" + String(t.numero_ticket).padStart(5, "0"), ventaId: v.id, canal: "mostrador", ticket: Number(t.numero_ticket),
          createdAt: v.creado_en, status: "entregado", customer: { name: "Venta de mostrador", phone: "", address: "" },
          delivery: "retiro", pay: t.medio_pago, notes: "",
          items: (r.detalle || []).map((d) => {
            const x = porVar.get(d.variante_id) || {}; const suelto = x.v && x.v.es_suelto;
            return { id: Number(x.row?.numero), name: x.row?.nombre || d.descripcion, variant: suelto ? Bulk.label(Number(d.cantidad)) : x.v?.nombre || "",
              qty: suelto ? 1 : Number(d.cantidad), unit: suelto ? Number(d.subtotal) : Number(d.precio_unitario), ...(suelto ? { grams: Number(d.cantidad) } : {}) };
          }),
          subtotal: Number(v.subtotal), discount: Number(v.descuento), shipping: 0, total: Number(v.total),
          paid: { method: t.medio_pago, at: v.creado_en }, stockApplied: true, cajero: t.cajero_nombre || "", cierreId: null
        });
      },

      /* Anular una venta del local (solo dueño, antes del cierre): cancelar_venta devuelve el stock */
      async voidSale(id, motivo) {
        const o = (await pedidos()).find((x) => x.id === id && x.canal === "mostrador");
        if (!o) throw new Error("Venta inexistente");
        await rpc("mostrador_anular", { p_comercio_id: C, p_venta_id: o.ventaId, p_motivo: motivo || null });
        invalidar("orders", "rows"); pubP = null;
        return clone((await pedidos()).find((x) => x.id === id) || null);
      },

      /* Caja abierta y cierres */
      async getCashSummary() {
        const r = await rpc("mostrador_resumen", { p_comercio_id: C });
        const ventas = (await pedidos()).filter((o) => o.canal === "mostrador" && !o.cierreId);
        return clone({ desde: r.desde, ventas, cantidad: r.cantidad, anuladas: r.anuladas, total: Number(r.total),
          porMedio: numeros(r.por_medio), porCajero: cajeros(r.por_cajero), efectivoEsperado: Number(r.efectivo_esperado) });
      },
      async closeCash({ counted, note } = {}) {
        const c = await rpc("mostrador_cerrar_caja", { p_comercio_id: C, p_efectivo_contado: Math.max(0, Math.round(Number(counted) || 0)), p_nota: note || null });
        invalidar("orders");
        return clone(cierreDe(c));
      },
      async listCashCloses() {
        const l = await q((s) => s.from("cierres_caja").select("*").eq("comercio_id", C).order("numero", { ascending: false }).limit(200));
        return clone(l.map(cierreDe));
      },

      /* Acceso al panel: Supabase Auth + pertenencia al comercio */
      async login(email, pass) {
        const s = await sb();
        const { error } = await s.auth.signInWithPassword({ email: String(email).trim(), password: pass });
        if (error) throw fallo(error);
        yo = null;
        const u = await usuarioActual();
        if (!u) { await s.auth.signOut(); throw new Error("Tu usuario no tiene acceso a este comercio"); }
        return publico(u);
      },
      async logout() {
        const s = await sb(); await s.auth.signOut();
        canales.forEach((c) => s.removeChannel(c)); canales = [];
        yo = null; invalidar(); return true;
      },
      async currentUser() { try { return publico(await usuarioActual()); } catch { return null; } },
      demoCredentials: null,

      // En producción no hay "demo" que restablecer: solo se limpian las copias locales.
      async reset() { invalidar(); pubP = null; return true; }
    };
  }

  const SB_CFG = configSupabase();
  window.DB = SB_CFG ? crearSupabaseAdapter(SB_CFG) : DemoAdapter;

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
    // Unidades de stock que ocupa una línea. El stock se cuenta en la primera presentación:
    // en los sueltos se descuenta el peso exacto (350 g de una base de 250 g = 1,4).
    units(p, { grams = 0, v = 0, qty = 1 }) {
      const g = Number(grams) || (Bulk.enabled(p) ? Bulk.grams(p.variants?.[v]?.label) : 0);
      if (g) return round3(g * (Number(grams) ? 1 : qty) / Bulk.base(p));
      return qty * Math.max(1, Math.round(p.variants?.[v]?.mult || 1));
    },
    label(g) { return g >= 1000 ? `${(g / 1000).toLocaleString("es-AR", { maximumFractionDigits: 3 })} kg` : `${g} g`; }
  };
  window.Bulk = Bulk;
})();
