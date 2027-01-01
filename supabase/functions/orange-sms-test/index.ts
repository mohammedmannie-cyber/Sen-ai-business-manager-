import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in is required." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!supabaseUrl || !publishableKey) throw new Error("Supabase auth configuration is missing.");

    const supabase = createClient(supabaseUrl, publishableKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return json({ error: "Your session is invalid. Please sign in again." }, 401);
    if ((data.user.email || "").toLowerCase() !== "info@nexoranews.world") {
      return json({ error: "Only the SEN AI platform administrator can run this SMS test." }, 403);
    }

    const clientId = Deno.env.get("ORANGE_SMS_CLIENT_ID")?.trim();
    const clientSecret = Deno.env.get("ORANGE_SMS_CLIENT_SECRET")?.trim();
    if (!clientId || !clientSecret) {
      return json({ error: "Orange credentials are missing. Check Supabase Edge Function secrets." }, 500);
    }

    // One-purpose connection test; destination and message are deliberately fixed.
    const recipient = "+221710582340";
    const message = "SEN AI test: Orange SMS connection is working. Sender: NEXORA.";
    const basic = btoa(String.fromCharCode(...new TextEncoder().encode(clientId + ":" + clientSecret)));

    const tokenResponse = await fetch("https://api.orange.com/oauth/v3/token", {
      method: "POST",
      headers: {
        "Authorization": `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
      },
      body: "grant_type=client_credentials",
    });
    const tokenPayload = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || typeof tokenPayload.access_token !== "string") {
      const orangeErrorCode = typeof tokenPayload?.error === "string" ? tokenPayload.error.slice(0, 120) : "unknown_error";
      const orangeErrorDescription = typeof tokenPayload?.error_description === "string"
        ? tokenPayload.error_description.slice(0, 300)
        : typeof tokenPayload?.message === "string" ? tokenPayload.message.slice(0, 300) : "Orange did not provide a readable explanation.";
      console.error("Orange OAuth failed", { status: tokenResponse.status, code: orangeErrorCode, description: orangeErrorDescription });
      return json({
        error: "Orange authentication failed. No SMS was sent and no SMS credit was used.",
        orangeStatus: tokenResponse.status,
        orangeErrorCode,
        orangeErrorDescription,
      }, 502);
    }

    const smsResponse = await fetch("https://api.orange.com/smsmessaging/v1/outbound/tel%3A%2B2210000/requests", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${tokenPayload.access_token}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify({
        outboundSMSMessageRequest: {
          address: `tel:${recipient}`,
          senderAddress: "tel:+2210000",
          senderName: "NEXORA",
          outboundSMSTextMessage: { message },
        },
      }),
    });
    const smsPayload = await smsResponse.json().catch(() => ({}));
    if (!smsResponse.ok) {
      console.error("Orange SMS send failed", smsResponse.status, smsPayload);
      return json({ error: "Orange rejected the test SMS. Check the approved sender name and SMS bundle.", orangeStatus: smsResponse.status }, 502);
    }

    return json({
      sent: true,
      senderName: "NEXORA",
      recipient,
      message,
      orangeStatus: smsResponse.status,
      note: "Orange accepted the SMS request. Delivery to the handset may take a short time.",
    });
  } catch (error) {
    console.error("orange-sms-test error", error);
    return json({ error: "The SMS test could not be completed. Check the Edge Function logs." }, 500);
  }
});
