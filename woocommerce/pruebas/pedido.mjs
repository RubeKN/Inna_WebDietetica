// Prueba de punta a punta: compra como cliente y revisa el mensaje de WhatsApp.
// Requiere la tienda levantada (docker compose up -d) y Playwright:
//   cd woocommerce/pruebas && npm install && npx playwright install chromium
//   node pedido.mjs            (o: TIENDA=http://localhost:8080 node pedido.mjs)
// Guarda capturas en pruebas/capturas/.

import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const TIENDA = process.env.TIENDA ?? "http://localhost:8080";
const CAPTURAS = new URL("./capturas/", import.meta.url).pathname;
mkdirSync(CAPTURAS, { recursive: true });

const ok = (cond, msg) => { if (!cond) throw new Error("FALLÓ: " + msg); console.log("✓ " + msg); };

const navegador = await chromium.launch();
const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });

// 1. Catálogo
await pagina.goto(TIENDA + "/tienda/");
const productos = await pagina.locator("li.product").count();
ok(productos > 0, `la tienda muestra productos (${productos} en la primera página)`);
await pagina.screenshot({ path: CAPTURAS + "1-tienda.png", fullPage: true });

// 2. Producto variable: elegir presentación y agregar
await pagina.goto(TIENDA + "/producto/almendras-non-pareil/");
await pagina.selectOption("select#pa_presentacion", { label: "500 g" });
await pagina.waitForSelector("button.single_add_to_cart_button:not(.disabled)");
await pagina.click("button.single_add_to_cart_button");
await pagina.getByText("Se agregó").first().waitFor();
await pagina.screenshot({ path: CAPTURAS + "2-producto.png", fullPage: true });
ok(true, "agregó Almendras 500 g al carrito");

// 3. Carrito con barra de envío gratis
await pagina.goto(TIENDA + "/carrito/");
ok(await pagina.locator(".inna-envio").isVisible(), "el carrito muestra la barra de envío gratis");
await pagina.screenshot({ path: CAPTURAS + "3-carrito.png", fullPage: true });

// 4. Checkout pagando por transferencia (con descuento)
await pagina.goto(TIENDA + "/finalizar-compra/");
await pagina.fill("#billing_first_name", "Prueba");
await pagina.fill("#billing_last_name", "Cliente");
await pagina.fill("#billing_address_1", "Calle Falsa 123");
await pagina.fill("#billing_city", "Tandil");
await pagina.fill("#billing_postcode", "7000");
await pagina.fill("#billing_phone", "2494000000");
await pagina.fill("#billing_email", "prueba@example.com");
await pagina.selectOption("#billing_state", "B").catch(() => {});
await pagina.check("#payment_method_bacs");
await pagina.waitForSelector(".fee", { timeout: 10000 });
ok(/Descuento transferencia/.test(await pagina.locator(".fee").innerText()), "aplica el descuento por transferencia");
await pagina.screenshot({ path: CAPTURAS + "4-checkout.png", fullPage: true });
await pagina.click("#place_order");

// 5. Pedido recibido con botón de WhatsApp
await pagina.waitForSelector("#inna-wa", { timeout: 20000 });
const link = await pagina.getAttribute("#inna-wa", "href");
const mensaje = new URL(link).searchParams.get("text");
ok(link.startsWith("https://wa.me/"), "el botón abre WhatsApp");
ok(mensaje.includes("Almendras Non Pareil"), "el mensaje incluye el producto");
console.log("\n--- Mensaje de WhatsApp ---\n" + mensaje + "\n---------------------------");
await pagina.screenshot({ path: CAPTURAS + "5-pedido-recibido.png", fullPage: true });

await navegador.close();
console.log("\nTodo OK. Capturas en " + CAPTURAS);
