"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Booking = { id:string; platforms:string[]; package_name:string; campaign_name:string; status:string; created_at:string; budget:string; duration_days:number; };
const PLATFORMS=["Facebook","Instagram","TikTok","YouTube","X (Twitter)","LinkedIn","Twitch","Kick","Rumble","Telegram","Amazon Live","Bilibili","Dailymotion","Douyu","FC2 Live","Huya","Mixcloud","Mux","Naver TV","Nimo TV","Patreon","Picarto.TV","Slack","SOOP","Steam","Substack","Vaughn Live","Breakers.TV","Custom RTMP / Other platform"];
const PACKAGES=["Starter","Growth","Premium","Custom"];
const STATUS_LABELS:Record<string,string>={submitted:"Submitted",under_review:"Under Review",approved:"Approved",running:"Running",completed:"Completed",rejected:"Rejected"};

export default function PromotionBookings({businessId}:{businessId:string}) {
  const db=createClient();
  const [platforms,setPlatforms]=useState<string[]>([]);
  const [packageName,setPackageName]=useState("Starter");
  const [campaignName,setCampaignName]=useState("");
  const [goal,setGoal]=useState("");
  const [audience,setAudience]=useState("");
  const [budget,setBudget]=useState("");
  const [duration,setDuration]=useState("7");
  const [contactName,setContactName]=useState("");
  const [phone,setPhone]=useState("");
  const [notes,setNotes]=useState("");
  const [bookings,setBookings]=useState<Booking[]>([]);\n  const [isAdmin,setIsAdmin]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");

  async function load(){
    const {data,error}=await db.from("promotion_bookings").select("id,platforms,package_name,campaign_name,status,created_at,budget,duration_days").eq("business_id",businessId).order("created_at",{ascending:false}).limit(50);
    if(error){setError(error.message);return;}setBookings((data??[]) as Booking[]);
  }
  useEffect(()=>{void (async()=>{const {data:{user}}=await db.auth.getUser();const role=user?.app_metadata?.role;setIsAdmin(role==="admin"||role==="staff");})();void load();},[businessId,isAdmin]);\n\n  async function changeStatus(id:string,status:string){const {error}=await db.from("promotion_bookings").update({status,updated_at:new Date().toISOString()}).eq("id",id);if(error){setError(error.message);return;}await load();}

  async function submit(e:FormEvent){
    e.preventDefault();setError("");setSuccess("");
    if(!platforms.length){setError("Choose at least one social media platform.");return;}
    setBusy(true);
    try{
      const {data:{user},error:userError}=await db.auth.getUser();if(userError)throw userError;if(!user)throw new Error("Please sign in again.");
      const {error:insertError}=await db.from("promotion_bookings").insert({business_id:businessId,owner_id:user.id,platforms,package_name:packageName,campaign_name:campaignName.trim(),campaign_goal:goal.trim(),audience:audience.trim(),budget:budget.trim(),duration_days:Number(duration),contact_name:contactName.trim(),contact_phone:phone.trim(),notes:notes.trim()||null,status:"submitted"});
      if(insertError)throw insertError;
      setSuccess("Promotion booking submitted. Your request is waiting for review.");
      setPlatforms([]);setPackageName("Starter");setCampaignName("");setGoal("");setAudience("");setBudget("");setDuration("7");setContactName("");setPhone("");setNotes("");
      await load();
    }catch(err){setError(err instanceof Error?err.message:"Could not submit promotion booking.");}
    finally{setBusy(false);}
  }
  return <section className="sen-card" style={{marginTop:16}}>
    <h2>{isAdmin?"Promotion Booking Requests":"Book a Live Stream Promotion"}</h2><p>{isAdmin?"Review incoming live stream promotion bookings and update their status.":"Book a LIVE STREAM promotion powered by our streaming provider (Restream). Select one or more destinations, choose a package, and submit your campaign for Admin/staff review. The team will confirm stream date, platform eligibility, package deliverables, and price before approval."}</p>
    {!isAdmin&&<form onSubmit={submit} style={{display:"grid",gap:12}}>
      <div><b>Live stream destinations *</b><p style={{fontSize:12,color:"#64748b",margin:"4px 0 8px"}}>Promotions are broadcast live across selected destinations using Restream. Restream supports 30+ destinations, including custom channels; platform availability depends on your connected accounts, permissions, and provider plan. Choose “Custom RTMP / Other platform” if your destination is not listed and provide its details below.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(135px,1fr))",gap:8,marginTop:8}}>{PLATFORMS.map(p=><label key={p} style={{display:"flex",gap:8,alignItems:"center",padding:10,border:"1px solid #e2e8f0",borderRadius:10,background:platforms.includes(p)?"#eff6ff":"#fff"}}><input type="checkbox" checked={platforms.includes(p)} onChange={e=>setPlatforms(s=>e.target.checked?[...s,p]:s.filter(x=>x!==p))}/>{p}</label>)}</div></div>
      <label>Promotion package *<select required value={packageName} onChange={e=>setPackageName(e.target.value)} style={{display:"block",width:"100%",padding:12,marginTop:5,borderRadius:10,border:"1px solid #cbd5e1"}}>{PACKAGES.map(p=><option key={p}>{p}</option>)}</select><small>Package price and deliverables are confirmed by Admin/staff before approval.</small></label>
      <label>Campaign name *<input required maxLength={120} value={campaignName} onChange={e=>setCampaignName(e.target.value)} placeholder="e.g. Weekend store promotion"/></label>
      <label>Campaign goal *<textarea required maxLength={500} rows={3} value={goal} onChange={e=>setGoal(e.target.value)} placeholder="What do you want to promote?"/></label>
      <label>Target audience *<input required maxLength={300} value={audience} onChange={e=>setAudience(e.target.value)} placeholder="e.g. customers in Dakar"/></label>
      <label>Budget / preferred spend *<input required maxLength={80} value={budget} onChange={e=>setBudget(e.target.value)} placeholder="Enter amount and currency or write 'Discuss'"/></label>
      <label>Duration (days) *<input required type="number" min={1} max={365} value={duration} onChange={e=>setDuration(e.target.value)}/></label>
      <label>Contact person *<input required maxLength={120} value={contactName} onChange={e=>setContactName(e.target.value)} placeholder="Your name"/></label>
      <label>Phone number *<input required type="tel" minLength={5} maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Phone / WhatsApp"/></label>
      <label>Additional instructions<textarea rows={3} maxLength={3000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Optional campaign details. For Custom RTMP / Other platform, add destination name and any relevant details here."/></label>
      <button type="submit" className="sen-primary" disabled={busy||!platforms.length}>{busy?"Submitting…":"Submit promotion booking"}</button>
    </form>
    {error&&<p className="sen-error" role="alert">{error}</p>}{success&&<p className="sen-message" role="status">{success}</p>}
    <div style={{marginTop:20}}><h3>{isAdmin?"All promotion requests":"Your promotion requests"}</h3>{bookings.length===0?<p>No promotion requests submitted yet.</p>:<div style={{display:"grid",gap:10}}>{bookings.map(b=><article key={b.id} style={{padding:12,border:"1px solid #e2e8f0",borderRadius:12}}><div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>{b.campaign_name}</b><span style={{fontSize:12,fontWeight:700,color:"#2563eb"}}>{STATUS_LABELS[b.status]||b.status}</span></div><p style={{margin:"6px 0"}}>{b.platforms.join(" · ")} — {b.package_name}</p><small>{b.duration_days} days · Budget: {b.budget} · {new Date(b.created_at).toLocaleDateString()}</small>{isAdmin&&<label style={{display:"block",marginTop:8}}>Update status <select value={b.status} onChange={e=>void changeStatus(b.id,e.target.value)} style={{padding:8,borderRadius:8}}>{Object.entries(STATUS_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}</article>)}</div>}</div>
  </section>;
}
