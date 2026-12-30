import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { EgressClient, StreamProtocol } from "npm:livekit-server-sdk@2.21.0";

const cors={ "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function admin(user:any){return user?.app_metadata?.role==="admin"||user?.email?.trim().toLowerCase()==="info@nexoranews.world";}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const body=await req.json().catch(()=>null);if(!body||typeof body.action!=="string"||!uuid.test(body.businessId||""))return reply({error:"Invalid request"},400);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const auth=req.headers.get("Authorization")||"";
 const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
 const {data:{user},error:authError}=await userClient.auth.getUser();if(authError||!user)return reply({error:"Sign in required"},401);
 const db=createClient(url,service,{auth:{persistSession:false}});
 const {data:biz,error:bizErr}=await db.from("businesses").select("id,owner_id,identity_verification_status,shop_verification_status").eq("id",body.businessId).maybeSingle();
 if(bizErr||!biz)return reply({error:"Business not found"},404);
 if(!admin(user)&&biz.owner_id!==user.id)return reply({error:"Business owner or authorized admin required"},403);
 if(body.action!=="list"&&(biz.identity_verification_status!=="verified"||biz.shop_verification_status!=="verified"))return reply({error:"Identity and shop verification must be approved before multistreaming."},403);
 const livekitUrl=Deno.env.get("LIVEKIT_URL")?.trim(),key=Deno.env.get("LIVEKIT_API_KEY")?.trim(),secret=Deno.env.get("LIVEKIT_API_SECRET")?.trim();
 if(!livekitUrl||!key||!secret)return reply({error:"LiveKit credentials are not configured."},503);
 const parsed=new URL(livekitUrl);const http=parsed.protocol==="wss:"?"https://"+parsed.host:parsed.protocol==="ws:"?"http://"+parsed.host:livekitUrl.replace(/\/$/,"");
 const egress=new EgressClient(http,key,secret);
 if(body.action==="list"){
  const {data,error}=await db.from("live_stream_destinations").select("id,platform,display_name,rtmp_url,enabled,created_at").eq("business_id",biz.id).order("created_at",{ascending:true});
  if(error)return reply({error:"Could not load destinations"},500);
  return reply({destinations:data||[]});
 }
 if(body.action==="save"){
  const platform=String(body.platform||"custom");const name=String(body.displayName||"").trim().slice(0,80);
  const rtmp=String(body.rtmpUrl||"").trim();const streamKey=String(body.streamKey||"").trim();
  if(!["youtube","facebook","tiktok","twitch","custom"].includes(platform)||!name||!/^rtmps?:\/\//i.test(rtmp)||!streamKey||streamKey.length>512)return reply({error:"Enter a valid platform, label, RTMP server URL and stream key."},400);
  const row={business_id:biz.id,platform,display_name:name,rtmp_url:rtmp,stream_key:streamKey,enabled:body.enabled!==false,created_by:user.id,updated_at:new Date().toISOString()};
  const query=uuid.test(body.id||"")?db.from("live_stream_destinations").update(row).eq("id",body.id).eq("business_id",biz.id):db.from("live_stream_destinations").insert(row);
  const {data,error}=await query.select("id,platform,display_name,rtmp_url,enabled").single();
  if(error)return reply({error:"Could not save destination. Check for duplicates and retry."},500);
  return reply({destination:data});
 }
 if(body.action==="delete"){
  if(!uuid.test(body.id||""))return reply({error:"Destination id required"},400);
  const {error}=await db.from("live_stream_destinations").delete().eq("id",body.id).eq("business_id",biz.id);
  if(error)return reply({error:"Could not delete destination"},500);return reply({deleted:true});
 }
 if(body.action==="start"){
  const ids=Array.isArray(body.destinationIds)?body.destinationIds.filter((id:string)=>uuid.test(id)).slice(0,8):[];
  if(!ids.length)return reply({error:"Select at least one destination"},400);
  // Prevent duplicate egress outputs when a user taps Go Live twice or a page refresh loses UI state.
  const {data:existing,error:existingError}=await db.from("live_stream_broadcasts").select("id,status").eq("business_id",biz.id).in("status",["starting","active","live","running"]).order("started_at",{ascending:false}).limit(1).maybeSingle();
  if(existingError)return reply({error:"Could not verify whether a multistream session is already active."},500);
  if(existing)return reply({error:"A multistream session is already running or starting. End that session before starting another.",broadcastId:existing.id,status:existing.status},409);
  const {data:stream}=await db.from("live_tv_streams").select("is_live,livekit_room_name").eq("business_id",biz.id).maybeSingle();
  if(!stream?.is_live||!stream.livekit_room_name)return reply({error:"Start the SEN AI phone or OBS broadcast first; it must be live."},409);
  const {data:destinations,error}=await db.from("live_stream_destinations").select("id,rtmp_url,stream_key,enabled").eq("business_id",biz.id).in("id",ids);
  if(error||!destinations||destinations.length!==ids.length||destinations.some((d:any)=>!d.enabled))return reply({error:"One or more selected destinations are unavailable or disabled."},400);
  const outputs=destinations.map((d:any)=>d.rtmp_url.replace(/\/$/,"")+"/"+d.stream_key);
  try{
   const info=await egress.startRoomCompositeEgress(stream.livekit_room_name,{stream:{protocol:StreamProtocol.RTMP,urls:outputs}});
   const {data:session,error:saveErr}=await db.from("live_stream_broadcasts").insert({business_id:biz.id,livekit_room_name:stream.livekit_room_name,egress_id:info.egressId,destination_ids:ids,status:"starting",started_by:user.id}).select("id,egress_id,status,started_at").single();
   if(saveErr){try{await egress.stopEgress(info.egressId);}catch{};throw saveErr;}
   return reply({broadcast:session,outputCount:outputs.length});
  }catch(err){console.error("multistream start failed",err);return reply({error:"Could not start multi-platform output. Verify the RTMP endpoints and LiveKit egress configuration."},503);}
 }
 if(body.action==="end"){
  if(!uuid.test(body.broadcastId||""))return reply({error:"Broadcast id required"},400);
  const {data:session,error}=await db.from("live_stream_broadcasts").select("id,egress_id,status").eq("id",body.broadcastId).eq("business_id",biz.id).maybeSingle();
  if(error||!session)return reply({error:"Broadcast session not found"},404);
  try{await egress.stopEgress(session.egress_id);}catch(err){console.warn("egress stop returned",err);}
  const {error:updateError}=await db.from("live_stream_broadcasts").update({status:"ended",ended_at:new Date().toISOString()}).eq("id",session.id);
  if(updateError)return reply({error:"Egress stopped but session record could not be updated."},500);
  return reply({ended:true});
 }
 return reply({error:"Unsupported action"},400);
});
