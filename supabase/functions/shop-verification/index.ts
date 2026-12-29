import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function distanceMeters(aLat: number, aLon: number, bLat: number, bLon: number) {
  const r = 6371000;
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const x = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !serviceKey) return json(500, { error: "Verification service is not configured." });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "Sign in is required." });

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: auth, error: authError } = await userClient.auth.getUser();
  if (authError || !auth.user) return json(401, { error: "Your session is invalid. Please sign in again." });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json(400, { error: "Invalid request body." }); }

  if (body.action === "profile") {
    const businessId = String(body.business_id || "");
    const image = String(body.image_base64 || "");
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) return json(400, { error: "Invalid shop." });
    if (!/^data:image\\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image) || image.length > 7_000_000) return json(400, { error: "A camera JPEG is required (maximum 2 MB)." });
    const { data: business, error: businessError } = await admin.from("businesses").select("id,owner_id").eq("id", businessId).maybeSingle();
    if (businessError || !business) return json(404, { error: "Shop not found." });
    if (business.owner_id !== auth.user.id) return json(403, { error: "You are not the owner of this shop." });
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(image.slice("data:image/jpeg;base64,".length)), ch => ch.charCodeAt(0)); }
    catch { return json(400, { error: "Camera photo could not be decoded." }); }
    if (bytes.byteLength < 1000 || bytes.byteLength > 2 * 1024 * 1024) return json(400, { error: "Shop profile photo must be between 1 KB and 2 MB." });
    const path = auth.user.id + "/shop-" + businessId + "-" + crypto.randomUUID() + ".jpg";
    const { error: uploadError } = await admin.storage.from("business-avatars").upload(path, bytes, { contentType: "image/jpeg", cacheControl: "3600", upsert: false });
    if (uploadError) return json(500, { error: "Could not securely save the camera photo." });
    const { data: publicData } = admin.storage.from("business-avatars").getPublicUrl(path);
    const { error: updateError } = await admin.from("businesses").update({ profile_image_url: publicData.publicUrl }).eq("id", businessId);
    if (updateError) {
      await admin.storage.from("business-avatars").remove([path]);
      return json(500, { error: "Could not update the shop profile picture." });
    }
    return json(200, { ok: true, profile_image_url: publicData.publicUrl });
  }

  if (body.action === "submit") {
    const businessId = String(body.business_id || "");
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    const accuracy = Number(body.accuracy_m);
    const capturedAt = new Date(String(body.captured_at || ""));
    const image = String(body.image_base64 || "");
    if (!/^[0-9a-f-]{36}$/i.test(businessId)) return json(400, { error: "Invalid shop." });
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return json(400, { error: "Valid GPS coordinates are required." });
    if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 50) return json(400, { error: "GPS accuracy must be 50 metres or better. Please retry outdoors." });
    if (Number.isNaN(capturedAt.getTime()) || Math.abs(Date.now() - capturedAt.getTime()) > 120000) return json(400, { error: "The camera capture is too old. Take a new photo." });
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image) || image.length > 7_000_000) return json(400, { error: "A fresh camera JPEG is required (maximum 5 MB)." });

    const { data: business, error: businessError } = await admin
      .from("businesses").select("id,owner_id,shop_latitude,shop_longitude,shop_verification_status")
      .eq("id", businessId).maybeSingle();
    if (businessError || !business) return json(404, { error: "Shop not found." });
    if (business.owner_id !== auth.user.id) return json(403, { error: "You are not the owner of this shop." });

    const existingLat = business.shop_latitude;
    const existingLon = business.shop_longitude;
    if (existingLat !== null && existingLon !== null) {
      const distance = distanceMeters(Number(existingLat), Number(existingLon), latitude, longitude);
      if (distance > 100 && business.shop_verification_status !== "location_change_verification_required") {
        await admin.from("businesses").update({ shop_verification_status: "location_change_verification_required", shop_verified_at: null }).eq("id", businessId);
        return json(409, { error: "This capture is more than 100 metres from the registered shop location. Location change verification is required. Submit a fresh capture for the new location.", distance_m: Math.round(distance) });
      }
    }

    let bytes: Uint8Array;
    try {
      const encoded = image.slice("data:image/jpeg;base64,".length);
      bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    } catch { return json(400, { error: "The camera photo could not be decoded." }); }
    if (bytes.byteLength < 1000 || bytes.byteLength > 5 * 1024 * 1024) return json(400, { error: "Photo must be between 1 KB and 5 MB." });

    const path = businessId + "/" + crypto.randomUUID() + ".jpg";
    const { error: uploadError } = await admin.storage.from("shop-verification-private").upload(path, bytes, {
      contentType: "image/jpeg", cacheControl: "0", upsert: false,
    });
    if (uploadError) return json(500, { error: "Could not securely store the verification photo." });

    const { error: insertError } = await admin.from("shop_verification_submissions").insert({
      business_id: businessId, submitted_by: auth.user.id, photo_path: path,
      latitude, longitude, accuracy_m: accuracy, captured_at: capturedAt.toISOString(),
    });
    if (insertError) {
      await admin.storage.from("shop-verification-private").remove([path]);
      return json(500, { error: "Could not save the verification submission." });
    }

    const { error: updateError } = await admin.from("businesses").update({
      shop_latitude: latitude, shop_longitude: longitude, shop_location_accuracy_m: accuracy,
      shop_location_captured_at: capturedAt.toISOString(), shop_verification_status: "pending_verification",
      shop_verified_at: null, shop_verification_photo_path: path,
    }).eq("id", businessId);
    if (updateError) return json(500, { error: "Submission saved, but shop status could not be updated. Contact support." });
    return json(200, { ok: true, status: "pending_verification", message: "Shop verification submitted for review." });
  }

  if (body.action === "review") {
    const role = String(auth.user.app_metadata?.role || "");
    if (role !== "admin" && auth.user.email?.toLowerCase() !== "info@nexoranews.world") return json(403, { error: "Administrator access is required." });
    const submissionId = String(body.submission_id || "");
    const decision = String(body.decision || "");
    const note = String(body.note || "").slice(0, 500);
    if (!/^[0-9a-f-]{36}$/i.test(submissionId) || !["approved", "rejected"].includes(decision)) return json(400, { error: "Invalid review request." });
    const { data: submission, error: findError } = await admin.from("shop_verification_submissions")
      .select("id,business_id,photo_path,latitude,longitude,accuracy_m,review_status")
      .eq("id", submissionId).maybeSingle();
    if (findError || !submission) return json(404, { error: "Submission not found." });
    if (submission.review_status !== "pending") return json(409, { error: "This submission has already been reviewed." });
    const { error: reviewError } = await admin.from("shop_verification_submissions").update({
      review_status: decision, review_note: note || null, reviewed_at: new Date().toISOString(), reviewed_by: auth.user.id,
    }).eq("id", submissionId).eq("review_status", "pending");
    if (reviewError) return json(500, { error: "Could not save review." });
    const { error: businessUpdateError } = await admin.from("businesses").update({
      shop_verification_status: decision === "approved" ? "verified" : "rejected",
      shop_verified_at: decision === "approved" ? new Date().toISOString() : null,
      shop_latitude: submission.latitude, shop_longitude: submission.longitude,
      shop_location_accuracy_m: submission.accuracy_m, shop_verification_photo_path: submission.photo_path,
    }).eq("id", submission.business_id);
    if (businessUpdateError) return json(500, { error: "Review saved, but shop status update failed." });
    return json(200, { ok: true, status: decision });
  }

  return json(400, { error: "Unknown action." });
});
