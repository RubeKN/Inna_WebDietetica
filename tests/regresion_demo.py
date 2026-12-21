"""Regresión de la demo (Fase 0) en Chrome headless.

Recorre el flujo mínimo de CLAUDE.md sección 9 y falla si hay errores de consola:
  1. La tienda carga el catálogo.
  2. Ficha: presentación + gramos sueltos al carrito.
  3. Checkout: pedido con código y botón de WhatsApp.
  4. Panel: ingreso demo, productos y pedidos (con el pedido recién hecho).
  5. Caja de mostrador: cobro con ticket y leyenda legal.
  6. "Restablecer demo" sigue existiendo.

Uso (con el sitio servido en http://localhost:8000):
  python3 -m http.server 8000 &
  python3 tests/regresion_demo.py [--base http://localhost:8000] [--chrome /usr/bin/google-chrome]
"""
import argparse
import re
import sys

from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://localhost:8000")
ap.add_argument("--chrome", default=None, help="Ruta a un Chrome instalado (opcional)")
args = ap.parse_args()
BASE = args.base.rstrip("/")

errores = []


def es_externo(m):
    # Recursos de terceros (ej. Google Fonts) que pueden no cargar sin internet: no son regresiones.
    url = (m.location or {}).get("url", "") or ""
    return m.text.startswith("Failed to load resource") and url and not url.startswith(BASE)


def vigilar(page, nombre):
    page.on("console", lambda m: m.type == "error" and not es_externo(m) and errores.append(f"[{nombre}] consola: {m.text}"))
    page.on("pageerror", lambda e: errores.append(f"[{nombre}] excepción: {e}"))


def paso(msg):
    print("  ok  " + msg)


