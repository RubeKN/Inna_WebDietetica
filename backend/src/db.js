"use strict";
const { Pool, types } = require("pg");
const config = require("./config");

// numeric -> number (los multiplicadores de presentaciones son chicos)
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });

const query = (text, params) => pool.query(text, params);

// Transacción: todo o nada (WooCommerce no siempre lo hace; nosotros sí, en pedidos y stock)
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, tx };
