"use strict";
// Configuración por variables de entorno (ver backend/.env.example)
const path = require("node:path");

const env = process.env;

function trustProxy(valor) {
  if (!valor || valor === "0") return false;
  if (valor === "1") return "loopback,172.16.0.0/12";   // la misma máquina y las redes de Docker
  return valor;
}
const isProd = env.NODE_ENV === "production";

const config = {
  isProd,
  port: Number(env.PORT) || 3000,
  host: env.HOST || "127.0.0.1",
  databaseUrl: env.DATABASE_URL || "postgres://sinter:sinter_dev@localhost:5432/sinter_dev",
  // Modo demo: muestra las credenciales de prueba y permite "Restablecer demo". Nunca en producción real.
  demo: env.DEMO === "1",
  // Detrás de un proxy (Cloudflare Tunnel, Nginx, Caddy): solo se le cree X-Forwarded-For a lo que
  // llega desde la propia máquina o la red de Docker (donde corre el proxy). Así la IP del cliente es
  // la que agregó el proxy, y nadie puede inventarse otra para saltear los límites de pedidos e ingresos.
  // TRUST_PROXY=1 -> esas redes. También acepta una lista propia (ej. "loopback,10.0.0.5").
  trustProxy: trustProxy(env.TRUST_PROXY),
  // Cookies seguras (solo HTTPS). En producción siempre.
  secureCookies: isProd || env.SECURE_COOKIES === "1",
  sessionDays: Number(env.SESSION_DAYS) || 7,
  marca: env.MARCA || "",
  // La tienda ya armada para una marca (node scripts/armar-tienda.mjs <marca>). En Docker: /app/sitio
  siteRoot: path.resolve(env.SITE_ROOT || path.join(__dirname, "..", "..", ".sitio", env.MARCA || "oui")),
  uploadsDir: path.resolve(env.UPLOADS_DIR || path.join(__dirname, "..", "uploads")),
  maxUploadBytes: 3 * 1024 * 1024,
};

if (isProd && config.demo) {
  console.warn("[aviso] DEMO=1 en producción: cualquiera puede ver las credenciales de prueba.");
}

module.exports = config;
