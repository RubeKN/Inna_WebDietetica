/* Favicon según el tema del navegador: oscuro -> versión clara, claro -> versión oscura */
(() => {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const set = () => {
    document.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
    const l = document.createElement("link"); l.rel = "icon"; l.type = "image/png";
    l.href = (mq.matches ? "img/oui/favicon-light-64.png" : "img/oui/favicon-dark-64.png") + "?v=2";
    document.head.appendChild(l);
  };
  set(); mq.addEventListener?.("change", set);
})();
