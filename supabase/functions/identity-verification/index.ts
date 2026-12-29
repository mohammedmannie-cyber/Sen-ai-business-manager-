import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument, StandardFonts } from "npm:pdf-lib@1.17.1";

const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...headers,"Content-Type":"application/json","Cache-Control":"no-store"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function admin(user:any){const m=user?.app_metadata??{};return m.role==="admin"||(Array.isArray(m.roles)&&m.roles.includes("admin"));}
function photo(value:unknown){if(typeof value!=="string"||!value)throw new Error("All three camera captures are required.");const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));if(bytes.length<4||bytes.length>2*1024*1024||bytes[0]!==255||bytes[1]!==216)throw new Error("Each evidence photo must be a JPEG under 2 MB.");return bytes;}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return json({error:"Method not allowed."},405);
 const auth=req.headers.get("Authorization"),url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!auth||!url||!anon||!service)return json({error:"Backend authentication configuration missing."},401);
 const uc=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error}=await uc.auth.getUser();if(error||!user)return json({error:"Sign in again."},401);
 const sc=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const body=await req.json().catch(()=>null);if(!body||typeof body.action!=="string")return json({error:"Action required."},400);
 if(body.action==="submit"){const total=["idFrontBase64","idBackBase64","selfieBase64"].reduce((n,k)=>n+(typeof body[k]==="string"?body[k].length:0),0);if(total>5*1024*1024)return json({error:"Evidence payload is too large. Capture clearer, compressed photos and retry."},413);}
 if(body.action==="submit"){
   if(!uuid.test(body.businessId??""))return json({error:"Shop ID is invalid."},400);
   const {data:b}=await sc.from("businesses").select("id,owner_id,name,account_code,identity_verification_status").eq("id",body.businessId).maybeSingle();
   if(!b)return json({error:"Shop not found."},404);if(b.owner_id!==user.id)return json({error:"Only the shop owner can submit identity verification."},403);
   if(b.identity_verification_status==="pending"||b.identity_verification_status==="verified")return json({error:"Identity verification is already pending or complete."},409);
   let front:Uint8Array,back:Uint8Array,selfie:Uint8Array;try{front=photo(body.idFrontBase64);back=photo(body.idBackBase64);selfie=photo(body.selfieBase64);}catch(e){return json({error:e instanceof Error?e.message:"Invalid evidence."},422);}
   const caseId=crypto.randomUUID(),base=b.id+"/"+caseId;
   const storage=sc.storage.from("identity-verification-private");
   const paths=[base+"/id-front.jpg",base+"/id-back.jpg",base+"/selfie.jpg"];
   for(let i=0;i<3;i++){const {error:up}=await storage.upload(paths[i],[front,back,selfie][i],{contentType:"image/jpeg",upsert:false});if(up){await storage.remove(paths.slice(0,i));return json({error:"Private evidence upload failed."},500);}}
   const {error:ins}=await sc.from("identity_verification_cases").insert({id:caseId,business_id:b.id,owner_id:user.id,id_front_path:paths[0],id_back_path:paths[1],selfie_path:paths[2],account_code:b.account_code,shop_name_snapshot:b.name,status:"pending"});
   if(ins){await storage.remove(paths);if(ins.code==="23505")return json({error:"A verification request is already pending for this shop."},409);return json({error:"Could not save verification case."},500);}
   const {error:updb}=await sc.from("businesses").update({identity_verification_status:"pending"}).eq("id",b.id).eq("owner_id",user.id);
   if(updb){await sc.from("identity_verification_cases").delete().eq("id",caseId);await storage.remove(paths);return json({error:"Could not update shop verification status; submission was rolled back."},500);}
   return json({submitted:true,status:"pending",caseId});
 }
 if(body.action==="admin_queue"){
   if(!admin(user))return json({error:"Admin access required."},403);
   const {data:rows,error:qe}=await sc.from("identity_verification_cases").select("id,business_id,owner_id,account_code,shop_name_snapshot,submitted_at,status").eq("status","pending").order("submitted_at").limit(50);
   if(qe)return json({error:"Could not load review queue."},500);
   const queue=[];for(const row of rows??[]){const {data:front}=await sc.storage.from("identity-verification-private").createSignedUrl(row.id_front_path??row.business_id+"/"+row.id+"/id-front.jpg",90);const {data:back}=await sc.storage.from("identity-verification-private").createSignedUrl(row.business_id+"/"+row.id+"/id-back.jpg",90);const {data:selfie}=await sc.storage.from("identity-verification-private").createSignedUrl(row.business_id+"/"+row.id+"/selfie.jpg",90);queue.push({...row,evidence:{front:front?.signedUrl??null,back:back?.signedUrl??null,selfie:selfie?.signedUrl??null}});}
   return json({queue});
 }
 if(body.action==="admin_review"){
   if(!admin(user))return json({error:"Admin access required."},403);
   if(!uuid.test(body.caseId??"")||!["verified","rejected"].includes(body.decision))return json({error:"Review input invalid."},400);
   const {data:row,error:re}=await sc.from("identity_verification_cases").select("id,business_id,owner_id,account_code,shop_name_snapshot,status").eq("id",body.caseId).maybeSingle();
   if(re||!row)return json({error:"Case not found."},404);if(row.status!=="pending")return json({error:"This case was already reviewed."},409);
   const note=typeof body.notes==="string"?body.notes.slice(0,500).replace(/\b\d{6,}\b/g,"[redacted number]").replace(/[^\x20-\x7E]/g,"?"):"";
   const pdf=await PDFDocument.create();const page=pdf.addPage([595,842]);const font=await pdf.embedFont(StandardFonts.Helvetica);const title=await pdf.embedFont(StandardFonts.HelveticaBold);
   page.drawText("SEN AI - Identity Verification Record",{x:48,y:790,size:18,font:title});
   const lines=["Account code: "+String(row.account_code??"").slice(0,100),"Shop name: "+String(row.shop_name_snapshot??"").slice(0,160),"Verification result: "+body.decision,"Reviewed at (UTC): "+new Date().toISOString(),"Review authority: SEN AI authorized administrator","Review notes: "+note,"Evidence: ID front, ID back, and selfie submitted; evidence is not embedded in this document.","ID number: Not included."];
   let y=745;for(const line of lines){page.drawText(line,{x:48,y,size:11,font});y-=32;}
   const pdfBytes=await pdf.save();const docPath=row.business_id+"/"+row.id+"/verification-record.pdf";
   const {error:docErr}=await sc.storage.from("identity-verification-documents").upload(docPath,pdfBytes,{contentType:"application/pdf",upsert:false});
   if(docErr)return json({error:"Could not create private verification document."},500);
   const reviewedAt=new Date().toISOString();
   const {data:finalized,error:finalizeErr}=await sc.rpc("finalize_identity_verification_review",{p_case_id:row.id,p_decision:body.decision,p_reviewer_id:user.id,p_reviewer_notes:note,p_reviewed_at:reviewedAt,p_document_path:docPath});
   if(finalizeErr||finalized!==true){await sc.storage.from("identity-verification-documents").remove([docPath]);return json({error:"Review could not be finalized. The case may already have been reviewed."},409);}
   // Once reviewed, the queue no longer issues signed evidence links. Private originals remain backend-only for retention policy.
   return json({reviewed:true,status:body.decision,documentPath:docPath});
 }
 if(body.action==="owner_document"){
   if(!uuid.test(body.businessId??""))return json({error:"Shop ID invalid."},400);
   const {data:b,error:be}=await sc.from("businesses").select("id,owner_id,identity_verification_status,identity_verification_document_path,account_code,name,identity_verified_at").eq("id",body.businessId).maybeSingle();
   if(be||!b||b.owner_id!==user.id)return json({error:"Shop not found or access denied."},404);
   if(b.identity_verification_status!=="verified"||!b.identity_verification_document_path)return json({error:"The verification file is available only after approval."},403);
   const {data:doc,error:de}=await sc.storage.from("identity-verification-documents").createSignedUrl(b.identity_verification_document_path,60,{download:"SEN-AI-Verification-Record.pdf"});
   if(de||!doc?.signedUrl)return json({error:"Could not prepare the private verification file."},500);
   return json({url:doc.signedUrl,accountCode:b.account_code,shopName:b.name,verifiedAt:b.identity_verified_at});
 }
 if(body.action==="admin_document"){
   if(!admin(user))return json({error:"Admin access required."},403);
   if(!uuid.test(body.caseId??""))return json({error:"Case ID invalid."},400);
   const {data:row}=await sc.from("identity_verification_cases").select("status,verification_document_path").eq("id",body.caseId).maybeSingle();
   if(!row||!row.verification_document_path||row.status==="pending")return json({error:"Verification document unavailable."},404);
   const {data}=await sc.storage.from("identity-verification-documents").createSignedUrl(row.verification_document_path,60);
   return json({url:data?.signedUrl??null});
 }
 return json({error:"Unsupported action."},400);
});