"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
type Reward={id:string;title:string;description:string|null;points_cost:number};
export default function CustomerLoyaltyCard({businessId}:{businessId:string}){
 const db=createClient();
 const [enabled,setEnabled]=useState(false);const [balance,setBalance]=useState(0);const [lifetime,setLifetime]=useState(0);
 const [rewards,setRewards]=useState<Reward[]>([]);const [signedIn,setSignedIn]=useState(false);const [busy,setBusy]=useState("");
 const [notice,setNotice]=useState("");const [error,setError]=useState("");
 const load=useCallback(async()=>{
  const {data:{user}}=await db.auth.getUser();setSignedIn(!!user);if(!user)return;
  const [setting,account,rewardRows]=await Promise.all([
   db.from("business_loyalty_settings").select("enabled").eq("business_id",businessId).maybeSingle(),
   db.from("customer_loyalty_accounts").select("points_balance,lifetime_points").eq("business_id",businessId).eq("customer_user_id",user.id).maybeSingle(),
   db.from("business_loyalty_rewards").select("id,title,description,points_cost").eq("business_id",businessId).eq("active",true).order("points_cost")
  ]);
  if(setting.error||account.error||rewardRows.error){setError((setting.error||account.error||rewardRows.error)?.message||"Could not load rewards.");return;}
  setEnabled(!!setting.data?.enabled);setBalance(account.data?.points_balance??0);setLifetime(account.data?.lifetime_points??0);setRewards((rewardRows.data??[]) as Reward[]);
 },[db,businessId]);
 useEffect(()=>{void load();},[load]);
 async function redeem(reward:Reward){
  setBusy(reward.id);setNotice("");setError("");
  const {data,error}=await db.rpc("redeem_business_loyalty_reward",{p_reward_id:reward.id});
  if(error)setError(error.message);else{setNotice("Reward redeemed successfully. Show this confirmation to the shop.");await load();}
  setBusy("");
 }
 if(!enabled)return null;
 return <section style={{margin:"14px 0",padding:13,border:"1px solid #d8e5ff",borderRadius:14,background:"#f6f9ff",display:"grid",gap:9}}>
  <div><b>⭐ Loyalty rewards</b><p style={{margin:"4px 0",fontSize:13,color:"#526079"}}>{signedIn?"Earn points when your orders are completed.":"Sign in to collect and redeem loyalty points."}</p></div>
  {signedIn&&<div style={{display:"flex",gap:10,flexWrap:"wrap"}}><strong>{balance.toLocaleString()} points available</strong><small style={{color:"#526079"}}>Lifetime earned: {lifetime.toLocaleString()}</small></div>}
  {error&&<p role="alert" style={{color:"#b42318",margin:0,fontSize:13}}>{error}</p>}{notice&&<p role="status" style={{color:"#166534",margin:0,fontSize:13}}>{notice}</p>}
  {rewards.map(reward=><div key={reward.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"9px 0",borderTop:"1px solid #dbe5f5"}}><span><b>{reward.title}</b><small style={{display:"block",color:"#64748b"}}>{reward.description||"Shop reward"} · {reward.points_cost.toLocaleString()} pts</small></span><button type="button" disabled={!signedIn||balance<reward.points_cost||!!busy} onClick={()=>void redeem(reward)} style={{border:0,borderRadius:9,padding:"8px 10px",background:"#1457e8",color:"#fff",fontWeight:700,opacity:!signedIn||balance<reward.points_cost ? .45 : 1}}>{busy===reward.id?"Redeeming…":"Redeem"}</button></div>)}
  {!rewards.length&&<small style={{color:"#64748b"}}>This shop has not published any rewards yet.</small>}
 </section>;
}
