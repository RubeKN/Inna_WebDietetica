// Prueba del panel de inna: entra como administrador y abre todas las pantallas.
// Correrla antes y después de actualizar WordPress o WooCommerce.
//   node panel.mjs   (TIENDA=http://localhost:8080, USUARIO=admin, CLAVE=admin por defecto)
import { chromium } from "playwright";

const TIENDA = process.env.TIENDA ?? "http://localhost:8080";
const ok = (cond, msg) => { if (!cond) throw new Error("FALLÓ: " + msg); console.log("✓ " + msg); };

// Las secciones del panel (mu-plugins/inna-panel.php) y lo que usa cada una de WooCommerce
const PANTALLAS = [
  "admin.php?page=inna-inicio",
  "edit.php?post_type=product",
  "post-new.php?post_type=product",
  "admin.php?page=inna-precios",
  "admin.php?page=inna-ofertas",
  "admin.php?page=wc-orders",
  "admin.php?page=inna-clientes",
  "admin.php?page=inna-categorias",
  "admin.php?page=inna-etiquetas",
  "admin.php?page=inna-portada",
  "admin.php?page=inna-resenas",
  "admin.php?page=inna-config"
];
// Lo que el comercio no tiene que ver: tiene que llevarlo de vuelta al panel
const BLOQUEADAS = ["plugins.php", "themes.php", "options-general.php", "admin.php?page=wc-settings", "users.php"];

const navegador = await chromium.launch();
const pagina = await navegador.newPage();
const errores = [];
pagina.on("pageerror", (e) => errores.push(e.message));

await pagina.goto(TIENDA + "/wp-login.php");
await pagina.fill("#user_login", process.env.USUARIO ?? "admin");
await pagina.fill("#user_pass", process.env.CLAVE ?? "admin");
await pagina.click("#wp-submit");
await pagina.waitForURL(/inna-inicio/);
ok(true, "entra al panel y abre Inicio");

for (const ruta of PANTALLAS) {
  const r = await pagina.goto(`${TIENDA}/wp-admin/${ruta}`);
  const texto = await pagina.locator("body").innerText();
  ok(r.status() === 200 && pagina.url().includes(ruta.split("&")[0]) && !/Fatal error|Warning:|Ha habido un error crítico/.test(texto),
    `abre ${ruta}`);
  ok(await pagina.locator("#adminmenu .inna-ico").count() >= 10, `  con el menú de inna`);
}
for (const ruta of BLOQUEADAS) {
  await pagina.goto(`${TIENDA}/wp-admin/${ruta}`);
  ok(!pagina.url().includes(ruta), `bloquea ${ruta}`);
}
ok(errores.length === 0, "sin errores de JavaScript" + (errores.length ? ": " + errores.join(" | ") : ""));
await navegador.close();
console.log("\nPanel OK.");
