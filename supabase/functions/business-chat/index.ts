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
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function normalizePhone(value: unknown): string {
  let digits = String(value ?? "").trim().replace(/[\s().-]/g, "");
  if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  if (/^\d{9}$/.test(digits)) digits = "+221" + digits;
  else if (/^221\d{9}$/.test(digits)) digits = "+" + digits;
  if (!/^\+[1-9]\d{7,14}$/.test(digits)) {
    throw new Error("Enter a valid phone number with its country code, for example +221 77 123 4567.");
  }
  return digits;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    if (!url) throw new Error("Server configuration is incomplete.");
    const admin = createClient(url, getSecretKey(), { auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "");

    if (action === "lookup" || action === "start") {
      const phone = normalizePhone(body?.phone_number);
      const { data: matches, error: lookupError } = await admin.rpc("find_business_by_verified_phone", {
        phone_input: phone,
      });
      if (lookupError) throw lookupError;
      const business = Array.isArray(matches) ? matches[0] : null;
      if (!business) {
        return response({ error: "No SEN AI business was found for that verified phone number. Check the number and country code." }, 404);
      }

      if (action === "lookup") {
        return response({
          business: {
            id: business.business_id,
            name: business.business_name,
            profile_image_url: business.profile_image_url,
          },
        });
      }

      const customerName = String(body?.customer_name ?? "").trim().slice(0, 100);
      const message = String(body?.message ?? "").trim().slice(0, 4000);
      if (customerName.length < 2 || !message) {
        return response({ error: "Enter your name and a message to start the chat." }, 400);
      }

      const { data: businessOwner, error: ownerError } = await admin.from("businesses")
        .select("id,owner_id,name,profile_image_url")
        .eq("id", business.business_id).single();
      if (ownerError) throw ownerError;

      const token = randomToken();
      const tokenHash = await sha256(token);
      const now = new Date().toISOString();
      const { data: conversation, error: conversationError } = await admin.from("business_conversations").insert({
        business_id: businessOwner.id,
        owner_id: businessOwner.owner_id,
        channel: "website",
        customer_name: customerName,
        status: "open",
        last_message: message,
        last_message_at: now,
        updated_at: now,
        customer_token_hash: tokenHash,
      }).select("id").single();
      if (conversationError) throw conversationError;

      const { data: firstMessage, error: messageError } = await admin.from("business_messages").insert({
        conversation_id: conversation.id,
        owner_id: businessOwner.owner_id,
        sender: "customer",
        content: message,
      }).select("id,sender,content,created_at,attachments,is_important").single();
      if (messageError) {
        await admin.from("business_conversations").delete().eq("id", conversation.id);
        throw messageError;
      }
      return response({
        conversation_id: conversation.id,
        access_token: token,
        business: { name: businessOwner.name, profile_image_url: businessOwner.profile_image_url },
        messages: [firstMessage],
      }, 201);
    }

    if (action === "messages" || action === "reply" || action === "attachment") {
      const conversationId = String(body?.conversation_id ?? "");
      const token = String(body?.access_token ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(conversationId) || !/^[0-9a-f]{64}$/i.test(token)) {
        return response({ error: "This chat link is invalid. Start a new chat using the business phone number." }, 400);
      }
      const tokenHash = await sha256(token);
      const { data: conversation, error: conversationError } = await admin.from("business_conversations")
        .select("id,owner_id,business_id,status,channel")
        .eq("id", conversationId).eq("customer_token_hash", tokenHash).eq("channel", "website").maybeSingle();
      if (conversationError) throw conversationError;
      if (!conversation) return response({ error: "This chat could not be found. Start a new chat using the business phone number." }, 404);
      if (conversation.status !== "open") return response({ error: "This conversation is closed by the business." }, 409);

      if (action === "messages") {
        const { data, error } = await admin.from("business_messages")
          .select("id,sender,content,created_at,attachments,is_important")
          .eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(200);
        if (error) throw error;
        const messages = [];
        for (const item of data ?? []) {
          const attachments = [];
          for (const attachment of (Array.isArray(item.attachments) ? item.attachments : [])) {
            if (!attachment?.path) { attachments.push(attachment); continue; }
            const { data: signed } = await admin.storage.from("business-chat-private").createSignedUrl(String(attachment.path), 3600);
            attachments.push({ ...attachment, signedUrl: signed?.signedUrl ?? null });
          }
          messages.push({ ...item, attachments });
        }
        return response({ messages });
      }

      if (action === "attachment") {
        const fileName = String(body?.file_name ?? "attachment").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
        const contentType = String(body?.content_type ?? "").toLowerCase();
        const base64 = String(body?.file_base64 ?? "");
        const allowed = new Set(["image/jpeg","image/png","image/webp","application/pdf","audio/webm","audio/mp4","audio/mpeg","audio/wav","audio/ogg"]);
        if (!allowed.has(contentType) || !base64 || base64.length > 11200000) {
          return response({ error: "Choose a supported image, PDF or audio file smaller than 8 MB." }, 400);
        }
        const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        if (!raw.length || raw.length > 8 * 1024 * 1024) return response({ error: "Files must be smaller than 8 MB." }, 413);
        const path = conversationId + "/" + crypto.randomUUID() + "-" + fileName;
        const { error: uploadError } = await admin.storage.from("business-chat-private").upload(path, raw, { contentType, upsert: false });
        if (uploadError) throw uploadError;
        const now = new Date().toISOString();
        const { data: saved, error: saveError } = await admin.from("business_messages").insert({
          conversation_id: conversationId, owner_id: conversation.owner_id, sender: "customer", content: "",
          attachments: [{ path, name: fileName, content_type: contentType, size: raw.length }],
        }).select("id,sender,content,created_at,attachments,is_important").single();
        if (saveError) {
          await admin.storage.from("business-chat-private").remove([path]);
          throw saveError;
        }
        const { data: signed } = await admin.storage.from("business-chat-private").createSignedUrl(path, 3600);
        const preview = contentType.startsWith("image/") ? "📷 Photo" : contentType.startsWith("audio/") ? "🎤 Voice message" : "📎 Attachment";
        const { error: updateError } = await admin.from("business_conversations").update({
          last_message: preview, last_message_at: now, updated_at: now,
        }).eq("id", conversationId);
        if (updateError) throw updateError;
        return response({ message: { ...saved, attachments: [{ path, name: fileName, content_type: contentType, size: raw.length, signedUrl: signed?.signedUrl ?? null }] } }, 201);
      }

      const message = String(body?.message ?? "").trim().slice(0, 4000);
      if (!message) return response({ error: "Write a message before sending." }, 400);
      const { data: recent } = await admin.from("business_messages").select("created_at")
        .eq("conversation_id", conversationId).eq("sender", "customer")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (recent?.created_at && Date.now() - new Date(recent.created_at).getTime() < 1000) {
        return response({ error: "Please wait a moment before sending another message." }, 429);
      }
      const now = new Date().toISOString();
      const { data: saved, error: saveError } = await admin.from("business_messages").insert({
        conversation_id: conversationId, owner_id: conversation.owner_id, sender: "customer", content: message,
      }).select("id,sender,content,created_at,attachments,is_important").single();
      if (saveError) throw saveError;
      const { error: updateError } = await admin.from("business_conversations").update({
        last_message: message, last_message_at: now, updated_at: now,
      }).eq("id", conversationId);
      if (updateError) throw updateError;
      return response({ message: saved }, 201);
    }

    return response({ error: "Unknown chat action." }, 400);
  } catch (error) {
    console.error("business-chat error", error);
    return response({ error: error instanceof Error ? error.message : "Chat service is temporarily unavailable." }, 500);
  }
});