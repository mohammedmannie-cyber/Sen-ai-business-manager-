"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import ProgrammeSubmission from "@/components/ProgrammeSubmission";

type Programme = { id:string; business_id:string; title:string; description:string; poster_url:string|null; starts_at:string; stream_url:string|null };
const PLATFORMS=["Facebook","Instagram","TikTok","YouTube","X","LinkedIn","Twitch","Telegram","Other / Custom"];

export default function ProgrammesFeed({businessId,isAdmin=false}:{businessId:string;isAdmin?:boolean}) {
  const db=createClient();
  const [items,setItems]=useState<Programme[]>([]);
  const [selected,setSelected]=useState<Programme|null>(null);
  const [platforms,setPlatforms]=useState<string[]>([]);
  const [packageName,setPackageName]=useState("Starter");
  const [budget,setBudget]=useState("");
  const [duration,setDuration]=useState("7");
  const [audience,setAudience]=useState("");
  const [contactName,setContactName]=useState("");
  const [phone,setPhone]=useState("");
  const [notes,setNotes]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");

  async function load(){
    setLoading(true);setError("");
    const {data,error}=await db.from("upcoming_programmes")
      .select("id,business_id,title,description,poster_url,starts_at,stream_url")
      .eq("status","published").gte("starts_at",new Date().toISOString())
      .order("starts_at",{ascending:true});
    if(error)setError(error.message);else setItems((data??[]) as Programme[]);
    setLoading(false);
  }
  useEffect(()=>{void load();},[]);
  function openBooking(item:Programme){setSelected(item);setPlatforms([]);setSuccess("");setError("");setBudget("");setAudience("");setNotes("");}
  async function submit(e:FormEvent){
    e.preventDefault();if(!selected)return;
    setError("");setSuccess("");
    if(!platforms.length){setError("Choose at least one platform.");return;}
    setBusy(true);
    try{
      const {data:{user},error:userError}=await db.auth.getUser();
      if(userError)throw userError;if(!user)throw new Error("Please sign in again.");
      const campaignName="Programme promotion: "+selected.title;
      const campaignGoal="Promote the upcoming programme: "+selected.title+" — "+selected.description+" Scheduled for "+new Date(selected.starts_at).toLocaleString()+".";
      const bookingNotes=["Selected programme ID: "+selected.id,selected.stream_url?"Programme stream: "+selected.stream_url:"",notes.trim()].filter(Boolean).join("\n\n");
      const {error:insertError}=await db.from("promotion_bookings").insert({
        business_id:businessId,owner_id:user.id,platforms,package_name:packageName,
        campaign_name:campaignName,campaign_goal:campaignGoal,audience:audience.trim(),
        budget:budget.trim(),duration_days:Number(duration),contact_name:contactName.trim(),
        contact_phone:phone.trim(),notes:bookingNotes,status:"submitted"
      });
      if(insertError)throw insertError;
      setSuccess("Your promotion request for “"+selected.title+"” has been submitted for admin/staff review.");
      setSelected(null);setPlatforms([]);setPackageName("Starter");setBudget("");setDuration("7");setAudience("");setContactName("");setPhone("");setNotes("");
    }catch(err){setError(err instanceof Error?err.message:"Could not submit your booking.");}
    finally{setBusy(false);}
  }
  return <section className="sen-card" style={{marginTop:14}}>
    <ProgrammeSubmission businessId={businessId} isAdmin={isAdmin}/>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
      <div><h2 style={{marginBottom:4}}>📅 Upcoming Programmes</h2><p style={{marginTop:0}}>Discover scheduled programmes and request promotion on the platforms your audience uses.</p></div>
      <button type="button" onClick={()=>void load()} disabled={loading} style={{width:"auto",padding:"9px 12px"}}>{loading?"Refreshing…":"Refresh"}</button>
    </div>
    {error&&<p className="sen-error" role="alert">{error}</p>}{success&&<p className="sen-message" role="status">{success}</p>}
    {loading?<p>Loading upcoming programmes…</p>:items.length===0?<div className="sen-empty-state"><b>No upcoming programmes published yet</b><p>New programmes will appear here when they are announced.</p></div>:<div style={{display:"grid",gap:14}}>
      {items.map(item=><article key={item.id} style={{border:"1px solid #e2e8f0",borderRadius:14,overflow:"hidden",background:"#fff"}}>
        {item.poster_url&&<img src={item.poster_url} alt={item.title+" poster"} loading="lazy" style={{width:"100%",maxHeight:250,objectFit:"cover"}}/>}
        <div style={{padding:14}}><h3 style={{margin:"0 0 7px"}}>{item.title}</h3>
          {item.description&&<p style={{whiteSpace:"pre-wrap",margin:"5px 0 10px"}}>{item.description}</p>}
          <p style={{fontWeight:700,color:"#1457e8",margin:"8px 0"}}>🗓 {new Date(item.starts_at).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})}</p>
          {item.stream_url&&<p style={{margin:"6px 0"}}><a href={item.stream_url} target="_blank" rel="noreferrer">Programme information / stream link ↗</a></p>}
          {!isAdmin&&<button type="button" className="sen-primary" onClick={()=>openBooking(item)} style={{marginTop:8}}>Choose platforms & book promotion</button>}
        </div>
      </article>)}
    </div>}
    {selected&&!isAdmin&&<div style={{marginTop:18,padding:14,border:"1px solid #cbd5e1",borderRadius:14,background:"#f8fafc"}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}><h3 style={{margin:"0 0 8px"}}>Book promotion</h3><button type="button" onClick={()=>setSelected(null)} style={{width:"auto",padding:"6px 10px"}}>Close</button></div>
      <p><b>Programme:</b> {selected.title}</p>
      <form onSubmit={submit} style={{display:"grid",gap:12}}>
        <div><b>Choose promotion platforms *</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(135px,1fr))",gap:8,marginTop:8}}>{PLATFORMS.map(platform=><label key={platform} style={{display:"flex",gap:8,alignItems:"center",padding:10,border:"1px solid #e2e8f0",borderRadius:10,background:platforms.includes(platform)?"#eff6ff":"#fff"}}><input type="checkbox" checked={platforms.includes(platform)} onChange={e=>setPlatforms(current=>e.target.checked?[...current,platform]:current.filter(value=>value!==platform))}/>{platform}</label>)}</div></div>
        <label>Promotion package<select value={packageName} onChange={e=>setPackageName(e.target.value)} style={{display:"block",width:"100%",padding:11,marginTop:5,borderRadius:9,border:"1px solid #cbd5e1"}}><option>Starter</option><option>Growth</option><option>Premium</option><option>Custom</option></select></label>
        <label>Target audience *<input required maxLength={300} value={audience} onChange={e=>setAudience(e.target.value)} placeholder="e.g. customers in Dakar"/></label>
        <label>Budget / preferred spend *<input required maxLength={80} value={budget} onChange={e=>setBudget(e.target.value)} placeholder="Amount and currency, or Discuss"/></label>
        <label>Promotion duration (days)<input required type="number" min={1} max={365} value={duration} onChange={e=>setDuration(e.target.value)}/></label>
        <label>Contact name *<input required maxLength={120} value={contactName} onChange={e=>setContactName(e.target.value)} placeholder="Your name"/></label>
        <label>Phone / WhatsApp *<input required type="tel" minLength={5} maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Your contact number"/></label>
        <label>Additional instructions<textarea rows={3} maxLength={3000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Optional details for the promotion team"/></label>
        <p style={{fontSize:12,color:"#64748b",margin:0}}>This submits a booking request only. Admin/staff will review platform availability, deliverables and price before approval. No payment is taken here and promotion does not start automatically.</p>
        <button type="submit" className="sen-primary" disabled={busy||!platforms.length}>{busy?"Submitting…":"Submit promotion booking"}</button>
      </form>
    </div>}
  </section>;
}
