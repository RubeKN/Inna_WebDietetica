"use strict";
// Cada marca se arma completa y sin referencias rotas (no necesita base de datos).
// Si agregás una marca en marcas/<marca>/, esta prueba la revisa sola.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const RAIZ = path.join(__dirname, "..", "..");
const SCRIPT = path.join(RAIZ, "scripts", "armar-tienda.mjs");
const marcas = fs.readdirSync(path.join(RAIZ, "marcas")).filter((m) => fs.existsSync(path.join(RAIZ, "marcas", m, "marca.json")));

test("hay al menos una marca", () => assert.ok(marcas.length > 0));

for (const marca of marcas) {
  test(`marca ${marca}: se arma y todo lo que usa existe`, () => {
    const salida = path.join(os.tmpdir(), `sinter-marca-${marca}`);
    execFileSync(process.execPath, [SCRIPT, marca, salida], { stdio: "pipe" });
    const cfg = JSON.parse(fs.readFileSync(path.join(RAIZ, "marcas", marca, "marca.json"), "utf8"));

    for (const campo of ["nombre", "nombreCorto", "whatsapp", "demo", "tienda", "visita", "nosotros", "html"]) {
      assert.ok(cfg[campo] != null, `marca.json sin "${campo}"`);
    }
    assert.match(cfg.whatsapp, /^\d{10,15}$/, "whatsapp: solo números, con código de país");
    assert.equal(cfg.demo.clave, `${marca}_demo_db`, "demo.clave: cada marca guarda su demo aparte");

    // index.html y admin.html completos, y cada archivo local que nombran existe
    for (const f of ["index.html", "admin.html"]) {
      const html = fs.readFileSync(path.join(salida, f), "utf8");
      assert.doesNotMatch(html, /\{\{|\}\}/, `${f}: quedó algo sin completar`);
      for (const [, ref] of html.matchAll(/(?:src|href)="((?:img|css|js)\/[^"?#]+)/g)) {
        assert.ok(fs.existsSync(path.join(salida, ref)), `${f} usa ${ref} y no existe`);
      }
    }
    // Imágenes que usa el JavaScript (marca.json)
    const imgs = JSON.stringify(cfg).match(/img\/[A-Za-z0-9/_.-]+\.(png|jpe?g|webp|gif|svg)/g) || [];
    for (const ref of imgs) assert.ok(fs.existsSync(path.join(salida, ref)), `marca.json usa ${ref} y no existe`);
    // Estilo propio de la marca en la tienda y en el panel
    assert.ok(fs.existsSync(path.join(salida, "css", `${marca}.css`)), `falta marcas/${marca}/sitio/css/${marca}.css`);
    assert.ok(fs.existsSync(path.join(salida, "css", "panel-marca.css")), `falta marcas/${marca}/sitio/css/panel-marca.css`);
  });
}

test("el armado rechaza marcas que no existen o con nombres raros", () => {
  for (const m of ["no-existe", "../etc", ""]) {
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, m, path.join(os.tmpdir(), "sinter-x")], { stdio: "pipe" }));
  }
});
