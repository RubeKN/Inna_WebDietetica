/* Favicon: el árbol verde siempre (se ve bien en navegador claro y oscuro) */
(() => {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const set = () => {
    document.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
    const l = document.createElement("link"); l.rel = "icon"; l.type = "image/png";
    l.href = "img/raices/fav-light-64.png" + "?v=3";
    document.head.appendChild(l);
  };
  set(); mq.addEventListener?.("change", set);
})();
