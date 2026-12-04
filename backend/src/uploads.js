"use strict";
// Imágenes que llegan del panel como data URL: se validan y se guardan como archivo.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const config = require("./config");
const { bad } = require("./errors");

const TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
// Firma real del archivo (no alcanza con lo que dice el data URL)
const MAGIC = {
  png: (b) => b.length > 8 && b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG",
  jpg: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
  gif: (b) => b.length > 6 && b.toString("ascii", 0, 3) === "GIF",
};

function saveDataUrl(dataUrl) {
  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m || !TYPES[m[1]]) throw bad("Formato de imagen no permitido (usá JPG, PNG o WEBP)");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > config.maxUploadBytes) throw bad("La imagen es demasiado pesada (máximo 3 MB)");
  const ext = TYPES[m[1]];
  if (!MAGIC[ext](buf)) throw bad("El archivo no es una imagen válida");
  const name = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 32) + "." + ext;
  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const file = path.join(config.uploadsDir, name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, buf, { mode: 0o644 });
  return "/uploads/" + name;
}

// Valor de imagen aceptable: vacío, archivo propio, data URL (se guarda) o https
function image(v, name = "La imagen") {
  if (v == null || v === "") return "";
  if (typeof v !== "string") throw bad(`${name} no es válida`);
  if (v.startsWith("data:")) return saveDataUrl(v);
  if (/^(\/uploads\/[a-f0-9]{32}\.(png|jpg|webp|gif)|img\/[a-z0-9/_.-]+\.(png|jpg|jpeg|webp|gif|svg))$/i.test(v) && !v.includes("..")) return v;
  if (/^https:\/\/[^\s"'<>]+$/.test(v) && v.length < 500) return v;
  throw bad(`${name} no es válida`);
}

module.exports = { image, saveDataUrl };
