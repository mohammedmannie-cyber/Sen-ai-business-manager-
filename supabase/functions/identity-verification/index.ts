import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function isAdmin(user: any) {
  // Match the existing SEN AI admin gate in app/page.tsx exactly.
  return user?.email?.trim().toLowerCase() === "info@nexoranews.world" || user?.app_metadata?.role === "admin";
}
function decodeCameraJpeg(base64: string) {
  if (!base64 || base64.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 16) throw new Error("Each camera image must be under 5 MB.");
  const raw = atob(base64);
  if (raw.length < 4 || raw.length > MAX_IMAGE_BYTES || raw.charCodeAt(0) !== 0xff || raw.charCodeAt(1) !== 0xd8)
    throw new Error("Only JPEG camera captures under 5 MB are accepted.");
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function decodeRegistrationDocument(input: unknown) {
  if (!input || typeof input !== "object") throw new Error("Upload an RCCM or NINEA business registration document.");
  const file = input as { base64?: unknown; mimeType?: unknown };
  const mimeType = typeof file.mimeType === "string" ? file.mimeType.toLowerCase() : "";
  if (!["application/pdf","image/jpeg","image/png"].includes(mimeType)) throw new Error("Business documents must be PDF, JPG, or PNG files.");
  const base64 = typeof file.base64 === "string" ? file.base64 : "";
  if (!base64 || base64.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 16) throw new Error("Each business document must be 5 MB or smaller.");
  const raw = atob(base64);
  if (!raw.length || raw.length > MAX_IMAGE_BYTES) throw new Error("Each business document must be 5 MB or smaller.");
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  const valid = mimeType === "application/pdf"
    ? bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
    : mimeType === "image/jpeg"
      ? bytes[0] === 0xff && bytes[1] === 0xd8
      : bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (!valid) throw new Error("The selected file does not match its file type.");
  return { bytes, mimeType };
}
async function createCertificate(accountCode: string, shopName: string, reviewedAt: string, caseId: string) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const gold = rgb(0.78, 0.61, 0.22);
  page.drawRectangle({ x: 28, y: 28, width: 539, height: 785, borderColor: gold, borderWidth: 2 });
  page.drawText("SEN AI", { x: 230, y: 740, size: 26, font: bold, color: gold });
  page.drawText("BUSINESS IDENTITY & SHOP VERIFICATION", { x: 92, y: 690, size: 16, font: bold, color: rgb(0.08,0.08,0.08) });
  page.drawText("VERIFICATION CERTIFICATE", { x: 160, y: 640, size: 20, font: bold, color: gold });
  page.drawText("This document confirms that the following business account", { x: 90, y: 580, size: 12, font });
  page.drawText("has completed the SEN AI identity and shop verification review.", { x: 90, y: 560, size: 12, font });
  page.drawText("Shop name:", { x: 90, y: 500, size: 12, font: bold });
  page.drawText(shopName.slice(0, 120), { x: 180, y: 500, size: 12, font });
  page.drawText("Account code:", { x: 90, y: 460, size: 12, font: bold });
  page.drawText(accountCode, { x: 180, y: 460, size: 12, font: bold, color: gold });
  page.drawText("Verification result:", { x: 90, y: 420, size: 12, font: bold });
  page.drawText("APPROVED / VERIFIED", { x: 220, y: 420, size: 12, font: bold, color: rgb(0.12,0.45,0.25) });
  page.drawText("Review date:", { x: 90, y: 380, size: 12, font: bold });
  page.drawText(new Date(reviewedAt).toISOString().slice(0,10), { x: 180, y: 380, size: 12, font });
  page.drawText("Certificate reference:", { x: 90, y: 340, size: 12, font: bold });
  page.drawText(caseId, { x: 220, y: 340, size: 9, font });
  page.drawText("This certificate does not contain identity-card images or selfie evidence.", { x: 70, y: 250, size: 10, font });
  page.drawText("SEN AI • Secure business verification", { x: 150, y: 100, size: 11, font: bold, color: gold });
  return await pdf.save();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const authorization = request.headers.get("Authorization");
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!authorization || !url || !anon || !service) return reply({ error: "Authentication/backend configuration missing." }, 401);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) return reply({ error: "Please sign in again." }, 401);
  const adminClient = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== "string") return reply({ error: "A valid action is required." }, 400);

  if (body.action === "admin_queue") {
    if (!isAdmin(user)) return reply({ error: "Admin access required." }, 403);
    const { data: rows, error } = await adminClient.from("identity_verification_cases")
      .select("id,business_id,owner_id,id_front_path,id_back_path,selfie_path,ninea_document_path,rccm_document_path,rccm_applicable,account_code,shop_name_snapshot,status,submitted_at")
      .eq("status", "pending").order("submitted_at", { ascending: true }).limit(100);
    if (error) return reply({ error: "Could not load identity review queue." }, 500);
    const queue = [];
    for (const row of rows ?? []) {
      const urls: Record<string,string|null> = {};
      for (const [key,path] of [["id_front_url",row.id_front_path],["id_back_url",row.id_back_path],["selfie_url",row.selfie_path],["ninea_url",row.ninea_document_path],["rccm_url",row.rccm_document_path]]) {
        if (!path) { urls[key] = null; continue; }
        const { data } = await adminClient.storage.from("identity-verification-private").createSignedUrl(path, 300);
        urls[key] = data?.signedUrl ?? null;
      }
      queue.push({ id:row.id, business_id:row.business_id, owner_id:row.owner_id, account_code:row.account_code, shop_name:row.shop_name_snapshot, submitted_at:row.submitted_at, rccm_applicable:row.rccm_applicable, ...urls });
    }
    return reply({ queue });
  }

  if (body.action === "admin_review") {
    if (!isAdmin(user)) return reply({ error: "Admin access required." }, 403);
    const caseId = typeof body.caseId === "string" ? body.caseId : "";
    const decision = body.decision;
    if (!uuidRe.test(caseId) || !["verified","rejected"].includes(decision)) return reply({ error: "Invalid review input." }, 400);
    const { data: record, error: readErr } = await adminClient.from("identity_verification_cases").select("*").eq("id",caseId).eq("status","pending").maybeSingle();
    if (readErr || !record) return reply({ error: "Case missing or already reviewed." }, 409);
    if (decision === "verified") {
      const { data: business, error: businessReadErr } = await adminClient.from("businesses")
        .select("shop_verification_status")
        .eq("id", record.business_id)
        .eq("owner_id", record.owner_id)
        .maybeSingle();
      if (businessReadErr || !business || business.shop_verification_status !== "verified") {
        return reply({ error: "Shop GPS and storefront verification must be approved before identity approval and certificate generation." }, 409);
      }
    }
    const reviewedAt = new Date().toISOString();
    let certificatePath: string | null = null;
    if (decision === "verified") {
      const pdfBytes = await createCertificate(record.account_code,record.shop_name_snapshot,reviewedAt,record.id);
      certificatePath = `${record.owner_id}/${record.business_id}/verification-${record.id}.pdf`;
      const { error: uploadErr } = await adminClient.storage.from("identity-verification-documents").upload(certificatePath,pdfBytes,{contentType:"application/pdf",upsert:false});
      if (uploadErr) return reply({ error: "Could not generate the secure verification certificate." },500);
    }
    const { error: updateErr } = await adminClient.from("identity_verification_cases").update({
      status:decision, reviewer_id:user.id, reviewer_notes:typeof body.notes==="string"?body.notes.slice(0,1000):"",
      reviewed_at:reviewedAt, verification_document_path:certificatePath
    }).eq("id",caseId).eq("status","pending");
    if (updateErr) {
      if (certificatePath) await adminClient.storage.from("identity-verification-documents").remove([certificatePath]);
      return reply({ error: "Review could not be saved." },500);
    }
    const { error: businessErr } = await adminClient.from("businesses").update({
      identity_verification_status:decision, identity_verified_at:decision==="verified"?reviewedAt:null,
      identity_verification_document_path:certificatePath
    }).eq("id",record.business_id).eq("owner_id",record.owner_id);
    if (businessErr) return reply({ error: "Review saved, but account status could not be synchronized." },500);
    // No client-side evidence access is granted; signed reviewer links expire shortly.
    return reply({ reviewed:true, decision, certificateGenerated:decision==="verified" });
  }

  if (body.action === "certificate_link") {
    const businessId = typeof body.businessId === "string" ? body.businessId : "";
    if (!uuidRe.test(businessId)) return reply({ error: "A valid shop is required." },400);
    const { data: record, error } = await adminClient.from("identity_verification_cases")
      .select("owner_id,business_id,status,verification_document_path").eq("business_id",businessId).eq("owner_id",user.id).eq("status","verified").maybeSingle();
    if (error || !record || !record.verification_document_path) return reply({ error: "Your certificate is not available until verification is approved." },403);
    const { data } = await adminClient.storage.from("identity-verification-documents").createSignedUrl(record.verification_document_path,120);
    if (!data?.signedUrl) return reply({ error: "Certificate link could not be created." },500);
    return reply({ certificateUrl:data.signedUrl, expiresInSeconds:120 });
  }

  if (body.action === "submit") {
    const businessId = typeof body.businessId === "string" ? body.businessId : "";
    if (!uuidRe.test(businessId)) return reply({ error: "A valid shop is required." },400);
    const { data: business, error } = await adminClient.from("businesses").select("id,owner_id,name,account_code,identity_verification_status").eq("id",businessId).maybeSingle();
    if (error || !business) return reply({ error: "Shop not found." },404);
    if (business.owner_id !== user.id) return reply({ error: "Only the shop owner can submit identity verification." },403);
    if (business.identity_verification_status === "verified") return reply({ error: "This account is already verified." },409);
    const { data: previous } = await adminClient.from("identity_verification_cases").select("id,status").eq("business_id",businessId).eq("owner_id",user.id).eq("status","pending").maybeSingle();
    if (previous) return reply({ error: "Your identity verification is already awaiting review." },409);
    let front:Uint8Array, back:Uint8Array, selfie:Uint8Array;
    let nineaDoc: {bytes:Uint8Array;mimeType:string}|null=null;
    let rccmDoc: {bytes:Uint8Array;mimeType:string}|null=null;
    try {
      front=decodeCameraJpeg(typeof body.idFrontBase64==="string"?body.idFrontBase64:"");
      back=decodeCameraJpeg(typeof body.idBackBase64==="string"?body.idBackBase64:"");
      selfie=decodeCameraJpeg(typeof body.selfieBase64==="string"?body.selfieBase64:"");
      if (body.nineaDocument) nineaDoc=decodeRegistrationDocument(body.nineaDocument);
      if (body.rccmDocument) rccmDoc=decodeRegistrationDocument(body.rccmDocument);
      if (!nineaDoc && !rccmDoc) throw new Error("Upload at least one official business registration document: NINEA, RCCM, or an equivalent certificate.");
    } catch(e) { return reply({ error:e instanceof Error?e.message:"Invalid verification evidence." },400); }
    const base=user.id+"/"+businessId+"/"+crypto.randomUUID();
    const paths=[base+"/id-front.jpg",base+"/id-back.jpg",base+"/selfie.jpg"];
    const documentPaths:{ninea:string|null;rccm:string|null}={ninea:null,rccm:null};
    const bucket=adminClient.storage.from("identity-verification-private");
    for (const [i,bytes] of [front,back,selfie].entries()) {
      const { error: uploadErr } = await bucket.upload(paths[i],bytes,{contentType:"image/jpeg",upsert:false});
      if (uploadErr) { await bucket.remove(paths.slice(0,i)); return reply({ error:"Secure identity evidence upload failed." },500); }
    }
    const uploadedDocs:string[]=[];
    for (const [kind,doc] of [["ninea",nineaDoc],["rccm",rccmDoc]] as const) {
      if (!doc) continue;
      const extension=doc.mimeType==="application/pdf"?"pdf":doc.mimeType==="image/png"?"png":"jpg";
      const docPath=base+"/"+kind+"-registration."+extension;
      const {error:docUploadErr}=await bucket.upload(docPath,doc.bytes,{contentType:doc.mimeType,upsert:false});
      if (docUploadErr) { await bucket.remove([...paths,...uploadedDocs]); return reply({error:"Secure business registration document upload failed."},500); }
      uploadedDocs.push(docPath);
      documentPaths[kind]=docPath;
    }
    const { data: created, error: insertErr } = await adminClient.from("identity_verification_cases").insert({
      business_id:businessId, owner_id:user.id, id_front_path:paths[0], id_back_path:paths[1], selfie_path:paths[2],
      ninea_document_path:documentPaths.ninea, rccm_document_path:documentPaths.rccm,
      rccm_applicable:!!rccmDoc, account_code:business.account_code, shop_name_snapshot:business.name, status:"pending"
    }).select("id,status,submitted_at").single();
    if (insertErr) { await bucket.remove([...paths,...uploadedDocs]); return reply({ error:"Could not submit identity verification." },500); }
    const { error: statusErr } = await adminClient.from("businesses").update({identity_verification_status:"pending"}).eq("id",businessId).eq("owner_id",user.id);
    if (statusErr) return reply({ error:"Case submitted but account status sync failed. Contact support." },500);
    return reply({ submitted:true, case:created });
  }
  return reply({ error:"Unsupported action." },400);
});