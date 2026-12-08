#!/usr/bin/env node
// Arma la tienda de una marca: el código compartido (index.html, admin.html, css, js, img)
// + lo propio de la marca (marcas/<marca>/). Lo usan Docker, Vercel, las pruebas y `make vista`.
//
//   node scripts/armar-tienda.mjs <marca> [carpeta-salida]      (salida por defecto: .sitio/<marca>)
//   node scripts/armar-tienda.mjs --todas                       (arma todas, para revisar que ninguna se rompa)
//
// Qué hace:
//   1. Copia lo compartido a la salida.
//   2. Copia encima marcas/<marca>/sitio/ (css, img y js propios de la marca).
//   3. Escribe js/marca.js con marcas/<marca>/marca.json (lo leen data.js, db.js, app.js y admin.js).
//   4. Completa index.html y admin.html:  {{campo.del.json}}  y  {{{archivo-de-la-marca.html}}}
// Sin dependencias: solo Node 22.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COMPARTIDO = ["index.html", "admin.html", "css", "js", "img"];
const PLANTILLAS = ["index.html", "admin.html"];

export function marcasDisponibles() {
  return fs.readdirSync(path.join(RAIZ, "marcas"), { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(RAIZ, "marcas", d.name, "marca.json")))
    .map((d) => d.name).sort();
}

const escHTML = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function valor(obj, ruta, archivo) {
  const v = ruta.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
  if (v == null || typeof v === "object") throw new Error(`${archivo}: falta "${ruta}" en marca.json`);
  return v;
}

export function armar(marca, salida = path.join(RAIZ, ".sitio", marca)) {
  if (!/^[a-z0-9-]+$/.test(marca || "")) throw new Error(`Marca no válida: "${marca}" (usá minúsculas, números y guiones)`);
  const dirMarca = path.join(RAIZ, "marcas", marca);
  if (!fs.existsSync(path.join(dirMarca, "marca.json"))) {
    throw new Error(`No existe marcas/${marca}/marca.json. Marcas disponibles: ${marcasDisponibles().join(", ")}`);
  }
  const config = JSON.parse(fs.readFileSync(path.join(dirMarca, "marca.json"), "utf8"));
  if (config.id !== marca) throw new Error(`marcas/${marca}/marca.json: "id" tiene que ser "${marca}"`);

  salida = path.resolve(salida);
  if (salida === RAIZ || RAIZ.startsWith(salida + path.sep)) throw new Error("La salida no puede ser la raíz del repo");
  fs.rmSync(salida, { recursive: true, force: true });
  fs.mkdirSync(salida, { recursive: true });

  for (const f of COMPARTIDO) fs.cpSync(path.join(RAIZ, f), path.join(salida, f), { recursive: true });
  const propio = path.join(dirMarca, "sitio");
  if (fs.existsSync(propio)) fs.cpSync(propio, salida, { recursive: true });

  // Versión para que el navegador no use una copia vieja cuando cambia la marca
  const version = crypto.createHash("sha256").update(JSON.stringify(config)).digest("hex").slice(0, 8);
  const datos = { ...config, version };
  fs.writeFileSync(path.join(salida, "js", "marca.js"),
    `// Generado por scripts/armar-tienda.mjs desde marcas/${marca}/marca.json. No editar a mano.\n` +
    `window.MARCA = ${JSON.stringify(config, null, 2)};\n`);

  for (const f of PLANTILLAS) {
    let html = fs.readFileSync(path.join(salida, f), "utf8");
    html = html.replace(/\{\{\{([a-z0-9._-]+)\}\}\}/g, (_, archivo) => {
      const p = path.join(dirMarca, archivo);
      if (!fs.existsSync(p)) throw new Error(`${f}: falta marcas/${marca}/${archivo}`);
      return fs.readFileSync(p, "utf8").replace(/\n$/, "");
    });
    html = html.replace(/\{\{([a-zA-Z0-9_.]+)\}\}/g, (_, ruta) => escHTML(valor(datos, ruta, f)));
    if (/\{\{|\}\}/.test(html)) throw new Error(`${f}: quedó una marca {{...}} sin completar`);
    fs.writeFileSync(path.join(salida, f), html);
  }
  return salida;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [marca, salida] = process.argv.slice(2);
    if (!marca) throw new Error("Falta la marca. Uso: node scripts/armar-tienda.mjs <marca> [salida]  ·  en Vercel: variable de entorno MARCA" +
      "  ·  marcas: " + marcasDisponibles().join(", "));
    if (marca === "--todas") {
      for (const m of marcasDisponibles()) console.log(`${m}: ${path.relative(RAIZ, armar(m))}`);
    } else {
      console.log(`Tienda "${marca}" armada en ${path.relative(process.cwd(), armar(marca, salida)) || "."}`);
    }
  } catch (e) {
    console.error("Error: " + e.message);
    process.exit(1);
  }
}
