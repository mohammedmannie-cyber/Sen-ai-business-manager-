import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.110.5";
import { RtcTokenBuilder, RtcRole } from "npm:agora-token@2.0.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const appId = Deno.env.get("AGORA_APP_ID");
  const appCertificate = Deno.env.get("AGORA_APP_CERTIFICATE");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return reply(500, { error: "Supabase server configuration is missing." });
  if (!appId || !appCertificate) return reply(503, { error: "Agora credentials are not configured in Supabase Edge Function secrets." });

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply(401, { error: "Sign in is required." });
  const jwt = authorization.slice(7);
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await userClient.auth.getUser(jwt);
  if (authError || !userData.user) return reply(401, { error: "Your session is invalid or expired." });

  let payload: { callId?: unknown };
  try { payload = await req.json(); } catch { return reply(400, { error: "Invalid JSON body." }); }
  const callId = typeof payload.callId === "string" ? payload.callId.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(callId)) return reply(400, { error: "A valid call invitation ID is required." });

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: call, error: callError } = await admin.from("business_network_calls")
    .select("id,conversation_id,caller_business_id,callee_business_id,status,channel_name,caller_uid,callee_uid,expires_at")
    .eq("id", callId).maybeSingle();
  if (callError) return reply(500, { error: "Could not verify the call invitation." });
  if (!call) return reply(404, { error: "Call invitation not found." });
  if (call.status !== "accepted") return reply(409, { error: "The other participant must accept the call before media can connect." });
  if (new Date(call.expires_at).getTime() <= Date.now()) return reply(410, { error: "This call invitation has expired." });

  const businessIds = [call.caller_business_id, call.callee_business_id];
  const [{ data: owned }, { data: memberships }] = await Promise.all([
    admin.from("businesses").select("id").in("id", businessIds).eq("owner_id", userData.user.id),
    admin.from("business_inbox_members").select("business_id").in("business_id", businessIds).eq("user_id", userData.user.id),
  ]);
  const memberIds = new Set([...(owned ?? []).map((row) => row.id), ...(memberships ?? []).map((row) => row.business_id)]);
  const isCaller = memberIds.has(call.caller_business_id);
  const isCallee = memberIds.has(call.callee_business_id);
  if (!isCaller && !isCallee) return reply(403, { error: "You are not a member of either business in this call." });
  if (isCaller && isCallee) return reply(409, { error: "Use a participant account that belongs to only one side of this call." });

  const uid = isCaller ? Number(call.caller_uid) : (Number(call.callee_uid) > 0 ? Number(call.callee_uid) : crypto.getRandomValues(new Uint32Array(1))[0] % 2_000_000_000 + 1);
  if (!Number.isSafeInteger(uid) || uid < 1 || uid > 2_147_483_647) return reply(500, { error: "The call participant UID is invalid." });
  const channel = String(call.channel_name);
  const tokenExpirySeconds = 3600;
  const privilegeExpirySeconds = Math.floor(Date.now() / 1000) + tokenExpirySeconds;
  try {
    const token = RtcTokenBuilder.buildTokenWithUid(appId, appCertificate, channel, uid, RtcRole.PUBLISHER, privilegeExpirySeconds, privilegeExpirySeconds);
    return reply(200, { token, appId, channel, uid, expiresIn: tokenExpirySeconds, callId: call.id });
  } catch {
    return reply(500, { error: "Agora token generation failed. Check the configured Agora App ID and App Certificate." });
  }
});
