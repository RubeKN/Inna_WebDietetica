// =============================================================================
// mp-crear-preferencia (Edge Function de Supabase): link de pago de Mercado Pago
// para una venta pendiente (por ejemplo, un pedido de la tienda).
//
// Entrada (POST JSON): { "venta_id": "<uuid>" }
// Salida: { "url": "<checkout de Mercado Pago>", "preferencia_id": "..." }
//
// El monto sale de la venta del Núcleo (no del navegador). La referencia
// externa es el venta_id: el webhook la usa para encontrar la venta.
// INNA no ve ni guarda datos de tarjeta: el cliente paga en Mercado Pago.
//
// Secretos: MP_ACCESS_TOKEN (de PRUEBA primero), SITE_URL (url de la tienda),
// MP_SANDBOX=true mientras se prueba.
//   supabase functions deploy mp-crear-preferencia --no-verify-jwt
//
// Estado: escrito; falta probarlo contra el sandbox de Mercado Pago.
// =============================================================================

const env = (k: string) => Deno.env.get(k) ?? "";
const CORS = {
  "Access-Control-Allow-Origin": env("SITE_URL") || "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function rpc(nombre: string, args: Record<string, unknown>) {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${nombre}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`
    },
    body: JSON.stringify(args)
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message ?? `rpc ${nombre}: ${r.status}`);
  return data;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "metodo" }, 405);

  let ventaId = "";
  try { ventaId = String((await req.json())?.venta_id ?? ""); } catch { /* cuerpo inválido */ }
  if (!/^[0-9a-f-]{36}$/i.test(ventaId)) return json({ error: "venta_id_invalido" }, 400);

  let venta: { venta_id: string; total: number; titulo: string };
  try {
    venta = await rpc("pagos_datos_venta", { p_venta_id: ventaId });
  } catch (e) {
    return json({ error: String((e as Error).message) }, 409);   // módulo apagado, venta no pendiente, etc.
  }

  const sitio = env("SITE_URL").replace(/\/$/, "");
  const pref = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env("MP_ACCESS_TOKEN")}`,
      "X-Idempotency-Key": `pref-${ventaId}`
    },
    body: JSON.stringify({
      items: [{ title: `Compra en ${venta.titulo}`, quantity: 1, unit_price: Number(venta.total), currency_id: "ARS" }],
      external_reference: ventaId,
      notification_url: `${env("SUPABASE_URL")}/functions/v1/mp-webhook`,
      back_urls: sitio ? { success: `${sitio}/#/pago/ok`, failure: `${sitio}/#/pago/error`, pending: `${sitio}/#/pago/pendiente` } : undefined,
      auto_return: sitio ? "approved" : undefined
    })
  });
  const p = await pref.json();
  if (!pref.ok) return json({ error: "mercado_pago", detalle: p?.message }, 502);

  await rpc("pagos_registrar_preferencia", { p_venta_id: ventaId, p_preferencia_id: p.id, p_monto: Number(venta.total) });
  return json({ url: env("MP_SANDBOX") === "true" ? p.sandbox_init_point : p.init_point, preferencia_id: p.id });
});
