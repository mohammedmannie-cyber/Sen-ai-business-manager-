import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const allowedProviders = new Set(["linkedin", "whatsapp", "instagram", "facebook", "telegram", "google", "outlook", "imap"]);
const adminEmail = "info@nexoranews.world";

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}
function isAdmin(user: Record<string, unknown>) {
  const email = typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  const appMeta = user.app_metadata && typeof user.app_metadata === "object" ? user.app_metadata as Record<string, unknown> : {};
  return email === adminEmail || appMeta.role === "admin";
}
function cleanText(value: unknown, max = 500) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("UNIPILE_API_KEY");
  if (!supabaseUrl || !serviceKey) return reply({ error: "Backend is not configured" }, 503);

  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return reply({ error: "Sign in is required" }, 401);

  const userResponse = await fetch(supabaseUrl + "/auth/v1/user", {
    headers: { apikey: serviceKey, Authorization: authorization },
  });
  if (!userResponse.ok) return reply({ error: "Your session is invalid or expired" }, 401);
  const user = await userResponse.json() as Record<string, unknown>;
  const userId = cleanText(user.id, 80);
  if (!userId) return reply({ error: "Could not identify the signed-in user" }, 401);
  const admin = isAdmin(user);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: "Invalid JSON body" }, 400); }
  const action = cleanText(body.action, 40);

  const rest = async (path: string, init: RequestInit = {}) => fetch(supabaseUrl + "/rest/v1/" + path, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: "Bearer " + serviceKey,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  // Fail closed: both identity and physical shop verification must be approved
  // and have their server-set approval timestamps before any account linking.
  const verificationGate = async (businessId: string) => {
    const response = await rest(
      "businesses?select=id,identity_verification_status,identity_verified_at,shop_verification_status,shop_verified_at&id=eq." +
      encodeURIComponent(businessId) + "&limit=1"
    );
    const rows = await response.json().catch(() => []);
    if (!response.ok || !Array.isArray(rows) || !rows.length) {
      return { ok: false, error: "Could not confirm shop verification. Please try again later.", status: 503 };
    }
    const business = rows[0];
    if (business.identity_verification_status !== "verified" || !business.identity_verified_at) {
      return { ok: false, error: "Identity verification must be approved before connecting accounts.", status: 403 };
    }
    if (business.shop_verification_status !== "verified" || !business.shop_verified_at) {
      return { ok: false, error: "Shop verification must be approved before connecting accounts.", status: 403 };
    }
    return { ok: true, error: "", status: 200 };
  };

  if (action === "request") {
    const businessId = cleanText(body.business_id, 80);
    const provider = cleanText(body.provider, 30).toLowerCase();
    if (!businessId || !allowedProviders.has(provider)) return reply({ error: "Choose a valid business and supported provider" }, 400);
    const businessResponse = await rest("businesses?select=id,owner_id&id=eq." + encodeURIComponent(businessId) + "&limit=1");
    const businesses = await businessResponse.json();
    if (!businessResponse.ok || !Array.isArray(businesses) || businesses[0]?.owner_id !== userId) {
      return reply({ error: "You can request connections only for a business you own" }, 403);
    }
    const gate = await verificationGate(businessId);
    if (!gate.ok) return reply({ error: gate.error }, gate.status);
    const duplicateResponse = await rest("social_connection_requests?select=id,status&business_id=eq." + encodeURIComponent(businessId) + "&provider=eq." + encodeURIComponent(provider) + "&status=in.(pending,approved)&limit=1");
    const duplicates = await duplicateResponse.json();
    if (Array.isArray(duplicates) && duplicates.length) return reply({ request: duplicates[0], message: "A request for this platform is already awaiting review or connection." });
    const insertResponse = await rest("social_connection_requests?select=id,business_id,provider,status,requested_at", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ owner_id: userId, business_id: businessId, provider, status: "pending" }),
    });
    const inserted = await insertResponse.json();
    if (!insertResponse.ok) return reply({ error: "Could not create the connection request" }, 500);
    return reply({ request: Array.isArray(inserted) ? inserted[0] : inserted, message: "Request submitted. An administrator must approve it before you can connect." }, 201);
  }

  if (action === "list") {
    const businessId = cleanText(body.business_id, 80);
    let path = "social_connection_requests?select=id,business_id,owner_id,provider,status,requested_at,reviewed_at,review_note,account_name,connected_at,last_error&order=requested_at.desc&limit=200";
    if (!admin) {
      if (!businessId) return reply({ error: "Business workspace is required" }, 400);
      const check = await rest("businesses?select=id&id=eq." + encodeURIComponent(businessId) + "&owner_id=eq." + encodeURIComponent(userId) + "&limit=1");
      const owned = await check.json();
      if (!Array.isArray(owned) || !owned.length) return reply({ error: "You can view requests only for a business you own" }, 403);
      path += "&owner_id=eq." + encodeURIComponent(userId) + "&business_id=eq." + encodeURIComponent(businessId);
    } else if (businessId) {
      path += "&business_id=eq." + encodeURIComponent(businessId);
    }
    const response = await rest(path);
    const rows = await response.json();
    if (!response.ok) return reply({ error: "Could not load connection requests" }, 500);
    return reply({ requests: rows, is_admin: admin });
  }

  if (action === "review") {
    if (!admin) return reply({ error: "Administrator approval is required" }, 403);
    const requestId = cleanText(body.request_id, 80);
    const decision = cleanText(body.decision, 20).toLowerCase();
    const note = cleanText(body.note, 500);
    if (!requestId || !["approved", "rejected"].includes(decision)) return reply({ error: "Invalid review decision" }, 400);
    if (decision === "approved") {
      const requestLookup = await rest("social_connection_requests?select=id,business_id,status&id=eq." + encodeURIComponent(requestId) + "&status=eq.pending&limit=1");
      const pendingRows = await requestLookup.json().catch(() => []);
      if (!requestLookup.ok) return reply({ error: "Could not confirm request details." }, 503);
      if (!Array.isArray(pendingRows) || !pendingRows.length) return reply({ error: "This request is no longer pending." }, 409);
      const gate = await verificationGate(cleanText(pendingRows[0].business_id, 80));
      if (!gate.ok) return reply({ error: gate.error }, gate.status);
    }
    const patch = await rest("social_connection_requests?id=eq." + encodeURIComponent(requestId) + "&status=eq.pending", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: decision, reviewed_at: new Date().toISOString(), reviewed_by: userId, review_note: note || null, updated_at: new Date().toISOString() }),
    });
    const rows = await patch.json();
    if (!patch.ok) return reply({ error: "Could not save the review" }, 500);
    if (!Array.isArray(rows) || !rows.length) return reply({ error: "This request is no longer pending" }, 409);
    return reply({ request: rows[0], message: decision === "approved" ? "Approved. The business can now connect this platform." : "Request rejected." });
  }

  if (action === "connect") {
    const requestId = cleanText(body.request_id, 80);
    if (!requestId) return reply({ error: "Connection request is required" }, 400);
    if (!apiKey) return reply({ error: "Unipile API key is not configured on the server" }, 503);
    const requestResponse = await rest("social_connection_requests?select=id,owner_id,business_id,provider,status& id=eq." + encodeURIComponent(requestId) + "&limit=1".replace(" ", ""));
    const rows = await requestResponse.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!requestResponse.ok || !row) return reply({ error: "Connection request not found" }, 404);
    if (!admin && row.owner_id !== userId) return reply({ error: "This request belongs to another business owner" }, 403);
    if (row.status !== "approved") return reply({ error: "This platform request must be approved by an administrator first" }, 403);
    const gate = await verificationGate(cleanText(row.business_id, 80));
    if (!gate.ok) return reply({ error: gate.error }, gate.status);

    const state = crypto.randomUUID();
    const expiresOn = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const appUrl = (Deno.env.get("SEN_AI_APP_URL") || "https://sen-ai-business-manager.onrender.com").replace(/\/$/, "");
    const redirectUri = appUrl + "/";
    const baseUrl = (Deno.env.get("UNIPILE_API_URL") || "https://api.unipile.com").replace(/\/$/, "");
    const linkResponse = await fetch(baseUrl + "/v2/auth/link", {
      method: "POST",
      headers: { "X-API-KEY": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ providers: row.provider, expires_on: expiresOn, redirect_uri: redirectUri, state }),
    });
    const linkData = await linkResponse.json().catch(() => ({}));
    if (!linkResponse.ok || typeof linkData.link !== "string") {
      console.error("Unipile auth link request failed", linkResponse.status);
      return reply({ error: "Unipile could not create the connection link. Check the server-side Unipile API URL and key." }, 502);
    }
    const update = await rest("social_connection_requests?id=eq." + encodeURIComponent(requestId), {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ auth_state: state, auth_link_expires_at: expiresOn, last_error: null, updated_at: new Date().toISOString() }),
    });
    if (!update.ok) return reply({ error: "Could not save the secure connection state" }, 500);
    return reply({ link: linkData.link, expires_at: expiresOn });
  }

  return reply({ error: "Unsupported action" }, 400);
});
