"use strict";
// Crea (o actualiza la contraseña de) un usuario del panel.
//   ADMIN_PASSWORD='una-clave-larga' node src/create-admin.js dueño@tienda.com "Nombre" [admin|shop_manager]
// La contraseña va por variable de entorno para que no quede en el historial de comandos.
const { pool, query } = require("./db");
const { migrate } = require("./migrate");
const { hashPassword } = require("./auth");

(async () => {
  const [email, name = "Administrador", role = "admin"] = process.argv.slice(2);
  const pass = process.env.ADMIN_PASSWORD;
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Uso: ADMIN_PASSWORD=... node src/create-admin.js email \"Nombre\" [admin|shop_manager]");
  if (!pass || pass.length < 10) throw new Error("Poné una contraseña de al menos 10 caracteres en ADMIN_PASSWORD");
  if (!["admin", "shop_manager"].includes(role)) throw new Error("El rol tiene que ser admin o shop_manager");
  await migrate({ log: () => {} });
  await query(`INSERT INTO users(email, name, pass_hash, role) VALUES ($1,$2,$3,$4)
    ON CONFLICT (email) DO UPDATE SET name = $2, pass_hash = $3, role = $4`, [email.toLowerCase(), name, await hashPassword(pass), role]);
  // Por seguridad, al cambiar la contraseña se cierran las sesiones abiertas de ese usuario
  await query("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email.toLowerCase()]);
  console.log(`Usuario listo: ${email.toLowerCase()} (${role})`);
})().then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
