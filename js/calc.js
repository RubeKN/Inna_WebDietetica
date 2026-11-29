/* =========================================================================
   Calculadora del panel
   Botón en la barra de arriba (al lado del perfil). Se abre flotando,
   se puede mover arrastrando la barra superior y cerrar con la ×.
   Suma, resta, multiplicación, división y porcentaje. También con teclado.
   ========================================================================= */
(() => {
  "use strict";
  const btn = document.getElementById("calcBtn");
  if (!btn) return;
  const POS = "sinter_calc_pos";
  const OPS = { "+": "+", "-": "−", "*": "×", "/": "÷" };

  const el = document.createElement("div");
  el.className = "calc";
  el.hidden = true;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Calculadora");
  el.innerHTML = `
    <div class="calc__bar" data-drag>
      <span class="calc__title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><rect x="8" y="6" width="8" height="3.5" rx=".5"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/></svg> Calculadora</span>
      <button type="button" class="calc__x" data-close aria-label="Cerrar calculadora"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>
    <div class="calc__screen">
      <div class="calc__expr" data-expr>&nbsp;</div>
      <div class="calc__val" data-val>0</div>
    </div>
    <div class="calc__keys">
      <button type="button" data-k="C" class="k-fn">C</button>
      <button type="button" data-k="back" class="k-fn" aria-label="Borrar">⌫</button>
      <button type="button" data-k="%" class="k-fn">%</button>
      <button type="button" data-k="/" class="k-op">÷</button>
      <button type="button" data-k="7">7</button><button type="button" data-k="8">8</button><button type="button" data-k="9">9</button>
      <button type="button" data-k="*" class="k-op">×</button>
      <button type="button" data-k="4">4</button><button type="button" data-k="5">5</button><button type="button" data-k="6">6</button>
      <button type="button" data-k="-" class="k-op">−</button>
      <button type="button" data-k="1">1</button><button type="button" data-k="2">2</button><button type="button" data-k="3">3</button>
      <button type="button" data-k="+" class="k-op">+</button>
      <button type="button" data-k="0" class="k-zero">0</button><button type="button" data-k=".">,</button>
      <button type="button" data-k="=" class="k-eq">=</button>
    </div>
    <button type="button" class="calc__copy" data-copy>Copiar resultado</button>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s);

  /* ---------- Lógica ---------- */
  let tokens = [];      // ej: [12, "+", 3]
  let cur = "0";        // número que se está escribiendo
  let fresh = true;     // el próximo dígito reemplaza a cur
  let lastExpr = "";

  const fmt = (n) => {
    if (!isFinite(n)) return "Error";
    const r = Math.round(n * 1e8) / 1e8;
    return r.toLocaleString("es-AR", { maximumFractionDigits: 8 });
  };
  const show = (s) => String(s).replace(".", ",");
  const evalTokens = (t) => {
    // primero × y ÷, después + y −
    const a = [...t];
    for (let i = 1; i < a.length; i += 2) {
      if (a[i] === "*" || a[i] === "/") {
        const v = a[i] === "*" ? a[i - 1] * a[i + 1] : a[i - 1] / a[i + 1];
        a.splice(i - 1, 3, v); i -= 2;
      }
    }
    let v = a[0];
    for (let i = 1; i < a.length; i += 2) v = a[i] === "+" ? v + a[i + 1] : v - a[i + 1];
    return v;
  };
  const exprText = () => tokens.map((x) => (typeof x === "number" ? fmt(x) : OPS[x])).join(" ");
  const paint = () => {
    $("[data-expr]").innerHTML = (tokens.length ? exprText() : lastExpr) || "&nbsp;";
    const val = cur === "Error" ? "Error" : show(cur);
    const v = $("[data-val]");
    v.textContent = fresh && !tokens.length && cur !== "0" && cur !== "Error" ? fmt(Number(cur)) : val;
    v.classList.toggle("is-long", v.textContent.length > 11);
  };
  const press = (k) => {
    if (cur === "Error" && k !== "C") { cur = "0"; tokens = []; fresh = true; }
    if (/^\d$/.test(k)) {
      if (fresh) { cur = k; fresh = false; } else if (cur.replace(/\D/g, "").length < 15) cur = cur === "0" ? k : cur + k;
      lastExpr = "";
    } else if (k === ".") {
      if (fresh) { cur = "0."; fresh = false; } else if (!cur.includes(".")) cur += ".";
    } else if (k === "back") {
      if (!fresh) cur = cur.length > 1 ? cur.slice(0, -1) : "0";
      if (cur === "-" || cur === "") cur = "0";
    } else if (k === "C") {
      tokens = []; cur = "0"; fresh = true; lastExpr = "";
    } else if (k === "%") {
      // 200 + 10% = 220 · 200 × 10% = 20 · 10% sola = 0,1
      const n = Number(cur);
      const base = tokens.length >= 2 && (tokens[tokens.length - 1] === "+" || tokens[tokens.length - 1] === "-") ? evalTokens(tokens.slice(0, -1)) : 1;
      cur = String(tokens.length >= 2 && base !== 1 ? base * n / 100 : n / 100); fresh = true;
    } else if (OPS[k]) {
      if (fresh && tokens.length && typeof tokens[tokens.length - 1] !== "number") tokens[tokens.length - 1] = k;   // cambiar operación
      else { tokens.push(Number(cur), k); fresh = true; }
      lastExpr = "";
    } else if (k === "=") {
      if (!tokens.length) return paint();
      const all = [...tokens, Number(cur)];
      const r = evalTokens(all);
      lastExpr = exprText() + " " + fmt(Number(cur)) + " =";
      tokens = []; cur = isFinite(r) ? String(Math.round(r * 1e8) / 1e8) : "Error"; fresh = true;
    }
    paint();
  };
  el.addEventListener("click", (e) => {
    const k = e.target.closest("[data-k]");
    if (k) { press(k.dataset.k); return; }
    if (e.target.closest("[data-close]")) close();
    if (e.target.closest("[data-copy]")) {
      const n = cur === "Error" ? "" : String(Math.round(Number(cur) * 100) / 100);
      const done = () => { const b = $("[data-copy]"); b.textContent = "Copiado: " + show(n); setTimeout(() => { b.textContent = "Copiar resultado"; }, 1400); };
      (navigator.clipboard?.writeText(n) || Promise.reject()).then(done).catch(done);
    }
  });

  // Teclado (solo si no se está escribiendo en un campo del panel)
  document.addEventListener("keydown", (e) => {
    if (el.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target; if (t.closest && t.closest("input, textarea, select, [contenteditable]")) return;
    if (t.closest && t.closest(".calc button, #calcBtn") && (e.key === "Enter" || e.key === " ")) return;   // ya lo hace el botón
    const map = { Enter: "=", "=": "=", Backspace: "back", Delete: "C", ",": ".", ".": ".", x: "*", X: "*", "%": "%" };
    let k = /^\d$/.test(e.key) ? e.key : OPS[e.key] ? e.key : map[e.key];
    if (e.key === "Escape") { close(); return; }
    if (!k) return;
    e.preventDefault(); press(k);
    const b = el.querySelector(`[data-k="${CSS.escape(k)}"]`); if (b) { b.classList.add("is-hit"); setTimeout(() => b.classList.remove("is-hit"), 120); }
  });

  /* ---------- Abrir, cerrar y mover ---------- */
  const clamp = (x, y) => {
    const w = el.offsetWidth, h = el.offsetHeight;
    return [Math.min(Math.max(8, x), innerWidth - w - 8), Math.min(Math.max(8, y), innerHeight - h - 8)];
  };
  const place = (x, y) => { [x, y] = clamp(x, y); el.style.left = x + "px"; el.style.top = y + "px"; };
  function open() {
    el.hidden = false; btn.classList.add("on"); btn.setAttribute("aria-expanded", "true");
    let p = null; try { p = JSON.parse(localStorage.getItem(POS)); } catch { /* sin almacenamiento */ }
    if (p) place(p.x, p.y);
    else { const r = btn.getBoundingClientRect(); place(r.right - el.offsetWidth, r.bottom + 10); }
    paint();
  }
  function close() { el.hidden = true; btn.classList.remove("on"); btn.setAttribute("aria-expanded", "false"); btn.focus(); }
  btn.addEventListener("click", () => (el.hidden ? open() : close()));

  const bar = $("[data-drag]");
  bar.addEventListener("pointerdown", (e) => {
    if (e.target.closest("[data-close]")) return;
    const r = el.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId); el.classList.add("is-drag");
    const move = (ev) => place(ev.clientX - dx, ev.clientY - dy);
    const up = () => {
      bar.removeEventListener("pointermove", move); bar.removeEventListener("pointerup", up); el.classList.remove("is-drag");
      try { localStorage.setItem(POS, JSON.stringify({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) })); } catch { /* sin almacenamiento */ }
    };
    bar.addEventListener("pointermove", move); bar.addEventListener("pointerup", up);
  });
  addEventListener("resize", () => { if (!el.hidden) place(parseFloat(el.style.left), parseFloat(el.style.top)); });
})();
