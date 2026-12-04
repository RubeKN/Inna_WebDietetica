"use strict";
// Contraseñas (scrypt), sesiones (cookie httpOnly) y protección CSRF.
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { query } = require("./db");
const config = require("./config");
const { HttpError } = require("./errors");

const scrypt = promisify(crypto.scrypt);
const N = 16384, R = 8, P = 1, KEYLEN = 64;

async function hashPassword(pass) {
  if (typeof pass !== "string" || pass.length < 8) throw new HttpError(400, "La contraseña tiene que tener al menos 8 caracteres");
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pass, salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}
async function verifyPassword(pass, stored) {
  const [alg, n, r, p, saltB64, keyB64] = String(stored || "").split("$");
  if (alg !== "scrypt" || !keyB64) return false;
  const key = Buffer.from(keyB64, "base64");
  const test = await scrypt(String(pass || ""), Buffer.from(saltB64, "base64"), key.length, { N: Number(n), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(key, test);
}
// Hash de una contraseña falsa: se compara igual cuando el usuario no existe (mismo tiempo de respuesta)
let dummyHash = null;
const getDummy = async () => (dummyHash ||= await hashPassword("x".repeat(16)));

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const COOKIE = "sid";

async function createSession(reply, user, req) {
  const token = crypto.randomBytes(32).toString("base64url");
  const csrf = crypto.randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + config.sessionDays * 86400000);
  await query("INSERT INTO sessions(token_hash, user_id, csrf, expires_at, ip, user_agent) VALUES ($1,$2,$3,$4,$5,$6)",
    [sha256(token), user.id, csrf, expires, req.ip, String(req.headers["user-agent"] || "").slice(0, 200)]);
  reply.setCookie(COOKIE, token, { path: "/", httpOnly: true, sameSite: "strict", secure: config.secureCookies, expires });
  return csrf;
}
async function endSession(req, reply) {
  const token = req.cookies?.[COOKIE];
  if (token) await query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  reply.clearCookie(COOKIE, { path: "/" });
}
async function sessionFor(req) {
  const token = req.cookies?.[COOKIE];
  if (!token || token.length > 100) return null;
  const { rows } = await query(
    `SELECT s.csrf, u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`, [sha256(token)]);
  return rows[0] || null;
}

// Fuerza bruta: 5 intentos fallidos en 15 minutos para un email lo bloquea por un rato
async function tooManyAttempts(email) {
  const { rows } = await query("SELECT count(*)::int AS n FROM login_attempts WHERE email = $1 AND NOT ok AND at > now() - interval '15 minutes'", [email]);
  return rows[0].n >= 5;
}
const logAttempt = (email, ip, ok) => query("INSERT INTO login_attempts(email, ip, ok) VALUES ($1,$2,$3)", [email, ip, ok]);

// Para rutas del panel: exige sesión y, en cambios, el token CSRF y el mismo origen
async function requireUser(req) {
  const s = await sessionFor(req);
  if (!s) throw new HttpError(401, "Tu sesión terminó. Volvé a ingresar.", "unauthorized");
  if (!["GET", "HEAD"].includes(req.method)) {
    const tok = req.headers["x-csrf-token"];
    if (typeof tok !== "string" || tok.length !== s.csrf.length || !crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(s.csrf))) {
      throw new HttpError(403, "Solicitud no válida. Recargá la página.", "csrf");
    }
    const origin = req.headers.origin;
    if (origin) {
      let host = ""; try { host = new URL(origin).host; } catch { /* origen inválido */ }
      if (host !== req.headers.host) throw new HttpError(403, "Origen no permitido", "origin");
    }
  }
  req.user = { id: s.id, email: s.email, name: s.name, role: s.role };
}

module.exports = { hashPassword, verifyPassword, getDummy, createSession, endSession, sessionFor, tooManyAttempts, logAttempt, requireUser, COOKIE };
