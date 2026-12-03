// Prueba de la tienda con el frontend de Sinter sobre WooCommerce:
// compra como cliente, revisa el número de pedido de WooCommerce y el mensaje de WhatsApp.
//   node tienda.mjs   (TIENDA=http://localhost:8080 por defecto)
// Opcional: ORIGINAL=http://localhost:8090 saca las mismas capturas de la web Sinter para comparar.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const TIENDA = process.env.TIENDA ?? "http://localhost:8080";
const ORIGINAL = process.env.ORIGINAL;
const CAPTURAS = new URL("./capturas/", import.meta.url).pathname;
mkdirSync(CAPTURAS, { recursive: true });
const ok = (cond, msg) => { if (!cond) throw new Error("FALLÓ: " + msg); console.log("✓ " + msg); };

const navegador = await chromium.launch();

async function recorrido(base, prefijo, comprar) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const pagina = await ctx.newPage();
  const errores = [];
  pagina.on("pageerror", (e) => errores.push(e.message));
  await pagina.goto(base + "/");
  await pagina.waitForSelector(".card, .pcard");
  await pagina.waitForTimeout(800);
  await pagina.screenshot({ path: `${CAPTURAS}${prefijo}-1-inicio.png` });

  // Producto: Almendras, presentación 500 g
  await pagina.evaluate(() => { location.hash = "#/productos"; });
  await pagina.locator('#app a[href^="#/producto/"]', { hasText: "Almendras Non Pareil" }).first().click();
  await pagina.waitForSelector(".variants");
  await pagina.locator(".variant", { hasText: /^500 g$/ }).click();
  await pagina.screenshot({ path: `${CAPTURAS}${prefijo}-2-producto.png` });
  await pagina.click("#addBtn");
  await pagina.waitForTimeout(400);

  await pagina.evaluate(() => { location.hash = "#/checkout"; });
  await pagina.waitForSelector("#checkoutForm");
  await pagina.fill('input[name="name"]', "Prueba Cliente");
  await pagina.fill('input[name="phone"]', "249 4000000");
  await pagina.fill('input[name="address"]', "Calle Falsa 123");
  await pagina.screenshot({ path: `${CAPTURAS}${prefijo}-3-checkout.png`, fullPage: true });
  if (!comprar) { await ctx.close(); return { errores }; }

  const popup = ctx.waitForEvent("page");
  await pagina.locator("#checkoutForm button.btn--wa").click();
  await popup;
  await pagina.waitForSelector(".success");
  await pagina.screenshot({ path: `${CAPTURAS}${prefijo}-4-gracias.png` });
  const link = await pagina.getAttribute("#waSend", "href");
  const codigo = await pagina.locator(".success__code b").innerText();
  await ctx.close();
  return { errores, link, codigo };
}

const r = await recorrido(TIENDA, "woo", true);
ok(r.errores.length === 0, "sin errores de JavaScript" + (r.errores.length ? ": " + r.errores.join(" | ") : ""));
ok(/^#\d+$/.test(r.codigo), `el código es el número de pedido de WooCommerce (${r.codigo})`);
const mensaje = new URL(r.link).searchParams.get("text");
ok(r.link.startsWith("https://wa.me/"), "el botón abre WhatsApp");
ok(mensaje.includes("Almendras Non Pareil (500 g)") && mensaje.includes("Descuento transferencia"), "el mensaje trae el producto y el descuento");
console.log("\n--- Mensaje de WhatsApp ---\n" + mensaje + "\n---------------------------");

if (ORIGINAL) await recorrido(ORIGINAL, "original", false);
await navegador.close();
console.log("\nTodo OK. Capturas en " + CAPTURAS);
