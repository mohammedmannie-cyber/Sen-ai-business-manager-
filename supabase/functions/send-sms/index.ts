import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET")?.trim();
  const clientId = Deno.env.get("ORANGE_SMS_CLIENT_ID")?.trim();
  const clientSecret = Deno.env.get("ORANGE_SMS_CLIENT_SECRET")?.trim();
  if (!hookSecret || !clientId || !clientSecret) {
    console.error("SEN AI SMS hook is missing required configuration.");
    return Response.json({ error: "SMS service is not configured." }, { status: 500 });
  }

  let event: { user?: { phone?: string }; sms?: { otp?: string } };
  try {
    const body = await req.text();
    const secret = hookSecret.replace(/^v1,whsec_/, "");
    event = new Webhook(secret).verify(body, Object.fromEntries(req.headers)) as typeof event;
  } catch {
    return Response.json({ error: "Invalid SMS hook signature." }, { status: 401 });
  }

  // Supabase's hook payload may provide the Senegal number without the leading "+".
  const rawPhone = event.user?.phone?.trim() ?? "";
  const phoneDigits = rawPhone.replace(/\D/g, "");
  const phone = phoneDigits.startsWith("221") && phoneDigits.length === 12
    ? "+" + phoneDigits
    : /^\+221\d{9}$/.test(rawPhone) ? rawPhone : "";
  const otp = event.sms?.otp?.trim() ?? "";
  if (!phone || !/^\d{6}$/.test(otp)) {
    console.error("SEN AI SMS hook received an invalid phone or OTP format.");
    return Response.json({ error: "Invalid verification request." }, { status: 400 });
  }

  try {
    const basic = btoa(String.fromCharCode(...new TextEncoder().encode(clientId + ":" + clientSecret)));
    const tokenResponse = await fetch("https://api.orange.com/oauth/v3/token", {
      method: "POST",
      headers: { Authorization: "Basic " + basic, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: "grant_type=client_credentials",
    });
    const token = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || typeof token.access_token !== "string") {
      console.error("Orange OAuth failed for SEN AI OTP.", tokenResponse.status);
      return Response.json({ error: "Orange SMS authentication failed." }, { status: 502 });
    }

    const senderAddress = Deno.env.get("ORANGE_SMS_SENDER_ADDRESS")?.trim() || "tel:+2210000";
    const senderName = Deno.env.get("ORANGE_SMS_SENDER_NAME")?.trim() || "NEXORA";
    const smsResponse = await fetch("https://api.orange.com/smsmessaging/v1/outbound/" + encodeURIComponent(senderAddress) + "/requests", {
      method: "POST",
      headers: { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        outboundSMSMessageRequest: {
          address: "tel:" + phone,
          senderAddress,
          senderName,
          outboundSMSTextMessage: { message: "Your SEN AI verification code is " + otp + ". Do not share this code with anyone." },
        },
      }),
    });
    if (!smsResponse.ok) {
      console.error("Orange rejected SEN AI OTP SMS.", smsResponse.status);
      return Response.json({ error: "Orange rejected the verification SMS." }, { status: 502 });
    }
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("SEN AI OTP delivery failed.", error instanceof Error ? error.message : "Unknown error");
    return Response.json({ error: "The verification SMS could not be sent." }, { status: 502 });
  }
});