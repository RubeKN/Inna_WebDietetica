// Prueba de la validación de firma de Mercado Pago (supabase/functions/_shared/firma_mp.ts).
// Uso: node --experimental-strip-types tests/firma_mp.test.mjs
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
const { firmaValida, textoFirmado, partesFirma } = await import("../supabase/functions/_shared/firma_mp.ts");

const secreto = "clave-de-prueba";
const ts = "1704908010";
const firmar = (texto) => createHmac("sha256", secreto).update(texto).digest("hex");
const v1 = firmar(`id:123456;request-id:abc-123;ts:${ts};`);

assert.equal(textoFirmado("123456", "abc-123", ts), `id:123456;request-id:abc-123;ts:${ts};`);
assert.equal(textoFirmado("ABC9", null, ts), `id:abc9;ts:${ts};`, "id alfanumérico en minúsculas, sin request-id");
assert.deepEqual(partesFirma(`ts=${ts},v1=${v1}`), { ts, v1 });
assert.equal(partesFirma("v1=solo"), null);

const base = { secreto, xSignature: `ts=${ts},v1=${v1}`, xRequestId: "abc-123", dataId: "123456" };
assert.equal(await firmaValida(base), true, "firma correcta");
assert.equal(await firmaValida({ ...base, dataId: "999" }), false, "otro pago");
assert.equal(await firmaValida({ ...base, xRequestId: "otro" }), false, "otro request-id");
assert.equal(await firmaValida({ ...base, secreto: "otra" }), false, "otra clave");
assert.equal(await firmaValida({ ...base, xSignature: null }), false, "sin header");
assert.equal(await firmaValida({ ...base, secreto: "" }), false, "sin clave configurada: nunca válida");
assert.equal(await firmaValida({ ...base, toleranciaSeg: 600, ahoraMs: Number(ts) * 1000 + 60e3 }), true, "dentro de la tolerancia");
assert.equal(await firmaValida({ ...base, toleranciaSeg: 600, ahoraMs: Number(ts) * 1000 + 3600e3 }), false, "notificación vieja");
console.log("Firma de Mercado Pago: OK");
