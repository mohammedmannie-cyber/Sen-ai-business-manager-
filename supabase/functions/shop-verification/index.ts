import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import jpeg from "npm:jpeg-js@0.4.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status=200) => new Response(JSON.stringify(body), {
  status, headers: {...corsHeaders, "Content-Type":"application/json", "Cache-Control":"no-store"}
});
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function decodeJpeg(base64: string) {
  const raw = atob(base64);
  if (raw.length < 4 || raw.length > 5 * 1024 * 1024) throw new Error("Photo must be JPEG and under 5 MB.");
  if (raw.charCodeAt(0)!==0xff || raw.charCodeAt(1)!==0xd8) throw new Error("Only a camera JPEG capture is accepted.");
  const bytes = new Uint8Array(raw.length);
  for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
  const decoded = jpeg.decode(bytes, {useTArray:true, formatAsRGBA:true});
  if (decoded.width < 320 || decoded.height < 320 || decoded.width > 6000 || decoded.height > 6000) throw new Error("Photo resolution is not acceptable.");
  return decoded;
}
// Conservative server-side image quality gate. A human administrator still performs the
// final paper/printed-image inspection before a shop can become verified.
function photoQualityGate(base64: string) {
  const img = decodeJpeg(base64);
  const {data,width,height}=img;
  let lumSum=0, lumSq=0, sampled=0, dark=0;
  const step=Math.max(1,Math.floor(Math.sqrt((width*height)/12000)));
  for(let y=0;y<height;y+=step) for(let x=0;x<width;x+=step) {
    const i=(y*width+x)*4;
    const lum=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    lumSum+=lum; lumSq+=lum*lum; sampled++; if(lum<35) dark++;
  }
  const mean=lumSum/sampled;
  const variance=Math.max(0,lumSq/sampled-mean*mean);
  const darkRatio=dark/sampled;
  if(mean<48 || darkRatio>0.72) return {ok:false,reason:"Photo is too dark or appears to have been captured at night. Take a new daylight photo."};
  if(mean>247 && variance<180) return {ok:false,reason:"Photo appears blank or paper-like. Capture the actual shop storefront in daylight."};
  return {ok:true,width,height,meanLuminance:Math.round(mean),contrast:Math.round(Math.sqrt(variance))};
}
function isAdmin(user:any) {
  const appMeta=user?.app_metadata ?? {};
  const roles=Array.isArray(appMeta.roles)?appMeta.roles:[];
  return appMeta.role==="admin" || roles.includes("admin") || user?.email?.toLowerCase()==="info@nexoranews.world";
}
Deno.serve(async (request:Request)=>{
  if(request.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
  if(request.method!=="POST") return reply({error:"Method not allowed."},405);
  const authorization=request.headers.get("Authorization");
  const url=Deno.env.get("SUPABASE_URL");
  const anon=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!authorization||!url||!anon||!service) return reply({error:"Authentication/backend configuration missing."},401);
  const userClient=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authErr}=await userClient.auth.getUser();
  if(authErr||!user) return reply({error:"Please sign in again."},401);
  const adminClient=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const body=await request.json().catch(()=>null);
  if(!body||typeof body.action!=="string") return reply({error:"A valid action is required."},400);

  if(body.action==="admin_queue") {
    if(!isAdmin(user)) return reply({error:"Admin access required."},403);
    const {data:rows,error}=await adminClient.from("shop_verification_submissions")
      .select("id,business_id,owner_id,latitude,longitude,accuracy_m,photo_path,captured_at,submitted_at,status")
      .eq("status","pending").order("submitted_at",{ascending:true}).limit(100);
    if(error) return reply({error:"Could not load review queue."},500);
    const queue=[];
    for(const row of rows??[]) {
      const {data:signed}=await adminClient.storage.from("shop-verification-private").createSignedUrl(row.photo_path,300);
      const {data:business}=await adminClient.from("businesses").select("name").eq("id",row.business_id).maybeSingle();
      queue.push({...row,business_name:business?.name??"Shop",photo_url:signed?.signedUrl??null});
    }
    return reply({queue});
  }

  if(body.action==="admin_review") {
    if(!isAdmin(user)) return reply({error:"Admin access required."},403);
    if(!uuidRe.test(body.submissionId??"")||!["approved","rejected"].includes(body.decision)) return reply({error:"Invalid review input."},400);
    const {data,error}=await adminClient.rpc("review_shop_verification",{
      submission_id_input:body.submissionId,decision_input:body.decision,
      notes_input:typeof body.notes==="string"?body.notes.slice(0,1000):"",reviewer_id_input:user.id
    });
    if(error) return reply({error:error.message.includes("already reviewed")?"This submission was already reviewed.":"Review could not be saved."},409);
    return reply(data);
  }

  const businessId=typeof body.businessId==="string"?body.businessId:"";
  if(!uuidRe.test(businessId)) return reply({error:"A valid shop is required."},400);
  const {data:business,error:businessErr}=await adminClient.from("businesses").select("id,owner_id,shop_latitude,shop_longitude,shop_verification_status").eq("id",businessId).maybeSingle();
  if(businessErr||!business) return reply({error:"Shop not found."},404);
  if(business.owner_id!==user.id) return reply({error:"Only the shop owner can submit verification."},403);

  if(body.action==="profile_photo") {
    const base64=typeof body.photoBase64==="string"?body.photoBase64:"";
    if(!base64) return reply({error:"Capture the shop photo with the camera."},400);
    let gate; try { gate=photoQualityGate(base64); } catch(e) { return reply({error:e instanceof Error?e.message:"Invalid photo."},400); }
    if(!gate.ok) return reply({error:gate.reason},422);
    const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const path=`${businessId}/shop-profile-${crypto.randomUUID()}.jpg`;
    const {error:uploadErr}=await adminClient.storage.from("business-avatars").upload(path,bytes,{contentType:"image/jpeg",upsert:false});
    if(uploadErr) return reply({error:"Photo upload failed."},500);
    const {data:publicUrl}=adminClient.storage.from("business-avatars").getPublicUrl(path);
    const {error:updateErr}=await adminClient.from("businesses").update({profile_image_url:publicUrl.publicUrl}).eq("id",businessId).eq("owner_id",user.id);
    if(updateErr) return reply({error:"Could not update shop profile photo."},500);
    return reply({saved:true,photoUrl:publicUrl.publicUrl,quality:gate});
  }

  if(body.action==="submit") {
    const lat=Number(body.latitude),lon=Number(body.longitude),accuracy=Number(body.accuracyM);
    const captured=Date.parse(body.capturedAt??"");
    const base64=typeof body.photoBase64==="string"?body.photoBase64:"";
    if(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lon)||lon < -180||lon>180) return reply({error:"Valid GPS coordinates are required."},400);
    if(!Number.isFinite(accuracy)||accuracy<=0||accuracy>50) return reply({error:"GPS accuracy must be 50 metres or better."},422);
    if(!Number.isFinite(captured)||Date.now()-captured>120000||captured>Date.now()+30000) return reply({error:"Capture a fresh photo now; old or future timestamps are rejected."},422);
    if(!base64) return reply({error:"A fresh camera capture is required."},400);
    let gate; try { gate=photoQualityGate(base64); } catch(e) { return reply({error:e instanceof Error?e.message:"Invalid photo."},400); }
    if(!gate.ok) return reply({error:gate.reason},422);
    let status="pending_verification";
    if(business.shop_latitude!==null&&business.shop_longitude!==null&&business.shop_verification_status==="verified") {
      const rad=Math.PI/180, dLat=(lat-business.shop_latitude)*rad,dLon=(lon-business.shop_longitude)*rad;
      const a=Math.sin(dLat/2)**2+Math.cos(business.shop_latitude*rad)*Math.cos(lat*rad)*Math.sin(dLon/2)**2;
      const meters=6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
      if(meters>100) status="location_change_verification_required";
    }
    const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const path=`${businessId}/${crypto.randomUUID()}.jpg`;
    const {error:uploadErr}=await adminClient.storage.from("shop-verification-private").upload(path,bytes,{contentType:"image/jpeg",upsert:false});
    if(uploadErr) return reply({error:"Secure photo upload failed."},500);
    const {data:submission,error:insertErr}=await adminClient.from("shop_verification_submissions").insert({
      business_id:businessId,owner_id:user.id,latitude:lat,longitude:lon,accuracy_m:accuracy,
      photo_path:path,captured_at:new Date(captured).toISOString()
    }).select("id,status,submitted_at").single();
    if(insertErr) { await adminClient.storage.from("shop-verification-private").remove([path]); return reply({error:"Could not submit verification."},500); }
    const {error:updateErr}=await adminClient.from("businesses").update({shop_verification_status:status}).eq("id",businessId).eq("owner_id",user.id);
    if(updateErr) return reply({error:"Submission saved but shop status update failed. Contact support."},500);
    return reply({submitted:true,submission,status,quality:{width:gate.width,height:gate.height}});
  }
  return reply({error:"Unsupported action."},400);
});