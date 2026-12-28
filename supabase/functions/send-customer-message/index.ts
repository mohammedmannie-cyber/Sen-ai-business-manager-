import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}
function getSecretKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    const parsed = JSON.parse(raw);
    const key = parsed.default || Object.values(parsed)[0];
    if (typeof key === "string") return key;
  }
  throw new Error("Server database key is unavailable.");
}
function getPublicKey(): string {
  const legacy = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (raw) {
    const parsed = JSON.parse(raw);
    const key = parsed.default || Object.values(parsed)[0];
    if (typeof key === "string") return key;
  }
  throw new Error("Supabase publishable key is unavailable.");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);
  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return response({ error: "Please log in again." }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const publicKey = getPublicKey();
    if (!url || !publicKey) throw new Error("Supabase authentication configuration is incomplete.");

    const userClient = createClient(url, publicKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) return response({ error: "Your session expired. Please sign in again." }, 401);

    const body = await req.json().catch(() => ({}));
    const conversationId = String(body?.conversationId ?? "");
    const message = String(body?.message ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(conversationId) || !message) {
      return response({ error: "Conversation and message are required." }, 400);
    }
    if (message.length > 4000) return response({ error: "Please keep messages under 4,000 characters." }, 400);

    const admin = createClient(url, getSecretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: conversation, error: conversationError } = await admin.from("business_conversations")
      .select("id,owner_id,business_id,channel,status")
      .eq("id", conversationId).maybeSingle();
    if (conversationError) throw conversationError;
    if (!conversation) return response({ error: "Conversation not found." }, 404);

    // Allow the business owner and authorized inbox members to reply to account-code chats.
    const isOwner = conversation.owner_id === authData.user.id;
    const { data: membership, error: membershipError } = await admin.from("business_inbox_members")
      .select("role").eq("business_id", conversation.business_id).eq("user_id", authData.user.id).maybeSingle();
    if (membershipError) throw membershipError;
    if (!isOwner && !membership) return response({ error: "You do not have permission to reply to this business conversation." }, 403);

    if (conversation.channel !== "website") {
      return response({ error: "Only SEN AI account-code chats are available. External platform messaging is disabled." }, 409);
    }
    if (conversation.status !== "open") return response({ error: "This conversation is closed." }, 409);

    const { data: saved, error: saveError } = await admin.from("business_messages").insert({
      conversation_id: conversation.id,
      owner_id: conversation.owner_id,
      sender: "owner",
      content: message,
    }).select("id,sender,content,created_at,attachments,is_important").single();
    if (saveError) throw saveError;
    const now = new Date().toISOString();
    const { error: updateError } = await admin.from("business_conversations").update({
      last_message: message,
      last_message_at: now,
      updated_at: now,
    }).eq("id", conversation.id).eq("owner_id", conversation.owner_id);
    if (updateError) throw updateError;
    return response({ sent: true, message: saved });
  } catch (error) {
    console.error("send-customer-message error", error);
    return response({ error: error instanceof Error ? error.message : "Message could not be sent." }, 500);
  }
});