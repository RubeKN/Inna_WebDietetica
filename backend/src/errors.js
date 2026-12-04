"use strict";
// Error con mensaje para mostrar al usuario y código HTTP
class HttpError extends Error {
  constructor(status, message, code) { super(message); this.statusCode = status; this.code = code || "error"; this.expose = true; }
}
const bad = (msg, code) => new HttpError(400, msg, code || "invalid");
const notFound = (msg) => new HttpError(404, msg || "No encontrado", "not_found");
const conflict = (msg, code) => new HttpError(409, msg, code || "conflict");
module.exports = { HttpError, bad, notFound, conflict };
