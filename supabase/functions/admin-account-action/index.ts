import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")!;const anon=Deno.env.get("SUPABASE_ANON_KEY")!;const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader=req.headers.get("Authorization")||"";const token=authHeader.replace(/^Bearer\s+/i,"");if(!token)return json({error:"Authentication required"},401);
  const authClient=createClient(url,anon,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false}});
  const {data:{user},error:authError}=await authClient.auth.getUser(token);if(authError||!user)return json({error:"Invalid session"},401);
  const admin=user.email?.trim().toLowerCase()==="info@nexoranews.world"||user.app_metadata?.role==="admin";if(!admin)return json({error:"Administrator access required"},403);
  const serviceClient=createClient(url,service,{auth:{persistSession:false}});
  const body=await req.json();const action=String(body.action||"");
  if(action==="list_users"){
   const {data,error}=await serviceClient.auth.admin.listUsers({page:1,perPage:1000});if(error)throw error;
   const users=(data.users||[]).map(u=>({id:u.id,email:u.email||null,created_at:u.created_at,last_sign_in_at:u.last_sign_in_at||null,banned_until:u.banned_until||null}));
   return json({users});
  }
  if(action==="ban"||action==="unban"){
   const userId=String(body.userId||"");const reason=String(body.reason||"").trim();
   if(!userId)return json({error:"User ID is required"},400);
   if(userId===user.id)return json({error:"You cannot ban your own administrator account"},400);
   if(action==="ban"&&reason.length<5)return json({error:"A ban reason of at least 5 characters is required"},400);
   const {data:target,error:targetError}=await serviceClient.auth.admin.getUserById(userId);if(targetError||!target.user)return json({error:"Account not found"},404);
   if(target.user.email?.trim().toLowerCase()==="info@nexoranews.world"||target.user.app_metadata?.role==="admin")return json({error:"Administrator accounts cannot be banned here"},403);
   const {error:updateError}=await serviceClient.auth.admin.updateUserById(userId,{ban_duration:action==="ban"?"876000h":"none"});if(updateError)throw updateError;
   await serviceClient.from("sen_ai_admin_audit_log").insert({actor_user_id:user.id,action:action==="ban"?"ban_account":"unban_account",target_type:"user",target_id:userId,reason:action==="ban"?reason:"Ban lifted",details:{email:target.user.email||null}});
   return json({ok:true,action,userId});
  }
  return json({error:"Unsupported action"},400);
 }catch(error){console.error("admin-account-action",error);return json({error:error instanceof Error?error.message:"Unexpected admin action error"},500);}
});
