// Validación de la firma de las notificaciones (webhooks) de Mercado Pago.
//
// Mercado Pago manda el header  x-signature: ts=1704908010,v1=<hex>
// y el header x-request-id. La firma es HMAC-SHA256, con la "clave secreta"
// del webhook (panel de Mercado Pago > Tus integraciones > Webhooks), de:
//   id:<data.id>;request-id:<x-request-id>;ts:<ts>;
// data.id viene en la URL (?data.id=...); si es alfanumérico va en minúsculas.
// Si falta alguno de los valores, se omite su parte del texto firmado.
//
// Solo usa Web Crypto: corre igual en Deno (Edge Functions) y en Node 20+.

export function partesFirma(header: string | null): { ts: string; v1: string } | null {
  if (!header) return null;
  let ts = "", v1 = "";
  for (const parte of header.split(",")) {
    const [k, v] = parte.split("=").map((x) => x.trim());
    if (k === "ts") ts = v || "";
    if (k === "v1") v1 = (v || "").toLowerCase();
  }
  return ts && v1 ? { ts, v1 } : null;
}

export function textoFirmado(dataId: string | null, requestId: string | null, ts: string): string {
  let t = "";
  if (dataId) t += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  if (requestId) t += `request-id:${requestId};`;
  t += `ts:${ts};`;
  return t;
}

async function hmacHex(secreto: string, texto: string): Promise<string> {
  const enc = new TextEncoder();
  const clave = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = await crypto.subtle.sign("HMAC", clave, enc.encode(texto));
  return [...new Uint8Array(firma)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Comparación en tiempo constante (no corta en el primer carácter distinto).
function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function firmaValida(opts: {
  secreto: string;
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  toleranciaSeg?: number;   // opcional: rechaza notificaciones viejas
  ahoraMs?: number;
}): Promise<boolean> {
  if (!opts.secreto) return false;
  const p = partesFirma(opts.xSignature);
  if (!p) return false;
  if (opts.toleranciaSeg) {
    const tsNum = Number(p.ts);
    const tsMs = tsNum > 1e12 ? tsNum : tsNum * 1000;   // Mercado Pago manda ms o s según la versión
    if (!Number.isFinite(tsMs) || Math.abs((opts.ahoraMs ?? Date.now()) - tsMs) > opts.toleranciaSeg * 1000) return false;
  }
  const esperado = await hmacHex(opts.secreto, textoFirmado(opts.dataId, opts.xRequestId, p.ts));
  return iguales(esperado, p.v1);
}
