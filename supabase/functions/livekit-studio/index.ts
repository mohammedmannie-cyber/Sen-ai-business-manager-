import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { AccessToken, IngressClient, IngressInput, RoomServiceClient } from "npm:livekit-server-sdk@2.21.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isAdmin(user: any) {
  const meta = user?.app_metadata ?? {};
  const roles = Array.isArray(meta.roles) ? meta.roles : [];
  return meta.role === "admin" || roles.includes("admin") ||
    user?.email?.trim().toLowerCase() === "info@nexoranews.world";
}
function livekitConfig() {
  const configuredUrl = Deno.env.get("LIVEKIT_URL")?.trim();
  const apiKey = Deno.env.get("LIVEKIT_API_KEY")?.trim();
  const apiSecret = Deno.env.get("LIVEKIT_API_SECRET")?.trim();
  if (!configuredUrl || !apiKey || !apiSecret) throw new Error("LiveKit server credentials are not configured.");
  const parsed = new URL(configuredUrl);
  const wsUrl = parsed.protocol === "https:" || parsed.protocol === "wss:"
    ? `wss://${parsed.host}` : `ws://${parsed.host}`;
  const httpUrl = parsed.protocol === "wss:" ? `https://${parsed.host}`
    : parsed.protocol === "ws:" ? `http://${parsed.host}` : configuredUrl.replace(/\/$/, "");
  return { wsUrl, httpUrl, apiKey, apiSecret };
}
function roomNameFor(businessId: string) { return `senai-live-${businessId}`; }
function hasPublishedMedia(participant: any) {
  return Array.isArray(participant?.tracks) && participant.tracks.length > 0;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);

  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== "string") return reply({ error: "A valid action is required." }, 400);
  const action = body.action as string;
  const businessId = typeof body.businessId === "string" ? body.businessId : "";
  if (!uuidRe.test(businessId)) return reply({ error: "A valid business is required." }, 400);

  const authorization = request.headers.get("Authorization");
  const requestApiKey = request.headers.get("apikey") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const validPublicKeys = [Deno.env.get("SUPABASE_ANON_KEY"), Deno.env.get("SUPABASE_PUBLISHABLE_KEY")].filter((key): key is string => Boolean(key));
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const isPublicViewerAction = action === "viewer_token";
  const recognizedPublicKey = validPublicKeys.includes(requestApiKey) ||
    (isPublicViewerAction && requestApiKey.startsWith("sb_publishable_"));
  if (!supabaseUrl || !anonKey || !serviceKey || !recognizedPublicKey) {
    return reply({ error: "Invalid application request." }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization || `Bearer ${requestApiKey}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user: authenticatedUser }, error: authError } = await userClient.auth.getUser();
  if ((authError || !authenticatedUser) && !isPublicViewerAction) {
    return reply({ error: "Please sign in again." }, 401);
  }
  const user = authenticatedUser;

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: business, error: businessError } = await adminClient.from("businesses")
    .select("id,owner_id,name,identity_verification_status,shop_verification_status")
    .eq("id", businessId).maybeSingle();
  if (businessError || !business) return reply({ error: "Business not found." }, 404);

  const admin = user ? isAdmin(user) : false;
  const ownsBusiness = Boolean(user && business.owner_id === user.id);
  const mayManage = admin || ownsBusiness;
  const roomName = roomNameFor(businessId);
  const { data: currentStream } = await adminClient.from("live_tv_streams")
    .select("business_id,title,is_live,livekit_room_name,livekit_ingress_id,livekit_source_type,livekit_started_by,livekit_started_at")
    .eq("business_id", businessId).maybeSingle();

  if (action === "viewer_token") {
    if (!currentStream?.is_live || !currentStream.livekit_room_name) {
      return reply({ error: "This broadcast is not live right now." }, 409);
    }
    try {
      const config = livekitConfig();
      const token = new AccessToken(config.apiKey, config.apiSecret, {
        identity: `public-viewer-${crypto.randomUUID()}`,
        name: "SEN AI public viewer",
        ttl: "2h",
      });
      token.addGrant({ roomJoin: true, room: currentStream.livekit_room_name, canPublish: false, canSubscribe: true, canPublishData: false });
      return reply({ wsUrl: config.wsUrl, token: await token.toJwt(), roomName: currentStream.livekit_room_name });
    } catch (error) {
      console.error("LiveKit viewer token error", error);
      return reply({ error: "Could not connect to the live broadcast." }, 503);
    }
  }

  if (!user) return reply({ error: "Please sign in again." }, 401);
  if (!mayManage) return reply({ error: "Only this business owner or the authorised SEN AI administrator can manage its broadcast." }, 403);

  if (action === "end_broadcast") {
    try {
      const config = livekitConfig();
      const ingress = new IngressClient(config.httpUrl, config.apiKey, config.apiSecret);
      const rooms = new RoomServiceClient(config.httpUrl, config.apiKey, config.apiSecret);
      if (currentStream?.livekit_ingress_id) {
        try { await ingress.deleteIngress(currentStream.livekit_ingress_id); } catch (error) { console.warn("Ingress cleanup skipped", error); }
      }
      try { await rooms.deleteRoom(currentStream?.livekit_room_name || roomName); } catch (error) { console.warn("Room cleanup skipped", error); }
      const { error: updateError } = await adminClient.from("live_tv_streams").upsert({
        business_id: businessId,
        title: typeof body.title === "string" ? body.title.trim().slice(0, 120) || "SEN AI Live TV" : currentStream?.title || "SEN AI Live TV",
        embed_url: null,
        is_live: false,
        livekit_room_name: roomName,
        livekit_ingress_id: null,
        livekit_source_type: null,
        livekit_started_by: null,
        livekit_ended_at: new Date().toISOString(),
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: "business_id" });
      if (updateError) throw updateError;
      return reply({ ended: true, isLive: false });
    } catch (error) {
      console.error("LiveKit end broadcast error", error);
      return reply({ error: "The broadcast could not be ended cleanly. Please retry." }, 503);
    }
  }

  if (business.identity_verification_status !== "verified" || business.shop_verification_status !== "verified") {
    return reply({ error: "Live streaming is locked until both identity verification and shop verification are approved." }, 403);
  }

  if (action === "host_token") {
    if (currentStream?.is_live) return reply({ error: "A broadcast is already live for this business. End it before starting another." }, 409);
    try {
      const config = livekitConfig();
      const token = new AccessToken(config.apiKey, config.apiSecret, {
        identity: `host-${user.id}`,
        name: "SEN AI host",
        ttl: "10m",
      });
      token.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true, canPublishData: true });
      const cleanTitle = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const { error: saveError } = await adminClient.from("live_tv_streams").upsert({
        business_id: businessId,
        title: cleanTitle || currentStream?.title || "SEN AI Live TV",
        embed_url: null,
        is_live: false,
        livekit_room_name: roomName,
        livekit_ingress_id: null,
        livekit_source_type: "phone",
        livekit_started_by: user.id,
        livekit_started_at: null,
        livekit_ended_at: null,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: "business_id" });
      if (saveError) throw saveError;
      return reply({ wsUrl: config.wsUrl, token: await token.toJwt(), roomName, source: "phone" });
    } catch (error) {
      console.error("LiveKit host token error", error);
      return reply({ error: "Could not prepare the phone broadcast." }, 503);
    }
  }

  if (action === "create_obs_ingress") {
    if (currentStream?.is_live) return reply({ error: "A broadcast is already live for this business. End it before starting another." }, 409);
    try {
      const config = livekitConfig();
      const ingressClient = new IngressClient(config.httpUrl, config.apiKey, config.apiSecret);
      if (currentStream?.livekit_ingress_id) {
        try { await ingressClient.deleteIngress(currentStream.livekit_ingress_id); } catch { /* stale ingress */ }
      }
      const ingressInfo = await ingressClient.createIngress(IngressInput.RTMP_INPUT, {
        name: `SEN AI OBS ${businessId}`,
        roomName,
        participantIdentity: `obs-${businessId}`,
        participantName: "SEN AI OBS Studio",
        enableTranscoding: true,
      });
      const { error: saveError } = await adminClient.from("live_tv_streams").upsert({
        business_id: businessId,
        title: typeof body.title === "string" ? body.title.trim().slice(0, 120) || "SEN AI Live TV" : currentStream?.title || "SEN AI Live TV",
        embed_url: null,
        is_live: false,
        livekit_room_name: roomName,
        livekit_ingress_id: ingressInfo.ingressId,
        livekit_source_type: "obs",
        livekit_started_by: user.id,
        livekit_started_at: null,
        livekit_ended_at: null,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: "business_id" });
      if (saveError) {
        try { await ingressClient.deleteIngress(ingressInfo.ingressId); } catch { /* best effort */ }
        throw saveError;
      }
      return reply({ ingressId: ingressInfo.ingressId, serverUrl: ingressInfo.url, streamKey: ingressInfo.streamKey, roomName });
    } catch (error) {
      console.error("LiveKit OBS ingress error", error);
      return reply({ error: "Could not create the private OBS ingest connection." }, 503);
    }
  }

  if (action === "sync_status") {
    try {
      const config = livekitConfig();
      const rooms = new RoomServiceClient(config.httpUrl, config.apiKey, config.apiSecret);
      const activeRoom = currentStream?.livekit_room_name || roomName;
      let participants: any[] = [];
      try { participants = await rooms.listParticipants(activeRoom); } catch { participants = []; }
      const expectedIdentity = currentStream?.livekit_source_type === "obs"
        ? `obs-${businessId}` : `host-${currentStream?.livekit_started_by || user.id}`;
      const publisher = participants.find((participant: any) =>
        participant.identity === expectedIdentity && hasPublishedMedia(participant));
      const isLive = Boolean(publisher);
      const now = new Date().toISOString();
      const { error: updateError } = await adminClient.from("live_tv_streams").upsert({
        business_id: businessId,
        title: currentStream?.title || "SEN AI Live TV",
        embed_url: null,
        is_live: isLive,
        livekit_room_name: activeRoom,
        livekit_started_at: isLive ? currentStream?.livekit_started_at || now : null,
        livekit_ended_at: isLive ? null : currentStream?.livekit_ended_at || null,
        updated_by: user.id,
        updated_at: now,
      }, { onConflict: "business_id" });
      if (updateError) throw updateError;
      return reply({ isLive, publisherConnected: Boolean(publisher) });
    } catch (error) {
      console.error("LiveKit status sync error", error);
      return reply({ error: "Could not confirm the broadcast status." }, 503);
    }
  }

  return reply({ error: "Unsupported LiveKit Studio action." }, 400);
});
