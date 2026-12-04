"use strict";
// Configuración por variables de entorno (ver backend/.env.example)
const path = require("node:path");

const env = process.env;
const isProd = env.NODE_ENV === "production";

const config = {
  isProd,
  port: Number(env.PORT) || 3000,
  host: env.HOST || "127.0.0.1",
  databaseUrl: env.DATABASE_URL || "postgres://sinter:sinter_dev@localhost:5432/sinter_dev",
  // Modo demo: muestra las credenciales de prueba y permite "Restablecer demo". Nunca en producción real.
  demo: env.DEMO === "1",
  // Detrás de un proxy (Nginx/Caddy) para tomar la IP real del cliente
  trustProxy: env.TRUST_PROXY === "1",
  // Cookies seguras (solo HTTPS). En producción siempre.
  secureCookies: isProd || env.SECURE_COOKIES === "1",
  sessionDays: Number(env.SESSION_DAYS) || 7,
  siteRoot: path.resolve(__dirname, "..", ".."),               // la tienda (index.html, css, js, img)
  uploadsDir: path.resolve(env.UPLOADS_DIR || path.join(__dirname, "..", "uploads")),
  maxUploadBytes: 3 * 1024 * 1024,
};

if (isProd && config.demo) {
  console.warn("[aviso] DEMO=1 en producción: cualquiera puede ver las credenciales de prueba.");
}

module.exports = config;