with sync_playwright() as p:
    browser = p.chromium.launch(**({"executable_path": args.chrome} if args.chrome else {}))
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    ctx.add_init_script("window.open = () => null;")  # el checkout abre WhatsApp en otra pestaña

    # 1. Catálogo
    page = ctx.new_page()
    vigilar(page, "tienda")
    page.goto(BASE + "/index.html")        # la tienda siempre abre en el inicio: se navega desde ahí
    page.wait_for_selector("#app > *")

    def ir(ruta):
        page.wait_for_timeout(200)
        page.evaluate("(r) => { location.hash = '#/' + r; }", ruta)

    ir("productos")
    page.wait_for_selector(".pcard, .card", timeout=15000)
    n = page.locator("a[href^='#/producto/']").count()
    assert n > 10, f"el catálogo muestra pocos productos ({n})"
    paso(f"catálogo cargado ({n} enlaces a productos)")

    # 2. Presentación al carrito (Mix Energético, id 3)
    ir("producto/3")
    page.wait_for_selector("#addBtn")
    page.locator("[data-v='1']").click()   # 500 g
    page.locator("#addBtn").click()
    paso("presentación 500 g agregada")

    # Gramos sueltos (Almendras, id 1)
    ir("producto/1")
    page.wait_for_selector("#addBtn")
    suelto = page.locator("[data-v='-1']")
    assert suelto.count() == 1, "no aparece la opción de venta suelta"
    suelto.click()
    page.fill("#gInput", "350")
    page.press("#gInput", "Enter")
    page.locator("#addBtn").click()
    carrito = page.evaluate("JSON.parse(localStorage.getItem('sinter_cart') || '[]')")
    assert len(carrito) == 2, f"el carrito debería tener 2 líneas: {carrito}"
    paso("350 g sueltos agregados; carrito con 2 líneas")

    # 3. Checkout
    ir("checkout")
    page.wait_for_selector("#checkoutForm")
    page.fill("input[name=name]", "Prueba Regresión")
    page.fill("input[name=phone]", "249 1234567")
    page.fill("input[name=address]", "Calle Falsa 123")
    page.locator("#checkoutForm button.btn--wa").click()
    page.wait_for_selector(".success__code b", timeout=10000)
    codigo = page.locator(".success__code b").inner_text().strip()
    assert re.match(r"^S[0-9A-Z]{6}$", codigo), f"código de pedido raro: {codigo}"
    wa = page.locator("a.btn--wa").get_attribute("href")
    assert wa and wa.startswith("https://wa.me/"), "no está el botón de WhatsApp"
    paso(f"pedido {codigo} registrado y botón de WhatsApp presente")

    # 4. Panel
    adm = ctx.new_page()
    vigilar(adm, "panel")
    adm.goto(BASE + "/admin.html")
    adm.wait_for_selector("#loginForm", state="visible")
    adm.locator("#fillDemo").click()
    adm.locator("#loginForm [type=submit]").click()
    adm.wait_for_selector("#shell:not([hidden])")
    paso("ingreso demo al panel")

    adm.goto(BASE + "/admin.html#/productos")
    adm.wait_for_function("document.querySelector('#view') && document.querySelector('#view').innerText.includes('Almendras')", timeout=10000)
    paso("panel lista productos")

    adm.goto(BASE + "/admin.html#/pedidos")
    adm.wait_for_function(f"document.querySelector('#view') && document.querySelector('#view').innerText.includes('{codigo}')", timeout=10000)
    paso(f"panel lista pedidos (incluye {codigo})")

    # Caja de mostrador (Fase 3): cobro, ticket con leyenda legal, stock en el acto
    adm.goto(BASE + "/admin.html#/caja")
    adm.wait_for_selector("#posQ")
    antes = adm.evaluate("DB.getProducts().then((ps) => ps.find((p) => p.id === 3).stock)")
    adm.fill("#posQ", "mix energ")
    adm.press("#posQ", "Enter")            # suelto: pide el peso
    adm.wait_for_selector("#pesoG")
    adm.fill("#pesoG", "250")
    adm.press("#pesoG", "Enter")
    adm.fill("#posPaga", "20000")          # efectivo con vuelto
    adm.keyboard.press("F2")
    adm.wait_for_selector("#ticketModal")
    ticket = adm.inner_text("#ticketPrint").upper()
    assert "DOCUMENTO NO VÁLIDO COMO FACTURA" in ticket, "el ticket no tiene la leyenda legal"
    despues = adm.evaluate("DB.getProducts().then((ps) => ps.find((p) => p.id === 3).stock)")
    assert despues == antes - 1, f"la caja no bajó el stock ({antes} -> {despues})"
    assert "VUELTO" in ticket, "el ticket no muestra el vuelto"
    adm.locator("#ticketClose").click()
    paso("caja: cobro, ticket con 'Documento no válido como factura' y stock descontado")

    # Pedido web cobrado en la caja: el stock baja recién ahí y no se cobra dos veces
    alm = "DB.getProducts().then((ps) => ps.find((p) => p.id === 1).stock)"
    antes = adm.evaluate(alm)
    adm.locator("#posPedidos").click()
    pend = adm.evaluate("DB.listOrders().then((os) => os.find((o) => o.id === 'SWEB03'))")
    assert not pend.get("stockApplied"), "un pedido sin cobrar no debería tocar el stock"
    adm.locator("[data-cargar='SWEB03']").click()
    adm.locator("[data-pay='Cuenta DNI']").click()
    adm.locator("#posCobrar").click()
    adm.wait_for_selector("#ticketModal")
    despues = adm.evaluate(alm)
    assert abs((antes - despues) - 1.4) < 0.001, f"350 g deberían descontar 1,4 ({antes} -> {despues})"
    ped = adm.evaluate("DB.listOrders().then((os) => os.find((o) => o.id === 'SWEB03'))")
    assert ped["status"] == "entregado" and ped["ventaLocal"], "el pedido no quedó ligado a la venta"
    adm.locator("#ticketClose").click()
    paso("caja: pedido web cobrado, stock exacto por peso y pedido entregado")

    # Local vs online: la venta del local no aparece en Pedidos; ventas del local y cierre
    adm.goto(BASE + "/admin.html#/ventas-local")
    adm.wait_for_selector("#vlTabs")
    assert adm.locator("[data-void]").count() >= 1, "el dueño no ve el botón Anular"
    adm.goto(BASE + "/admin.html#/cierre")
    adm.wait_for_selector("#ciContado")
    adm.fill("#ciContado", "0")
    adm.locator("#ciCerrar").click()
    adm.locator("dialog .btn--primary").click()
    adm.wait_for_selector("#ticketModal")
    adm.locator("#ticketClose").click()
    paso("ventas del local y cierre de caja")

    # Cajero: entra directo a la caja y no ve precios ni configuración
    adm.locator("#logoutBtn").click()
    adm.wait_for_selector("#loginForm", state="visible")
    adm.locator("#fillCajero").click()
    adm.locator("#loginForm [type=submit]").click()
    adm.wait_for_selector("#posQ")
    assert adm.locator('.side__link[data-sec="productos"]').count() == 0, "el cajero ve Productos"
    adm.locator("#logoutBtn").evaluate("b => b.click()")
    adm.wait_for_selector("#loginForm", state="visible")
    adm.locator("#fillDemo").click()
    adm.locator("#loginForm [type=submit]").click()
    adm.wait_for_selector("#shell:not([hidden])")
    paso("cajero: entra a la caja y no ve el catálogo")

    # 5. Restablecer demo
    assert adm.locator("#resetDemo").count() == 1, "no está el botón Restablecer demo"
    paso("botón Restablecer demo presente")

    browser.close()

if errores:
    print("\nErrores de consola:")
    for e in errores:
        print("  - " + e)
    sys.exit(1)
print("Regresión de la demo: OK (sin errores de consola)")
