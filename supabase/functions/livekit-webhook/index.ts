import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { RoomServiceClient, WebhookReceiver } from "npm:livekit-server-sdk@2.21.0";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

function serverUrl(value: string) {
  const parsed = new URL(value);
  if (parsed.protocol === "wss:") return `https://${parsed.host}`;
  if (parsed.protocol === "ws:") return `http://${parsed.host}`;
  return value.replace(/\/$/, "");
}
function hasPublishedMedia(participant: any) {
  return Array.isArray(participant?.tracks) && participant.tracks.length > 0;
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const apiKey = Deno.env.get("LIVEKIT_API_KEY");
  const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
  const configuredUrl = Deno.env.get("LIVEKIT_URL");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!apiKey || !apiSecret || !configuredUrl || !supabaseUrl || !serviceKey || !authorization) {
    return reply({ error: "Webhook configuration is incomplete." }, 503);
  }

  const rawBody = await request.text();
  let event: any;
  try {
    const receiver = new WebhookReceiver(apiKey, apiSecret);
    event = await receiver.receive(rawBody, authorization);
  } catch (error) {
    console.warn("Rejected LiveKit webhook signature", error);
    return reply({ error: "Invalid webhook signature." }, 401);
  }

  const roomName = event?.room?.name;
  if (!roomName || typeof roomName !== "string" || !roomName.startsWith("senai-live-")) {
    return reply({ received: true, ignored: true });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: stream, error: streamError } = await admin.from("live_tv_streams")
    .select("business_id,title,is_live,livekit_room_name,livekit_source_type,livekit_started_by,livekit_started_at")
    .eq("livekit_room_name", roomName).maybeSingle();
  if (streamError || !stream) return reply({ received: true, ignored: true });

  let isLive = false;
  if (event.event !== "room_finished") {
    try {
      const rooms = new RoomServiceClient(serverUrl(configuredUrl), apiKey, apiSecret);
      const participants = await rooms.listParticipants(roomName);
      const publisherIdentity = stream.livekit_source_type === "obs"
        ? `obs-${stream.business_id}`
        : `host-${stream.livekit_started_by || ""}`;
      isLive = participants.some((participant: any) =>
        participant.identity === publisherIdentity && hasPublishedMedia(participant));
    } catch (error) {
      console.warn("LiveKit room status lookup failed", error);
      isLive = false;
    }
  }

  const now = new Date().toISOString();
  const { error: updateError } = await admin.from("live_tv_streams").update({
    is_live: isLive,
    livekit_started_at: isLive ? stream.livekit_started_at || now : null,
    livekit_ended_at: isLive ? null : stream.is_live ? now : null,
    updated_at: now,
  }).eq("business_id", stream.business_id);
  if (updateError) {
    console.error("Could not sync LiveKit webhook state", updateError);
    return reply({ error: "Could not save broadcast status." }, 500);
  }
  return reply({ received: true, isLive });
});
