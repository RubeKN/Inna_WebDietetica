"use strict";
// Aplica en orden las migraciones de backend/migrations que todavía no se aplicaron.
const fs = require("node:fs");
const path = require("node:path");
const { pool } = require("./db");

async function migrate({ log = console.log } = {}) {
  await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const dir = path.join(__dirname, "..", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const done = new Set((await pool.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [f]);
      await client.query("COMMIT");
      log(`migración aplicada: ${f}`);
    } catch (e) {
      await client.query("ROLLBACK");
      throw new Error(`Falló la migración ${f}: ${e.message}`);
    } finally { client.release(); }
  }
}

if (require.main === module) {
  migrate().then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
}
module.exports = { migrate };
