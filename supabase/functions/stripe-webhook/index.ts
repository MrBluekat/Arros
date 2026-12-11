// Arros – mottar hendelser fra Stripe og fullfører kjøp.
// Stripe-signaturen sjekkes før noe gjøres. Hemmelighet: STRIPE_WEBHOOK_SECRET (whsec_…).
// Webhook-adresse i Stripe: https://<prosjekt>.supabase.co/functions/v1/stripe-webhook
// Hendelser: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired, charge.refunded
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET");
const TOLERANSE_S = 300;

async function hmacHex(key: string, data: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function likt(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function gyldig(body: string, header: string) {
  if (!SECRET) return false;
  const deler = header.split(",").map((d) => d.split("="));
  const t = deler.find(([k]) => k === "t")?.[1];
  const sigs = deler.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > TOLERANSE_S) return false;
  const forventet = await hmacHex(SECRET, `${t}.${body}`);
  return sigs.some((s) => likt(s, forventet));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Bare POST", { status: 405 });
  const body = await req.text();
  if (!(await gyldig(body, req.headers.get("stripe-signature") ?? ""))) {
    console.warn("Ugyldig Stripe-signatur");
    return new Response("Ugyldig signatur", { status: 400 });
  }
  const ev = JSON.parse(body);
  const s = ev.data?.object ?? {};
  const kjopId = s.metadata?.kjop_id || s.client_reference_id;
  try {
    if ((ev.type === "checkout.session.completed" && s.payment_status === "paid") || ev.type === "checkout.session.async_payment_succeeded") {
      if (!kjopId) return new Response("Mangler kjop_id", { status: 200 });
      const { data, error } = await admin.rpc("fullfor_kjop", { p_kjop: kjopId, p_ref: s.payment_intent ?? null });
      if (error) throw error;
      console.log("Kjøp fullført", kjopId, data ? "(ny)" : "(allerede fullført)");
    } else if (ev.type === "charge.refunded") {
      // Refusjon gjort i Stripe. s er en Charge; kjøpet finnes via PaymentIntent.
      const ref = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id;
      if (ref) {
        const full = !!s.refunded || (s.amount_refunded ?? 0) >= (s.amount ?? Infinity);
        const { data, error } = await admin.rpc("refunder_kjop", { p_ref: ref, p_refundert_ore: s.amount_refunded ?? 0, p_full: full });
        if (error) throw error;
        console.log("Refusjon", ref, full ? "full" : "delvis", JSON.stringify(data));
      }
    } else if (ev.type === "checkout.session.expired" && kjopId) {
      await admin.from("kjop").update({ status: "avbrutt" }).eq("id", kjopId).eq("status", "opprettet");
    }
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error("Webhook-feil", e);
    // 500 gjør at Stripe prøver igjen senere.
    return new Response("Feil", { status: 500 });
  }
});
