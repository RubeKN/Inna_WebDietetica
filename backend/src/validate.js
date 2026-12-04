"use strict";
// Validaciones simples y estrictas: todo lo que viene del navegador se revisa acá.
const { bad } = require("./errors");

const str = (v, name, { min = 0, max = 200, required = false } = {}) => {
  if (v == null || v === "") { if (required || min > 0) throw bad(`Falta ${name}`); return ""; }
  if (typeof v !== "string") throw bad(`${name} no es válido`);
  const s = v.trim();
  if (s.length < min) throw bad(`Falta ${name}`);
  if (s.length > max) throw bad(`${name} es demasiado largo (máximo ${max} caracteres)`);
  return s;
};
const int = (v, name, { min = 0, max = 1e9, nullable = false } = {}) => {
  if (v == null || v === "") { if (nullable) return null; throw bad(`Falta ${name}`); }
  const n = Number(v);
  if (!Number.isFinite(n) || Math.round(n) !== n) throw bad(`${name} tiene que ser un número entero`);
  if (n < min || n > max) throw bad(`${name} fuera de rango`);
  return n;
};
const num = (v, name, { min = 0, max = 1e9 } = {}) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`${name} no es válido`);
  return n;
};
const oneOf = (v, list, name) => { if (!list.includes(v)) throw bad(`${name} no es válido`); return v; };
const slugId = (v, name) => { const s = str(v, name, { min: 1, max: 60 }); if (!/^[a-z0-9-]+$/.test(s)) throw bad(`${name} no es válido`); return s; };
const color = (v, name) => { if (v == null || v === "") return null; if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v)) throw bad(`${name} no es un color válido`); return v.toLowerCase(); };
const url = (v, name) => {
  const s = str(v, name, { max: 300 }); if (!s) return "";
  let u; try { u = new URL(s); } catch { throw bad(`${name} no es un link válido`); }
  if (!/^https?:$/.test(u.protocol)) throw bad(`${name} no es un link válido`);
  return u.toString();
};
const arr = (v, name, { max = 100 } = {}) => { if (!Array.isArray(v)) throw bad(`${name} no es válido`); if (v.length > max) throw bad(`${name}: demasiados elementos`); return v; };
const phoneDigits = (v) => String(v || "").replace(/\D/g, "");

module.exports = { str, int, num, oneOf, slugId, color, url, arr, phoneDigits };
