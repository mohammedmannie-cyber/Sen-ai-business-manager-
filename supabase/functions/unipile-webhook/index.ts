import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, unipile-signature",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function verifySignature(rawBody: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((part) => {
    const index = part.indexOf("=");
    return index > 0 ? [part.slice(0, index).trim(), part.slice(index + 1).trim()] : ["", ""];
  }));
  const timestamp = parts.t;
  const received = parts.v0;
  if (!timestamp || !received || !/^\d+$/.test(timestamp)) return false;
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new TextEncoder().encode(timestamp + "." + rawBody);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, signed));
  return constantTimeEqual(toHex(digest), received.toLowerCase());
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method === "GET") return json({
    ok: true,
    service: "SEN AI Unipile webhook",
    signing_secret_configured: Boolean(Deno.env.get("UNIPILE_WEBHOOK_SECRET")),
  });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("UNIPILE_WEBHOOK_SECRET");
  if (!secret) return json({ error: "Webhook signing secret is not configured" }, 503);
  const signature = req.headers.get("unipile-signature") ?? "";
  const rawBody = await req.text();
  if (rawBody.length > 1_000_000) return json({ error: "Payload too large" }, 413);

  let valid = false;
  try { valid = await verifySignature(rawBody, signature, secret); } catch { valid = false; }
  if (!valid) return json({ error: "Invalid webhook signature" }, 401);

  let event: Record<string, unknown>;
  try { event = JSON.parse(rawBody); } catch { return json({ error: "Invalid JSON payload" }, 400); }
  const eventId = typeof event.id === "string" ? event.id : "";
  const eventType = typeof event.type === "string" ? event.type : "";
  const payload = event.payload && typeof event.payload === "object" ? event.payload as Record<string, unknown> : null;
  if (!eventId || !eventType || !payload) return json({ error: "Invalid Unipile V2 event shape" }, 400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Backend storage is not configured" }, 503);
  const headers = {
    apikey: serviceKey,
    Authorization: "Bearer " + serviceKey,
    "Content-Type": "application/json",
    Prefer: "resolution=ignore-duplicates,return=minimal",
  };
  const row = {
    event_id: eventId,
    event_type: eventType,
    account_id: typeof event.account_id === "string" ? event.account_id : null,
    account_provider: typeof event.account_provider === "string" ? event.account_provider : null,
    account_name: typeof event.account_name === "string" ? event.account_name : null,
    event_payload: payload,
    raw_event: event,
  };
  const stored = await fetch(supabaseUrl + "/rest/v1/unipile_webhook_events?on_conflict=event_id", {
    method: "POST", headers, body: JSON.stringify(row),
  });
  if (!stored.ok) {
    const detail = await stored.text();
    console.error("Unipile event persistence failed", stored.status, detail.slice(0, 500));
    return json({ error: "Could not store webhook event" }, 500);
  }

  const accountId = typeof event.account_id === "string" ? event.account_id : "";
  if (eventType === "account.add") {
    const state = typeof event.state === "string" ? event.state : (typeof payload.state === "string" ? payload.state : "");
    const account = payload.account && typeof payload.account === "object" ? payload.account as Record<string, unknown> : payload;
    if (state && accountId) {
      const requestUrl = new URL(supabaseUrl + "/rest/v1/social_connection_requests");
      requestUrl.searchParams.set("select", "id,owner_id,business_id,provider,status");
      requestUrl.searchParams.set("auth_state", "eq." + state);
      requestUrl.searchParams.set("status", "eq.approved");
      requestUrl.searchParams.set("limit", "1");
      const requestResult = await fetch(requestUrl, { headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey } });
      const requests = await requestResult.json().catch(() => []);
      const connectionRequest = Array.isArray(requests) ? requests[0] : null;
      if (requestResult.ok && connectionRequest) {
        const connectedAccount = {
          owner_id: connectionRequest.owner_id,
          business_id: connectionRequest.business_id,
          account_id: accountId,
          provider: typeof event.account_provider === "string" ? event.account_provider : connectionRequest.provider,
          account_name: typeof event.account_name === "string" ? event.account_name : (typeof account.name === "string" ? account.name : null),
          provider_user_id: typeof account.user_id === "string" ? account.user_id : null,
          status: "OK",
        };
        const accountSave = await fetch(supabaseUrl + "/rest/v1/connected_accounts?on_conflict=account_id", {
          method: "POST",
          headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify(connectedAccount),
        });
        if (!accountSave.ok) {
          const detail = await accountSave.text();
          console.error("Connected account mapping failed", accountSave.status, detail.slice(0, 500));
          return json({ error: "Could not map the approved account to its business" }, 500);
        }
        const requestUpdate = await fetch(supabaseUrl + "/rest/v1/social_connection_requests?id=eq." + encodeURIComponent(connectionRequest.id), {
          method: "PATCH",
          headers: { ...headers, Prefer: "return=minimal" },
          body: JSON.stringify({
            status: "connected",
            unipile_account_id: accountId,
            account_name: connectedAccount.account_name,
            provider_user_id: connectedAccount.provider_user_id,
            connected_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            last_error: null,
          }),
        });
        if (!requestUpdate.ok) {
          const detail = await requestUpdate.text();
          console.error("Connection request completion failed", requestUpdate.status, detail.slice(0, 500));
          return json({ error: "Account mapped but request status could not be updated" }, 500);
        }
      } else {
        console.warn("Unipile account.add did not match an approved SEN AI connection request", accountId);
      }
    }
  } else if (accountId && eventType.startsWith("account.status.")) {
    const state = eventType === "account.status.running" ? "OK" : eventType === "account.status.disconnected" ? "DISCONNECTED" : eventType === "account.status.errored" ? "ERROR" : null;
    if (state) {
      const update = await fetch(supabaseUrl + "/rest/v1/connected_accounts?account_id=eq." + encodeURIComponent(accountId), {
        method: "PATCH", headers: { ...headers, Prefer: "return=minimal" },
        body: JSON.stringify({ status: state, updated_at: new Date().toISOString() }),
      });
      if (!update.ok) return json({ error: "Could not update connected account status" }, 500);
    }
  } else if (eventType === "account.remove" && accountId) {
    const update = await fetch(supabaseUrl + "/rest/v1/connected_accounts?account_id=eq." + encodeURIComponent(accountId), {
      method: "PATCH", headers: { ...headers, Prefer: "return=minimal" },
      body: JSON.stringify({ status: "REMOVED", updated_at: new Date().toISOString() }),
    });
    if (!update.ok) return json({ error: "Could not mark connected account as removed" }, 500);
  }

  return json({ ok: true, received: true });
});
