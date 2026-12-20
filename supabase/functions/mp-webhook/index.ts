// =============================================================================
// mp-webhook (Edge Function de Supabase): notificaciones de pago de Mercado Pago.
//
// 1. Valida la firma x-signature (si es inválida: 401, no se procesa nada).
// 2. NO confía en el cuerpo: consulta el pago a la API de Mercado Pago.
// 3. Llama a pagos_procesar_pago (idempotente) con la service role.
//
// Secretos (supabase secrets set ...):  MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta Supabase solo.
// Deploy sin verificación de JWT (Mercado Pago no manda uno):
//   supabase functions deploy mp-webhook --no-verify-jwt
//
// Estado: escrito y con la firma probada localmente; falta probarlo contra
// el sandbox de Mercado Pago con credenciales de prueba.
// =============================================================================
import { firmaValida } from "../_shared/firma_mp.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, error: "metodo" }, 405);

  const url = new URL(req.url);
  let cuerpo: Record<string, any> = {};
  try { cuerpo = await req.json(); } catch { /* algunas notificaciones vienen sin cuerpo */ }

  const tipo = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? cuerpo.type ?? cuerpo.topic;
  const dataId = url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? cuerpo?.data?.id?.toString() ?? null;

  const ok = await firmaValida({
    secreto: env("MP_WEBHOOK_SECRET"),
    xSignature: req.headers.get("x-signature"),
    xRequestId: req.headers.get("x-request-id"),
    dataId,
    toleranciaSeg: 600
  });
  if (!ok) return json({ ok: false, error: "firma_invalida" }, 401);

  // Solo interesan los pagos; el resto se acusa recibido para que no reintente.
  if (tipo !== "payment" || !dataId) return json({ ok: true, ignorado: tipo ?? "sin_tipo" });

  // Fuente de verdad: la API de Mercado Pago, no el cuerpo del webhook.
  const mp = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`, {
    headers: { Authorization: `Bearer ${env("MP_ACCESS_TOKEN")}` }
  });
  if (!mp.ok) return json({ ok: false, error: "pago_no_encontrado", status: mp.status }, 502);
  const pago = await mp.json();

  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/pagos_procesar_pago`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`
    },
    body: JSON.stringify({ p_proveedor: "mercado_pago", p_pago: pago })
  });
  const resultado = await r.json().catch(() => null);
  // 5xx para que Mercado Pago reintente si falló la base; 200 si se procesó
  // (o si la venta no existe / el módulo está apagado: reintentar no lo arregla).
  if (!r.ok && r.status >= 500) return json({ ok: false, error: "base", detalle: resultado }, 500);
  return json({ ok: r.ok, resultado });
});
