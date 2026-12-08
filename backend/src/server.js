"use strict";
// Servidor de la tienda: sirve la tienda y el panel, y expone la API.
const path = require("node:path");
const fs = require("node:fs");
const Fastify = require("fastify");
const config = require("./config");
const { pool } = require("./db");
const { migrate } = require("./migrate");
const { publicRoutes, adminRoutes } = require("./routes/api");
const orders = require("./services/orders");

// Archivos de la tienda que se pueden servir (nunca backend/, .git, etc.)
const PUBLIC_FILE = /^\/(index\.html|admin\.html|(css|js|img)\/[A-Za-z0-9/_.-]+)$/;

function securityHeaders(reply) {
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("X-Frame-Options", "DENY");
  reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
  reply.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  reply.header("Content-Security-Policy", [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob: https:", "connect-src 'self'",
    "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"].join("; "));
  if (config.secureCookies) reply.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

async function build({ logger = !config.isProd ? false : true } = {}) {
  const app = Fastify({ logger, trustProxy: config.trustProxy, bodyLimit: 4 * 1024 * 1024 });

  await app.register(require("@fastify/cookie"));
  await app.register(require("@fastify/rate-limit"), { global: false });

  app.addHook("onSend", async (req, reply, payload) => { securityHeaders(reply); return payload; });

  // Errores: mensaje claro para el usuario, sin detalles internos
  app.setErrorHandler((err, req, reply) => {
    if (err.statusCode === 429 && !err.expose) return reply.code(429).send({ error: "Demasiados intentos. Esperá un momento y probá de nuevo.", code: "rate_limited" });
    if (err.validation || err.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE" || err.statusCode === 415) return reply.code(400).send({ error: "Datos no válidos", code: "invalid" });
    if (err.code === "FST_ERR_CTP_BODY_TOO_LARGE") return reply.code(413).send({ error: "Los datos son demasiado grandes", code: "too_large" });
    if (err.expose) return reply.code(err.statusCode).send({ error: err.message, code: err.code });
    if (err.code === "23503") return reply.code(409).send({ error: "Ese dato está en uso y no se puede borrar", code: "in_use" });
    req.log?.error?.(err);
    if (!config.isProd) console.error(err);
    return reply.code(500).send({ error: "Ocurrió un error. Probá de nuevo.", code: "server_error" });
  });

  await app.register(publicRoutes);
  await app.register(adminRoutes);

  // La tienda en modo servidor: activa el adaptador de la API
  app.get("/js/config.js", async (req, reply) => {
    reply.type("application/javascript").header("Cache-Control", "no-store");
    const demo = config.demo ? `window.SINTER_DEMO = true;\n` : "";
    return `window.SINTER_BACKEND = "/api";\n${demo}`;
  });

  // Archivos subidos (imágenes de productos, logo, banners)
  app.get("/uploads/:file", async (req, reply) => {
    const f = req.params.file;
    if (!/^[a-f0-9]{32}\.(png|jpg|webp|gif)$/.test(f)) return reply.code(404).send({ error: "No encontrado" });
    const file = path.join(config.uploadsDir, f);
    if (!fs.existsSync(file)) return reply.code(404).send({ error: "No encontrado" });
    reply.header("Cache-Control", "public, max-age=31536000, immutable");
    return reply.type({ png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" }[f.split(".").pop()]).send(fs.createReadStream(file));
  });

  // Tienda y panel: solo archivos de una lista cerrada (nunca backend/, .git, .env...)
  const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "application/javascript; charset=utf-8",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", ico: "image/x-icon" };
  if (!fs.existsSync(path.join(config.siteRoot, "js", "marca.js"))) {
    throw new Error(`No está armada la tienda en ${config.siteRoot}. Corré: node scripts/armar-tienda.mjs ${config.marca || "<marca>"}`);
  }
  const root = fs.realpathSync(config.siteRoot);
  const serveFile = (rel, reply) => {
    const ext = rel.split(".").pop().toLowerCase();
    const file = path.join(root, rel);
    let real; try { real = fs.realpathSync(file); } catch { return reply.code(404).send({ error: "No encontrado" }); }
    if (!TYPES[ext] || !real.startsWith(root + path.sep) || real.includes(`${path.sep}backend${path.sep}`) || !fs.statSync(real).isFile()) {
      return reply.code(404).send({ error: "No encontrado" });
    }
    reply.header("Cache-Control", /\.(css|js|html)$/.test(rel) ? "public, max-age=0, must-revalidate" : "public, max-age=86400");
    return reply.type(TYPES[ext]).send(fs.createReadStream(real));
  };
  app.get("/", (req, reply) => serveFile("index.html", reply));
  app.get("/admin", (req, reply) => serveFile("admin.html", reply));
  app.get("/*", (req, reply) => {
    let p; try { p = decodeURIComponent(req.url.split("?")[0]); } catch { return reply.code(404).send({ error: "No encontrado" }); }
    if (!PUBLIC_FILE.test(p) || p.includes("..") || p.includes("\\")) return reply.code(404).send({ error: "No encontrado" });
    return serveFile(p.slice(1), reply);
  });

  return app;
}

// Tareas programadas (como el Action Scheduler de WooCommerce)
function startJobs(app) {
  const run = () => orders.expireUnconfirmed().then((n) => { if (n) app.log.info?.(`${n} pedidos sin confirmar cancelados`); }).catch((e) => app.log.error?.(e));
  const t = setInterval(run, 60 * 1000); t.unref(); run();
  const clean = () => pool.query("DELETE FROM sessions WHERE expires_at < now(); DELETE FROM login_attempts WHERE at < now() - interval '30 days'").catch(() => {});
  const t2 = setInterval(clean, 60 * 60 * 1000); t2.unref();
}

if (require.main === module) {
  (async () => {
    await migrate();
    const app = await build();
    startJobs(app);
    await app.listen({ port: config.port, host: config.host });
    console.log(`Tienda en http://${config.host}:${config.port}  ·  panel en /admin${config.demo ? "  ·  MODO DEMO" : ""}`);
  })().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { build, startJobs };
