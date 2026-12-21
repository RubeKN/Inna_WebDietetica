/* =========================================================================
   Panel de administración de Sinter — Etapa 1
   Ingreso, estructura (menú lateral) y resumen del negocio.
   Todos los datos pasan por window.DB (js/db.js).
   ========================================================================= */
(() => {
  "use strict";
  const DB = window.DB;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const money = (n) => "$" + Math.round(n).toLocaleString("es-AR");
  const view = $("#view");
  // Stock bajo: el mínimo que cargó el comercio para ese producto; si no cargó, como siempre (menos de 20)
  const pocoStock = (p) => p.stock > 0 && (Number(p.stockMin) > 0 ? p.stock <= Number(p.stockMin) : p.stock < 20);

  // Stock legible: lo suelto en kilos o gramos, lo envasado en unidades
  const stockTxt = (p, n = p.stock) => {
    const u = Number(n) || 0;
    if (!Bulk.enabled(p)) return `${u.toLocaleString("es-AR", { maximumFractionDigits: 1 })} u.`;
    const g = Math.round(u * Bulk.base(p));
    return Math.abs(g) >= 1000 ? `${(g / 1000).toLocaleString("es-AR", { maximumFractionDigits: 2 })} kg` : `${g} g`;
  };

  /* ---------- Íconos (línea) ---------- */
  const PATHS = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    box: '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
    bag: '<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 8"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
    store: '<path d="M4 10v10h16V10"/><path d="M3 10l2-6h14l2 6"/><path d="M3 10h18"/><path d="M10 20v-5h4v5"/>',
    reset: '<path d="M4 4v6h6"/><path d="M20 12a8 8 0 1 0-2.3 5.7"/><path d="M4 10a8 8 0 0 1 1-1.6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    alert: '<path d="M12 4l9 16H3l9-16z"/><path d="M12 10v4"/><circle cx="12" cy="17" r=".6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.6 3.6-5.5 6.5-5.5s5.5 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 18v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1"/>'
  };
  const icon = (k, w = 20) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[k] || ""}</svg>`;
  const paintIcons = (root = document) => $$("[data-ico]", root).forEach((el) => { el.innerHTML = icon(el.dataset.ico); });

  /* ---------- Secciones del panel ---------- */
  // group: bloque del menú. roles: quién la ve (cajero = empleado de mostrador).
  const TODOS = ["dueno", "cajero"]; const DUENO = ["dueno"];
  const GROUPS = { local: "Local", online: "Tienda online", catalogo: "Catálogo" };
  const SECTIONS = [
    { id: "inicio", label: "Inicio", ico: "home", ready: true, roles: DUENO },
    { id: "caja", group: "local", label: "Caja", ico: "cash", ready: true, roles: TODOS, desc: "Venta en el local a pantalla completa: buscá, cobrá y el stock baja en el acto. Ticket imprimible." },
    { id: "ventas-local", group: "local", label: "Ventas del local", ico: "receipt", ready: true, roles: TODOS, desc: "Lo vendido en el mostrador: reimprimir tickets y anular ventas antes del cierre." },
    { id: "cierre", group: "local", label: "Cierre de caja", ico: "clock", ready: true, roles: TODOS, desc: "Totales por medio de pago y por cajero, efectivo contado y diferencia." },
    { id: "pedidos", group: "online", label: "Pedidos", ico: "bag", ready: true, roles: TODOS, desc: "Pedidos de la tienda online con su estado (nuevo, preparando, listo, entregado), detalle para armar y contacto por WhatsApp." },
    { id: "clientes", group: "online", label: "Clientes", ico: "users", ready: true, roles: DUENO, desc: "Todos los que te compraron online: cuántas veces, cuánto gastaron, qué les gusta y su última compra." },
    { id: "portada", group: "online", label: "Portada", ico: "image", ready: true, roles: DUENO, desc: "Elegí qué productos aparecen en el carrusel de novedades y en qué orden." },
    { id: "resenas", group: "online", label: "Reseñas", ico: "star", ready: true, roles: DUENO, desc: "Cargá, ocultá y ordená los comentarios de clientes que se muestran en el inicio." },
    { id: "productos", group: "catalogo", label: "Productos", ico: "box", ready: true, roles: DUENO, desc: "Crear, editar, duplicar y pausar productos. Fotos, presentaciones, etiquetas, stock y edición rápida de precios desde la lista." },
    { id: "precios", group: "catalogo", label: "Aumento de precios", ico: "trend", ready: true, roles: DUENO, desc: "Subí o bajá precios en bloque por porcentaje, a toda la tienda o por categoría, con vista previa y redondeo." },
    { id: "ofertas", group: "catalogo", label: "Ofertas", ico: "tag", ready: true, roles: DUENO, desc: "Marcá productos en oferta, definí la fecha de fin de la promo semanal y el descuento por transferencia." },
    { id: "categorias", group: "catalogo", label: "Categorías", ico: "grid", ready: true, roles: DUENO, desc: "Creá, renombrá y ordená las categorías de la tienda." },
    { id: "etiquetas", group: "catalogo", label: "Etiquetas", ico: "tag", ready: true, roles: DUENO, desc: "Creá etiquetas (Sin TACC, Vegano, Orgánico…) para marcar productos y filtrar en la tienda." },
    { id: "config", label: "Configuración", ico: "gear", ready: true, roles: DUENO, desc: "Nombre, logo, colores, WhatsApp, dirección, horarios y costos de envío de la tienda." }
  ];
  let ME = { rol: "dueno" };
  const puede = (sec) => !sec.roles || sec.roles.includes(ME.rol || "dueno");
  // Ventas del local (caja) vs pedidos online
  const esLocal = (o) => o.canal === "mostrador";
  const soloOnline = (orders) => orders.filter((o) => !esLocal(o));


  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2400);
  }

  /* =======================================================================
     Ingreso
     ======================================================================= */
  async function showLogin() {
    $("#shell").hidden = true; $("#login").hidden = false;
    const c = DB.demoCredentials;
    $("#demoCreds").innerHTML = c ? `Dueño: <code>${esc(c.email)}</code> · Contraseña: <code>${esc(c.pass)}</code>` +
      (c.cajero ? `<br>Empleado: <code>${esc(c.cajero.email)}</code> · Contraseña: <code>${esc(c.cajero.pass)}</code>` : "") : "";
    $("#fillDemo").hidden = !c;
    if (c && c.cajero && !$("#fillCajero")) {
      const b = document.createElement("button");
      b.type = "button"; b.id = "fillCajero"; b.className = $("#fillDemo").className; b.textContent = "Completar empleado";
      $("#fillDemo").after(b);
      b.addEventListener("click", () => { const f = $("#loginForm"); f.email.value = c.cajero.email; f.pass.value = c.cajero.pass; });
    }
    const demoBox = $(".login__demo"); if (demoBox) demoBox.hidden = !c;
    $("#loginForm").email.focus();
  }

  $("#fillDemo").addEventListener("click", () => {
    const f = $("#loginForm"); f.email.value = DB.demoCredentials.email; f.pass.value = DB.demoCredentials.pass;
  });
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target; const err = $("#loginError");
    try {
      await DB.login(f.email.value, f.pass.value);
      err.hidden = true; f.reset(); start();
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  });

  /* =======================================================================
     Estructura del panel
     ======================================================================= */
  // Logo y nombre de la tienda también en el panel
  async function paintBrand() {
    const st = await DB.getStore(); const brand = $(".side__brand");
    $("span", brand).textContent = st.shortName || "LIBRE";
    $("img", brand).src = st.logo || "img/libre/insignia-hueso.png";
  }

  async function start() {
    const user = await DB.currentUser();
    if (!user) return showLogin();
    $("#login").hidden = true; $("#shell").hidden = false;
    // Con datos reales (Supabase) no hay demo que restablecer ni cartel de "Modo demo"
    if (DB.mode !== "demo") { $("#resetDemo").hidden = true; const bd = $(".badge-demo"); if (bd) bd.hidden = true; }
    $("#userName").textContent = user.name; $("#userEmail").textContent = user.email;
    $("#avatar").textContent = (user.name || "A").charAt(0).toUpperCase();
    ME = { rol: "dueno", ...user };
    $("#userEmail").textContent = ME.rol === "cajero" ? `Cajero · ${user.email}` : user.email;
    let prevGroup = null;
    $("#sideNav").innerHTML = SECTIONS.filter(puede).map((s) => {
      const head = s.group !== prevGroup && s.group ? `<span class="side__group side__group--${s.group}">${GROUPS[s.group]}</span>` : (s.group !== prevGroup && prevGroup ? `<span class="side__sep"></span>` : "");
      prevGroup = s.group;
      return head + `<a class="side__link" href="#/${s.id}" data-sec="${s.id}">${icon(s.ico)}<span>${s.label}</span>${s.ready ? "" : `<em>Pronto</em>`}</a>`;
    }).join("");
    if (ME.rol === "cajero") { $("#resetDemo").hidden = true; }
    paintIcons();
    refreshBadge();
    paintBrand();
    route();
  }

  const openSide = (o) => { $("#side").classList.toggle("open", o); $("#sideOverlay").hidden = !o; };
  $("#menuBtn").addEventListener("click", () => openSide(true));
  $("#sideOverlay").addEventListener("click", () => openSide(false));
  $("#logoutBtn").addEventListener("click", async () => { await DB.logout(); location.hash = ""; showLogin(); });
  $("#resetDemo").addEventListener("click", async () => {
    if (!confirm("¿Restablecer la demo? Se borran los cambios hechos en este navegador y vuelven los datos originales.")) return;
    await DB.reset(); toast("Demo restablecida"); route();
  });

  async function route() {
    await expireUnconfirmed();
    const parts = location.hash.replace(/^#\/?/, "").split("/");
    const inicio = ME.rol === "cajero" ? "caja" : "inicio";
    let sec = SECTIONS.find((s) => s.id === (parts[0] || inicio)) || SECTIONS.find((s) => s.id === inicio);
    if (!puede(sec)) sec = SECTIONS.find((s) => s.id === inicio);
    // La caja ocupa toda la pantalla (modo mostrador)
    document.body.classList.toggle("modo-caja", sec.id === "caja");
    $$(".side__link[data-sec]").forEach((a) => a.classList.toggle("active", a.dataset.sec === sec.id));
    $("#pageTitle").textContent = sec.label;
    document.title = `${sec.label} · Libre`;
    openSide(false);
    if (sec.id === "inicio") renderDashboard();
    else if (sec.id === "productos") parts[1] ? renderEditor(parts[1]) : renderProducts();
    else if (sec.id === "precios") renderPrices();
    else if (sec.id === "pedidos") parts[1] ? renderOrder(decodeURIComponent(parts[1])) : renderOrders();
    else if (sec.id === "caja") renderCaja();
    else if (sec.id === "ventas-local") renderVentasLocal();
    else if (sec.id === "cierre") renderCierre();
    else if (sec.id === "ofertas") renderOffers();
    else if (sec.id === "portada") renderHero();
    else if (sec.id === "clientes") parts[1] ? renderClient(decodeURIComponent(parts[1])) : renderClients();
    else if (sec.id === "categorias") renderCategories();
    else if (sec.id === "etiquetas") renderTags();
    else if (sec.id === "resenas") renderReviews();
    else if (sec.id === "config") renderConfig();
    else renderSoon(sec);
    view.scrollTop = 0; window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", () => { if (!$("#shell").hidden) route(); });

  function renderSoon(sec) {
    view.innerHTML = `<div class="soon">
      <span class="soon__ico">${icon(sec.ico, 30)}</span>
      <h2>${esc(sec.label)}</h2>
      <p>${esc(sec.desc)}</p>
      <span class="soon__tag">Llega en la etapa ${sec.stage}</span>
      <a class="btn btn--ghost" href="#/inicio">Volver al inicio</a>
    </div>`;
  }

  /* =======================================================================
     Inicio: resumen del negocio
     ======================================================================= */
  const DAY = 86400000;
  const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`; };
  const STATUS = {
    sin_confirmar: { label: "Sin confirmar", cls: "st--pending" },
    nuevo: { label: "Confirmado", cls: "st--new" },
    preparando: { label: "Preparando", cls: "st--prep" },
    listo: { label: "Listo", cls: "st--ready" },
    entregado: { label: "Entregado", cls: "st--done" },
    cancelado: { label: "Cancelado", cls: "st--cancel" }
  };
  const CANAL = { local: ["Local", "cn--local"], online: ["Online", "cn--online"], ajuste: ["Ajuste", "cn--ajuste"] };
  const canalChip = (c) => { const x = CANAL[c] || CANAL.ajuste; return `<span class="cn ${x[1]}">${x[0]}</span>`; };
  const chip = (s) => `<span class="st ${STATUS[s]?.cls || ""}">${STATUS[s]?.label || esc(s)}</span>`;

  async function renderDashboard() {
    const [all, products, store] = await Promise.all([DB.listOrders(), DB.getProducts(), DB.getStore()]);
    const orders = soloOnline(all);
    const now = new Date();
    // Ventas válidas de los dos canales: pedidos online confirmados + ventas del local no anuladas
    // (un pedido web cobrado en la caja ya cuenta como venta del local)
    const valid = all.filter((o) => !["cancelado", "sin_confirmar"].includes(o.status) && !o.ventaLocal);
    const isToday = (o) => dayKey(o.createdAt) === dayKey(now);
    const inMonth = (o) => { const d = new Date(o.createdAt); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); };
    const unconfirmed = orders.filter((o) => o.status === "sin_confirmar");
    const today = valid.filter((o) => dayKey(o.createdAt) === dayKey(now));
    const last30 = valid.filter((o) => now - new Date(o.createdAt) < 30 * DAY);
    const prev30 = valid.filter((o) => { const a = now - new Date(o.createdAt); return a >= 30 * DAY && a < 60 * DAY; });
    const sum = (list) => list.reduce((a, o) => a + o.total, 0);
    const split = (list) => ({ online: list.filter((o) => !esLocal(o)), local: list.filter(esLocal) });
    const hoy = split(today); const mes = split(valid.filter(inMonth)); const m30 = split(last30);
    const mesTotal = sum(mes.online) + sum(mes.local) || 1;
    const canalCard = (cls, ico, label, list, href) => `<a class="canal ${cls}" href="${href}">
        <span class="canal__ico">${icon(ico, 20)}</span>
        <div class="canal__body"><span class="canal__label">${label}</span><b class="canal__value">${money(sum(list))}</b>
          <span class="canal__sub">${list.length} venta${list.length === 1 ? "" : "s"} este mes · hoy ${money(sum(cls === "canal--online" ? hoy.online : hoy.local))}</span>
          <span class="canal__bar"><span style="width:${Math.round(sum(list) / mesTotal * 100)}%"></span></span></div>
        <em class="canal__pct">${Math.round(sum(list) / mesTotal * 100)}%</em></a>`;
    const pending = orders.filter((o) => ["sin_confirmar", "nuevo", "preparando", "listo"].includes(o.status));
    const avg = last30.length ? sum(last30) / last30.length : 0;
    const outOfStock = products.filter((p) => p.stock <= 0);
    const lowStock = products.filter(pocoStock).sort((a, b) => a.stock - b.stock);

    // Ventas por día (últimos 14 días)
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i); return d; });
    const series = days.map((d) => { const list = valid.filter((o) => dayKey(o.createdAt) === dayKey(d)); return { d, total: sum(list), n: list.length }; });

    // Más vendidos (unidades, últimos 30 días)
    const units = {};
    last30.forEach((o) => o.items.forEach((it) => { units[it.id] = units[it.id] || { name: it.name, qty: 0, total: 0 }; units[it.id].qty += it.qty; units[it.id].total += it.qty * it.unit; }));
    const top = Object.values(units).sort((a, b) => b.qty - a.qty).slice(0, 5);
    const topMax = top[0]?.qty || 1;

    const hasDemo = orders.some((o) => o.demo);
    const hour = now.getHours();
    const greet = hour < 12 ? "Buen día" : hour < 20 ? "Buenas tardes" : "Buenas noches";

    view.innerHTML = `
      <div class="dash-head">
        <div><h2>${greet}</h2><p>${now.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })} · así va ${esc(store.name || "tu tienda")}</p></div>
        <a class="btn btn--primary" href="./" target="_blank" rel="noopener">${icon("store", 18)} Ver tienda</a>
      </div>
      ${hasDemo ? `<div class="notice">${icon("alert", 18)}<span>Estás viendo <b>datos de demostración</b>. Los pedidos que hagas en la tienda desde este navegador aparecen acá.</span></div>` : ""}

      ${unconfirmed.length ? `<a class="alert-unconf" href="#/pedidos" onclick="window.__ordersTab='sin_confirmar'">${icon("clock", 20)}<span><b>${unconfirmed.length} pedido${unconfirmed.length === 1 ? "" : "s"} sin confirmar.</b> Confirmalos cuando te llegue el WhatsApp del cliente con el código.</span><em>Ver ${icon("arrow", 14)}</em></a>` : ""}
      <section class="kpis">
        ${kpi("cash", "Ventas de hoy", money(sum(today)), `Online ${money(sum(hoy.online))} · Local ${money(sum(hoy.local))}`)}
        ${kpi("trend", "Últimos 30 días", money(sum(last30)), trendText(sum(last30), sum(prev30)) || `Online ${m30.online.length} · Local ${m30.local.length} ventas`)}
        ${kpi("clock", "Pedidos online pendientes", String(pending.length), pending.length ? "Para preparar o entregar" : "Todo al día", pending.length ? "warn" : "")}
        ${kpi("receipt", "Ticket promedio", money(avg), "Por venta, últimos 30 días")}
      </section>

      <section class="canales" aria-label="Ventas del mes por canal">
        ${canalCard("canal--online", "bag", "Tienda online", mes.online, "#/pedidos")}
        ${canalCard("canal--local", "store", "Local", mes.local, "#/ventas-local")}
      </section>

      <section class="card chart-card">
        <div class="card__head"><h3>Ventas de los últimos 14 días</h3><span class="muted">${money(sum(series))} en total</span></div>
        <div class="chart" id="salesChart"></div>
        <details class="chart-table"><summary>Ver como tabla</summary>
          <table><thead><tr><th>Día</th><th>Pedidos</th><th>Ventas</th></tr></thead><tbody>
          ${series.map((s) => `<tr><td>${s.d.toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" })}</td><td>${s.n}</td><td>${money(s.total)}</td></tr>`).join("")}
          </tbody></table></details>
      </section>

      <div class="dash-cols">
        <section class="card">
          <div class="card__head"><h3>Pedidos online recientes</h3><a class="link" href="#/pedidos">Ver todos ${icon("arrow", 14)}</a></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Pedido</th><th>Cliente</th><th class="col-date">Fecha</th><th class="num">Total</th><th>Estado</th></tr></thead>
            <tbody>${orders.slice(0, 7).map((o) => `<tr class="row-link" onclick="location.hash='#/pedidos/${esc(o.id)}'">
              <td><a href="#/pedidos/${esc(o.id)}"><b>${esc(o.id)}</b></a></td><td>${esc(o.customer?.name)}</td>
              <td class="muted col-date">${new Date(o.createdAt).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
              <td class="num">${money(o.total)}</td><td>${chip(o.status)}</td></tr>`).join("")}</tbody>
          </table></div>
        </section>

        <div class="dash-side">
          <section class="card">
            <div class="card__head"><h3>Stock a revisar</h3><a class="link" href="#/productos">Productos ${icon("arrow", 14)}</a></div>
            ${outOfStock.length + lowStock.length === 0 ? `<p class="muted">Todo el stock está bien.</p>` : `<ul class="stock-list">
              ${outOfStock.map((p) => `<li><a href="#/productos/${p.id}">${esc(p.name)}</a><span class="st st--cancel">Sin stock</span></li>`).join("")}
              ${lowStock.slice(0, 6).map((p) => `<li><a href="#/productos/${p.id}">${esc(p.name)}</a><span class="st st--prep">Quedan ${stockTxt(p)}</span></li>`).join("")}
            </ul>`}
          </section>
          <section class="card">
            <div class="card__head"><h3>Más vendidos</h3><span class="muted">30 días</span></div>
            <ol class="top-list">${top.map((t) => `<li>
              <div class="top-list__row"><span>${esc(t.name)}</span><b>${t.qty} u.</b></div>
              <div class="top-list__bar"><span style="width:${Math.max(6, (t.qty / topMax) * 100)}%"></span></div></li>`).join("")}</ol>
          </section>
        </div>
      </div>`;
    drawChart($("#salesChart"), series);
    window.onresize = () => { clearTimeout(window.__rz); window.__rz = setTimeout(() => { const el = $("#salesChart"); if (el) drawChart(el, series); }, 150); };
  }

  function kpi(ico, label, value, sub, tone = "") {
    return `<div class="kpi ${tone ? "kpi--" + tone : ""}"><span class="kpi__ico">${icon(ico, 20)}</span>
      <div><span class="kpi__label">${label}</span><b class="kpi__value">${value}</b><span class="kpi__sub">${sub}</span></div></div>`;
  }
  function trendText(cur, prev) {
    if (!prev) return null;
    const pct = Math.round(((cur - prev) / prev) * 100);
    return `<span class="${pct >= 0 ? "up" : "down"}">${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}%</span> vs. 30 días anteriores`;
  }

  /* ---------- Gráfico de barras (una serie) con tooltip ---------- */
  function drawChart(el, series) {
    const W = Math.max(320, Math.round(el.clientWidth || 760)), H = W < 520 ? 200 : 240, pad = { l: 48, r: 8, t: 12, b: 28 };
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    const max = Math.max(1, ...series.map((s) => s.total));
    const stepRaw = max / 4; const mag = Math.pow(10, Math.floor(Math.log10(stepRaw)));
    const step = Math.ceil(stepRaw / mag) * mag; const top = step * 4;
    const bw = iw / series.length; const barW = Math.min(36, bw - 8);
    const y = (v) => pad.t + ih - (v / top) * ih;
    const short = (v) => v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${v}`;
    let g = "";
    for (let i = 0; i <= 4; i++) {
      const v = step * i, yy = y(v);
      g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}" class="grid${i === 0 ? " base" : ""}"/><text x="${pad.l - 8}" y="${yy + 4}" class="ax" text-anchor="end">${short(v)}</text>`;
    }
    series.forEach((s, i) => {
      const x = pad.l + bw * i + (bw - barW) / 2; const h = Math.max(0, (s.total / top) * ih);
      const r = Math.min(4, h);
      const yy = pad.t + ih - h;
      const path = h > 0 ? `M${x},${pad.t + ih} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + barW - r} Q${x + barW},${yy} ${x + barW},${yy + r} V${pad.t + ih} Z` : "";
      const isToday = i === series.length - 1;
      g += `<g class="bar${isToday ? " today" : ""}" data-i="${i}"><rect x="${pad.l + bw * i}" y="${pad.t}" width="${bw}" height="${ih}" class="hit"/>${path ? `<path d="${path}"/>` : ""}</g>`;
      if ((series.length - 1 - i) % (W < 520 ? 3 : 2) === 0) g += `<text x="${x + barW / 2}" y="${H - 8}" class="ax" text-anchor="middle">${s.d.getDate()}/${s.d.getMonth() + 1}</text>`;
    });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventas diarias de los últimos 14 días">${g}</svg><div class="tip" hidden></div>`;
    const tip = $(".tip", el);
    $$(".bar", el).forEach((b) => {
      const show = () => {
        const s = series[Number(b.dataset.i)];
        $$(".bar", el).forEach((o) => o.classList.toggle("on", o === b));
        tip.innerHTML = `<b>${money(s.total)}</b><span>${s.d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "short" })}</span><span>${s.n} pedido${s.n === 1 ? "" : "s"}</span>`;
        tip.hidden = false;
        const rb = b.getBoundingClientRect(), re = el.getBoundingClientRect();
        let left = rb.left - re.left + rb.width / 2 - tip.offsetWidth / 2;
        left = Math.max(0, Math.min(left, re.width - tip.offsetWidth));
        tip.style.left = left + "px"; tip.style.top = "0px";
      };
      b.addEventListener("mouseenter", show); b.addEventListener("click", show);
    });
    el.addEventListener("mouseleave", () => { tip.hidden = true; $$(".bar", el).forEach((o) => o.classList.remove("on")); });
  }

  /* =======================================================================
     Utilidades de productos
     ======================================================================= */
  const round10 = (n) => Math.round(n / 10) * 10;
  const vPrice = (p, v = 0) => Bulk.unit(p, v);
  const offPct = (p) => (p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0);
  const thumb = (p, cls = "") => p.image
    ? `<img class="${cls}" src="${esc(p.image)}" alt="" loading="lazy">`
    : `<span class="${cls} thumb-mono">${esc((p.name || "?").charAt(0))}</span>`;
  PATHS.plus = '<path d="M12 5v14M5 12h14"/>';
  PATHS.search = '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>';
  PATHS.edit = '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>';
  PATHS.copy = '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>';
  PATHS.trash = '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>';
  PATHS.upload = '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>';
  PATHS.back = '<path d="M15 5l-7 7 7 7"/>';
  PATHS.undo = '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>';
  PATHS.check = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';

  /* =======================================================================
     Productos: lista
     ======================================================================= */
  const pState = { q: "", cat: "", tag: "", filter: "todos" };
  const FILTERS = [["todos", "Todos"], ["sinstock", "Sin stock"], ["poco", "Poco stock"], ["oferta", "En oferta"], ["pausados", "Pausados"]];

  async function renderProducts() {
    const [products, cats, tagsObj] = await Promise.all([DB.getProducts(), DB.getCategories(), DB.getTags()]);
    const catName = (id) => cats.find((c) => c.id === id)?.name || "Sin categoría";
    const visible = products.filter((p) => !p.paused).length;
    view.innerHTML = `
      <div class="page-head">
        <div><h2>Productos</h2><p class="muted">${products.length} productos · ${visible} visibles en la tienda</p></div>
        <a class="btn btn--primary" href="#/productos/nuevo">${icon("plus", 18)} Nuevo producto</a>
      </div>
      <div class="filters">
        <label class="searchbox">${icon("search", 18)}<input id="pq" type="text" placeholder="Buscar por nombre…" value="${esc(pState.q)}" autocomplete="off"></label>
        <select id="pcat" class="select"><option value="">Todas las categorías</option>${cats.map((c) => `<option value="${c.id}" ${pState.cat === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
        <select id="ptag" class="select"><option value="">Todas las etiquetas</option>${Object.entries(tagsObj).map(([k, l]) => `<option value="${esc(k)}" ${pState.tag === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <div class="segs" id="pfilter">${FILTERS.map(([k, l]) => `<button type="button" data-f="${k}" class="${pState.filter === k ? "on" : ""}">${l}</button>`).join("")}</div>
      </div>
      <div class="card card--flush">
        <div class="plist-head"><span></span><span>Producto</span><span>Precio</span><span>Stock</span><span>En tienda</span><span></span></div>
        <div id="plist"></div>
      </div>`;

    const draw = () => {
      const q = pState.q.trim().toLowerCase();
      const list = products.filter((p) =>
        (!q || p.name.toLowerCase().includes(q)) &&
        (!pState.cat || p.cat === pState.cat) &&
        (!pState.tag || (p.tags || []).includes(pState.tag)) &&
        (pState.filter === "todos" ||
          (pState.filter === "sinstock" && p.stock <= 0) ||
          (pState.filter === "poco" && pocoStock(p)) ||
          (pState.filter === "oferta" && offPct(p) > 0) ||
          (pState.filter === "pausados" && p.paused)));
      $("#plist").innerHTML = list.length ? list.map((p) => `
        <div class="pitem ${p.paused ? "is-paused" : ""}" data-id="${p.id}">
          <a class="pitem__img" href="#/productos/${p.id}">${thumb(p)}</a>
          <div class="pitem__info">
            <a class="pitem__name" href="#/productos/${p.id}">${esc(p.name)}</a>
            <span class="pitem__meta">${esc(catName(p.cat))} · ${esc(p.variants?.[0]?.label || "")}${p.variants?.length > 1 ? ` y ${p.variants.length - 1} más` : ""}</span>
            <span class="pitem__badges">
              ${offPct(p) ? `<span class="pb pb--off">-${offPct(p)}%</span>` : ""}
              ${p.isNew ? `<span class="pb pb--new">Novedad</span>` : ""}
              ${p.featured ? `<span class="pb">Destacado</span>` : ""}
              ${p.stock <= 0 ? `<span class="pb pb--warn">Sin stock</span>` : pocoStock(p) ? `<span class="pb pb--low">Poco stock</span>` : ""}
            </span>
          </div>
          <label class="qedit"><span>$</span><input type="number" min="0" step="10" data-k="price" value="${p.price}" aria-label="Precio de ${esc(p.name)}"></label>
          <label class="qedit qedit--stock"><input type="number" min="0" step="any" data-k="stock" value="${p.stock}" aria-label="Stock de ${esc(p.name)}"><span>u.</span></label>
          <label class="switch" title="${p.paused ? "Pausado: no se muestra en la tienda" : "Visible en la tienda"}"><input type="checkbox" data-k="visible" ${p.paused ? "" : "checked"}><span></span></label>
          <div class="pitem__actions">
            <a class="icon-btn" href="#/productos/${p.id}" title="Editar" aria-label="Editar">${icon("edit", 18)}</a>
            <button class="icon-btn" type="button" data-act="dup" title="Duplicar" aria-label="Duplicar">${icon("copy", 18)}</button>
            <button class="icon-btn icon-btn--danger" type="button" data-act="del" title="Eliminar" aria-label="Eliminar">${icon("trash", 18)}</button>
          </div>
        </div>`).join("")
        : `<div class="empty">No hay productos con esos filtros.</div>`;
    };
    draw();

    $("#pq").addEventListener("input", (e) => { pState.q = e.target.value; draw(); });
    $("#pcat").addEventListener("change", (e) => { pState.cat = e.target.value; draw(); });
    $("#ptag").addEventListener("change", (e) => { pState.tag = e.target.value; draw(); });
    $("#pfilter").addEventListener("click", (e) => {
      const b = e.target.closest("[data-f]"); if (!b) return;
      pState.filter = b.dataset.f; $$("#pfilter button").forEach((x) => x.classList.toggle("on", x === b)); draw();
    });

    // Edición rápida
    $("#plist").addEventListener("change", async (e) => {
      const input = e.target.closest("[data-k]"); if (!input) return;
      const row = input.closest(".pitem"); const p = products.find((x) => x.id === Number(row.dataset.id));
      if (input.dataset.k === "visible") { p.paused = !input.checked; row.classList.toggle("is-paused", p.paused); }
      else {
        const v = Math.max(0, Math.round(Number(input.value) || 0));
        input.value = v;
        if (input.dataset.k === "stock") {
          await DB.adjustStock(p.id, v - p.stock, "Ajuste manual"); p.stock = v;
          input.closest("label").classList.add("saved"); setTimeout(() => input.closest("label")?.classList.remove("saved"), 900);
          return toast("Stock actualizado");
        }
        p[input.dataset.k] = v;
      }
      await DB.saveProduct(p);
      input.closest("label").classList.add("saved"); setTimeout(() => input.closest("label")?.classList.remove("saved"), 900);
      toast(input.dataset.k === "visible" ? (p.paused ? "Producto pausado" : "Producto visible en la tienda") : "Cambio guardado");
    });
    $("#plist").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      const id = Number(b.closest(".pitem").dataset.id); const p = products.find((x) => x.id === id);
      if (b.dataset.act === "dup") {
        const copy = { ...JSON.parse(JSON.stringify(p)), id: Math.max(...products.map((x) => x.id)) + 1, name: `${p.name} (copia)`, paused: true, featured: false, isNew: false };
        await DB.saveProduct(copy); toast("Producto duplicado (queda pausado)"); location.hash = `#/productos/${copy.id}`;
      }
      if (b.dataset.act === "del") {
        if (!confirm(`¿Eliminar "${p.name}"? Esta acción no se puede deshacer.`)) return;
        await DB.deleteProduct(id); toast("Producto eliminado"); renderProducts();
      }
    });
  }

  /* =======================================================================
     Productos: crear / editar
     ======================================================================= */
  async function renderEditor(id) {
    const [products, cats, catalog] = await Promise.all([DB.getProducts(), DB.getCategories(), DB.loadCatalog()]);
    const TAGS = catalog.TAGS || {};
    const store = catalog.STORE || {};
    const isNew = id === "nuevo";
    const found = products.find((x) => x.id === Number(id));
    if (!isNew && !found) { view.innerHTML = `<div class="soon"><h2>Producto no encontrado</h2><a class="btn btn--ghost" href="#/productos">Volver a productos</a></div>`; return; }
    const d = isNew
      ? { name: "", cat: cats[0]?.id || "", desc: "", price: 0, oldPrice: null, stock: 0, tags: [], image: "", paused: false, isNew: true, featured: false, variants: [{ label: "250 g", mult: 1 }] }
      : JSON.parse(JSON.stringify(found));
    // Presentaciones con precio propio (en los datos se guardan como multiplicador del precio base)
    let rows = (d.variants || [{ label: "Unidad", mult: 1 }]).map((v, i) => ({ label: v.label, price: Bulk.unit(d, i) || (i === 0 ? d.price : 0), old: Bulk.unit(d, i, true) || null }));
    // Productos sueltos: el precio se carga por kg y las presentaciones se calculan solas
    // Precio por kg: productos fraccionables (se pueden armar en distintos pesos).
    // Los que se venden sueltos siempre son por kg; el resto puede elegir (ej. frasco de mermelada = por unidad).
    let kgMode = d.perKg ?? !!d.bulk;
    const g0 = () => Bulk.grams(rows[0]?.label);
    const kgStart = d.perKg ? d.kgPrice : (g0() && d.price ? round10(d.price * 1000 / g0()) : 0);
    const kgOldStart = d.perKg ? d.kgOld : (g0() && d.oldPrice ? round10(d.oldPrice * 1000 / g0()) : 0);
    $("#pageTitle").textContent = isNew ? "Nuevo producto" : "Editar producto";

    view.innerHTML = `
      <a class="back" href="#/productos">${icon("back", 16)} Productos</a>
      <form class="editor" id="pform" novalidate>
        <div class="editor__main">
          <section class="card">
            <h3 class="card__title">Información</h3>
            <label class="f">Nombre<input name="name" value="${esc(d.name)}" placeholder="Ej: Almendras Non Pareil" required></label>
            <div class="f-row">
              <label class="f">Categoría<select name="cat" class="select">${cats.map((c) => `<option value="${c.id}" ${d.cat === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
              <label class="f">Stock<input name="stock" type="number" min="0" step="any" value="${d.stock}"></label>
              <label class="f">Avisar con stock bajo en<input name="stockMin" type="number" min="0" step="1" value="${Number(d.stockMin) || ""}" placeholder="20"><small>Unidades. Vacío = 20.</small></label>
            </div>
            <label class="f">Descripción<textarea name="desc" rows="3" placeholder="Contale al cliente qué es, cómo se usa, de dónde viene…">${esc(d.desc)}</textarea></label>
          </section>

          <section class="card">
            <h3 class="card__title">Foto</h3>
            <div class="photo">
              <div class="photo__preview" id="photoPrev">${thumb(d, "photo__img")}</div>
              <div class="photo__side">
                <label class="drop" id="drop">${icon("upload", 22)}<b>Subir foto</b><span>Arrastrá una imagen o tocá para elegir. Se optimiza sola.</span><input type="file" accept="image/*" id="photoIn" hidden></label>
                <button type="button" class="btn btn--ghost btn--sm" id="photoDel" ${d.image ? "" : "hidden"}>Quitar foto</button>
              </div>
            </div>
          </section>

          <section class="card">
            <h3 class="card__title">Precio</h3>
            <label class="f">¿Cómo se cobra?<select name="priceMode" class="select">
              <option value="kg" ${kgMode ? "selected" : ""}>Por kg: se fracciona en distintos pesos (250 g, 500 g, 1 kg…)</option>
              <option value="unit" ${kgMode ? "" : "selected"}>Por unidad: producto envasado (frasco, pote, paquete cerrado)</option></select></label>
            <p class="hint" id="modeNote"></p>
            <div class="f-row" id="priceRow" ${kgMode ? "" : "hidden"}>
              <label class="f"><span id="lblPrice">${kgMode ? "Precio por kg" : "Precio"}</span><span class="money"><i>$</i><input name="price" type="number" min="0" step="10" value="${(kgMode ? kgStart : d.price) || ""}" placeholder="0" required></span></label>
              <label class="f"><span id="lblOld">${kgMode ? "Precio anterior por kg" : "Precio anterior"}</span> <small>(si está en oferta)</small><span class="money"><i>$</i><input name="oldPrice" type="number" min="0" step="10" value="${(kgMode ? kgOldStart : d.oldPrice) || ""}" placeholder="Opcional"></span></label>
            </div>
            <p class="hint" id="priceHint"></p>
          </section>

          <section class="card">
            <h3 class="card__title">Presentaciones</h3>
            <p class="muted small" id="vhelp"></p>
            <div id="vrows" class="vrows"></div>
            <button type="button" class="btn btn--ghost btn--sm" id="vadd">${icon("plus", 16)} Agregar presentación</button>
          </section>

          <section class="card" id="bulkCard">
            <h3 class="card__title">Venta suelta (por peso)</h3>
            <p class="muted small">Además de las presentaciones, el cliente puede pedir los gramos que quiera.</p>
            <div class="f-row">
              <label class="f">¿Se vende suelto?<select name="bulk" class="select">
                <option value="1" ${d.bulk ? "selected" : ""}>Sí</option>
                <option value="0" ${d.bulk ? "" : "selected"}>No</option></select></label>
              <label class="f bulk-f">Mínimo que puede pedir<select name="bulkMin" class="select">${[50, 100, 150, 200, 250, 300, 500, 1000].map((g) => `<option value="${g}" ${Bulk.min(d) === g ? "selected" : ""}>${Bulk.label(g)}</option>`).join("")}</select></label>
            </div>
            <div class="f-row bulk-f">
              <label class="f">Sube de a<select name="bulkStep" class="select">${[10, 25, 50, 100, 250].map((g) => `<option value="${g}" ${Bulk.step(d) === g ? "selected" : ""}>${g} g</option>`).join("")}</select></label>
              <span></span>
            </div>
            <p class="hint" id="bulkHint"></p>
          </section>

          <section class="card">
            <h3 class="card__title">Etiquetas</h3>
            <div class="chips" id="tagChips">${Object.entries(TAGS).map(([k, l]) => `<label class="chipbox"><input type="checkbox" name="tag" value="${k}" ${d.tags?.includes(k) ? "checked" : ""}><span>${esc(l)}</span></label>`).join("")}</div>
            <div class="tag-new"><input class="input" id="newTag" placeholder="Nueva etiqueta (ej: Sin lactosa)" autocomplete="off"><button type="button" class="btn btn--ghost btn--sm" id="newTagBtn">${icon("plus", 16)} Crear</button></div>
            <p class="muted small">Las etiquetas se administran en <a href="#/etiquetas">Etiquetas</a>.</p>
          </section>
        </div>

        <aside class="editor__side">
          <section class="card">
            <h3 class="card__title">Visibilidad</h3>
            <label class="toggle"><span><b>Visible en la tienda</b><small>Si lo apagás, el producto queda pausado</small></span><span class="switch"><input type="checkbox" name="visible" ${d.paused ? "" : "checked"}><span></span></span></label>
            <label class="toggle"><span><b>Novedad</b><small>Aparece en el carrusel del inicio</small></span><span class="switch"><input type="checkbox" name="isNew" ${d.isNew ? "checked" : ""}><span></span></span></label>
            <label class="toggle"><span><b>Destacado</b><small>Aparece en "Más vendidos"</small></span><span class="switch"><input type="checkbox" name="featured" ${d.featured ? "checked" : ""}><span></span></span></label>
          </section>
          ${isNew ? "" : `<section class="card stock-card">
            <h3 class="card__title">Stock</h3>
            <div class="stock-now"><b id="stockNow">${stockTxt(d)}</b><span>disponibles</span></div>
            <div class="restock"><input type="number" min="1" step="1" id="restockN" placeholder="Cantidad" aria-label="Unidades a reponer"><button type="button" class="btn btn--ghost btn--sm" id="restockBtn">${icon("plus", 16)} Reponer</button></div>
            <h4 class="mov-title">Últimos movimientos</h4>
            <ul class="movs" id="movs"></ul>
          </section>`}
          <section class="card preview-card">
            <h3 class="card__title">Así se ve en la tienda</h3>
            <div id="preview"></div>
          </section>
          <div class="editor__actions">
            <button class="btn btn--primary btn--block" type="submit">${icon("check", 18)} ${isNew ? "Crear producto" : "Guardar cambios"}</button>
            <a class="btn btn--ghost btn--block" href="#/productos">Cancelar</a>
            ${isNew ? "" : `<button class="btn btn--danger-ghost btn--block" type="button" id="pdel">${icon("trash", 16)} Eliminar producto</button>`}
          </div>
        </aside>
      </form>`;

    const f = $("#pform");
    const readForm = () => {
      d.name = f.name.value.trim(); d.cat = f.cat.value; d.desc = f.desc.value.trim();
      const main = Math.max(0, Math.round(Number(f.price.value) || 0));
      const old = Math.round(Number(f.oldPrice.value) || 0);
      if (kgMode) {
        d.perKg = true; d.kgPrice = main; d.kgOld = old > 0 ? old : null;
        const g = g0(); d.price = g ? round10(main * g / 1000) : 0; d.oldPrice = g && old > 0 ? round10(old * g / 1000) : null;
      } else { d.perKg = false; d.kgPrice = null; d.kgOld = null; d.price = rows[0]?.price || 0; d.oldPrice = rows[0]?.old || null; }
      d.stock = Math.max(0, Math.round((Number(f.stock.value) || 0) * 1000) / 1000);
      d.stockMin = Math.max(0, Math.round(Number(f.stockMin.value) || 0)) || null;
      d.tags = $$("input[name=tag]:checked", f).map((x) => x.value);
      d.paused = !f.visible.checked; d.isNew = f.isNew.checked; d.featured = f.featured.checked;
      d.bulk = f.bulk.value === "1";
      d.bulkMin = Number(f.bulkMin.value); d.bulkStep = Number(f.bulkStep.value);
      if (kgMode) rows[0].price = d.price;
    };
    // Cambio de modo (suelto <-> por unidad): convierte los precios para no perder lo cargado
    const bulkOn = () => f.bulk.value === "1";
    const modeUI = () => {
      const forced = bulkOn();
      f.priceMode.disabled = forced;
      f.priceMode.value = kgMode ? "kg" : "unit";
      $("#modeNote").textContent = forced ? "Se vende suelto, así que se cobra por kg." : "";
      $("#modeNote").hidden = !forced;
    };
    const setMode = () => {
      if (bulkOn() && !g0()) { f.bulk.value = "0"; toast("Para venderlo suelto, las presentaciones tienen que estar en g o kg (ej: 250 g)"); readForm(); drawBulk(); }
      const on = bulkOn() || f.priceMode.value === "kg";
      if (on === kgMode) return modeUI();
      const g = g0();
      if (on && !g) { toast("Para cobrar por kg, la primera presentación tiene que estar en g o kg (ej: 250 g)"); }
      if (on && g) {   // por unidad -> por kg: se toma el precio de la primera presentación
        const p = rows[0]?.price || 0, o = rows[0]?.old || 0;
        f.price.value = p ? round10(p * 1000 / g) : ""; f.oldPrice.value = o ? round10(o * 1000 / g) : "";
      }
      if (!on && kgMode) {   // por kg -> por unidad: cada presentación queda con su precio calculado
        const p = Number(f.price.value) || 0, o = Number(f.oldPrice.value) || 0;
        rows = rows.map((r) => { const gr = Bulk.grams(r.label); return { ...r, price: gr ? round10(p * gr / 1000) : r.price, old: gr && o ? round10(o * gr / 1000) : null }; });
      }
      kgMode = on && !!g;
      $("#priceRow").hidden = !kgMode;
      $("#lblPrice").textContent = kgMode ? "Precio por kg" : "Precio";
      $("#lblOld").textContent = kgMode ? "Precio anterior por kg" : "Precio anterior";
      readForm(); drawRows(); modeUI();
    };
    // Venta suelta: ejemplo de precio
    const drawBulk = () => {
      const kg = kgMode ? d.kgPrice : 0;
      const on = bulkOn();
      $$(".bulk-f", f).forEach((x) => x.classList.toggle("is-off", !on));
      const ex = Math.max(d.bulkMin, 350 - (350 % d.bulkStep));
      $("#bulkHint").innerHTML = !on ? "El cliente solo puede elegir las presentaciones."
        : !kg ? `<span class="warn">Poné el precio por kg en la sección Precio.</span>`
        : `El cliente pide desde <b>${Bulk.label(d.bulkMin)}</b>, de a ${d.bulkStep} g, con el precio por kg de arriba (<b>${money(kg)}</b>). Ej: ${Bulk.label(ex)} = ${money(round10(kg * ex / 1000))}.`;
    };
    // Precio calculado de una presentación en modo por kg
    const calcHTML = (r) => {
      const g = Bulk.grams(r.label);
      if (!g) return `<span class="vcalc vcalc--warn">Poné g o kg</span>`;
      return `<span class="vcalc"><b>${money(round10((d.kgPrice || 0) * g / 1000))}</b></span>`;
    };
    const drawCalc = () => { if (kgMode) $$(".vrow").forEach((row) => { row.querySelector(".vcalc").outerHTML = calcHTML(rows[Number(row.dataset.i)]); }); };
    // Descuento de una presentación (envasados): precio anterior vs precio
    const offTxt = (r) => r.old && r.price ? (r.old > r.price ? `<b>${Math.round((1 - r.price / r.old) * 100)}% OFF</b>` : `<em>Antes ≤ precio</em>`) : "";
    const drawRows = () => {
      $("#vhelp").textContent = kgMode ? "Los precios se calculan solos con el precio por kg. Escribí el peso: 250 g, 500 g, 1 kg…"
        : "Cada presentación tiene su propio precio. Si está en oferta, poné el precio anterior en \"Antes\".";
      $("#vrows").classList.toggle("vrows--unit", !kgMode);
      $("#vrows").innerHTML = (kgMode ? "" : `<div class="vrow vrow--head"><span>Presentación</span><span>Precio</span><span>Antes <small>(oferta)</small></span><span>Descuento</span><span></span></div>`) +
        rows.map((r, i) => `<div class="vrow" data-i="${i}">
        <input class="vlabel" value="${esc(r.label)}" placeholder="Ej: 500 g" aria-label="Presentación">
        ${kgMode ? calcHTML(r) : `<span class="money"><i>$</i><input class="vprice" type="number" min="0" step="10" value="${r.price || ""}" placeholder="0" aria-label="Precio"></span>
        <span class="money"><i>$</i><input class="vold" type="number" min="0" step="10" value="${r.old || ""}" placeholder="Antes" aria-label="Precio anterior"></span>
        <span class="voff">${offTxt(r)}</span>`}
        <button type="button" class="icon-btn icon-btn--danger" data-vdel="${i}" aria-label="Quitar" ${rows.length === 1 ? "disabled title='Tiene que quedar al menos una presentación'" : ""}>${icon("trash", 16)}</button>
      </div>`).join("");
    };
    const drawPreview = () => {
      const off = d.oldPrice && d.oldPrice > d.price ? Math.round((1 - d.price / d.oldPrice) * 100) : 0;
      const transfer = d.price * (1 - (store.transferDiscount || 0));
      $("#preview").innerHTML = `<div class="pv">
        <div class="pv__img">${thumb(d)}${off ? `<span class="pv__badge">-${off}%</span>` : d.isNew ? `<span class="pv__badge pv__badge--new">Nuevo</span>` : ""}</div>
        <b class="pv__name">${esc(d.name || "Nombre del producto")}</b>
        <span class="pv__variant">${esc(rows[0]?.label || "")}</span>
        ${off ? `<s class="pv__old">${money(d.oldPrice)}</s>` : ""}
        <div class="pv__now"><b>${money(transfer)}</b> <span>transferencia</span></div>
        <span class="pv__other">${money(d.price)} otros medios</span>
        <span class="pv__btn">VER Y PEDIR ›</span>
        ${d.paused ? `<span class="pv__paused">Pausado: no se muestra en la tienda</span>` : ""}
      </div>`;
      const hint = $("#priceHint");
      if (!kgMode) {
        const bad = rows.find((r) => r.old && r.old <= r.price);
        const offs = rows.filter((r) => r.old > r.price && r.price);
        hint.innerHTML = bad ? `<span class="warn">En "${esc(bad.label)}" el precio anterior tiene que ser mayor al precio para mostrarse como oferta.</span>`
          : offs.length ? `En oferta: ${offs.map((r) => `${esc(r.label)} <b>${Math.round((1 - r.price / r.old) * 100)}% OFF</b>`).join(", ")}.`
          : "Cargá el precio de cada presentación abajo.";
        return;
      }
      if (kgMode) {
        const kOff = d.kgOld && d.kgOld > d.kgPrice ? Math.round((1 - d.kgPrice / d.kgOld) * 100) : 0;
        hint.innerHTML = d.kgOld && d.kgOld <= d.kgPrice ? `<span class="warn">El precio anterior tiene que ser mayor al precio actual para mostrarse como oferta.</span>`
          : d.kgPrice ? `${kOff ? `En oferta: <b>${kOff}% OFF</b> (antes ${money(d.kgOld)} el kg). ` : ""}${esc(rows[0]?.label || "")}: <b>${money(d.price)}</b>${kOff ? ` (antes ${money(d.oldPrice)})` : ""}. Con transferencia: <b>${money(transfer)}</b>.` : "";
        return;
      }
      hint.innerHTML = off ? `En oferta: <b>${off}% OFF</b> (antes ${money(d.oldPrice)}). Con transferencia: <b>${money(transfer)}</b>.`
        : d.oldPrice && d.oldPrice <= d.price ? `<span class="warn">El precio anterior tiene que ser mayor al precio actual para mostrarse como oferta.</span>`
        : d.price ? `Con transferencia (${Math.round((store.transferDiscount || 0) * 100)}% OFF): <b>${money(transfer)}</b>.` : "";
    };
    drawRows(); readForm(); drawPreview(); drawBulk();
    modeUI();
    f.priceMode.addEventListener("change", setMode);
    f.bulk.addEventListener("change", setMode);

    f.addEventListener("input", (e) => {
      if (e.target.closest(".vrow")) {
        const i = Number(e.target.closest(".vrow").dataset.i);
        if (e.target.classList.contains("vlabel")) rows[i].label = e.target.value;
        if (e.target.classList.contains("vprice")) rows[i].price = Math.round(Number(e.target.value) || 0);
        if (e.target.classList.contains("vold")) rows[i].old = Math.round(Number(e.target.value) || 0) || null;
        const off = e.target.closest(".vrow").querySelector(".voff"); if (off) off.innerHTML = offTxt(rows[i]);
      }
      readForm(); drawPreview(); drawBulk(); drawCalc();

    });
    f.addEventListener("change", () => { readForm(); drawPreview(); drawBulk(); });
    $("#vadd").addEventListener("click", () => { rows.push({ label: "", price: 0, old: null }); drawRows(); $(`.vrow[data-i='${rows.length - 1}'] .vlabel`).focus(); });
    $("#vrows").addEventListener("click", (e) => { const b = e.target.closest("[data-vdel]"); if (!b) return; if (rows.length === 1) return; rows.splice(Number(b.dataset.vdel), 1); drawRows(); readForm(); drawPreview(); drawBulk(); });

    // Foto: se reduce a 800 px y se guarda optimizada
    const setPhoto = async (file) => {
      if (!file || !file.type.startsWith("image/")) return toast("Elegí un archivo de imagen");
      try {
        d.image = await shrinkImage(file, 800);
        $("#photoPrev").innerHTML = thumb(d, "photo__img"); $("#photoDel").hidden = false; drawPreview();
      } catch { toast("No se pudo leer la imagen"); }
    };
    $("#photoIn").addEventListener("change", (e) => setPhoto(e.target.files[0]));
    const drop = $("#drop");
    ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => setPhoto(e.dataTransfer.files[0]));
    $("#photoDel").addEventListener("click", () => { d.image = ""; $("#photoPrev").innerHTML = thumb(d, "photo__img"); $("#photoDel").hidden = true; drawPreview(); });

    $("#pdel")?.addEventListener("click", async () => {
      if (!confirm(`¿Eliminar "${d.name}"? Esta acción no se puede deshacer.`)) return;
      await DB.deleteProduct(d.id); toast("Producto eliminado"); location.hash = "#/productos";
    });

    // Stock: reposición rápida y movimientos
    const drawMovs = async () => {
      if (isNew) return;
      const log = (await DB.listStockLog(d.id)).slice(0, 6);
      $("#movs").innerHTML = log.length ? log.map((m) => `<li><span class="mov__d ${m.delta > 0 ? "up" : "down"}">${m.delta > 0 ? "+" : "−"}${stockTxt(d, Math.abs(m.delta))}</span>
        <span class="mov__r">${canalChip(m.canal)} ${esc(m.reason)}${m.ref && m.canal !== "ajuste" ? ` <a href="${m.canal === "local" ? "#/ventas-local" : `#/pedidos/${esc(m.ref)}`}">${m.canal === "local" ? "ver venta" : esc(m.ref)}</a>` : ""}<small>${fmtDate(m.at)}</small></span><b>${stockTxt(d, m.stock)}</b></li>`).join("")
        : `<li class="muted small">Todavía no hay movimientos. Aparecen acá con cada venta, anulación o reposición.</li>`;
    };
    if (!isNew) {
      drawMovs();
      $("#restockBtn").addEventListener("click", async () => {
        const n = Math.round(Number($("#restockN").value) || 0); if (n <= 0) return toast("Poné cuántas unidades entraron");
        const p = await DB.adjustStock(d.id, n, "Reposición");
        found.stock = p.stock; d.stock = p.stock; f.stock.value = p.stock; $("#stockNow").textContent = stockTxt(p); $("#restockN").value = "";
        drawMovs(); toast(`Stock repuesto: ahora hay ${stockTxt(p)}`);
      });
    }

    // Crear una etiqueta sin salir del producto (queda marcada)
    const addTag = async () => {
      const name = $("#newTag").value.trim(); if (!name) return $("#newTag").focus();
      const tags = await DB.getTags();
      const found = Object.entries(tags).find(([, l]) => l.toLowerCase() === name.toLowerCase());
      let key = found?.[0];
      if (!key) { key = slug(name); while (tags[key]) key += "-2"; tags[key] = name; await DB.saveTags(tags); TAGS[key] = name; }
      let cb = $(`#tagChips input[value="${key}"]`);
      if (!cb) { $("#tagChips").insertAdjacentHTML("beforeend", `<label class="chipbox"><input type="checkbox" name="tag" value="${key}"><span>${esc(name)}</span></label>`); cb = $(`#tagChips input[value="${key}"]`); }
      cb.checked = true; $("#newTag").value = ""; readForm();
      toast(found ? `Etiqueta "${found[1]}" marcada` : `Etiqueta "${name}" creada`);
    };
    $("#newTagBtn").addEventListener("click", addTag);
    $("#newTag").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } });

    f.addEventListener("submit", async (e) => {
      e.preventDefault(); readForm();
      const errors = [];
      if (!d.name) errors.push(["name", "Poné un nombre"]);
      if (kgMode && !d.kgPrice) errors.push(["price", "Poné el precio por kg"]);
      if (rows.some((r) => !r.label.trim())) errors.push([null, "Completá el nombre de cada presentación"]);
      if (!kgMode && rows.some((r) => !r.price)) errors.push([null, "Poné el precio de cada presentación"]);
      if (kgMode && rows.some((r) => !Bulk.grams(r.label))) errors.push([null, "Escribí cada presentación en g o kg (ej: 500 g)"]);
      if (errors.length) { if (errors[0][0]) f[errors[0][0]].focus(); return toast(errors[0][1]); }
      // Presentaciones ordenadas de menor a mayor (si todas tienen peso); la más chica queda como principal
      if (rows.every((r) => Bulk.grams(r.label))) {
        rows = [...rows].sort((x, y) => Bulk.grams(x.label) - Bulk.grams(y.label));
        readForm();
      }
      d.variants = kgMode
        ? rows.map((r) => ({ label: r.label.trim(), mult: Math.round(Bulk.grams(r.label) / g0() * 10000) / 10000 }))
        : rows.map((r) => ({ label: r.label.trim(), price: r.price, old: r.old > r.price ? r.old : null,
            mult: rows.every((x) => Bulk.grams(x.label)) ? Math.round(Bulk.grams(r.label) / Bulk.grams(rows[0].label) * 10000) / 10000 : Math.round(r.price / rows[0].price * 10000) / 10000 }));
      if (!kgMode) { d.price = d.variants[0].price; d.oldPrice = d.variants[0].old; }
      if (!kgMode) { d.kgPrice = null; d.kgOld = null; }
      if (isNew) d.id = Math.max(0, ...products.map((x) => x.id)) + 1;
      // Un cambio de stock a mano queda registrado como movimiento
      const stockDelta = isNew ? 0 : d.stock - (Number(found.stock) || 0);
      try {
        if (stockDelta) { const want = d.stock; d.stock = found.stock; await DB.saveProduct(d); await DB.adjustStock(d.id, stockDelta, "Ajuste manual"); d.stock = want; }
        else await DB.saveProduct(d);
      }
      catch { return toast("No se pudo guardar (¿foto muy pesada?)"); }
      toast(isNew ? "Producto creado" : "Cambios guardados");
      location.hash = "#/productos";
    });
  }

  function shrinkImage(file, max) {
    return new Promise((resolve, reject) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        let out = c.toDataURL("image/webp", .82);
        if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", .85);
        resolve(out);
      };
      img.onerror = reject; img.src = url;
    });
  }

  /* =======================================================================
     Aumento de precios (masivo)
     ======================================================================= */
  const pr = { scope: "todas", cats: [], dir: "up", pct: 10, round: 10, old: true };

  async function renderPrices() {
    const [products, cats, history] = await Promise.all([DB.getProducts(), DB.getCategories(), DB.listPriceHistory()]);
    const catName = (id) => cats.find((c) => c.id === id)?.name || "—";
    view.innerHTML = `
      <div class="page-head"><div><h2>Aumento de precios</h2><p class="muted">Actualizá muchos precios de una vez, con vista previa antes de aplicar.</p></div></div>
      <div class="prices">
        <div class="prices__form">
          <section class="card">
            <h3 class="card__title"><span class="num-step">1</span> ¿A qué productos?</h3>
            <div class="segs segs--big" id="scope"><button type="button" data-s="todas">Toda la tienda</button><button type="button" data-s="cats">Elegir categorías</button></div>
            <div class="chips" id="catChips" ${pr.scope === "cats" ? "" : "hidden"}>${cats.map((c) => `<label class="chipbox"><input type="checkbox" value="${c.id}" ${pr.cats.includes(c.id) ? "checked" : ""}><span>${esc(c.name)}</span></label>`).join("")}</div>
          </section>
          <section class="card">
            <h3 class="card__title"><span class="num-step">2</span> ¿Cuánto?</h3>
            <div class="segs segs--big" id="dir"><button type="button" data-d="up">Aumentar</button><button type="button" data-d="down">Bajar</button></div>
            <div class="pct">
              <label class="pct__in"><input type="number" id="pct" min="0" max="100" step="0.5" value="${pr.pct}"><span>%</span></label>
              <div class="pct__quick">${[5, 8, 10, 15, 20].map((n) => `<button type="button" data-p="${n}">${n}%</button>`).join("")}</div>
            </div>
            <label class="f">Redondear precios a
              <select id="round" class="select">${[[1, "No redondear"], [10, "$10"], [50, "$50"], [100, "$100"]].map(([v, l]) => `<option value="${v}" ${pr.round === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
            <label class="check"><input type="checkbox" id="oldToo" ${pr.old ? "checked" : ""}><span>Aplicar también al precio anterior de las ofertas <small>(mantiene el % de descuento)</small></span></label>
          </section>
        </div>
        <section class="card prices__preview">
          <div class="card__head"><h3><span class="num-step">3</span> Vista previa</h3><span class="muted" id="sumTxt"></span></div>
          <div class="pv-table" id="pvTable"></div>
          <button class="btn btn--primary btn--block btn--lg" type="button" id="applyBtn">${icon("check", 18)} Aplicar cambios</button>
        </section>
      </div>
      <section class="card history">
        <div class="card__head"><h3>Últimos cambios masivos</h3></div>
        ${history.length ? `<ul class="hist">${history.map((h, i) => `<li>
          <div><b>${esc(h.desc)}</b><span class="muted">${new Date(h.date).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${h.before.length} productos</span></div>
          ${i === 0 ? `<button class="btn btn--ghost btn--sm" type="button" data-undo="${h.id}">${icon("undo", 16)} Deshacer</button>` : ""}</li>`).join("")}</ul>`
          : `<p class="muted">Todavía no hiciste cambios masivos.</p>`}
      </section>`;

    const roundTo = (n) => pr.round > 1 ? Math.max(pr.round, Math.round(n / pr.round) * pr.round) : Math.max(1, Math.round(n));
    const factor = () => 1 + (pr.dir === "up" ? 1 : -1) * (Math.max(0, Math.min(100, pr.pct)) / 100);
    const affected = () => products.filter((p) => pr.scope === "todas" || pr.cats.includes(p.cat));
    const newPrice = (p) => roundTo(p.price * factor());
    const newOld = (p) => (pr.old && p.oldPrice ? roundTo(p.oldPrice * factor()) : p.oldPrice);

    const draw = () => {
      $$("#scope button").forEach((b) => b.classList.toggle("on", b.dataset.s === pr.scope));
      $$("#dir button").forEach((b) => b.classList.toggle("on", b.dataset.d === pr.dir));
      $$(".pct__quick button").forEach((b) => b.classList.toggle("on", Number(b.dataset.p) === pr.pct));
      $("#catChips").hidden = pr.scope !== "cats";
      const list = affected();
      const sign = pr.dir === "up" ? "+" : "−";
      $("#sumTxt").textContent = list.length ? `${list.length} producto${list.length === 1 ? "" : "s"} · ${sign}${pr.pct}%` : "";
      $("#pvTable").innerHTML = list.length ? `<table class="tbl">
        <thead><tr><th>Producto</th><th class="num">Ahora</th><th class="num">Nuevo</th><th class="num">Diferencia</th></tr></thead>
        <tbody>${list.map((p) => { const n = newPrice(p); const diff = n - p.price; return `<tr>
          <td><b>${esc(p.name)}</b><small class="muted block">${esc(catName(p.cat))}</small></td>
          <td class="num muted">${money(p.price)}</td><td class="num"><b>${money(n)}</b></td>
          <td class="num ${diff >= 0 ? "up" : "down"}">${diff >= 0 ? "+" : "−"}${money(Math.abs(diff))}</td></tr>`; }).join("")}</tbody></table>`
        : `<div class="empty">${pr.scope === "cats" ? "Elegí al menos una categoría." : "No hay productos."}</div>`;
      $("#applyBtn").disabled = !list.length || !pr.pct;
    };
    draw();

    $("#scope").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) { pr.scope = b.dataset.s; draw(); } });
    $("#dir").addEventListener("click", (e) => { const b = e.target.closest("[data-d]"); if (b) { pr.dir = b.dataset.d; draw(); } });
    $(".pct__quick").addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b) { pr.pct = Number(b.dataset.p); $("#pct").value = pr.pct; draw(); } });
    $("#pct").addEventListener("input", (e) => { pr.pct = Number(e.target.value) || 0; draw(); });
    $("#round").addEventListener("change", (e) => { pr.round = Number(e.target.value); draw(); });
    $("#oldToo").addEventListener("change", (e) => { pr.old = e.target.checked; draw(); });
    $("#catChips").addEventListener("change", () => { pr.cats = $$("#catChips input:checked").map((x) => x.value); draw(); });

    $("#applyBtn").addEventListener("click", async () => {
      const list = affected();
      const label = `${pr.dir === "up" ? "Aumento" : "Baja"} de ${pr.pct}% — ${pr.scope === "todas" ? "toda la tienda" : pr.cats.map(catName).join(", ")}`;
      if (!confirm(`${label}\nSe van a actualizar ${list.length} productos. ¿Aplicar?`)) return;
      const before = list.map((p) => ({ id: p.id, price: p.price, oldPrice: p.oldPrice ?? null, kgPrice: p.kgPrice ?? null, kgOld: p.kgOld ?? null, variants: p.variants }));
      const ids = new Set(list.map((p) => p.id));
      const updated = products.map((p) => ids.has(p.id) ? { ...p, price: newPrice(p), oldPrice: newOld(p) } : p);
      await DB.saveProducts(updated);
      await DB.addPriceHistory({ id: "h" + Date.now(), date: new Date().toISOString(), desc: label, before });
      toast(`Listo: ${list.length} precios actualizados`);
      renderPrices();
    });
    view.querySelector("[data-undo]")?.addEventListener("click", async (e) => {
      const h = history.find((x) => x.id === e.currentTarget.dataset.undo);
      if (!h || !confirm(`¿Deshacer "${h.desc}"? Los ${h.before.length} productos vuelven a su precio anterior.`)) return;
      const map = new Map(h.before.map((b) => [b.id, b]));
      const restored = (await DB.getProducts()).map((p) => { const h = map.get(p.id); if (!h) return p; return { ...p, price: h.price, oldPrice: h.oldPrice, ...(p.perKg && h.kgPrice ? { kgPrice: h.kgPrice, kgOld: h.kgOld } : {}), ...(h.variants ? { variants: h.variants } : {}) }; });
      await DB.saveProducts(restored); await DB.removePriceHistory(h.id);
      toast("Cambio deshecho: precios restaurados"); renderPrices();
    });
  }

  /* =======================================================================
     Pedidos
     ======================================================================= */
  PATHS.wa = '<path d="M20.5 11.7a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.4-4.3a8.5 8.5 0 1 1 15.6-4.5z"/>';
  PATHS.print = '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>';
  PATHS.truck = '<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>';
  PATHS.x = '<path d="M6 6l12 12M18 6L6 18"/>';
  PATHS.user = '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>';

  // Logo de WhatsApp (relleno, como el original)
  const waIcon = (w = 20) => `<svg width="${w}" height="${w}" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 6.9L3 29l6.5-2c2 1.1 4.2 1.6 6.5 1.6 7.2 0 13-5.7 13-12.8S23.2 3 16 3zm0 23.3c-2 0-4-.6-5.7-1.6l-.4-.2-3.9 1.2 1.2-3.7-.3-.4c-1.1-1.7-1.7-3.7-1.7-5.8C5.2 9.9 10 5.2 16 5.2s10.8 4.7 10.8 10.6S22 26.3 16 26.3zm5.9-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.8-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.7s1.2 3.1 1.4 3.4c.2.2 2.4 3.6 5.8 5 2.9 1.1 3.4.9 4.1.8.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z"/></svg>`;
  const FLOW = ["sin_confirmar", "nuevo", "preparando", "listo", "entregado"];
  const NEXT_LABEL = { sin_confirmar: "Confirmar pedido", nuevo: "Empezar a preparar", preparando: "Marcar como listo", listo: "Marcar como entregado" };
  const firstHistory = (o) => [{ status: "sin_confirmar", at: o.createdAt }];
  // Desde cuándo está sin confirmar (si se reabrió, cuenta desde ese momento)
  const pendingSince = (o) => { const h = [...(o.history || firstHistory(o))].reverse().find((x) => x.status === "sin_confirmar"); return new Date(h ? h.at : o.createdAt); };

  // Cancela solos los pedidos sin confirmar que pasaron el tiempo configurado
  async function expireUnconfirmed() {
    const [orders, store] = await Promise.all([DB.listOrders(), DB.getStore()]);
    const hours = Number(store.autoCancelHours) || 0; if (!hours) return 0;
    const limit = hours * 3600000; let n = 0;
    for (const o of orders) {
      if (o.status === "sin_confirmar" && Date.now() - pendingSince(o) > limit) {
        await setStatus(o, "cancelado", { auto: true }); n++;
      }
    }
    if (n) toast(`${n} pedido${n === 1 ? "" : "s"} sin confirmar se cancel${n === 1 ? "ó" : "aron"} automáticamente`);
    return n;
  }
  const oState = { status: "activos", q: "", range: "30", delivery: "" };
  const fmtDate = (d, opt = { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) => new Date(d).toLocaleString("es-AR", opt);
  const itemsCount = (o) => o.items.reduce((a, it) => a + it.qty, 0);
  const waPhone = (phone) => { let n = String(phone || "").replace(/\D/g, ""); if (n.startsWith("0")) n = n.slice(1); if (!n.startsWith("54")) n = "549" + n; return n; };
  const waMsg = (o, store) => {
    const first = (o.customer?.name || "").split(" ")[0];
    const shop = store.name || "la tienda";
    const msgs = {
      sin_confirmar: `Hola ${first}! Vimos tu pedido ${o.id} en ${shop}. ¿Nos confirmás que está todo bien para prepararlo?`,
      nuevo: `Hola ${first}! Tu pedido ${o.id} en ${shop} quedó confirmado. En breve lo empezamos a preparar.`,
      preparando: `Hola ${first}! Ya estamos preparando tu pedido ${o.id}.`,
      listo: o.delivery === "retiro" ? `Hola ${first}! Tu pedido ${o.id} está listo para retirar.` : `Hola ${first}! Tu pedido ${o.id} está listo y sale para tu domicilio.`,
      entregado: `Hola ${first}! Gracias por tu compra en ${shop}. ¡Que lo disfrutes!`,
      cancelado: `Hola ${first}, te escribimos por tu pedido ${o.id}.`
    };
    return `https://wa.me/${waPhone(o.customer?.phone)}?text=${encodeURIComponent(msgs[o.status] || msgs.nuevo)}`;
  };
  const deliveryLabel = (o) => o.delivery === "retiro" ? "Retiro en local" : "Envío a domicilio";

  // Stock: el pedido web es "sujeto a disponibilidad" y no aparta nada. Baja cuando se cobra
  // (en la caja o marcándolo pagado acá) y vuelve si se cancela o se desmarca el pago.
  const unitsOf = (it, products) => {
    const p = products.find((x) => x.id === it.id);
    if (!p) return it.qty;
    return Bulk.units(p, { grams: it.grams, v: Math.max(0, p.variants.findIndex((x) => x.label === it.variant)), qty: it.qty });
  };
  async function applyStock(o, to) {
    if (o.ventaLocal) return null;   // se cobró en la caja: el stock lo lleva esa venta
    const wants = !!o.paid && !["cancelado", "sin_confirmar"].includes(to);
    if (wants === !!o.stockApplied) return null;
    const products = await DB.getProducts();
    const sign = wants ? -1 : 1; let units = 0; const empty = [];
    for (const it of o.items) {
      const n = unitsOf(it, products); units += n;
      const p = await DB.adjustStock(it.id, sign * n, wants ? "Pedido cobrado" : "Pedido cancelado", o.id);
      if (wants && p && p.stock <= 0) empty.push(p.name);
    }
    return { units, back: !wants, empty, stockApplied: wants };
  }
  const stockMsg = (r) => !r ? "" : r.back ? ` · stock devuelto` : ` · stock descontado${r.empty.length ? ` · Sin stock: ${r.empty.join(", ")}` : ""}`;

  /* ---------- Pago del pedido ---------- */
  const PAY_METHODS = ["Transferencia", "Efectivo", "Otro"];
  const payChip = (o) => o.paid ? `<span class="pay-chip pay-chip--ok">${icon("check", 14)} Pagado</span>` : `<span class="pay-chip">Pago pendiente</span>`;
  function payCard(o) {
    if (o.paid) return `<section class="card pay-card pay-card--ok" id="payCard">
      <h3 class="card__title">${icon("cash", 18)} Pago</h3>
      <div class="pay-done"><span class="pay-done__ico">${icon("check", 18)}</span><div><b>Pagado con ${esc(o.paid.method)}</b><small>${fmtDate(o.paid.at)}</small></div></div>
      ${o.ventaLocal ? "" : `<button class="btn btn--ghost btn--sm" type="button" id="payUndo">Desmarcar pago</button>`}
    </section>`;
    const pre = o.pay === "Transferencia" ? "Transferencia" : o.pay === "Efectivo" ? "Efectivo" : "";
    return `<section class="card pay-card" id="payCard">
      <h3 class="card__title">${icon("cash", 18)} Pago <span class="pay-chip">Pendiente</span></h3>
      <p class="muted small">¿Cómo pagó? Tenés que marcarlo antes de entregar el pedido.</p>
      <div class="pay-opts">${PAY_METHODS.map((m) => `<label class="pay-opt"><input type="radio" name="payMethod" value="${m}" ${pre === m ? "checked" : ""}><span>${m}</span></label>`).join("")}</div>
      <button class="btn btn--primary btn--block" type="button" id="payBtn">${icon("check", 18)} Pagado · ${money(o.total)}</button>
    </section>`;
  }

  async function setStatus(o, status, extra = {}) {
    const history = [...(o.history || firstHistory(o)), { status, at: new Date().toISOString(), ...extra }];
    const r = await applyStock(o, status);
    const patch = { status, history, ...(r ? { stockApplied: r.stockApplied } : {}) };
    await DB.updateOrder(o.id, patch);
    Object.assign(o, patch);
    refreshBadge();
    return r;
  }

  async function refreshBadge() {
    const orders = soloOnline(await DB.listOrders());
    const n = orders.filter((o) => ["sin_confirmar", "nuevo"].includes(o.status)).length;
    const link = $('.side__link[data-sec="pedidos"]'); if (!link) return;
    let b = $(".side__count", link);
    if (!b) { b = document.createElement("b"); b.className = "side__count"; link.appendChild(b); }
    b.textContent = n; b.hidden = !n;
  }

  async function renderOrders() {
    const orders = soloOnline(await DB.listOrders());
    if (window.__ordersTab) { oState.status = window.__ordersTab; window.__ordersTab = null; }
    const counts = { activos: 0, sin_confirmar: 0, nuevo: 0, preparando: 0, listo: 0, entregado: 0, cancelado: 0, todos: orders.length };
    orders.forEach((o) => { counts[o.status] = (counts[o.status] || 0) + 1; if (["sin_confirmar", "nuevo", "preparando", "listo"].includes(o.status)) counts.activos++; });
    const TABS = [["activos", "Para atender"], ["sin_confirmar", "Sin confirmar"], ["nuevo", "Confirmados"], ["preparando", "Preparando"], ["listo", "Listos"], ["entregado", "Entregados"], ["cancelado", "Cancelados"], ["todos", "Todos"]];
    view.innerHTML = `
      <div class="page-head"><div><h2>Pedidos</h2><p class="muted">${counts.activos} para atender · ${counts.sin_confirmar} sin confirmar</p></div></div>
      <div class="otabs" id="otabs">${TABS.map(([k, l]) => `<button type="button" data-t="${k}" class="${oState.status === k ? "on" : ""}">${l}<span>${counts[k] || 0}</span></button>`).join("")}</div>
      <div class="filters">
        <label class="searchbox">${icon("search", 18)}<input id="oq" type="text" placeholder="Buscar por número o cliente…" value="${esc(oState.q)}" autocomplete="off"></label>
        <select id="orange" class="select">${[["1", "Hoy"], ["7", "Últimos 7 días"], ["30", "Últimos 30 días"], ["", "Todo"]].map(([v, l]) => `<option value="${v}" ${oState.range === v ? "selected" : ""}>${l}</option>`).join("")}</select>
        <select id="odel" class="select">${[["", "Envío y retiro"], ["envio", "Solo envíos"], ["retiro", "Solo retiros"]].map(([v, l]) => `<option value="${v}" ${oState.delivery === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <div class="card card--flush"><div id="olist"></div></div>`;

    const draw = () => {
      const q = oState.q.trim().toLowerCase();
      const now = new Date(); const start = new Date(now); start.setHours(0, 0, 0, 0);
      const minDate = oState.range ? new Date(start.getTime() - (Number(oState.range) - 1) * 86400000) : null;
      const list = orders.filter((o) =>
        (oState.status === "todos" || (oState.status === "activos" ? ["sin_confirmar", "nuevo", "preparando", "listo"].includes(o.status) : o.status === oState.status)) &&
        (!q || o.id.toLowerCase().includes(q) || (o.customer?.name || "").toLowerCase().includes(q)) &&
        (!minDate || new Date(o.createdAt) >= minDate) &&
        (!oState.delivery || o.delivery === oState.delivery));
      const total = list.reduce((a, o) => a + o.total, 0);
      $("#olist").innerHTML = list.length ? `
        <div class="olist-head"><span>Pedido</span><span>Cliente</span><span>Entrega</span><span class="num">Total</span><span>Estado</span><span></span></div>
        ${list.map((o) => `<div class="oitem" data-id="${esc(o.id)}">
          <a class="oitem__id" href="#/pedidos/${esc(o.id)}"><b>${esc(o.id)}</b><small>${fmtDate(o.createdAt)}</small></a>
          <div class="oitem__client"><b>${esc(o.customer?.name)}</b><small>${itemsCount(o)} producto${itemsCount(o) === 1 ? "" : "s"} · ${o.paid ? `<span class="paid-txt">Pagado (${esc(o.paid.method)})</span>` : esc(o.pay || "")}</small></div>
          <span class="oitem__del">${o.delivery === "retiro" ? icon("store", 16) : icon("truck", 16)} ${o.delivery === "retiro" ? "Retiro" : "Envío"}</span>
          <b class="num">${money(o.total)}</b>
          <span>${chip(o.status)}</span>
          <div class="oitem__act">${NEXT_LABEL[o.status] ? `<button class="btn btn--ghost btn--sm" type="button" data-next="${esc(o.id)}">${NEXT_LABEL[o.status]}</button>` : `<a class="btn btn--ghost btn--sm" href="#/pedidos/${esc(o.id)}">Ver</a>`}</div>
        </div>`).join("")}
        <div class="olist-foot">${list.length} pedido${list.length === 1 ? "" : "s"} · ${money(total)}</div>`
        : `<div class="empty">No hay pedidos con esos filtros.</div>`;
    };
    draw();
    $("#otabs").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (!b) return; oState.status = b.dataset.t; $$("#otabs button").forEach((x) => x.classList.toggle("on", x === b)); draw(); });
    $("#oq").addEventListener("input", (e) => { oState.q = e.target.value; draw(); });
    $("#orange").addEventListener("change", (e) => { oState.range = e.target.value; draw(); });
    $("#odel").addEventListener("change", (e) => { oState.delivery = e.target.value; draw(); });
    $("#olist").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-next]");
      if (b) {
        const o = orders.find((x) => x.id === b.dataset.next);
        const next = FLOW[FLOW.indexOf(o.status) + 1];
        if (next === "entregado" && !o.paid) { toast(`Primero marcá el pedido ${o.id} como pagado`); location.hash = `#/pedidos/${o.id}`; return; }
        const r = await setStatus(o, next); toast(`${o.id}: ${STATUS[next].label}${stockMsg(r)}`); renderOrders(); return;
      }
      const row = e.target.closest(".oitem");
      if (row && !e.target.closest("a, button")) location.hash = `#/pedidos/${row.dataset.id}`;
    });
  }

  async function renderOrder(id) {
    const [orders, store, products] = await Promise.all([DB.listOrders(), DB.getStore(), DB.getProducts()]);
    const o = orders.find((x) => x.id === id);
    if (!o) { view.innerHTML = `<div class="soon"><h2>Pedido no encontrado</h2><a class="btn btn--ghost" href="#/pedidos">Volver a pedidos</a></div>`; return; }
    $("#pageTitle").textContent = `Pedido ${o.id}`;
    const packed = new Set(o.packed || []);
    const history = o.history || firstHistory(o);
    const lastCancel = [...history].reverse().find((h) => h.status === "cancelado");
    const hours = Number(store.autoCancelHours) || 0;
    const leftMs = hours ? hours * 3600000 - (Date.now() - pendingSince(o)) : 0;
    const leftTxt = leftMs > 0 ? (leftMs >= 3600000 ? `${Math.floor(leftMs / 3600000)} h ${Math.floor((leftMs % 3600000) / 60000)} min` : `${Math.max(1, Math.floor(leftMs / 60000))} min`) : "";
    const reached = (s) => history.find((h) => h.status === s);
    const idx = FLOW.indexOf(o.status);
    const imgOf = (it) => products.find((p) => p.id === it.id);

    view.innerHTML = `
      <a class="back" href="#/pedidos">${icon("back", 16)} Pedidos</a>
      <div class="ohead">
        <div><h2>Pedido ${esc(o.id)} ${chip(o.status)} ${o.status !== "cancelado" ? payChip(o) : ""}</h2><p class="muted">${fmtDate(o.createdAt, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}${o.demo ? " · pedido de demostración" : ""}</p></div>
        <div class="ohead__actions">
          <a class="btn btn--wa" href="${waMsg(o, store)}" target="_blank" rel="noopener">${waIcon(20)} WhatsApp al cliente</a>
          <button class="btn btn--ghost" type="button" id="printBtn">${icon("print", 18)} Imprimir</button>
        </div>
      </div>

      ${o.status === "sin_confirmar" ? `<div class="await">
        <span class="await__ico">${waIcon(24)}</span>
        <div><b>Esperando el WhatsApp del cliente</b><span>Confirmá el pedido cuando te llegue un mensaje con el código <code>${esc(o.id)}</code>.${hours ? ` Si no se confirma, se cancela solo en <b>${leftTxt}</b>.` : ""}</span></div>
      </div>` : ""}
      <section class="card steps-card">
        <ol class="ostep">${FLOW.map((s, i) => { const h = reached(s); return `<li class="${o.status === "cancelado" ? "" : (i < idx || o.status === "entregado") ? "done" : i === idx ? "now" : ""}">
          <span class="ostep__dot">${(i < idx || o.status === "entregado") && o.status !== "cancelado" ? icon("check", 14) : i + 1}</span><b>${STATUS[s].label}</b><small>${h ? fmtDate(h.at) : ""}</small></li>`; }).join("")}</ol>
        <div class="ostep__actions">
          ${o.ventaLocal ? `<span class="done-msg">${icon("check", 18)} Cobrado en la caja · ${esc(o.ventaLocal)}</span><a class="btn btn--ghost btn--sm" href="#/ventas-local">Ver ventas del local</a>` : o.status === "cancelado" ? `<span class="muted">${lastCancel?.auto ? `Cancelado automáticamente: no se confirmó en ${hours || 24} h` : "Pedido cancelado"}${lastCancel ? " (" + fmtDate(lastCancel.at) + ")" : ""}.</span><button class="btn btn--ghost btn--sm" type="button" data-set="sin_confirmar">Reabrir pedido</button>`
            : `${NEXT_LABEL[o.status] ? `<button class="btn btn--primary" type="button" data-set="${FLOW[idx + 1]}">${icon("check", 18)} ${NEXT_LABEL[o.status]}</button>` : `<span class="done-msg">${icon("check", 18)} Pedido entregado</span>`}
               ${idx > 0 ? `<button class="btn btn--ghost btn--sm" type="button" data-set="${FLOW[idx - 1]}">Volver a "${STATUS[FLOW[idx - 1]].label}"</button>` : ""}
               ${o.status !== "entregado" ? `<button class="btn btn--danger-ghost btn--sm" type="button" data-set="cancelado">${icon("x", 16)} Cancelar pedido</button>` : ""}`}
        </div>
      </section>

      <div class="odetail">
        <section class="card">
          <div class="card__head"><h3>Productos para armar</h3><span class="muted" id="packTxt"></span></div>
          <p class="stocknote ${o.stockApplied ? "is-on" : ""}">${icon("box", 16)} ${o.ventaLocal ? `Se cobró en la caja con el ticket ${esc(o.ventaLocal)}. El stock bajó en esa venta.` : o.stockApplied ? "Ya bajó del stock. Si cancelás el pedido, vuelve solo." : o.status === "cancelado" ? "Este pedido no ocupa stock." : o.paid ? "Pedido anterior al control de stock." : "Sujeto a disponibilidad: el stock baja recién cuando lo cobrás."}</p>
          ${!o.paid && o.status !== "cancelado" ? (() => { const short = o.items.filter((it) => { const p = imgOf(it); return p && p.stock < unitsOf(it, products); }); return short.length ? `<p class="stocknote is-warn">${icon("x", 16)} Stock insuficiente: ${short.map((it) => `${esc(it.name)} (quedan ${stockTxt(imgOf(it))})`).join(", ")}</p>` : ""; })() : ""}
          <ul class="pack" id="pack">${o.items.map((it, i) => { const p = imgOf(it); return `<li class="${packed.has(i) ? "ok" : ""}">
            <label><input type="checkbox" data-i="${i}" ${packed.has(i) ? "checked" : ""}><span class="pack__box">${icon("check", 14)}</span></label>
            <span class="pack__img">${p ? thumb(p) : ""}</span>
            <div class="pack__info"><b>${it.grams ? "" : `${it.qty} × `}${esc(it.name)}</b><small>${esc(it.variant)}${it.grams ? "" : ` · ${money(it.unit)} c/u`}</small></div>
            <b class="num">${money(it.unit * it.qty)}</b></li>`; }).join("")}</ul>
          <div class="totals">
            <div><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
            ${o.discount ? `<div class="green"><span>Descuento transferencia</span><span>−${money(o.discount)}</span></div>` : ""}
            <div><span>Envío</span><span>${o.shipping ? money(o.shipping) : "Gratis"}</span></div>
            <div class="total"><span>Total</span><span>${money(o.total)}</span></div>
          </div>
        </section>

        <div class="odetail__side">
          ${o.status !== "cancelado" ? payCard(o) : ""}
          <section class="card">
            <h3 class="card__title">${icon("user", 18)} Cliente</h3>
            <p class="kv"><span>Nombre</span><b>${esc(o.customer?.name)}</b></p>
            <p class="kv"><span>Teléfono</span><b>${esc(o.customer?.phone)}</b></p>
            ${clientKey(o.customer?.phone) ? `<a class="btn btn--ghost btn--sm" href="#/clientes/${clientKey(o.customer.phone)}">${icon("users", 16)} Ver cliente</a>` : ""}
          </section>
          <section class="card">
            <h3 class="card__title">${o.delivery === "retiro" ? icon("store", 18) : icon("truck", 18)} ${deliveryLabel(o)}</h3>
            ${o.delivery === "envio" ? `<p class="kv"><span>Dirección</span><b>${esc(o.customer?.address || "Sin dirección cargada")}</b></p>${o.customer?.ref ? `<p class="kv"><span>Referencia</span><b>${esc(o.customer.ref)}</b></p>` : ""}`
              : `<p class="muted">El cliente pasa a retirar por el local.</p>`}
            <p class="kv"><span>El cliente eligió pagar con</span><b>${esc(o.pay || "—")}</b></p>
            ${o.notes ? `<p class="kv"><span>Notas del cliente</span><b>${esc(o.notes)}</b></p>` : ""}
          </section>
          <section class="card">
            <h3 class="card__title">Nota interna</h3>
            <textarea class="note" id="note" rows="3" placeholder="Solo la ve tu equipo. Ej: falta stock de chía, avisar.">${esc(o.internalNote || "")}</textarea>
          </section>
        </div>
      </div>

      ${printSlip(o, store)}`;

    const updPack = () => {
      const n = $$("#pack input:checked").length;
      $("#packTxt").textContent = `${n} de ${o.items.length} listos`;
    };
    updPack();
    $("#pack").addEventListener("change", async (e) => {
      const cb = e.target.closest("input[data-i]"); if (!cb) return;
      cb.closest("li").classList.toggle("ok", cb.checked);
      const list = $$("#pack input:checked").map((x) => Number(x.dataset.i));
      await DB.updateOrder(o.id, { packed: list }); updPack();
      if (list.length === o.items.length && o.status === "preparando") toast("Todo armado: podés marcarlo como listo");
    });
    $$("[data-set]").forEach((b) => b.addEventListener("click", async () => {
      const s = b.dataset.set;
      if (s === "entregado" && !o.paid) return askPay();
      if (s === "cancelado" && !confirm(`¿Cancelar el pedido ${o.id}?`)) return;
      const r = await setStatus(o, s); toast(`${o.id}: ${STATUS[s].label}${stockMsg(r)}`); renderOrder(o.id);
    }));
    let t; $("#note").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(async () => { await DB.updateOrder(o.id, { internalNote: e.target.value }); toast("Nota guardada"); }, 600); });
    // Pago
    function askPay() {
      toast("Primero marcá el pedido como pagado");
      const c = $("#payCard"); if (!c) return;
      c.scrollIntoView({ behavior: "smooth", block: "center" });
      c.classList.remove("is-flash"); void c.offsetWidth; c.classList.add("is-flash");
    }
    $("#payBtn")?.addEventListener("click", async () => {
      const method = $("input[name=payMethod]:checked")?.value;
      if (!method) return toast("Elegí cómo pagó");
      o.paid = { method, at: new Date().toISOString() };
      const r = await applyStock(o, o.status);
      await DB.updateOrder(o.id, { paid: o.paid, ...(r ? { stockApplied: r.stockApplied } : {}) });
      toast(`${o.id}: pagado con ${method}${stockMsg(r)}`); renderOrder(o.id);
    });
    $("#payUndo")?.addEventListener("click", async () => {
      if (o.status === "entregado") return toast('Para desmarcar el pago, primero volvé el pedido a "Listo"');
      o.paid = null; const r = await applyStock(o, o.status);
      await DB.updateOrder(o.id, { paid: null, ...(r ? { stockApplied: r.stockApplied } : {}) }); toast(`Pago desmarcado${stockMsg(r)}`); renderOrder(o.id);
    });
    $("#printBtn").addEventListener("click", () => window.print());
  }

  // Remito para imprimir (solo visible al imprimir)
  function printSlip(o, store) {
    return `<div class="slip" aria-hidden="true">
      <div class="slip__head"><div><b>${esc(store.name || "Tienda")}</b><span>${esc(store.address || "")}</span></div><div class="slip__id">Pedido ${esc(o.id)}<span>${fmtDate(o.createdAt)}</span></div></div>
      <div class="slip__cols">
        <div><small>Cliente</small><b>${esc(o.customer?.name)}</b><span>${esc(o.customer?.phone)}</span></div>
        <div><small>${deliveryLabel(o)}</small><b>${o.delivery === "envio" ? esc(o.customer?.address || "—") : "Retira en el local"}</b><span>${esc(o.customer?.ref || "")}</span></div>
        <div><small>Pago</small><b>${esc(o.pay || "—")}</b></div>
      </div>
      <table><thead><tr><th></th><th>Cant.</th><th>Producto</th><th>Presentación</th><th class="num">Subtotal</th></tr></thead>
      <tbody>${o.items.map((it) => `<tr><td><span class="slip__box"></span></td><td>${it.grams ? Bulk.label(it.grams) : it.qty}</td><td>${esc(it.name)}</td><td>${esc(it.variant)}</td><td class="num">${money(it.unit * it.qty)}</td></tr>`).join("")}</tbody></table>
      <div class="slip__tot"><span>Subtotal ${money(o.subtotal)}</span>${o.discount ? `<span>Descuento −${money(o.discount)}</span>` : ""}<span>Envío ${o.shipping ? money(o.shipping) : "gratis"}</span><b>Total ${money(o.total)}</b></div>
      <p class="slip__legal">Documento no válido como factura</p>
      ${o.notes ? `<p><small>Notas:</small> ${esc(o.notes)}</p>` : ""}
    </div>`;
  }

  // Pedidos nuevos desde la tienda (otra pestaña): se actualiza solo
  let lastNew = null;
  window.addEventListener("storage", async (e) => {
    if (!/_demo_db$/.test(e.key || "") || $("#shell").hidden) return;
    const orders = await DB.listOrders();
    const newest = orders[0]?.id;
    if (lastNew && newest && newest !== lastNew && orders[0].status === "sin_confirmar" && !orders[0].demo) toast(`Entró un pedido web de ${orders[0].customer?.name || "un cliente"}`);
    lastNew = newest;
    refreshBadge(); window.__cajaPedidos?.(orders);
    const sec = location.hash.replace(/^#\/?/, "").split("/");
    if (sec[0] === "pedidos" && !sec[1]) renderOrders();
    if (!sec[0] || sec[0] === "inicio") renderDashboard();
  });
  DB.listOrders().then((o) => { lastNew = o[0]?.id; });

  /* =======================================================================
     LOCAL: Caja (pantalla completa), Ventas del local y Cierre de caja
     Módulo VentasMostrador. Cada cobro pasa por DB.registerSale: en Supabase
     es registrar_venta con canal "mostrador", pagada y sin reserva.
     Pensada para computadora: se maneja con teclado o con mouse.
     ======================================================================= */
  PATHS.plus = '<path d="M12 5v14M5 12h14"/>';
  PATHS.minus = '<path d="M5 12h14"/>';
  PATHS.pencil = '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13 7l4 4"/>';
  PATHS.bank = '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M10 10v8M14 10v8M19 10v8"/><path d="M3 20h18"/>';
  PATHS.phone = '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>';
  PATHS.qr = '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2v2h-2zM18 14h2M14 18v2M18 18h2v2h-2z"/>';
  PATHS.card = '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>';
  PATHS.scale = '<path d="M5 9h14l1.5 11h-17z"/><path d="M8 9a4 4 0 0 1 8 0"/><path d="M12 13l2 3"/>';

  const MEDIOS = [["Efectivo", "cash"], ["Transferencia", "bank"], ["Cuenta DNI", "phone"], ["QR", "qr"], ["Débito", "card"], ["Crédito", "card"]];
  const AVISO_MEDIO = {
    Transferencia: "Fijate que la plata haya entrado antes de entregar.", "Cuenta DNI": "Fijate que el pago figure aprobado antes de entregar.",
    QR: "Fijate que el pago figure aprobado antes de entregar.", "Débito": "Cobralo en el posnet y después registralo acá.", "Crédito": "Cobralo en el posnet y después registralo acá."
  };
  const ventaVacia = () => ({ lines: [], pay: "Efectivo", desc: 0, verDesc: false, paga: "", pedido: null, key: null });
  const caja = { ...ventaVacia(), q: "", cat: "" };
  const sinTilde = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const lineUnit = (p, l) => (l.grams ? Bulk.price(p, l.grams) : Bulk.unit(p, l.v));
  const horaCorta = (iso) => new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) : "—");
  const haceCuanto = (iso) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000)); return m < 1 ? "recién" : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.floor(m / 60)} h` : fechaHora(iso); };
  const cajaApagada = () => `<div class="soon"><span class="soon__ico">${icon("cash", 30)}</span><h2>Caja apagada</h2>
    <p>El módulo de ventas de mostrador no está activo para este comercio. La tienda y los pedidos online siguen funcionando igual.</p>
    <a class="btn btn--ghost" href="#/${ME.rol === "cajero" ? "pedidos" : "inicio"}">Volver</a></div>`;
  // Pedidos de la tienda que todavía no se cobraron
  const porCobrar = (orders) => soloOnline(orders).filter((o) => !o.paid && ["sin_confirmar", "nuevo", "preparando", "listo"].includes(o.status));

  /* Diálogos propios (nativos <dialog>: Esc cierra y el foco vuelve solo) */
  function dialogo(cls, html) {
    const d = document.createElement("dialog");
    d.className = `dlg ${cls}`; d.innerHTML = `<div class="dlg__in">${html}</div>`;
    document.body.appendChild(d);
    d.addEventListener("close", () => d.remove());
    d.addEventListener("mousedown", (e) => { if (e.target === d) d.close(); });
    $$("[data-cerrar]", d).forEach((b) => b.addEventListener("click", () => d.close()));
    d.showModal();
    return d;
  }
  // Al cerrar un diálogo se vuelve al buscador, listo para escribir
  const alBuscador = () => { const q = $("#posQ"); if (!q) return; q.blur(); void q.offsetWidth; q.focus(); };
  // Pregunta corta. Devuelve null si se cancela; true (o el texto escrito) si se acepta.
  const preguntar = ({ titulo, texto, campo, si, peligro }) => new Promise((res) => {
    let r = null;
    const d = dialogo("dlg--ask", `<form method="dialog"><h3>${esc(titulo)}</h3><p>${texto}</p>
      ${campo ? `<label class="f">${esc(campo)}<input name="t" type="text" maxlength="200" autocomplete="off"></label>` : ""}
      <div class="dlg__act"><button type="button" class="btn btn--ghost" data-cerrar>Volver</button><button class="btn ${peligro ? "btn--danger" : "btn--primary"}">${esc(si)}</button></div></form>`);
    $("form", d).addEventListener("submit", () => { r = campo ? $("[name=t]", d).value.trim() : true; });
    d.addEventListener("close", () => res(r));
    ($("[name=t]", d) || $(".dlg__act .btn:last-child", d)).focus();
  });

  async function renderCaja() {
    const [mods, products, store, cats, abierta, orders] = await Promise.all([DB.getModules(), DB.getProducts(), DB.getStore(), DB.getCategories(), DB.getCashSummary(), DB.listOrders()]);
    if (!mods.ventas_mostrador) { document.body.classList.remove("modo-caja"); view.innerHTML = cajaApagada(); return; }
    const byId = new Map(products.map((p) => [p.id, p]));
    caja.lines = caja.lines.filter((l) => byId.get(l.id) && !byId.get(l.id).paused);
    const activos = products.filter((p) => !p.paused).sort((a, b) => a.name.localeCompare(b.name, "es"));
    const catsUsadas = cats.filter((c) => activos.some((p) => p.cat === c.id));
    const salir = ME.rol === "cajero" ? "pedidos" : "inicio";
    // Cobrar pedidos de la web desde la caja: por ahora solo con los datos de la demo
    const conPedidos = DB.mode === "demo";
    let pedidos = porCobrar(orders);

    view.innerHTML = `
      <div class="pos">
        <header class="pos__bar">
          <div class="pos__brand"><img src="${esc(store.logo || "img/libre/libre-palabra-hueso.png")}" alt="${esc(store.shortName || store.name || "Local")}"><span>Caja</span></div>
          <p class="pos__who">Atiende <b>${esc(ME.name || ME.email || "")}</b><span id="cxClock"></span></p>
          <nav class="pos__nav" aria-label="Caja">
            ${conPedidos ? `<button type="button" id="posPedidos">${icon("bag", 18)}Pedidos web<b class="pos__n ${pedidos.length ? "is-on" : ""}" id="posPedN">${pedidos.length}</b></button>` : ""}
            <a href="#/ventas-local">${icon("receipt", 18)}Ventas de hoy<b class="pos__n">${abierta.cantidad}</b></a>
            <a href="#/cierre">${icon("clock", 18)}Cerrar caja</a>
            <a class="pos__exit" href="#/${salir}">Ir al panel</a>
          </nav>
        </header>
        <div class="pos__main">
          <section class="pos__pick" aria-label="Productos">
            <div class="pos__find">
              <label class="pos__search">${icon("search", 22)}<input id="posQ" type="text" placeholder="Buscá un producto y apretá Enter" value="${esc(caja.q)}" autocomplete="off" spellcheck="false" aria-label="Buscar producto"></label>
              <div class="pos__cats">${[{ id: "", name: "Todos" }, ...catsUsadas].map((c) => `<button type="button" class="pos__cat" data-cat="${esc(c.id)}" aria-pressed="${caja.cat === c.id}">${esc(c.name)}</button>`).join("")}</div>
            </div>
            <div class="pos__grid" id="posRes"></div>
          </section>
          <aside class="pos__sale" id="cxTicket" aria-label="Venta actual">
            <div class="pos__head"><h2>Venta actual</h2><button class="pos__link" type="button" id="posVaciar">Vaciar</button></div>
            <div id="posWeb"></div>
            <div class="pos__lines" id="posLines"></div>
            <div class="pos__foot">
              <div id="posDescBox"></div>
              <div class="pos__total"><span>Total</span><output id="posTotal"></output></div>
              <div class="pos__pay" role="radiogroup" aria-label="Medio de pago">${MEDIOS.map(([m, ic]) => `<button type="button" class="pos__medio" data-pay="${m}" role="radio" aria-checked="${caja.pay === m}">${icon(ic, 18)}${m}</button>`).join("")}</div>
              <div class="pos__cash" id="posCash"></div>
              <button class="pos__cobrar" type="button" id="posCobrar">Cobrar <span id="posCobrarTot"></span><kbd>F2</kbd></button>
            </div>
          </aside>
        </div>
      </div>`;

    clearInterval(window.__cxClock);
    const tick = () => { const el = $("#cxClock"); if (!el) return clearInterval(window.__cxClock); el.textContent = new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false }); };
    tick(); window.__cxClock = setInterval(tick, 15000);

    /* ----- Cuentas ----- */
    const unidades = (l) => Bulk.units(byId.get(l.id), l);
    const enVenta = (id, menos) => caja.lines.reduce((a, l) => a + (l.id === id && l !== menos ? unidades(l) : 0), 0);
    const libre = (p, menos) => Math.round((p.stock - enVenta(p.id, menos)) * 1000) / 1000;   // lo que queda después de esta venta
    const cuentas = () => {
      const sub = caja.lines.reduce((a, l) => a + lineUnit(byId.get(l.id), l) * l.qty, 0);
      const desc = Math.min(sub, Math.max(0, Math.round(Number(caja.desc) || 0)));
      return { sub, desc, total: sub - desc };
    };

    /* ----- Venta actual ----- */
    const drawTicket = () => {
      $("#posLines").innerHTML = caja.lines.length ? `<ul>${caja.lines.map((l, i) => {
        const p = byId.get(l.id); const u = lineUnit(p, l);
        return `<li><div class="pos__ln"><b>${esc(p.name)}</b><small>${l.grams ? `${money(Bulk.kgPrice(p))} el kilo` : `${esc(p.variants[l.v]?.label || "")} · ${money(u)}`}</small></div>
          ${l.grams ? `<button type="button" class="pos__peso" data-edit="${i}" title="Corregir el peso" aria-label="Corregir el peso de ${esc(p.name)}, ahora ${Bulk.label(l.grams)}">${Bulk.label(l.grams)}${icon("pencil", 14)}</button>`
            : `<div class="pos__qty"><button type="button" data-q="${i}" data-d="-1" aria-label="Uno menos">${icon("minus", 14)}</button><span>${l.qty}</span><button type="button" data-q="${i}" data-d="1" aria-label="Uno más">${icon("plus", 14)}</button></div>`}
          <b class="pos__amt">${money(u * l.qty)}</b>
          <button type="button" class="pos__rm" data-rm="${i}" aria-label="Quitar ${esc(p.name)}">${icon("x", 16)}</button></li>`;
      }).join("")}</ul>` : `<div class="pos__empty"><img src="img/libre/cordillera.svg" alt=""><b>Todavía no hay productos</b><p>Escribí el nombre y apretá Enter, o hacé clic en un producto.</p></div>`;
      $("#posVaciar").hidden = !caja.lines.length;
      $("#posWeb").innerHTML = caja.pedido ? `<p class="pos__web">${icon("bag", 18)}<span>Pedido web de <b>${esc(caja.pedido.customer?.name || "")}</b><small>${esc(caja.pedido.id)}${caja.pedido.notes ? ` · “${esc(caja.pedido.notes)}”` : ""}</small></span></p>` : "";
      drawDesc(); drawPlata();
      $$("[data-q]").forEach((b) => b.addEventListener("click", () => {
        const l = caja.lines[Number(b.dataset.q)]; const d = Number(b.dataset.d);
        if (d > 0 && !alcanza(byId.get(l.id), { ...l, qty: l.qty + 1 }, l)) return;
        if (l.qty + d < 1) caja.lines.splice(Number(b.dataset.q), 1); else l.qty += d;
        cambio();
      }));
      $$("[data-rm]").forEach((b) => b.addEventListener("click", () => { caja.lines.splice(Number(b.dataset.rm), 1); if (!caja.lines.length) caja.pedido = null; cambio(); }));
      $$("[data-edit]").forEach((b) => b.addEventListener("click", () => { const l = caja.lines[Number(b.dataset.edit)]; elegir(byId.get(l.id), l); }));
    };
    const drawDesc = () => {
      const c = cuentas(); const abierto = caja.verDesc || caja.desc;
      $("#posDescBox").innerHTML = !caja.lines.length ? "" : abierto
        ? `<div class="pos__row"><span>Subtotal</span><span>${money(c.sub)}</span></div><label class="pos__row">Descuento<span class="money"><i>$</i><input id="posDesc" type="number" min="0" step="10" value="${caja.desc || ""}" placeholder="0"></span></label>`
        : `<button type="button" class="pos__link" id="posVerDesc">Agregar descuento</button>`;
      $("#posVerDesc")?.addEventListener("click", () => { caja.verDesc = true; drawDesc(); $("#posDesc").focus(); });
      $("#posDesc")?.addEventListener("input", (e) => { caja.desc = Math.max(0, Number(e.target.value) || 0); caja.key = null; drawPlata(); });
    };
    // Total, efectivo recibido y vuelto
    const drawPlata = () => {
      const { total } = cuentas(); const hay = !!caja.lines.length;
      $("#posTotal").textContent = money(total);
      $("#posCobrarTot").textContent = hay ? money(total) : "";
      $("#posCobrar").disabled = !hay;
      const box = $("#posCash");
      if (caja.pay !== "Efectivo") { box.innerHTML = `<p class="pos__tip">${AVISO_MEDIO[caja.pay] || ""}</p>`; return; }
      if (!$("#posPaga")) {
        box.innerHTML = `<label class="pos__row">Paga con<span class="money"><i>$</i><input id="posPaga" type="number" min="0" step="100" inputmode="numeric" placeholder="Justo" value="${caja.paga}"></span></label>
          <div class="pos__bills" id="posBills"></div><p class="pos__vuelto" id="posVuelto"></p>`;
        $("#posPaga").addEventListener("input", (e) => { caja.paga = e.target.value; drawVuelto(); });
        $("#posPaga").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); cobrar(); } });
      }
      // Billetes con los que suelen pagar ese total
      const sug = [...new Set([1000, 2000, 5000, 10000, 20000].map((b) => Math.ceil(total / b) * b))].filter((x) => x > total).slice(0, 3);
      $("#posBills").innerHTML = hay ? sug.map((x) => `<button type="button" data-bill="${x}">${money(x)}</button>`).join("") : "";
      $$("[data-bill]").forEach((b) => b.addEventListener("click", () => { caja.paga = b.dataset.bill; $("#posPaga").value = caja.paga; drawVuelto(); }));
      drawVuelto();
    };
    const drawVuelto = () => {
      const { total } = cuentas(); const paga = Math.round(Number(caja.paga) || 0); const v = $("#posVuelto"); if (!v) return;
      const d = paga - total;
      v.className = `pos__vuelto ${!caja.lines.length || !caja.paga ? "" : d < 0 ? "is-falta" : "is-ok"}`;
      v.innerHTML = !caja.lines.length || !caja.paga ? `<span>Vuelto</span><b>—</b>` : d < 0 ? `<span>Faltan</span><b>${money(-d)}</b>` : `<span>Vuelto</span><b>${money(d)}</b>`;
    };
    const cambio = () => { caja.key = null; drawTicket(); drawRes(); };

    /* ----- Agregar productos ----- */
    const alcanza = (p, l, menos) => {
      const queda = libre(p, menos);
      if (Bulk.units(p, l) <= queda + 0.0005) return true;
      toast(queda > 0 ? `Quedan ${stockTxt(p, queda)} de ${p.name}` : `No queda más ${p.name}`); return false;
    };
    const agregar = (l, editada) => {
      const p = byId.get(l.id); if (!alcanza(p, l, editada)) return false;
      if (editada) Object.assign(editada, l);
      else {
        const same = !l.grams && caja.lines.find((x) => x.id === l.id && !x.grams && x.v === l.v);
        if (same) same.qty += l.qty; else caja.lines.push(l);
      }
      if (caja.q) { caja.q = ""; $("#posQ").value = ""; }
      cambio();
      const ul = $("#posLines"); if (!editada) ul.scrollTop = ul.scrollHeight;
      return true;
    };
    // Clic o Enter en un producto: si hay algo para elegir (peso o presentación) se pregunta; si no, entra directo
    const tocar = (p) => {
      if (libre(p) <= 0) return toast(`No queda más ${p.name}`);
      if (!Bulk.enabled(p) && p.variants.length === 1) return agregar({ id: p.id, v: 0, qty: 1 });
      elegir(p);
    };
    function elegir(p, editada) {
      const suelto = Bulk.enabled(p); const kg = suelto ? Bulk.kgPrice(p) : 0;
      const d = dialogo("dlg--pick", `
        <header class="dlg__top">${p.image ? `<img src="${esc(p.image)}" alt="">` : ""}<div><h3>${esc(p.name)}</h3><p>${suelto ? `<b>${money(kg)}</b> el kilo · ` : ""}quedan ${stockTxt(p, libre(p, editada))}</p></div>
          <button type="button" class="dlg__x" data-cerrar aria-label="Cerrar">${icon("x", 18)}</button></header>
        ${suelto ? `<form id="pesoForm" novalidate>
          <div class="peso">
            <label class="peso__f">Peso<span><input id="pesoG" type="number" min="1" step="1" inputmode="numeric" placeholder="0" value="${editada ? editada.grams : ""}"><i>gramos</i></span></label>
            <span class="peso__o">o</span>
            <label class="peso__f">Importe<span><i>$</i><input id="pesoP" type="number" min="1" step="100" inputmode="numeric" placeholder="0"></span></label>
          </div>
          <div class="peso__q" aria-label="Pesos rápidos">${[100, 250, 500, 1000].map((g) => `<button type="button" data-g="${g}"><b>${Bulk.label(g)}</b>${money(Bulk.price(p, g))}</button>`).join("")}</div>
          <p class="peso__r" id="pesoR" aria-live="polite"></p>
          <button class="pos__cobrar" id="pesoOk">${editada ? "Guardar peso" : "Agregar a la venta"}<kbd>Enter</kbd></button></form>`
          : `<div class="pres">${p.variants.map((v, i) => `<button type="button" data-v="${i}"><b>${esc(v.label)}</b><span>${money(Bulk.unit(p, i))}</span></button>`).join("")}</div>`}`);
      d.addEventListener("close", alBuscador);
      if (!suelto) { $$("[data-v]", d).forEach((b) => b.addEventListener("click", () => { if (agregar({ id: p.id, v: Number(b.dataset.v), qty: 1 })) d.close(); })); $("[data-v]", d).focus(); return; }
      const g = $("#pesoG", d); const imp = $("#pesoP", d); let gramos = editada ? editada.grams : 0;
      const pinta = () => {
        const queda = libre(p, editada); const pasa = gramos && Bulk.units(p, { grams: gramos }) > queda + 0.0005;
        $("#pesoR", d).className = `peso__r ${pasa ? "is-falta" : ""}`;
        $("#pesoR", d).innerHTML = !gramos ? "Escribí los gramos de la balanza o cuánta plata quiere llevar." : pasa ? `No alcanza: quedan ${stockTxt(p, queda)}` : `<b>${Bulk.label(gramos)}</b> son <b>${money(Bulk.price(p, gramos))}</b>`;
        $("#pesoOk", d).disabled = !gramos || pasa;
      };
      g.addEventListener("input", () => { gramos = Math.max(0, Math.round(Number(g.value) || 0)); imp.value = ""; pinta(); });
      imp.addEventListener("input", () => { gramos = Math.max(0, Math.round((Number(imp.value) || 0) * 1000 / kg)); g.value = ""; pinta(); });
      $$("[data-g]", d).forEach((b) => b.addEventListener("click", () => { gramos = Number(b.dataset.g); g.value = gramos; imp.value = ""; pinta(); $("#pesoOk", d).focus(); }));
      $("#pesoForm", d).addEventListener("submit", (e) => { e.preventDefault(); if (gramos && agregar({ id: p.id, grams: gramos, qty: 1 }, editada)) d.close(); });
      pinta(); g.focus(); g.select();
    }
    const drawRes = () => {
      const q = sinTilde(caja.q.trim()); const palabras = q.split(/\s+/).filter(Boolean);
      const list = activos.filter((p) => (q || !caja.cat || p.cat === caja.cat) && palabras.every((w) => sinTilde(p.name).includes(w)))
        .sort((a, b) => (q ? Number(sinTilde(b.name).startsWith(q)) - Number(sinTilde(a.name).startsWith(q)) : 0) || Number(a.stock <= 0) - Number(b.stock <= 0));
      $("#posRes").innerHTML = list.length ? list.map((p, i) => {
        const queda = libre(p); const enCaja = enVenta(p.id) > 0; const precio = Bulk.enabled(p) ? `${money(Bulk.kgPrice(p))}<small>/kg</small>` : p.variants.length > 1 ? `<small>desde</small> ${money(Math.min(...p.variants.map((v, k) => Bulk.unit(p, k))))}` : money(Bulk.unit(p, 0));
        return `<button type="button" class="pos__tile ${queda <= 0 ? "is-out" : ""} ${q && !i ? "is-first" : ""}" data-add="${p.id}">
          ${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : `<span class="pos__noimg">${icon("box", 22)}</span>`}
          <span class="pos__name">${esc(p.name)}</span><span class="pos__price">${precio}</span>
          <span class="pos__stock ${queda <= 0 ? "is-out" : pocoStock({ ...p, stock: queda }) ? "is-low" : ""} ${enCaja ? "is-live" : ""}">${queda <= 0 ? "Sin stock" : `Quedan ${stockTxt(p, queda)}`}</span></button>`;
      }).join("") : `<div class="pos__none"><b>No encontré “${esc(caja.q.trim())}”</b><p>Probá con menos letras o con otra palabra.</p></div>`;
      $$("[data-add]", $("#posRes")).forEach((b) => b.addEventListener("click", () => tocar(byId.get(Number(b.dataset.add)))));
      $$("[data-cat]").forEach((x) => x.setAttribute("aria-pressed", !q && caja.cat === x.dataset.cat));
    };
    const buscador = $("#posQ");
    buscador.addEventListener("input", (e) => { caja.q = e.target.value; drawRes(); $("#posRes").scrollTop = 0; });
    buscador.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && caja.q.trim()) { e.preventDefault(); $("#posRes .pos__tile")?.click(); }
      if (e.key === "ArrowDown") { e.preventDefault(); $("#posRes .pos__tile")?.focus(); }
      if (e.key === "Escape" && caja.q) { caja.q = ""; e.target.value = ""; drawRes(); }
    });
    // Flechas para moverse entre los productos
    $("#posRes").addEventListener("keydown", (e) => {
      const paso = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 0, ArrowUp: 0 }; if (!(e.key in paso)) return;
      const t = $$(".pos__tile", $("#posRes")); const i = t.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault();
      const cols = t.filter((x) => x.offsetTop === t[0].offsetTop).length || 1;
      const j = e.key === "ArrowDown" ? i + cols : e.key === "ArrowUp" ? i - cols : i + paso[e.key];
      if (j < 0) return buscador.focus(); t[Math.min(j, t.length - 1)].focus();
    });
    $$("[data-cat]").forEach((b) => b.addEventListener("click", () => { caja.cat = b.dataset.cat; caja.q = ""; buscador.value = ""; drawRes(); $("#posRes").scrollTop = 0; buscador.focus(); }));
    $$("[data-pay]").forEach((b) => b.addEventListener("click", () => {
      caja.pay = b.dataset.pay; $$("[data-pay]").forEach((x) => x.setAttribute("aria-checked", x === b));
      $("#posCash").innerHTML = ""; drawPlata(); if (caja.pay === "Efectivo") $("#posPaga").focus();
    }));
    const limpiar = () => { Object.assign(caja, ventaVacia()); };
    $("#posVaciar").addEventListener("click", async () => {
      if (caja.lines.length > 1 && !(await preguntar({ titulo: "¿Vaciar la venta?", texto: `Se quitan los ${caja.lines.length} productos cargados. No se cobra nada.`, si: "Vaciar" }))) return;
      limpiar(); renderCaja();
    });

    /* ----- Pedidos de la web ----- */
    const verPedidos = () => {
      const d = dialogo("dlg--side", `<header class="dlg__top"><div><h3>Pedidos web por cobrar</h3><p>Entran sujetos a disponibilidad. El stock baja recién cuando los cobrás.</p></div><button type="button" class="dlg__x" data-cerrar aria-label="Cerrar">${icon("x", 18)}</button></header>
        <ul class="web">${pedidos.length ? pedidos.map((o) => {
          const falta = o.items.map((it) => ({ it, p: byId.get(it.id) })).filter(({ it, p }) => !p || unitsOf(it, products) > libre(p) + 0.0005);
          const nombre = (o.customer?.name || "").split(" ")[0];
          const msg = falta.length ? `Hola ${nombre}! Te escribimos de ${store.name} por tu pedido ${o.id}. Nos quedamos cortos con ${falta.map(({ it }) => it.name).join(" y ")}, disculpanos. ¿Querés que lo cambiemos por otra cosa o te preparamos el resto?`
            : `Hola ${nombre}! Tu pedido ${o.id} de ${store.name} está listo${o.delivery === "retiro" ? " para retirar" : ""}. ¡Te esperamos!`;
          return `<li><div class="web__h"><b>${esc(o.customer?.name || "Cliente")}</b><span>${haceCuanto(o.createdAt)}</span></div>
            <p class="web__m">${o.delivery === "retiro" ? "Retira en el local" : "Para enviar"} · paga con ${esc((o.pay || "").toLowerCase())} · ${esc(o.id)}</p>
            <ul class="web__i">${o.items.map((it) => { const f = falta.find((x) => x.it === it); return `<li class="${f ? "is-falta" : ""}"><span>${it.grams ? Bulk.label(it.grams) : `${it.qty} × ${esc(it.variant)}`} ${esc(it.name)}${f ? `<small>${f.p && libre(f.p) > 0 ? `Quedan ${stockTxt(f.p, libre(f.p))}` : "No queda más"}</small>` : ""}</span><span>${money(it.unit * it.qty)}</span></li>`; }).join("")}</ul>
            ${o.notes ? `<p class="web__n">“${esc(o.notes)}”</p>` : ""}
            <div class="web__f"><b>${money(o.total)}</b><a class="btn btn--ghost btn--sm" href="https://wa.me/${waPhone(o.customer?.phone)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${waIcon(16)} ${falta.length ? "Avisar que no hay" : "Avisar"}</a>
              ${o.delivery === "retiro" ? `<button type="button" class="btn btn--primary btn--sm" data-cargar="${esc(o.id)}">Cobrar en caja</button>` : `<a class="btn btn--ghost btn--sm" href="#/pedidos/${esc(o.id)}" data-cerrar>Ver pedido</a>`}</div></li>`;
        }).join("") : `<li class="web__none"><b>No hay pedidos por cobrar</b><p>Cuando alguien arme un pedido en la tienda, aparece acá.</p></li>`}</ul>`);
      $$("[data-cargar]", d).forEach((b) => b.addEventListener("click", async () => {
        const o = pedidos.find((x) => x.id === b.dataset.cargar);
        if (caja.lines.length && !(await preguntar({ titulo: "Hay una venta sin cobrar", texto: "Si cargás el pedido, se quitan los productos que ya estaban.", si: "Cargar el pedido" }))) return;
        limpiar(); const afuera = [];
        o.items.forEach((it) => {
          const p = byId.get(it.id); if (!p || p.paused) return afuera.push(it.name);
          const l = it.grams ? { id: p.id, grams: it.grams, qty: 1 } : { id: p.id, v: Math.max(0, p.variants.findIndex((v) => v.label === it.variant)), qty: it.qty };
          if (Bulk.units(p, l) > libre(p) + 0.0005) afuera.push(it.name); else caja.lines.push(l);
        });
        caja.pedido = o; caja.desc = o.discount || 0; caja.pay = { "Mercado Pago": "QR" }[o.pay] || (MEDIOS.some(([m]) => m === o.pay) ? o.pay : "Efectivo");
        d.close(); $("#posCash").innerHTML = ""; $$("[data-pay]").forEach((x) => x.setAttribute("aria-checked", x.dataset.pay === caja.pay));
        cambio(); toast(afuera.length ? `Quedó afuera por falta de stock: ${afuera.join(", ")}` : `Pedido de ${o.customer?.name || "la web"} listo para cobrar`);
      }));
    };
    $("#posPedidos")?.addEventListener("click", verPedidos);
    // Entró un pedido desde la tienda (otra pestaña): se actualiza sin tocar la venta en curso
    window.__cajaPedidos = (list) => { if (!$("#posPedN")) return; pedidos = porCobrar(list); $("#posPedN").textContent = pedidos.length; $("#posPedN").classList.toggle("is-on", !!pedidos.length); };

    /* ----- Cobrar ----- */
    const cobrar = async () => {
      const btn = $("#posCobrar"); if (!caja.lines.length || btn.disabled) return;
      const { desc, total } = cuentas(); const paga = caja.pay === "Efectivo" ? Math.round(Number(caja.paga) || 0) : 0;
      if (paga && paga < total) { toast(`Con ${money(paga)} faltan ${money(total - paga)}`); $("#posPaga").focus(); $("#posPaga").select(); return; }
      btn.disabled = true;
      caja.key = caja.key || Date.now().toString(36) + Math.random().toString(36).slice(2, 8);   // misma clave si se reintenta: no duplica la venta
      const antes = new Map(caja.lines.map((l) => [l.id, byId.get(l.id).stock]));
      try {
        const venta = await DB.registerSale({ items: caja.lines.map((l) => ({ ...l })), pay: caja.pay, discount: desc, key: caja.key, paga, pedidoId: caja.pedido?.id });
        if (paga) { venta.paga = paga; venta.vuelto = paga - total; }
        limpiar(); caja.q = "";
        await renderCaja();
        const ahora = await DB.getProducts();
        const stock = [...antes].map(([id, a]) => { const p = ahora.find((x) => x.id === id); return { p, a, b: p.stock }; });
        showTicket(venta, store, mods, { stock });
      } catch (ex) { btn.disabled = false; toast(ex.message || "No se pudo cobrar. Probá de nuevo."); }
    };
    $("#posCobrar").addEventListener("click", cobrar);
    document.onkeydown = (e) => {
      if (!document.body.classList.contains("modo-caja") || $("dialog[open]")) return;
      if (e.key === "F2" || (e.key === "Enter" && e.ctrlKey)) { e.preventDefault(); return cobrar(); }
      // Escribir sin estar en un campo busca directo
      if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) buscador.focus();
    };
    drawRes(); drawTicket();
    if (!$("dialog[open]")) buscador.focus();
  }

  /* ---------- Ticket ---------- */
  // Ancho del rollo de la impresora del local: se recuerda en esta computadora
  const anchoRollo = (v) => { try { if (v) localStorage.setItem("inna_rollo_mm", v); return localStorage.getItem("inna_rollo_mm") === "58" ? "58" : "80"; } catch { return v || "80"; } };
  function imprimirTicket(html) {
    $("#printArea")?.remove();
    const a = document.createElement("div"); a.id = "printArea"; a.className = `rollo rollo--${anchoRollo()}`; a.innerHTML = html;
    document.body.appendChild(a); document.body.classList.add("print-ticket");
    const fin = () => { document.body.classList.remove("print-ticket"); a.remove(); window.removeEventListener("afterprint", fin); };
    window.addEventListener("afterprint", fin); window.print();
  }
  // Mientras la factura de ARCA no esté conectada, todo ticket lleva "Documento no válido como factura".
  const ticketHtml = (o, store) => `<div class="ticket" id="ticketPrint">
      <div class="ticket__head"><b>${esc(store.name || "Comercio")}</b>${store.address ? `<span>${esc(store.address)}</span>` : ""}</div>
      <p class="ticket__legal">Documento no válido como factura</p>
      <div class="ticket__meta"><span>Ticket ${esc(o.id)}</span><span>${fmtDate(o.createdAt, { day: "2-digit", month: "2-digit", year: "numeric" })} ${horaCorta(o.createdAt)}</span></div>
      <div class="ticket__meta"><span>Atendió: ${esc(o.cajero || "—")}</span>${o.pedidoId ? `<span>Pedido ${esc(o.pedidoId)}</span>` : ""}</div>
      <table class="ticket__items"><tbody>${o.items.map((it) => `<tr><td>${esc(it.name)}<small>${it.grams ? `${Bulk.label(it.grams)} suelto` : `${it.qty} × ${esc(it.variant)} a ${money(it.unit)}`}</small></td><td class="num">${money(it.unit * it.qty)}</td></tr>`).join("")}</tbody></table>
      <div class="ticket__tot">${o.discount ? `<span>Subtotal <b>${money(o.subtotal)}</b></span><span>Descuento <b>−${money(o.discount)}</b></span>` : ""}<span class="ticket__total">TOTAL <b>${money(o.total)}</b></span>
        <span>${esc(o.pay)} <b>${money(o.paga || o.total)}</b></span>${o.paga ? `<span>Vuelto <b>${money(o.vuelto)}</b></span>` : ""}</div>
      ${o.anulada ? `<p class="ticket__void">ANULADA${o.anulada.motivo ? ` · ${esc(o.anulada.motivo)}` : ""}</p>` : ""}
      <p class="ticket__thanks">¡Gracias por tu compra!</p>
    </div>`;
  const rolloHtml = () => `<fieldset class="roll"><legend>Rollo de la impresora</legend>${["58", "80"].map((m) => `<label><input type="radio" name="rollo" value="${m}" ${anchoRollo() === m ? "checked" : ""}><span>${m} mm</span></label>`).join("")}</fieldset>`;
  function conRollo(d, html) {
    const papel = $(".papel", d); const pinta = () => { papel.className = `papel papel--${anchoRollo()}`; };
    pinta(); $$("[name=rollo]", d).forEach((r) => r.addEventListener("change", () => { anchoRollo(r.value); pinta(); }));
    $("#ticketPrintBtn", d).addEventListener("click", () => imprimirTicket(html));
  }
  function showTicket(o, store, mods, nueva) {
    const html = ticketHtml(o, store);
    const d = dialogo("dlg--ticket", `<div class="tk"><div class="papel">${html}</div><div class="tk__side">
        ${nueva ? `<p class="tk__ok">${icon("check", 22)} Venta cobrada</p>
          ${o.paga ? `<p class="tk__vuelto"><span>Vuelto</span><b>${money(o.vuelto)}</b></p>` : `<p class="tk__vuelto"><span>${esc(o.pay)}</span><b>${money(o.total)}</b></p>`}
          <div class="tk__stock"><h4>Stock actualizado</h4><ul>${nueva.stock.map(({ p, a, b }) => `<li><span>${esc(p.name)}</span><span>${stockTxt(p, a)} ${icon("arrow", 14)} <b>${stockTxt(p, b)}</b></span></li>`).join("")}</ul></div>` : `<h3>Ticket ${esc(o.id)}</h3>`}
        ${rolloHtml()}
        <div class="tk__act"><button class="btn btn--ghost" type="button" id="ticketPrintBtn">${icon("print", 18)} Imprimir</button><button class="btn btn--primary" type="button" id="ticketClose" data-cerrar>${nueva ? "Nueva venta" : "Cerrar"}</button></div>
      </div></div>`);
    d.id = "ticketModal"; conRollo(d, html);
    d.addEventListener("close", alBuscador);
    $("#ticketClose", d).focus();
  }

  /* ---------- Ventas del local ---------- */
  let vlTab = "abierta";
  async function renderVentasLocal() {
    const [mods, all, store, abierta] = await Promise.all([DB.getModules(), DB.listOrders(), DB.getStore(), DB.getCashSummary()]);
    if (!mods.ventas_mostrador) { view.innerHTML = cajaApagada(); return; }
    const ventas = all.filter(esLocal);
    const list = vlTab === "abierta" ? ventas.filter((o) => !o.cierreId) : ventas;
    const esDueno = ME.rol !== "cajero";
    const estado = (o) => (o.anulada ? `<span class="st st--cancel">Anulada</span>` : o.cierreId ? `<span class="st st--done">Cerrada · ${esc(o.cierreId)}</span>` : `<span class="st st--new">Cobrada</span>`);
    view.innerHTML = `
      <div class="page-head"><div><h2>Ventas del local</h2><p class="muted">Lo cobrado en el mostrador. Las ventas online están en <a href="#/pedidos">Pedidos</a>.</p></div>
        <a class="btn btn--primary" href="#/caja">${icon("cash", 18)} Ir a la caja</a></div>
      <section class="kpis">
        ${kpi("cash", "Caja abierta", money(abierta.total), abierta.desde ? `Desde ${fechaHora(abierta.desde)}` : "Sin ventas todavía")}
        ${kpi("receipt", "Ventas", String(abierta.cantidad), abierta.anuladas ? `${abierta.anuladas} anulada${abierta.anuladas === 1 ? "" : "s"}` : "Sin anulaciones")}
        ${kpi("store", "Efectivo en caja", money(abierta.efectivoEsperado), "Según lo cobrado en efectivo")}
        ${kpi("clock", "Cierre de caja", "", `<a class="link" href="#/cierre">Ir al cierre ${icon("arrow", 14)}</a>`)}
      </section>
      <div class="otabs" id="vlTabs">
        <button type="button" class="${vlTab === "abierta" ? "on" : ""}" data-t="abierta">Caja abierta<span>${ventas.filter((o) => !o.cierreId).length}</span></button>
        <button type="button" class="${vlTab === "todas" ? "on" : ""}" data-t="todas">Todas<span>${ventas.length}</span></button>
      </div>
      <section class="card">
        ${list.length ? `<div class="table-wrap"><table class="tbl">
          <thead><tr><th>Ticket</th><th class="col-date">Fecha</th><th>Atendió</th><th>Pago</th><th class="num">Total</th><th>Estado</th><th></th></tr></thead>
          <tbody>${list.map((o) => `<tr class="${o.anulada ? "is-void" : ""}">
            <td><b>${esc(o.id)}</b><small class="muted"> · ${o.pedidoId ? `pedido web de ${esc(o.customer?.name || "")}` : `${o.items.length} producto${o.items.length === 1 ? "" : "s"}`}</small></td>
            <td class="muted col-date">${fechaHora(o.createdAt)}</td><td>${esc(o.cajero || "—")}</td><td>${esc(o.pay)}</td>
            <td class="num"><b>${money(o.total)}</b></td><td>${estado(o)}</td>
            <td class="vl__act"><button type="button" class="btn btn--ghost btn--sm" data-print="${esc(o.id)}">${icon("print", 16)} Ticket</button>
              ${esDueno && !o.anulada && !o.cierreId ? `<button type="button" class="btn btn--danger-ghost btn--sm" data-void="${esc(o.id)}">Anular</button>` : ""}</td></tr>`).join("")}</tbody>
        </table></div>` : `<p class="muted vl__empty">${vlTab === "abierta" ? "Todavía no hay ventas en esta caja." : "Todavía no hay ventas en el local."}</p>`}
      </section>
      ${esDueno ? "" : `<p class="muted small">Para anular una venta, pedíselo al dueño.</p>`}`;
    $$("#vlTabs [data-t]").forEach((b) => b.addEventListener("click", () => { vlTab = b.dataset.t; renderVentasLocal(); }));
    $$("[data-print]").forEach((b) => b.addEventListener("click", () => showTicket(ventas.find((o) => o.id === b.dataset.print), store, mods)));
    $$("[data-void]").forEach((b) => b.addEventListener("click", async () => {
      const o = ventas.find((x) => x.id === b.dataset.void);
      const motivo = await preguntar({ titulo: `Anular la venta ${o.id}`, texto: `Son <b>${money(o.total)}</b>. Los productos vuelven al stock${o.pedidoId ? " y el pedido web queda otra vez por cobrar" : ""}.`, campo: "¿Por qué se anula? (opcional)", si: "Anular venta", peligro: true });
      if (motivo === null) return;
      try { await DB.voidSale(o.id, motivo); toast(`Venta ${o.id} anulada. El stock volvió.`); renderVentasLocal(); }
      catch (ex) { toast(ex.message || "No se pudo anular"); }
    }));
  }

  /* ---------- Cierre de caja ---------- */
  const difChip = (d) => `<b class="dif ${d === 0 ? "dif--ok" : d > 0 ? "dif--mas" : "dif--menos"}">${d === 0 ? "Justo" : `${d > 0 ? "Sobran" : "Faltan"} ${money(Math.abs(d))}`}</b>`;
  async function renderCierre() {
    const [mods, r, cierres, store] = await Promise.all([DB.getModules(), DB.getCashSummary(), DB.listCashCloses(), DB.getStore()]);
    if (!mods.ventas_mostrador) { view.innerHTML = cajaApagada(); return; }
    const medios = Object.entries(r.porMedio).sort((a, b) => b[1] - a[1]);
    const cajeros = Object.entries(r.porCajero).sort((a, b) => b[1].total - a[1].total);
    // Cambio inicial: por ahora vive solo en los datos de la demo (en Supabase falta su columna)
    const conInicial = DB.mode === "demo";
    const inicial0 = conInicial ? cierres[0]?.inicial || 0 : 0;
    view.innerHTML = `
      <div class="page-head"><div><h2>Cierre de caja</h2><p class="muted">${r.desde ? `Caja abierta desde el ${fechaHora(r.desde)}.` : "Todavía no hay ventas en esta caja."} Al cerrar, las ventas quedan guardadas y ya no se pueden anular.</p></div>
        <a class="btn btn--ghost" href="#/caja">${icon("cash", 18)} Volver a la caja</a></div>
      <div class="cierre">
        <section class="card">
          <h3 class="card__title">Lo que se vendió</h3>
          <div class="cierre__big"><b>${money(r.total)}</b><small>${r.cantidad} venta${r.cantidad === 1 ? "" : "s"}${r.anuladas ? ` y ${r.anuladas} anulada${r.anuladas === 1 ? "" : "s"}` : ""}</small></div>
          <h4 class="cierre__h">Cómo te pagaron</h4>
          ${medios.length ? `<table class="tbl tbl--mini"><tbody>${medios.map(([m, t]) => `<tr><td>${esc(m)}</td><td class="num"><b>${money(t)}</b></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Sin ventas.</p>`}
          <h4 class="cierre__h">Quién atendió</h4>
          ${cajeros.length ? `<table class="tbl tbl--mini"><tbody>${cajeros.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="muted">${c.ventas} venta${c.ventas === 1 ? "" : "s"}</td><td class="num"><b>${money(c.total)}</b></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Sin ventas.</p>`}
        </section>
        <section class="card">
          <h3 class="card__title">Contá la plata del cajón</h3>
          ${conInicial ? `<label class="f cierre__in">Cambio con el que abriste<span class="money"><i>$</i><input id="ciInicial" type="number" min="0" step="100" inputmode="numeric" value="${inicial0 || ""}" placeholder="0"></span></label>` : ""}
          <div class="cierre__row"><span>Efectivo de las ventas</span><b>${money(r.efectivoEsperado)}</b></div>
          <div class="cierre__row cierre__row--tot"><span>Tiene que haber</span><b id="ciEsperado"></b></div>
          <label class="f cierre__in">Contaste<span class="money"><i>$</i><input id="ciContado" type="number" min="0" step="10" inputmode="numeric" placeholder="0"></span></label>
          <div class="cierre__dif" id="ciDif" aria-live="polite"></div>
          <label class="f">Nota (opcional)<textarea id="ciNota" rows="2" maxlength="300" placeholder="Ej: saqué $10.000 para el proveedor"></textarea></label>
          <button class="btn btn--primary btn--block" type="button" id="ciCerrar">Cerrar caja</button>
        </section>
      </div>
      <section class="card">
        <div class="card__head"><h3>Cierres anteriores</h3></div>
        ${cierres.length ? `<div class="table-wrap"><table class="tbl">
          <thead><tr><th>Cierre</th><th class="col-date">Fecha</th><th>Cerró</th><th class="num">Ventas</th><th class="num">Total</th><th class="num">Tenía que haber</th><th class="num">Contado</th><th class="num">Diferencia</th><th></th></tr></thead>
          <tbody>${cierres.map((c) => `<tr><td><b>${esc(c.id)}</b></td><td class="muted col-date">${fechaHora(c.hasta)}</td><td>${esc(c.cerradoPor || "—")}</td>
            <td class="num">${c.cantidad}</td><td class="num"><b>${money(c.total)}</b></td><td class="num">${money(c.efectivoEsperado)}</td><td class="num">${money(c.contado)}</td>
            <td class="num">${difChip(c.diferencia)}</td><td><button type="button" class="btn btn--ghost btn--sm" data-ci="${esc(c.id)}">Ver</button></td></tr>`).join("")}</tbody>
        </table></div>` : `<p class="muted vl__empty">Todavía no cerraste ninguna caja.</p>`}
      </section>`;
    const inicial = () => Math.max(0, Math.round(Number($("#ciInicial")?.value) || 0));
    const esperado = () => inicial() + r.efectivoEsperado;
    const frase = (d) => (d === 0 ? "Está justo" : d > 0 ? `Sobran ${money(d)}` : `Faltan ${money(-d)}`);
    const dif = () => {
      $("#ciEsperado").textContent = money(esperado());
      const v = $("#ciContado").value; const el = $("#ciDif");
      if (v === "") { el.className = "cierre__dif"; el.textContent = "Escribí cuánto contaste y te digo si sobra o falta."; return; }
      const d = Math.round(Number(v) || 0) - esperado();
      el.className = `cierre__dif ${d === 0 ? "is-ok" : d > 0 ? "is-sobra" : "is-falta"}`; el.textContent = frase(d);
    };
    dif();
    $("#ciContado").addEventListener("input", dif); $("#ciInicial")?.addEventListener("input", dif);
    $("#ciCerrar").addEventListener("click", async (e) => {
      const btn = e.currentTarget; const v = $("#ciContado").value;
      if (v === "") { $("#ciContado").focus(); return toast("Escribí cuánto efectivo contaste"); }
      const d = Math.round(Number(v) || 0) - esperado();
      if (!(await preguntar({ titulo: "¿Cerrar la caja?", texto: `Se vendieron <b>${money(r.total)}</b>. En el cajón contaste <b>${money(Number(v) || 0)}</b>: ${frase(d).toLowerCase()}.`, si: "Cerrar caja" }))) return;
      btn.disabled = true;
      try {
        const c = await DB.closeCash({ counted: Number(v) || 0, note: $("#ciNota").value, inicial: inicial() });
        toast(`Caja cerrada (${c.id})`);
        await renderCierre();
        showCierre(c, store);
      } catch (ex) { btn.disabled = false; toast(ex.message || "No se pudo cerrar la caja. Probá de nuevo."); }
    });
    $$("[data-ci]").forEach((b) => b.addEventListener("click", () => showCierre(cierres.find((c) => c.id === b.dataset.ci), store)));
  }
  function showCierre(c, store) {
    const html = `<div class="ticket">
        <div class="ticket__head"><b>${esc(store.name || "Comercio")}</b><span>Cierre de caja ${esc(c.id)}</span></div>
        <div class="ticket__meta"><span>Desde ${fechaHora(c.desde)}</span><span>Hasta ${fechaHora(c.hasta)}</span></div>
        <div class="ticket__meta"><span>Cerró: ${esc(c.cerradoPor || "—")}</span><span>${c.cantidad} venta${c.cantidad === 1 ? "" : "s"}${c.anuladas ? `, ${c.anuladas} anul.` : ""}</span></div>
        <table class="ticket__items"><tbody>${Object.entries(c.porMedio).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${money(v)}</td></tr>`).join("")}</tbody></table>
        <div class="ticket__tot"><span class="ticket__total">TOTAL <b>${money(c.total)}</b></span></div>
        <div class="ticket__tot">${c.inicial ? `<span>Cambio inicial <b>${money(c.inicial)}</b></span><span>Efectivo de ventas <b>${money(c.efectivoVentas)}</b></span>` : ""}
          <span>Tenía que haber <b>${money(c.efectivoEsperado)}</b></span><span>Contado <b>${money(c.contado)}</b></span>
          <span>${c.diferencia === 0 ? "Diferencia" : c.diferencia > 0 ? "Sobran" : "Faltan"} <b>${money(Math.abs(c.diferencia))}</b></span></div>
        <table class="ticket__items"><tbody>${Object.entries(c.porCajero).map(([k, v]) => `<tr><td>${esc(k)}<small>${v.ventas} venta${v.ventas === 1 ? "" : "s"}</small></td><td class="num">${money(v.total)}</td></tr>`).join("")}</tbody></table>
        ${c.nota ? `<p class="ticket__thanks">${esc(c.nota)}</p>` : ""}
        <p class="ticket__legal">Documento no válido como factura</p>
      </div>`;
    const d = dialogo("dlg--ticket", `<div class="tk"><div class="papel">${html}</div><div class="tk__side"><h3>Cierre ${esc(c.id)}</h3>
        <p class="muted">Resumen interno para guardar o imprimir.</p>${rolloHtml()}
        <div class="tk__act"><button class="btn btn--ghost" type="button" id="ticketPrintBtn">${icon("print", 18)} Imprimir</button><button class="btn btn--primary" type="button" id="ticketClose" data-cerrar>Cerrar</button></div></div></div>`);
    d.id = "ticketModal"; conRollo(d, html); $("#ticketClose", d).focus();
  }

  /* =======================================================================
     Etapa 4 — utilidades
     ======================================================================= */
  PATHS.up = '<path d="M6 15l6-6 6 6"/>';
  PATHS.down = '<path d="M6 9l6 6 6-6"/>';
  PATHS.eye = '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
  PATHS.eyeOff = '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/>';
  const toLocalInput = (iso) => { const d = new Date(iso); if (isNaN(d)) return ""; const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const moveItem = (arr, i, dir) => { const j = i + dir; if (j < 0 || j >= arr.length) return arr; const a = [...arr]; [a[i], a[j]] = [a[j], a[i]]; return a; };
  const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "categoria";
  const pickProduct = (products, placeholder) => `<select class="select" data-pick><option value="">${placeholder}</option>${products.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select>`;

  /* =======================================================================
     Ofertas
     ======================================================================= */
  async function renderOffers() {
    const [products, store] = await Promise.all([DB.getProducts(), DB.getStore()]);
    const onSale = products.filter((p) => offPct(p) > 0);
    const others = products.filter((p) => !offPct(p));
    const end = new Date(store.promoEndsAt);
    const left = end - new Date();
    view.innerHTML = `
      <div class="page-head"><div><h2>Ofertas</h2><p class="muted">${onSale.length} productos en oferta · se muestran en "Ofertas de la semana"</p></div></div>
      <div class="grid2">
        <section class="card">
          <h3 class="card__title">Promoción semanal</h3>
          <label class="f">Termina el<input type="datetime-local" id="promoEnd" value="${toLocalInput(store.promoEndsAt)}"></label>
          <p class="hint">${left > 0 ? `Faltan <b>${Math.floor(left / 86400000)} días y ${Math.floor((left % 86400000) / 3600000)} horas</b>.` : `<span class="warn">La promoción ya terminó: la cuenta regresiva muestra cero.</span>`}</p>
          <div class="quick-dates">${[[3, "3 días"], [7, "1 semana"], [14, "2 semanas"]].map(([d, l]) => `<button type="button" class="btn btn--ghost btn--sm" data-days="${d}">+ ${l} desde hoy</button>`).join("")}</div>
          <label class="toggle"><span><b>Mostrar cuenta regresiva</b><small>En la sección "Ofertas de la semana" del inicio</small></span><span class="switch"><input type="checkbox" id="showCd" ${store.showCountdown !== false ? "checked" : ""}><span></span></span></label>
        </section>
        <section class="card">
          <h3 class="card__title">Descuento por transferencia</h3>
          <label class="pct__in pct__in--sm"><input type="number" id="transfer" min="0" max="50" step="1" value="${Math.round((store.transferDiscount || 0) * 100)}"><span>%</span></label>
          <p class="hint">El precio con este descuento se muestra en todos los productos de la tienda y se aplica solo cuando el cliente elige pagar con transferencia.</p>
        </section>
      </div>
      <section class="card">
        <div class="card__head"><h3>Productos en oferta</h3></div>
        <div class="add-row">
          ${pickProduct(others, "Elegí un producto para poner en oferta…")}
          <label class="pct__in pct__in--sm"><input type="number" id="newPct" min="1" max="90" step="1" value="15"><span>% OFF</span></label>
          <button class="btn btn--primary" type="button" id="addOffer">${icon("plus", 18)} Poner en oferta</button>
        </div>
        ${onSale.length ? `<div class="table-wrap"><table class="tbl">
          <thead><tr><th>Producto</th><th class="num">Antes</th><th class="num">Ahora</th><th class="num">Descuento</th><th></th></tr></thead>
          <tbody>${onSale.map((p) => `<tr>
            <td><div class="cell-prod">${thumb(p, "cell-prod__img")}<a href="#/productos/${p.id}"><b>${esc(p.name)}</b></a></div></td>
            <td class="num muted"><s>${money(p.oldPrice)}</s></td><td class="num"><b>${money(p.price)}</b></td>
            <td class="num"><span class="pb pb--off">-${offPct(p)}%</span></td>
            <td class="num"><button class="btn btn--ghost btn--sm" type="button" data-unoffer="${p.id}">Quitar oferta</button></td></tr>`).join("")}</tbody></table></div>`
          : `<div class="empty">No hay productos en oferta.</div>`}
      </section>`;

    const save = async (patch, msg) => { await DB.saveStore(patch); toast(msg); };
    $("#promoEnd").addEventListener("change", async (e) => { if (!e.target.value) return; await save({ promoEndsAt: new Date(e.target.value).toISOString() }, "Fecha de la promo guardada"); renderOffers(); });
    $$("[data-days]").forEach((b) => b.addEventListener("click", async () => {
      const d = new Date(); d.setDate(d.getDate() + Number(b.dataset.days)); d.setHours(23, 59, 0, 0);
      await save({ promoEndsAt: d.toISOString() }, "Promo extendida"); renderOffers();
    }));
    $("#showCd").addEventListener("change", (e) => save({ showCountdown: e.target.checked }, e.target.checked ? "Cuenta regresiva visible" : "Cuenta regresiva oculta"));
    $("#transfer").addEventListener("change", (e) => { const v = Math.max(0, Math.min(50, Number(e.target.value) || 0)); e.target.value = v; save({ transferDiscount: v / 100 }, `Descuento por transferencia: ${v}%`); });
    $("#addOffer").addEventListener("click", async () => {
      const id = Number($("[data-pick]").value); const pct = Number($("#newPct").value);
      if (!id) return toast("Elegí un producto");
      if (!(pct > 0 && pct < 91)) return toast("Poné un descuento entre 1 y 90 %");
      const p = products.find((x) => x.id === id);
      await DB.saveProduct({ ...p, oldPrice: p.price, price: round10(p.price * (1 - pct / 100)) });
      toast(`${p.name} en oferta (-${pct}%)`); renderOffers();
    });
    $$("[data-unoffer]").forEach((b) => b.addEventListener("click", async () => {
      const p = products.find((x) => x.id === Number(b.dataset.unoffer));
      await DB.saveProduct({ ...p, price: p.oldPrice, oldPrice: null });
      toast(`${p.name}: oferta quitada`); renderOffers();
    }));
  }

  /* =======================================================================
     Portada (carrusel de novedades)
     ======================================================================= */
  let bnEdit = null;   // banner que se está editando ("new" o índice)
  async function renderHero() {
    const [products, store, cats] = await Promise.all([DB.getProducts(), DB.getStore(), DB.getCategories()]);
    const order = store.heroOrder || [];
    const pos = (p) => { const i = order.indexOf(p.id); return i < 0 ? 999 + p.id : i; };
    const slides = products.filter((p) => p.isNew).sort((a, b) => pos(a) - pos(b));
    const others = products.filter((p) => !p.isNew && !p.paused);
    view.innerHTML = `
      <div class="page-head"><div><h2>Portada</h2><p class="muted">Productos del carrusel "Nuevo ingreso" del inicio, en el orden en que aparecen.</p></div>
        <a class="btn btn--ghost" href="./" target="_blank" rel="noopener">${icon("store", 18)} Ver en la tienda</a></div>
      <section class="card">
        <p class="muted plus-help"><b>Novedades plus:</b> "destacada" se muestra con otro diseño y el sello "Elegido por Libre"; "oferta" muestra el descuento en grande (usa el precio anterior del producto). Las dos quedan más tiempo en pantalla y vuelven a aparecer entre las demás novedades.</p>
        <div class="add-row">${pickProduct(others, "Agregar un producto al carrusel…")}<button class="btn btn--primary" type="button" id="addSlide">${icon("plus", 18)} Agregar</button></div>
        ${slides.length ? `<ol class="slides">${slides.map((p, i) => `<li data-id="${p.id}">
          <span class="slides__n">${i + 1}</span>
          <span class="slides__img">${thumb(p)}</span>
          <div class="slides__info"><b>${esc(p.name)}</b><span class="muted">${money(p.price)}${p.paused ? " · <em class='warn'>pausado: no se muestra</em>" : ""}${p.heroPlus === "oferta" && !(p.oldPrice > p.price) ? " · <em class='warn'>sin precio anterior: se muestra como destacada</em>" : ""}</span></div>
          <div class="slides__act">
            <select class="select select--plus${p.heroPlus ? " is-on" : ""}" data-plus aria-label="Cómo se muestra ${esc(p.name)}">
              <option value="" ${!p.heroPlus ? "selected" : ""}>Común</option>
              <option value="destacada" ${p.heroPlus === "destacada" ? "selected" : ""}>Plus: destacada</option>
              <option value="oferta" ${p.heroPlus === "oferta" ? "selected" : ""}>Plus: oferta</option>
            </select>
            <button class="icon-btn" type="button" data-mv="-1" ${i === 0 ? "disabled" : ""} aria-label="Subir">${icon("up", 18)}</button>
            <button class="icon-btn" type="button" data-mv="1" ${i === slides.length - 1 ? "disabled" : ""} aria-label="Bajar">${icon("down", 18)}</button>
            <button class="icon-btn icon-btn--danger" type="button" data-rm aria-label="Quitar del carrusel">${icon("x", 18)}</button>
          </div></li>`).join("")}</ol>`
          : `<div class="empty">El carrusel está vacío. Agregá productos para mostrarlos en el inicio.</div>`}
      </section>
      ${bannersHTML(store.banners || [], cats)}`;
    initBanners(store.banners || [], cats);
    const ids = slides.map((p) => p.id);
    $("#addSlide").addEventListener("click", async () => {
      const id = Number($("[data-pick]").value); if (!id) return toast("Elegí un producto");
      const p = products.find((x) => x.id === id);
      await DB.saveProduct({ ...p, isNew: true }); await DB.saveStore({ heroOrder: [...ids, id] });
      toast(`${p.name} agregado al carrusel`); renderHero();
    });
    $$(".slides li").forEach((li, i) => {
      li.querySelectorAll("[data-mv]").forEach((b) => b.addEventListener("click", async () => { await DB.saveStore({ heroOrder: moveItem(ids, i, Number(b.dataset.mv)) }); renderHero(); }));
      li.querySelector("[data-plus]").addEventListener("change", async (e) => {
        const p = products.find((x) => x.id === Number(li.dataset.id));
        const v = e.target.value;
        await DB.saveProduct({ ...p, heroPlus: v });
        if (v === "oferta" && !(p.oldPrice > p.price)) toast("Para mostrar el descuento, cargale un precio anterior al producto (Ofertas o Editar producto)");
        else toast(v ? `${p.name} ahora es novedad plus` : `${p.name} vuelve a ser una novedad común`);
        renderHero();
      });
      li.querySelector("[data-rm]").addEventListener("click", async () => {
        const p = products.find((x) => x.id === Number(li.dataset.id));
        await DB.saveProduct({ ...p, isNew: false, heroPlus: "" }); await DB.saveStore({ heroOrder: ids.filter((x) => x !== p.id) });
        toast(`${p.name} quitado del carrusel`); renderHero();
      });
    });
  }

  /* ---------- Banners del inicio (después de "Más vendidos") ---------- */
  const LINKS = (cats) => [["productos", "Todo el catálogo"], ["ofertas", "Ofertas"], ["novedades", "Novedades"], ...cats.map((c) => [`cat:${c.id}`, `Categoría: ${c.name}`])];
  const linkLabel = (link, cats) => (LINKS(cats).find(([k]) => k === link) || [, "Catálogo"])[1];
  function bannerPreview(b) {
    if (b.image) return `<img src="${b.image}" alt="">`;
    return `<span class="bn-mini"><b>${esc(b.title || "")}</b>${b.highlight ? `<i>${esc(b.highlight)}</i>` : ""}</span>`;
  }
  function bannersHTML(list, cats) {
    const form = (b = {}, idx = "new") => `<form class="bn-form" data-idx="${idx}">
      <div class="bn-imgs">
        <div class="f"><span>Imagen para compu <small>(ideal 1600 × 450 px)</small></span>
          <label class="drop bn-drop" data-drop="image">${b.image ? `<img src="${b.image}" alt="">` : `${icon("upload", 22)}<b>Subir imagen</b><span>Opcional. Si no subís una, el banner se arma con los textos y fotos de productos.</span>`}<input type="file" accept="image/*" hidden data-file="image"></label>
          <button type="button" class="btn btn--ghost btn--sm" data-clear="image" ${b.image ? "" : "hidden"}>Quitar imagen</button></div>
        <div class="f"><span>Imagen para celular <small>(opcional, 800 × 600 px)</small></span>
          <label class="drop bn-drop bn-drop--m" data-drop="imageMobile">${b.imageMobile ? `<img src="${b.imageMobile}" alt="">` : `${icon("upload", 22)}<b>Subir</b><span>Si no, se usa la de compu.</span>`}<input type="file" accept="image/*" hidden data-file="imageMobile"></label>
          <button type="button" class="btn btn--ghost btn--sm" data-clear="imageMobile" ${b.imageMobile ? "" : "hidden"}>Quitar imagen</button></div>
      </div>
      <label class="f">Al tocarlo lleva a<select name="link" class="select">${LINKS(cats).map(([k, l]) => `<option value="${esc(k)}" ${(b.link || "productos") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <div class="f-row"><label class="f">Título<input name="title" value="${esc(b.title || "")}" placeholder="Ej: Las bebidas vegetales"></label>
        <label class="f">Texto destacado <small>(en recuadro oscuro)</small><input name="highlight" value="${esc(b.highlight || "")}" placeholder="Ej: más naturales del mercado"></label></div>
      <div class="f-row"><label class="f">Bajada<input name="subtitle" value="${esc(b.subtitle || "")}" placeholder="Ej: Hechas con solo 3 ingredientes"></label>
        <label class="f">Sellos <small>(separados por coma)</small><input name="tags" value="${esc(b.tags || "")}" placeholder="Ej: Sin TACC, Veganas, Sin azúcar"></label></div>
      <p class="muted small">Si subís una imagen, los textos solo se usan como descripción (la imagen ya trae su diseño).</p>
      <div class="rv-form__act"><button class="btn btn--primary" type="submit">${icon("check", 18)} ${idx === "new" ? "Agregar banner" : "Guardar"}</button><button class="btn btn--ghost" type="button" data-cancel>Cancelar</button></div>
    </form>`;
    return `<section class="card bn-card">
      <div class="card__head"><div><h3>Banners del inicio</h3><p class="muted small">Se muestran debajo de "Más vendidos". Si hay más de uno visible, van rotando.</p></div>
        ${bnEdit === null ? `<button class="btn btn--primary btn--sm" type="button" id="bnNew">${icon("plus", 16)} Nuevo banner</button>` : ""}</div>
      ${bnEdit === "new" ? form() : ""}
      ${list.length ? `<ol class="bn-list">${list.map((b, i) => bnEdit === i ? `<li class="is-editing">${form(b, i)}</li>` : `<li data-i="${i}" class="${b.visible === false ? "is-hidden" : ""}">
        <span class="bn-thumb">${bannerPreview(b)}</span>
        <div class="slides__info"><b>${esc([b.title, b.highlight].filter(Boolean).join(" ") || "Banner con imagen")}</b><span class="muted">${b.image ? "Imagen propia" : "Armado con fotos de productos"} · lleva a ${esc(linkLabel(b.link, cats))}${b.visible === false ? " · oculto" : ""}</span></div>
        <div class="slides__act">
          <button class="icon-btn" type="button" data-mv="-1" ${i === 0 ? "disabled" : ""} aria-label="Subir">${icon("up", 18)}</button>
          <button class="icon-btn" type="button" data-mv="1" ${i === list.length - 1 ? "disabled" : ""} aria-label="Bajar">${icon("down", 18)}</button>
          <button class="icon-btn" type="button" data-hide title="${b.visible === false ? "Mostrar" : "Ocultar"}" aria-label="${b.visible === false ? "Mostrar" : "Ocultar"}">${icon(b.visible === false ? "eye" : "eyeOff", 18)}</button>
          <button class="icon-btn" type="button" data-edit aria-label="Editar">${icon("edit", 18)}</button>
          <button class="icon-btn icon-btn--danger" type="button" data-del aria-label="Eliminar">${icon("trash", 18)}</button>
        </div></li>`).join("")}</ol>` : (bnEdit === null ? `<div class="empty">No hay banners. Agregá uno para destacar un tipo de productos.</div>` : "")}
    </section>`;
  }
  function initBanners(list, cats) {
    const save = async (next, msg) => {
      try { await DB.saveStore({ banners: next }); }
      catch { return toast("No se pudo guardar (¿imagen muy pesada?)"); }
      if (msg) toast(msg); bnEdit = null; renderHero();
    };
    $("#bnNew")?.addEventListener("click", () => { bnEdit = "new"; renderHero(); });
    $$(".bn-list li[data-i]").forEach((li) => {
      const i = Number(li.dataset.i);
      li.querySelectorAll("[data-mv]").forEach((b) => b.addEventListener("click", () => save(moveItem(list, i, Number(b.dataset.mv)))));
      li.querySelector("[data-hide]").addEventListener("click", () => save(list.map((b, j) => j === i ? { ...b, visible: b.visible === false } : b), list[i].visible === false ? "Banner visible" : "Banner oculto"));
      li.querySelector("[data-edit]").addEventListener("click", () => { bnEdit = i; renderHero(); });
      li.querySelector("[data-del]").addEventListener("click", () => { if (confirm("¿Eliminar este banner?")) save(list.filter((_, j) => j !== i), "Banner eliminado"); });
    });
    const f = $(".bn-form"); if (!f) return;
    const idx = f.dataset.idx === "new" ? -1 : Number(f.dataset.idx);
    const imgs = { image: idx >= 0 ? list[idx].image || "" : "", imageMobile: idx >= 0 ? list[idx].imageMobile || "" : "" };
    const paintDrop = (k) => {
      const drop = f.querySelector(`[data-drop="${k}"]`); const input = drop.querySelector("input");
      drop.innerHTML = imgs[k] ? `<img src="${imgs[k]}" alt="">` : `${icon("upload", 22)}<b>Subir${k === "image" ? " imagen" : ""}</b>`;
      drop.appendChild(input); f.querySelector(`[data-clear="${k}"]`).hidden = !imgs[k];
    };
    f.querySelectorAll("[data-file]").forEach((inp) => inp.addEventListener("change", async () => {
      const file = inp.files[0]; if (!file) return;
      if (!file.type.startsWith("image/")) return toast("Elegí un archivo de imagen");
      try { imgs[inp.dataset.file] = await shrinkImage(file, inp.dataset.file === "image" ? 1800 : 900); paintDrop(inp.dataset.file); }
      catch { toast("No se pudo leer la imagen"); }
    }));
    f.querySelectorAll("[data-clear]").forEach((b) => b.addEventListener("click", () => { imgs[b.dataset.clear] = ""; paintDrop(b.dataset.clear); }));
    f.querySelector("[data-cancel]").addEventListener("click", () => { bnEdit = null; renderHero(); });
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const b = { id: idx >= 0 ? list[idx].id : "b" + Date.now().toString(36), visible: idx >= 0 ? list[idx].visible !== false : true, link: f.elements.link.value,
        title: f.elements.title.value.trim(), highlight: f.elements.highlight.value.trim(), subtitle: f.elements.subtitle.value.trim(), tags: f.elements.tags.value.trim(), image: imgs.image, imageMobile: imgs.imageMobile };
      if (!b.image && !b.title && !b.highlight) return toast("Subí una imagen o escribí un título");
      save(idx >= 0 ? list.map((x, j) => j === idx ? b : x) : [...list, b], idx >= 0 ? "Banner guardado" : "Banner agregado");
    });
  }

  /* =======================================================================
     Clientes (se arman solos con los pedidos; se identifican por teléfono)
     ======================================================================= */
  const clientKey = (phone) => { const d = String(phone || "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-10) : ""; };
  function buildClients(orders, products) {
    const map = new Map();
    [...orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((o) => {
      const key = clientKey(o.customer?.phone); if (!key) return;
      const c = map.get(key) || { key, name: "", phone: "", address: "", orders: [], valid: 0, spent: 0, first: o.createdAt, last: o.createdAt, items: {} };
      c.name = o.customer?.name || c.name; c.phone = o.customer?.phone || c.phone;
      if (o.customer?.address) c.address = o.customer.address;
      c.orders.push(o);
      if (o.status !== "cancelado") {
        c.valid++; c.spent += o.total; c.last = o.createdAt;
        o.items.forEach((it) => { const k = it.name; c.items[k] = c.items[k] || { name: it.name, id: it.id, qty: 0 }; c.items[k].qty += it.grams ? 1 : it.qty; });
      }
      map.set(key, c);
    });
    const now = Date.now();
    const list = [...map.values()].map((c) => {
      const days = Math.floor((now - new Date(c.last)) / DAY);
      const fav = Object.values(c.items).sort((a, b) => b.qty - a.qty).slice(0, 3);
      return { ...c, days, avg: c.valid ? c.spent / c.valid : 0, fav, img: (id) => products.find((p) => p.id === id) };
    });
    const top = [...list].sort((a, b) => b.spent - a.spent);
    const vipMin = top[Math.max(0, Math.ceil(top.length * .2) - 1)]?.spent || Infinity;
    list.forEach((c) => {
      c.tags = [];
      if (c.valid >= 3 && c.spent >= vipMin) c.tags.push("vip");
      if (c.valid >= 3) c.tags.push("frecuente");
      if (c.valid <= 1 && c.days <= 30) c.tags.push("nuevo");
      if (c.days > 14 && c.valid > 0) c.tags.push("inactivo");
    });
    return list;
  }
  const CTAGS = { vip: ["VIP", "ct--vip"], frecuente: ["Frecuente", "ct--freq"], nuevo: ["Nuevo", "ct--new"], inactivo: ["Más de 2 semanas sin comprar", "ct--idle"] };
  const ctag = (t) => `<span class="ct ${CTAGS[t][1]}">${CTAGS[t][0]}</span>`;
  const agoTxt = (d) => d <= 0 ? "hoy" : d === 1 ? "ayer" : `hace ${d} días`;
  const cState = { q: "", f: "todos", sort: "last" };

  async function renderClients() {
    const [orders, products] = await Promise.all([DB.listOrders(), DB.getProducts()]);
    const all = buildClients(orders, products);
    const nuevos = all.filter((c) => c.tags.includes("nuevo")).length;
    const recurrentes = all.filter((c) => c.valid >= 2).length;
    const ticket = all.reduce((a, c) => a + c.spent, 0) / Math.max(1, all.reduce((a, c) => a + c.valid, 0));
    const FIL = [["todos", "Todos"], ["frecuente", "Frecuentes"], ["vip", "VIP"], ["nuevo", "Nuevos"], ["inactivo", "Para reactivar"]];
    const n = (f) => f === "todos" ? all.length : all.filter((c) => c.tags.includes(f)).length;
    view.innerHTML = `
      <div class="page-head"><div><h2>Clientes</h2><p class="muted">Se arman solos con los pedidos de la tienda. Cada cliente se reconoce por su WhatsApp.</p></div>
        <button class="btn btn--ghost" type="button" id="cExport">${icon("download", 18)} Descargar Excel</button></div>
      <section class="kpis">
        ${kpi("users", "Clientes", all.length, "que compraron alguna vez")}
        ${kpi("plus", "Nuevos", nuevos, "una sola compra, en los últimos 30 días")}
        ${kpi("reset", "Vuelven a comprar", `${all.length ? Math.round(recurrentes / all.length * 100) : 0}%`, `${recurrentes} compraron 2 veces o más`)}
        ${kpi("receipt", "Gasto promedio", money(ticket), "por pedido")}
      </section>
      <div class="otabs" id="ctabs">${FIL.map(([k, l]) => `<button type="button" data-f="${k}" class="${cState.f === k ? "on" : ""}">${l}<span>${n(k)}</span></button>`).join("")}</div>
      <div class="filters">
        <label class="searchbox">${icon("search", 18)}<input id="cq" type="text" placeholder="Buscar por nombre o teléfono…" value="${esc(cState.q)}" autocomplete="off"></label>
        <select id="csort" class="select">${[["last", "Compra más reciente"], ["spent", "Los que más gastaron"], ["orders", "Los que más compraron"], ["name", "Nombre (A-Z)"]].map(([v, l]) => `<option value="${v}" ${cState.sort === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <div class="card card--flush"><div id="clist"></div></div>`;
    let shown = [];
    const draw = () => {
      const q = cState.q.trim().toLowerCase(), qd = q.replace(/\D/g, "");
      shown = all.filter((c) => (cState.f === "todos" || c.tags.includes(cState.f)) &&
        (!q || c.name.toLowerCase().includes(q) || (qd.length >= 3 && c.key.includes(qd))));
      const S = { last: (a, b) => b.last.localeCompare(a.last), spent: (a, b) => b.spent - a.spent, orders: (a, b) => b.valid - a.valid || b.spent - a.spent, name: (a, b) => a.name.localeCompare(b.name, "es") };
      shown.sort(S[cState.sort]);
      $("#clist").innerHTML = shown.length ? `
        <div class="clist-head"><span>Cliente</span><span class="num">Pedidos</span><span class="num">Gastó</span><span>Última compra</span><span></span></div>
        ${shown.map((c) => `<div class="citem" data-key="${c.key}">
          <a class="citem__who" href="#/clientes/${c.key}"><span class="cavatar">${esc(initials(c.name))}</span><span><b>${esc(c.name)}</b><small>${esc(c.phone)}${c.tags.length ? " " : ""}${c.tags.filter((t) => t !== "frecuente" || !c.tags.includes("vip")).map(ctag).join(" ")}</small></span></a>
          <b class="num">${c.valid}</b>
          <b class="num">${money(c.spent)}</b>
          <span class="citem__last">${agoTxt(c.days)}<small>${fmtDate(c.last, { day: "2-digit", month: "2-digit" })}</small></span>
          <div class="citem__act"><a class="btn btn--wa btn--sm" href="https://wa.me/${waPhone(c.phone)}" target="_blank" rel="noopener" title="Escribir por WhatsApp">${waIcon(16)}</a><a class="btn btn--ghost btn--sm" href="#/clientes/${c.key}">Ver</a></div>
        </div>`).join("")}
        <div class="olist-foot">${shown.length} cliente${shown.length === 1 ? "" : "s"} · ${money(shown.reduce((a, c) => a + c.spent, 0))} en compras</div>`
        : `<div class="empty">No hay clientes con esos filtros.</div>`;
    };
    draw();
    $("#ctabs").addEventListener("click", (e) => { const b = e.target.closest("[data-f]"); if (!b) return; cState.f = b.dataset.f; $$("#ctabs button").forEach((x) => x.classList.toggle("on", x === b)); draw(); });
    $("#cq").addEventListener("input", (e) => { cState.q = e.target.value; draw(); });
    $("#csort").addEventListener("change", (e) => { cState.sort = e.target.value; draw(); });
    $("#clist").addEventListener("click", (e) => { const row = e.target.closest(".citem"); if (row && !e.target.closest("a, button")) location.hash = `#/clientes/${row.dataset.key}`; });
    $("#cExport").addEventListener("click", () => {
      const rows = [["Nombre", "Teléfono", "Dirección", "Pedidos", "Total gastado", "Gasto promedio", "Primera compra", "Última compra", "Etiquetas"],
        ...shown.map((c) => [c.name, c.phone, c.address, c.valid, Math.round(c.spent), Math.round(c.avg), fmtDate(c.first, { day: "2-digit", month: "2-digit", year: "numeric" }), fmtDate(c.last, { day: "2-digit", month: "2-digit", year: "numeric" }), c.tags.map((t) => CTAGS[t][0]).join(", ")])];
      const csv = "\uFEFF" + rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = `clientes-${new Date().toISOString().slice(0, 10)}.csv`; document.body.appendChild(a); a.click(); a.remove();
      toast(`Descargando ${shown.length} cliente${shown.length === 1 ? "" : "s"}`);
    });
  }
  const initials = (name) => String(name || "?").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

  async function renderClient(key) {
    const [orders, products, store, meta] = await Promise.all([DB.listOrders(), DB.getProducts(), DB.getStore(), DB.getCustomerMeta()]);
    const c = buildClients(orders, products).find((x) => x.key === key);
    if (!c) { view.innerHTML = `<div class="soon"><h2>Cliente no encontrado</h2><a class="btn btn--ghost" href="#/clientes">Volver a clientes</a></div>`; return; }
    $("#pageTitle").textContent = c.name;
    const m = meta[key] || {};
    const first = c.name.split(" ")[0];
    const shop = store.name || "la tienda";
    const msgs = [
      ["Saludo", `Hola ${first}! Te escribimos de ${shop}.`],
      ["Ofertas", `Hola ${first}! Esta semana tenemos ofertas en ${shop}. Mirá todo en la tienda y armá tu pedido.`],
      ["Te extrañamos", `Hola ${first}! Hace un tiempo que no te vemos por ${shop}. ¿Te preparamos tu pedido de siempre?`]
    ];
    const orders2 = [...c.orders].reverse();
    view.innerHTML = `
      <a class="back" href="#/clientes">${icon("back", 16)} Clientes</a>
      <div class="ohead">
        <div class="chead"><span class="cavatar cavatar--lg">${esc(initials(c.name))}</span>
          <div><h2>${esc(c.name)} ${c.tags.map(ctag).join(" ")}</h2><p class="muted">Cliente desde ${fmtDate(c.first, { day: "numeric", month: "long", year: "numeric" })} · última compra ${agoTxt(c.days)}</p></div></div>
        <div class="ohead__actions"><a class="btn btn--wa" href="https://wa.me/${waPhone(c.phone)}" target="_blank" rel="noopener">${waIcon(20)} WhatsApp</a></div>
      </div>
      <section class="kpis">
        ${kpi("bag", "Pedidos", c.valid, c.orders.length > c.valid ? `${c.orders.length - c.valid} cancelado${c.orders.length - c.valid === 1 ? "" : "s"}` : "todos concretados")}
        ${kpi("cash", "Gastó en total", money(c.spent), "sin contar cancelados")}
        ${kpi("receipt", "Gasto promedio", money(c.avg), "por pedido")}
        ${kpi("clock", "Compra cada", c.valid >= 2 ? `${Math.max(1, Math.round((new Date(c.last) - new Date(c.first)) / DAY / (c.valid - 1)))} días` : "—", c.valid >= 2 ? "en promedio" : "todavía compró una vez")}
      </section>
      <div class="odetail">
        <section class="card card--flush">
          <div class="card__head card__head--pad"><h3>Historial de pedidos</h3><span class="muted">${c.orders.length}</span></div>
          ${orders2.map((o) => `<a class="chist" href="#/pedidos/${esc(o.id)}">
            <span><b>${esc(o.id)}</b><small>${fmtDate(o.createdAt)}</small></span>
            <span class="chist__items">${o.items.map((it) => esc(it.grams ? `${it.variant} ${it.name}` : `${it.qty}× ${it.name}`)).join(", ")}</span>
            <b class="num">${money(o.total)}</b><span>${chip(o.status)}</span></a>`).join("")}
        </section>
        <div class="odetail__side">
          <section class="card">
            <h3 class="card__title">${icon("user", 18)} Datos</h3>
            <p class="kv"><span>WhatsApp</span><b>${esc(c.phone)}</b></p>
            ${c.address ? `<p class="kv"><span>Última dirección de envío</span><b>${esc(c.address)}</b></p>` : ""}
          </section>
          <section class="card">
            <h3 class="card__title">${icon("star", 18)} Lo que más compra</h3>
            ${c.fav.length ? `<ul class="cfav">${c.fav.map((f) => { const p = c.img(f.id); return `<li><span class="pack__img">${p ? thumb(p) : ""}</span><span>${esc(f.name)}</span><b>${f.qty}×</b></li>`; }).join("")}</ul>` : `<p class="muted">Todavía no tiene compras concretadas.</p>`}
          </section>
          <section class="card">
            <h3 class="card__title">${waIcon(18)} Mensajes rápidos</h3>
            <div class="cmsgs">${msgs.map(([l, t]) => `<a class="btn btn--ghost btn--sm" href="https://wa.me/${waPhone(c.phone)}?text=${encodeURIComponent(t)}" target="_blank" rel="noopener" title="${esc(t)}">${esc(l)}</a>`).join("")}</div>
          </section>
          <section class="card">
            <h3 class="card__title">Nota interna</h3>
            <textarea class="note" id="cnote" rows="3" placeholder="Solo la ve tu equipo. Ej: celíaca, prefiere retirar a la tarde.">${esc(m.note || "")}</textarea>
          </section>
        </div>
      </div>`;
    let t; $("#cnote").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(async () => { await DB.saveCustomerMeta(key, { note: e.target.value }); toast("Nota guardada"); }, 600); });
  }

  /* =======================================================================
     Categorías
     ======================================================================= */
  async function renderCategories() {
    const [cats, products] = await Promise.all([DB.getCategories(), DB.getProducts()]);
    const count = (id) => products.filter((p) => p.cat === id).length;
    view.innerHTML = `
      <div class="page-head"><div><h2>Categorías</h2><p class="muted">El orden de esta lista es el de la barra de categorías y los menús de la tienda.</p></div></div>
      <section class="card">
        <form class="add-row" id="catAdd"><input class="input" name="name" placeholder="Nueva categoría (ej: Snacks saludables)" autocomplete="off">
          <button class="btn btn--primary" type="submit">${icon("plus", 18)} Agregar</button></form>
        <ul class="cats">${cats.map((c, i) => `<li data-i="${i}">
          <input type="color" class="cats__color" value="${esc(c.color || "#c9d58b")}" aria-label="Color de ${esc(c.name)}" title="Color del ícono">
          <input class="cats__name input" value="${esc(c.name)}" aria-label="Nombre">
          <a class="cats__count" href="#/productos" data-filter="${c.id}">${count(c.id)} producto${count(c.id) === 1 ? "" : "s"}</a>
          <div class="slides__act">
            <button class="icon-btn" type="button" data-mv="-1" ${i === 0 ? "disabled" : ""} aria-label="Subir">${icon("up", 18)}</button>
            <button class="icon-btn" type="button" data-mv="1" ${i === cats.length - 1 ? "disabled" : ""} aria-label="Bajar">${icon("down", 18)}</button>
            <button class="icon-btn icon-btn--danger" type="button" data-del ${count(c.id) ? `disabled title="Tiene productos: movelos a otra categoría antes de borrarla"` : ""} aria-label="Eliminar">${icon("trash", 18)}</button>
          </div></li>`).join("")}</ul>
      </section>`;
    const save = async (list, msg) => { await DB.saveCategories(list); if (msg) toast(msg); };
    $("#catAdd").addEventListener("submit", async (e) => {
      e.preventDefault(); const name = e.target.name.value.trim(); if (!name) return;
      let id = slug(name); while (cats.some((c) => c.id === id)) id += "-2";
      await save([...cats, { id, name, color: "#c9d58b" }], `Categoría "${name}" creada`); renderCategories();
    });
    $$(".cats li").forEach((li) => {
      const i = Number(li.dataset.i);
      li.querySelector(".cats__name").addEventListener("change", async (e) => { const v = e.target.value.trim(); if (!v) { e.target.value = cats[i].name; return; } cats[i].name = v; await save(cats, "Nombre guardado"); });
      li.querySelector(".cats__color").addEventListener("change", async (e) => { cats[i].color = e.target.value; await save(cats, "Color guardado"); });
      li.querySelectorAll("[data-mv]").forEach((b) => b.addEventListener("click", async () => { await save(moveItem(cats, i, Number(b.dataset.mv))); renderCategories(); }));
      li.querySelector("[data-del]").addEventListener("click", async () => { if (!confirm(`¿Eliminar la categoría "${cats[i].name}"?`)) return; await save(cats.filter((_, j) => j !== i), "Categoría eliminada"); renderCategories(); });
      li.querySelector("[data-filter]").addEventListener("click", () => { pState.cat = li.querySelector("[data-filter]").dataset.filter; pState.tag = ""; pState.filter = "todos"; pState.q = ""; });
    });
  }

  /* =======================================================================
     Etiquetas (Sin TACC, Vegano, Orgánico…)
     ======================================================================= */
  async function renderTags() {
    const [tagsObj, products] = await Promise.all([DB.getTags(), DB.getProducts()]);
    const list = Object.entries(tagsObj).map(([id, name]) => ({ id, name }));
    const count = (id) => products.filter((p) => (p.tags || []).includes(id)).length;
    view.innerHTML = `
      <div class="page-head"><div><h2>Etiquetas</h2><p class="muted">Sirven para marcar productos (por ejemplo Sin TACC, Vegano u Orgánico). Se muestran en la ficha del producto y se usan como filtro en el catálogo.</p></div></div>
      <section class="card">
        <form class="add-row" id="tagAdd"><input class="input" name="name" placeholder="Nueva etiqueta (ej: Sin lactosa)" autocomplete="off"><button class="btn btn--primary" type="submit">${icon("plus", 18)} Agregar</button></form>
        ${list.length ? `<ul class="cats tags-list">${list.map((t, i) => `<li data-i="${i}">
          <span class="tag-dot">${icon("tag", 18)}</span>
          <input class="cats__name input" value="${esc(t.name)}" aria-label="Nombre">
          <a class="cats__count" href="#/productos" data-filter="${esc(t.id)}">${count(t.id)} producto${count(t.id) === 1 ? "" : "s"}</a>
          <div class="slides__act">
            <button class="icon-btn" type="button" data-mv="-1" ${i === 0 ? "disabled" : ""} aria-label="Subir">${icon("up", 18)}</button>
            <button class="icon-btn" type="button" data-mv="1" ${i === list.length - 1 ? "disabled" : ""} aria-label="Bajar">${icon("down", 18)}</button>
            <button class="icon-btn icon-btn--danger" type="button" data-del aria-label="Eliminar">${icon("trash", 18)}</button>
          </div></li>`).join("")}</ul>` : `<div class="empty">Todavía no hay etiquetas.</div>`}
      </section>`;
    const toObj = (arr) => Object.fromEntries(arr.map((t) => [t.id, t.name]));
    const save = async (arr, msg) => { await DB.saveTags(toObj(arr)); if (msg) toast(msg); };
    $("#tagAdd").addEventListener("submit", async (e) => {
      e.preventDefault(); const name = e.target.name.value.trim(); if (!name) return;
      if (list.some((t) => t.name.toLowerCase() === name.toLowerCase())) return toast(`Ya existe la etiqueta "${name}"`);
      let id = slug(name); while (tagsObj[id]) id += "-2";
      await save([...list, { id, name }], `Etiqueta "${name}" creada`); renderTags();
    });
    $$(".tags-list li").forEach((li) => {
      const i = Number(li.dataset.i);
      li.querySelector(".cats__name").addEventListener("change", async (e) => {
        const v = e.target.value.trim(); if (!v) { e.target.value = list[i].name; return; }
        list[i].name = v; await save(list, "Nombre guardado");
      });
      li.querySelectorAll("[data-mv]").forEach((b) => b.addEventListener("click", async () => { await save(moveItem(list, i, Number(b.dataset.mv))); renderTags(); }));
      li.querySelector("[data-del]").addEventListener("click", async () => {
        const t = list[i]; const n = count(t.id);
        if (!confirm(n ? `¿Eliminar la etiqueta "${t.name}"? Se va a quitar de ${n} producto${n === 1 ? "" : "s"}.` : `¿Eliminar la etiqueta "${t.name}"?`)) return;
        if (n) await DB.saveProducts(products.map((p) => (p.tags || []).includes(t.id) ? { ...p, tags: p.tags.filter((x) => x !== t.id) } : p));
        await save(list.filter((_, j) => j !== i), "Etiqueta eliminada"); renderTags();
      });
      li.querySelector("[data-filter]").addEventListener("click", () => { pState.tag = li.querySelector("[data-filter]").dataset.filter; pState.cat = ""; pState.filter = "todos"; pState.q = ""; });
    });
  }

  /* =======================================================================
     Reseñas
     ======================================================================= */
  const SOURCES = [["google", "Google"], ["instagram", "Instagram"], ["whatsapp", "WhatsApp"], ["local", "En el local"], ["ejemplo", "Ejemplo (demo)"]];
  const stars = (n) => `<span class="stars" aria-label="${n} de 5">${Array.from({ length: 5 }, (_, i) => `<span class="${i < n ? "on" : ""}">${icon("star", 15)}</span>`).join("")}</span>`;

  async function renderReviews(editing = null) {
    const reviews = await DB.getReviews();
    const visible = reviews.filter((r) => !r.hidden).length;
    const form = (r = {}, idx = -1) => `<form class="rv-form" data-idx="${idx}">
      <div class="f-row"><label class="f">Nombre<input name="name" value="${esc(r.name || "")}" placeholder="Ej: Carlos D." required></label>
        <label class="f">Origen<select name="source" class="select">${SOURCES.map(([k, l]) => `<option value="${k}" ${(r.source || "google") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div class="f"><span>Estrellas</span><div class="star-pick">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="stars" value="${n}" ${(r.stars || 5) === n ? "checked" : ""}><span>${icon("star", 22)}</span></label>`).join("")}</div></div>
      <label class="f">Título<input name="title" value="${esc(r.title || "")}" placeholder="Ej: Buenos productos y buena atención"></label>
      <label class="f">Comentario<textarea name="text" rows="3" placeholder="Copiá el comentario tal cual lo escribió el cliente" required>${esc(r.text || "")}</textarea></label>
      <div class="rv-form__act"><button class="btn btn--primary" type="submit">${icon("check", 18)} ${idx < 0 ? "Agregar reseña" : "Guardar"}</button><button class="btn btn--ghost" type="button" data-cancel>Cancelar</button></div>
    </form>`;
    view.innerHTML = `
      <div class="page-head"><div><h2>Reseñas</h2><p class="muted">${visible} visibles de ${reviews.length} · se muestran en "Lo que dicen nuestros clientes"</p></div>
        ${editing === null ? `<button class="btn btn--primary" type="button" id="newRv">${icon("plus", 18)} Nueva reseña</button>` : ""}</div>
      ${reviews.some((r) => r.source === "ejemplo") ? `<div class="notice">${icon("alert", 18)}<span>Hay reseñas <b>de ejemplo</b>. Reemplazalas por reseñas reales de tus clientes (por ejemplo, copiadas de Google) u ocultalas.</span></div>` : ""}
      ${editing === "new" ? `<section class="card">${form()}</section>` : ""}
      <div class="rv-list">${reviews.map((r, i) => editing === i ? `<section class="card">${form(r, i)}</section>` : `<article class="card rv-item ${r.hidden ? "is-hidden" : ""}" data-i="${i}">
        <div class="rv-item__head"><b>${esc(r.name)}</b>${stars(r.stars)}</div>
        ${r.title ? `<h4>${esc(r.title)}</h4>` : ""}<p>${esc(r.text)}</p>
        <div class="rv-item__foot"><span class="muted">${esc(SOURCES.find(([k]) => k === r.source)?.[1] || r.source || "")}${r.hidden ? " · oculta" : ""}</span>
          <div class="slides__act">
            <button class="icon-btn" type="button" data-mv="-1" ${i === 0 ? "disabled" : ""} aria-label="Subir">${icon("up", 18)}</button>
            <button class="icon-btn" type="button" data-mv="1" ${i === reviews.length - 1 ? "disabled" : ""} aria-label="Bajar">${icon("down", 18)}</button>
            <button class="icon-btn" type="button" data-hide title="${r.hidden ? "Mostrar" : "Ocultar"}" aria-label="${r.hidden ? "Mostrar" : "Ocultar"}">${icon(r.hidden ? "eye" : "eyeOff", 18)}</button>
            <button class="icon-btn" type="button" data-edit aria-label="Editar">${icon("edit", 18)}</button>
            <button class="icon-btn icon-btn--danger" type="button" data-del aria-label="Eliminar">${icon("trash", 18)}</button>
          </div></div></article>`).join("")}</div>`;

    $("#newRv")?.addEventListener("click", () => renderReviews("new"));
    $$(".rv-form").forEach((f) => {
      f.querySelector("[data-cancel]").addEventListener("click", () => renderReviews());
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const r = { name: f.name.value.trim(), source: f.source.value, stars: Number(f.stars.value), title: f.title.value.trim(), text: f.text.value.trim() };
        if (!r.name || !r.text) return toast("Completá el nombre y el comentario");
        const idx = Number(f.dataset.idx); const list = [...reviews];
        if (idx < 0) list.unshift(r); else list[idx] = { ...list[idx], ...r };
        await DB.saveReviews(list); toast(idx < 0 ? "Reseña agregada" : "Reseña guardada"); renderReviews();
      });
    });
    $$(".rv-item").forEach((card) => {
      const i = Number(card.dataset.i);
      card.querySelectorAll("[data-mv]").forEach((b) => b.addEventListener("click", async () => { await DB.saveReviews(moveItem(reviews, i, Number(b.dataset.mv))); renderReviews(); }));
      card.querySelector("[data-hide]").addEventListener("click", async () => { const list = [...reviews]; list[i] = { ...list[i], hidden: !list[i].hidden }; await DB.saveReviews(list); toast(list[i].hidden ? "Reseña oculta" : "Reseña visible"); renderReviews(); });
      card.querySelector("[data-edit]").addEventListener("click", () => renderReviews(i));
      card.querySelector("[data-del]").addEventListener("click", async () => { if (!confirm("¿Eliminar esta reseña?")) return; await DB.saveReviews(reviews.filter((_, j) => j !== i)); toast("Reseña eliminada"); renderReviews(); });
    });
  }

  /* =======================================================================
     Configuración de la tienda
     ======================================================================= */
  const PRESETS = [["Libre", "#e2a433", "#0f3a31"], ["Pistacho", "#c9d58b", "#213f2f"], ["Oliva", "#b8c46a", "#2f3b1c"], ["Terracota", "#e7b48f", "#5a2e1c"], ["Lavanda", "#c9c3e6", "#2e2a4f"], ["Miel", "#f0cf7a", "#3d2f12"], ["Menta", "#a9dcc4", "#173c33"]];

  // Acepta "@usuario", "usuario" o el link completo
  const fixUrl = (v, host) => {
    v = String(v || "").trim(); if (!v) return "";
    if (/^https?:\/\//i.test(v)) return v;
    if (v.includes(host)) return "https://" + v.replace(/^\/+/, "");
    return `https://www.${host}/${v.replace(/^@/, "")}`;
  };
  async function renderConfig() {
    const s = await DB.getStore();
    const d = { ...s };
    view.innerHTML = `
      <div class="page-head"><div><h2>Configuración</h2><p class="muted">Datos y aspecto de la tienda. Así se adapta a cada negocio.</p></div></div>
      <form class="editor" id="cfg" novalidate>
        <div class="editor__main">
          <section class="card">
            <h3 class="card__title">Marca</h3>
            <div class="f-row"><label class="f">Nombre de la tienda<input name="name" value="${esc(d.name)}" placeholder="Ej: Dietética La Hoja"></label>
              <label class="f">Nombre corto <small>(en el encabezado)</small><input name="shortName" value="${esc(d.shortName)}" maxlength="16"></label></div>
            <label class="f">Frase <small>(al lado del logo)</small><input name="tagline" value="${esc(d.tagline)}" placeholder="Ej: Almacén natural"></label>
            <div class="photo">
              <div class="photo__preview" id="logoPrev"><img class="photo__img" src="${esc(d.logo || "img/libre/insignia.png")}" alt=""></div>
              <div class="photo__side">
                <label class="drop">${icon("upload", 22)}<b>Subir logo</b><span>PNG o JPG cuadrado. Se optimiza solo.</span><input type="file" accept="image/*" id="logoIn" hidden></label>
                <button type="button" class="btn btn--ghost btn--sm" id="logoReset" ${d.logo ? "" : "hidden"}>Usar el logo de ejemplo</button>
              </div>
            </div>
          </section>
          <section class="card">
            <h3 class="card__title">Colores</h3>
            <div class="presets">${PRESETS.map(([n, a, b]) => `<button type="button" class="preset" data-a="${a}" data-b="${b}" title="${n}"><span style="background:${a}"></span><span style="background:${b}"></span><small>${n}</small></button>`).join("")}</div>
            <div class="f-row">
              <label class="f">Color principal <small>(barra de categorías, botones)</small><span class="color-in"><input type="color" name="colorBrand" value="${esc(d.colorBrand)}"><code>${esc(d.colorBrand)}</code></span></label>
              <label class="f">Color oscuro <small>(pie, botones de compra)</small><span class="color-in"><input type="color" name="colorDark" value="${esc(d.colorDark)}"><code>${esc(d.colorDark)}</code></span></label>
            </div>
          </section>
          <section class="card">
            <h3 class="card__title">Contacto</h3>
            <div class="f-row"><label class="f">WhatsApp <small>(fijo para toda la tienda)</small><input name="whatsapp" value="5492494371168" inputmode="tel" readonly></label>
              <label class="f">Ciudad o zona de envío<input name="city" value="${esc(d.city)}"></label></div>
            <label class="f">Dirección del local<input name="address" value="${esc(d.address)}"></label>
            <label class="f">Horarios<input name="hours" value="${esc(d.hours)}"></label>
            <div class="f-row"><label class="f">Instagram <small>(link del perfil)</small><input name="instagram" value="${esc(d.instagram)}" placeholder="https://www.instagram.com/tudietetica"></label>
              <label class="f">Facebook <small>(link de la página)</small><input name="facebook" value="${esc(d.facebook)}" placeholder="https://www.facebook.com/tudietetica"></label></div>
            <p class="muted small">Se muestran como íconos en el pie de la tienda, junto al de WhatsApp. Si dejás uno vacío, no aparece.</p>
          </section>
          <section class="card">
            <h3 class="card__title">Pedidos sin confirmar</h3>
            <label class="f">Cancelar automáticamente si no se confirman en
              <select name="autoCancelHours" class="select">${[[0, "Nunca"], [6, "6 horas"], [12, "12 horas"], [24, "24 horas"], [48, "48 horas"], [72, "3 días"]].map(([v, l]) => `<option value="${v}" ${Number(d.autoCancelHours) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
            <p class="hint">Un pedido queda "sin confirmar" hasta que te llega el WhatsApp del cliente y lo confirmás en Pedidos.</p>
          </section>
          <section class="card">
            <h3 class="card__title">Envíos</h3>
            <div class="f-row"><label class="f">Costo de envío<span class="money"><i>$</i><input name="shippingCost" type="number" min="0" step="50" value="${d.shippingCost}"></span></label>
              <label class="f">Envío gratis desde<span class="money"><i>$</i><input name="freeShippingFrom" type="number" min="0" step="500" value="${d.freeShippingFrom}"></span></label></div>
          </section>
        </div>
        <aside class="editor__side">
          <section class="card">
            <h3 class="card__title">Vista previa</h3>
            <div class="mini" id="mini"></div>
          </section>
          <div class="editor__actions">
            <button class="btn btn--primary btn--block" type="submit">${icon("check", 18)} Guardar configuración</button>
            <a class="btn btn--ghost btn--block" href="./" target="_blank" rel="noopener">${icon("store", 18)} Ver tienda</a>
            <button class="btn btn--ghost btn--block" type="button" id="cfgDefaults">Volver a los valores de ejemplo</button>
          </div>
        </aside>
      </form>`;
    const f = $("#cfg");
    const drawMini = () => {
      $("#mini").innerHTML = `
        <div class="mini__head"><img src="${esc(d.logo || "img/libre/insignia.png")}" alt=""><b>${esc(d.shortName)}</b><span style="color:${esc(d.colorDark)}">${esc(d.tagline)}</span></div>
        <div class="mini__bar" style="background:${esc(d.colorBrand)}"><span>Todo</span><span>Novedades</span><span>Frutos secos</span></div>
        <div class="mini__body"><div class="mini__card"><i></i><b>Producto</b><span class="mini__btn" style="background:${esc(d.colorDark)}">VER Y PEDIR ›</span></div><div class="mini__card"><i></i><b>Producto</b><span class="mini__btn" style="background:${esc(d.colorDark)}">VER Y PEDIR ›</span></div></div>
        <div class="mini__foot" style="background:${esc(d.colorDark)}"><b>${esc(d.name)}</b><span>${esc(d.address)} · ${esc(d.hours)}</span></div>`;
    };
    drawMini();
    const read = () => {
      ["name", "shortName", "tagline", "whatsapp", "city", "address", "hours", "instagram", "facebook", "colorBrand", "colorDark"].forEach((k) => { d[k] = f[k].value.trim(); });
      d.whatsapp = d.whatsapp.replace(/\D/g, "");
      d.shippingCost = Math.max(0, Math.round(Number(f.shippingCost.value) || 0));
      d.freeShippingFrom = Math.max(0, Math.round(Number(f.freeShippingFrom.value) || 0));
      d.autoCancelHours = Number(f.autoCancelHours.value) || 0;
      $$(".color-in code", f).forEach((c, i) => { c.textContent = i ? d.colorDark : d.colorBrand; });
      drawMini();
    };
    f.addEventListener("input", read);
    $$(".preset").forEach((b) => b.addEventListener("click", () => { f.colorBrand.value = b.dataset.a; f.colorDark.value = b.dataset.b; read(); }));
    $("#logoIn").addEventListener("change", async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { d.logo = await shrinkImage(file, 256); $("#logoPrev img").src = d.logo; $("#logoReset").hidden = false; drawMini(); } catch { toast("No se pudo leer la imagen"); }
    });
    $("#logoReset").addEventListener("click", () => { d.logo = ""; $("#logoPrev img").src = "img/logo-192.png"; $("#logoReset").hidden = true; drawMini(); });
    $("#cfgDefaults").addEventListener("click", async () => {
      if (!confirm("¿Volver la marca, los colores y los datos de contacto a los valores de ejemplo?")) return;
      const def = DB.storeDefaults || {};
      await DB.saveStore({ name: def.name, shortName: def.shortName, tagline: def.tagline, logo: "", colorBrand: def.colorBrand, colorDark: def.colorDark, address: def.address, hours: def.hours });
      paintBrand(); toast("Valores de ejemplo restaurados"); renderConfig();
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); read();
      if (!d.name || !d.shortName) return toast("Completá el nombre de la tienda");
      if (d.whatsapp && d.whatsapp.length < 10) return toast("Revisá el número de WhatsApp");
      await DB.saveStore({ name: d.name, shortName: d.shortName, tagline: d.tagline, logo: d.logo, colorBrand: d.colorBrand, colorDark: d.colorDark,
        whatsapp: d.whatsapp, city: d.city, address: d.address, hours: d.hours, instagram: fixUrl(d.instagram, "instagram.com"), facebook: fixUrl(d.facebook, "facebook.com"), shippingCost: d.shippingCost, freeShippingFrom: d.freeShippingFrom, autoCancelHours: d.autoCancelHours });
      paintBrand();
      toast("Configuración guardada. Recargá la tienda para verla.");
    });
  }

  /* ---------- Arranque ---------- */
  start();
})();
