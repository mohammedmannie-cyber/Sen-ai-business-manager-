import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.110.5";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESTREAM_CLIENT_ID = Deno.env.get("RESTREAM_CLIENT_ID")!;
const RESTREAM_CLIENT_SECRET = Deno.env.get("RESTREAM_CLIENT_SECRET")!;
const REDIRECT_URI = "https://emwpwxpubndxrhuxovjz.supabase.co/functions/v1/restream-oauth/callback";
const APP_URL = "https://sen-ai-business-manager.vercel.app";

const corsHeaders = {
  "Access-Control-Allow-Origin": APP_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
function redirectToApp(result: string) {
  return Response.redirect(`${APP_URL}/?restream=${encodeURIComponent(result)}`, 302);
}
async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomState() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function tokenExpiry(payload: Record<string, unknown>, epochKey: string, secondsKey: string, fallbackSeconds: number) {
  const epoch = Number(payload[epochKey]);
  if (Number.isFinite(epoch) && epoch > 0) return new Date(epoch * 1000).toISOString();
  const seconds = Number(payload[secondsKey]);
  return new Date(Date.now() + (Number.isFinite(seconds) && seconds > 0 ? seconds : fallbackSeconds) * 1000).toISOString();
}
function grantedScopes(payload: Record<string, unknown>) {
  if (Array.isArray(payload.scopeJson)) return payload.scopeJson.map(String);
  const raw = String(payload.scope ?? "");
  return raw.split(/[ ,]+/).map((s) => s.trim()).filter(Boolean);
}
async function exchangeToken(form: URLSearchParams) {
  const basic = btoa(`${RESTREAM_CLIENT_ID}:${RESTREAM_CLIENT_SECRET}`);
  const response = await fetch("https://api.restream.io/oauth/token", {
    method: "POST",
    headers: {
      "Authorization": `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "application/json",
    },
    body: form,
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok || !payload.access_token || !payload.refresh_token) {
    throw new Error(String((payload.error as Record<string, unknown> | undefined)?.message ?? payload.message ?? "Restream token exchange failed."));
  }
  return payload;
}
async function validOwner(admin: ReturnType<typeof createClient>, userId: string, businessId: string) {
  const { data, error } = await admin.from("businesses").select("id").eq("id", businessId).eq("owner_id", userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}
async function authenticate(req: Request) {
  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}
async function refreshIfNeeded(admin: ReturnType<typeof createClient>, row: Record<string, unknown>) {
  const expiresAt = Date.parse(String(row.access_token_expires_at));
  if (Number.isFinite(expiresAt) && expiresAt > Date.now() + 90_000) return row;
  const refreshExpiry = Date.parse(String(row.refresh_token_expires_at ?? ""));
  if (Number.isFinite(refreshExpiry) && refreshExpiry <= Date.now()) {
    await admin.from("restream_connections").delete().eq("business_id", String(row.business_id));
    throw new Error("Restream authorization expired. Please connect Restream again.");
  }
  const payload = await exchangeToken(new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: String(row.refresh_token),
  }));
  const updated = {
    access_token: String(payload.access_token),
    refresh_token: String(payload.refresh_token),
    access_token_expires_at: tokenExpiry(payload, "accessTokenExpiresEpoch", "expires_in", 3600),
    refresh_token_expires_at: tokenExpiry(payload, "refreshTokenExpiresEpoch", "refreshTokenExpiresIn", 31_536_000),
    granted_scopes: grantedScopes(payload),
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await admin.from("restream_connections").update(updated).eq("business_id", String(row.business_id)).select("*").single();
  if (error) throw error;
  return data as Record<string, unknown>;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const isCallback = url.pathname.endsWith("/callback");

  if (isCallback && req.method === "GET") {
    try {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      if (!code || !state) return redirectToApp("error");
      const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      const stateHash = await sha256(state);
      const { data: stateRow, error: stateError } = await admin
        .from("restream_oauth_states")
        .delete()
        .eq("state_hash", stateHash)
        .gt("expires_at", new Date().toISOString())
        .select("user_id,business_id")
        .maybeSingle();
      if (stateError || !stateRow) return redirectToApp("invalid_state");

      const payload = await exchangeToken(new URLSearchParams({
        grant_type: "authorization_code",
        redirect_uri: REDIRECT_URI,
        code,
      }));
      const { error: saveError } = await admin.from("restream_connections").upsert({
        business_id: stateRow.business_id,
        owner_id: stateRow.user_id,
        access_token: String(payload.access_token),
        refresh_token: String(payload.refresh_token),
        access_token_expires_at: tokenExpiry(payload, "accessTokenExpiresEpoch", "expires_in", 3600),
        refresh_token_expires_at: tokenExpiry(payload, "refreshTokenExpiresEpoch", "refreshTokenExpiresIn", 31_536_000),
        granted_scopes: grantedScopes(payload),
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: "business_id" });
      if (saveError) throw saveError;
      return redirectToApp("connected");
    } catch (error) {
      console.error("Restream callback failed:", error instanceof Error ? error.message : "unknown error");
      return redirectToApp("error");
    }
  }

  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!RESTREAM_CLIENT_ID || !RESTREAM_CLIENT_SECRET || !SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "Restream or Supabase server secrets are not configured." }, 500);
  }

  const user = await authenticate(req);
  if (!user) return json({ error: "Please sign in again." }, 401);

  let body: { action?: string; businessId?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const businessId = String(body.businessId ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(businessId)) {
    return json({ error: "A valid business workspace is required." }, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    if (!await validOwner(admin, user.id, businessId)) return json({ error: "Only the business owner can connect Restream." }, 403);

    if (body.action === "start") {
      const state = randomState();
      const { error } = await admin.from("restream_oauth_states").insert({
        state_hash: await sha256(state),
        user_id: user.id,
        business_id: businessId,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      });
      if (error) throw error;
      const authorize = new URL("https://api.restream.io/login");
      authorize.searchParams.set("response_type", "code");
      authorize.searchParams.set("client_id", RESTREAM_CLIENT_ID);
      authorize.searchParams.set("redirect_uri", REDIRECT_URI);
      authorize.searchParams.set("state", state);
      return json({ authorizeUrl: authorize.toString() });
    }

    if (body.action === "channels" || body.action === "saveSelection") {
      const { data, error } = await admin.from("restream_connections").select("*").eq("business_id", businessId).eq("owner_id", user.id).maybeSingle();
      if (error) throw error;
      if (!data) return json({ connected: false, channels: [], selectedChannelIds: [] });
      const current = await refreshIfNeeded(admin, data as Record<string, unknown>);
      const response = await fetch("https://api.restream.io/v2/user/channels", {
        headers: { Authorization: `Bearer ${String(current.access_token)}`, Accept: "application/json" },
      });
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (!response.ok) {
        const apiError = payload.error as Record<string, unknown> | undefined;
        throw new Error(String(apiError?.message ?? payload.message ?? "Could not load Restream channels."));
      }
      const rawChannels = Array.isArray(payload.channels) ? payload.channels : Array.isArray(payload) ? payload : [];
      const channels = rawChannels.map((item) => {
        const channel = item as Record<string, unknown>;
        return {
          id: String(channel.id ?? ""),
          platformId: Number(channel.platformId ?? channel.streamingPlatformId ?? 0),
          displayName: String(channel.displayName ?? channel.identifier ?? "Connected channel"),
          channelUrl: String(channel.channelUrl ?? channel.url ?? ""),
          active: channel.active !== false,
        };
      }).filter((channel) => channel.id);
      if (body.action === "saveSelection") {
        const requested = Array.isArray((body as Record<string, unknown>).channelIds)
          ? ((body as Record<string, unknown>).channelIds as unknown[]).map(String)
          : [];
        const allowed = new Set(channels.map((channel) => channel.id));
        const selected = [...new Set(requested)].filter((id) => allowed.has(id));
        if (selected.length !== requested.length || selected.length === 0) {
          return json({ error: "Select at least one currently connected platform." }, 400);
        }
        const { error: saveError } = await admin.from("business_restream_selections").upsert({
          business_id: businessId,
          owner_id: user.id,
          channel_ids: selected,
          updated_at: new Date().toISOString(),
        }, { onConflict: "business_id" });
        if (saveError) throw saveError;
        return json({ saved: true, selectedChannelIds: selected });
      }
      const { data: selection, error: selectionError } = await admin.from("business_restream_selections")
        .select("channel_ids").eq("business_id", businessId).eq("owner_id", user.id).maybeSingle();
      if (selectionError) throw selectionError;
      return json({ connected: true, channels, selectedChannelIds: selection?.channel_ids ?? [] });
    }

    if (body.action === "status") {
      const { data, error } = await admin.from("restream_connections").select("*").eq("business_id", businessId).eq("owner_id", user.id).maybeSingle();
      if (error) throw error;
      if (!data) return json({ connected: false });
      try {
        const current = await refreshIfNeeded(admin, data as Record<string, unknown>);
        return json({
          connected: true,
          connectedAt: current.connected_at,
          accessTokenExpiresAt: current.access_token_expires_at,
          scopes: current.granted_scopes ?? [],
        });
      } catch (error) {
        return json({ connected: false, error: error instanceof Error ? error.message : "Reconnect Restream." });
      }
    }

    return json({ error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("Restream request failed:", error instanceof Error ? error.message : "unknown error");
    return json({ error: error instanceof Error ? error.message : "Restream request failed." }, 500);
  }
});
