"use client";
import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Programme = { id:string; business_id:string; title:string; description:string; poster_url:string|null; starts_at:string; stream_url:string|null; status:"draft"|"published"|"cancelled" };
export default function UpcomingProgrammes({businessId}:{businessId:string}) {
  const db=createClient();
  const [items,setItems]=useState<Programme[]>([]);
  const [admin,setAdmin]=useState(false);
  const [loading,setLoading]=useState(false);
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [startsAt,setStartsAt]=useState("");
  const [streamUrl,setStreamUrl]=useState("");
  const [poster,setPoster]=useState<File|null>(null);
  const [status,setStatus]=useState<"draft"|"published">("published");
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  async function load(){
    const {data:{user}}=await db.auth.getUser();
    const isAdmin=["admin","staff"].includes(String(user?.app_metadata?.role??""));
    setAdmin(isAdmin);
    const {data,error}=await db.from("upcoming_programmes").select("id,business_id,title,description,poster_url,starts_at,stream_url,status").eq("business_id",businessId).order("starts_at",{ascending:true});
    if(error)setError(error.message); else setItems((data??[]) as Programme[]);
  }
  useEffect(()=>{void load();},[businessId]);
  async function submit(e:FormEvent){
    e.preventDefault();setLoading(true);setError("");setNotice("");
    try{
      const {data:{user},error:authError}=await db.auth.getUser();
      if(authError)throw authError;if(!user)throw new Error("Please log in again.");
      let posterUrl:string|null=null;
      if(poster){
        if(!["image/jpeg","image/png","image/webp"].includes(poster.type))throw new Error("Poster must be JPG, PNG, or WebP.");
        if(poster.size>10*1024*1024)throw new Error("Poster must be 10 MB or smaller.");
        const path=`${businessId}/${crypto.randomUUID()}-${poster.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
        const {error:uploadError}=await db.storage.from("programme-posters").upload(path,poster,{contentType:poster.type,upsert:false});
        if(uploadError)throw uploadError;
        posterUrl=db.storage.from("programme-posters").getPublicUrl(path).data.publicUrl;
      }
      const {error:insertError}=await db.from("upcoming_programmes").insert({business_id:businessId,title:title.trim(),description:description.trim(),poster_url:posterUrl,starts_at:new Date(startsAt).toISOString(),stream_url:streamUrl.trim()||null,status,created_by:user.id});
      if(insertError)throw insertError;
      setNotice(status==="published"?"Programme published to the upcoming schedule.":"Programme saved as draft.");
      setTitle("");setDescription("");setStartsAt("");setStreamUrl("");setPoster(null);
      await load();
    }catch(err){setError(err instanceof Error?err.message:"Could not save programme.");}
    finally{setLoading(false);}
  }
  async function changeStatus(item:Programme,next:Programme["status"]){
    setError("");setNotice("");
    const {error}=await db.from("upcoming_programmes").update({status:next,updated_at:new Date().toISOString()}).eq("id",item.id);
    if(error)setError(error.message);else{setNotice("Programme status updated.");await load();}
  }
  return <section className="sen-card" style={{marginTop:14}}>
    <h2>📅 Upcoming Programmes</h2>
    <p>See scheduled live programmes. Admin and approved staff can upload programme details and posters.</p>
    {admin&&<form onSubmit={submit} style={{display:"grid",gap:10,padding:14,border:"1px solid #dbe4ee",borderRadius:14,background:"#f8fafc",marginBottom:16}}>
      <h3 style={{margin:"0 0 4px"}}>Admin · Add programme</h3>
      <input aria-label="Programme title" placeholder="Programme title" value={title} onChange={e=>setTitle(e.target.value)} required minLength={3} maxLength={180}/>
      <textarea aria-label="Programme description" placeholder="Description / announcement" value={description} onChange={e=>setDescription(e.target.value)} rows={3}/>
      <label style={{fontSize:13,fontWeight:600}}>Programme date and time<input aria-label="Programme date and time" type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)} required style={{display:"block",width:"100%",marginTop:6}}/></label>
      <label style={{fontSize:13,fontWeight:600}}>Upload poster (JPG, PNG, WebP; max 10 MB)<input aria-label="Upload programme poster" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPoster(e.target.files?.[0]??null)} style={{display:"block",width:"100%",marginTop:6}}/></label>
      <input aria-label="Live stream link optional" type="url" placeholder="Live stream link (optional)" value={streamUrl} onChange={e=>setStreamUrl(e.target.value)}/>
      <select aria-label="Publish status" value={status} onChange={e=>setStatus(e.target.value as "draft"|"published")}><option value="published">Publish for viewers</option><option value="draft">Save draft</option></select>
      <button className="sen-primary" disabled={loading}>{loading?"Saving programme…":"Upload & Save Programme"}</button>
    </form>}
    {error&&<p className="sen-error" role="alert">{error}</p>}{notice&&<p className="sen-message" role="status">{notice}</p>}
    {!items.length?<div className="sen-empty-state"><b>No upcoming programmes yet</b><p>Published programmes will appear here when the admin schedules them.</p></div>:<div style={{display:"grid",gap:12}}>{items.filter(item=>admin||item.status==="published").map(item=><article key={item.id} style={{border:"1px solid #e2e8f0",borderRadius:14,overflow:"hidden",background:"#fff"}}>
      {item.poster_url&&<img src={item.poster_url} alt={item.title+" poster"} style={{width:"100%",maxHeight:260,objectFit:"cover"}}/>}
      <div style={{padding:14}}><div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}><h3 style={{margin:"0 0 6px"}}>{item.title}</h3>{admin&&<small>{item.status}</small>}</div>
      <p style={{margin:"4px 0",whiteSpace:"pre-wrap"}}>{item.description}</p><p style={{fontWeight:700,color:"#1457e8"}}>🗓 {new Date(item.starts_at).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})}</p>
      {item.stream_url&&item.status==="published"&&<a href={item.stream_url} target="_blank" rel="noreferrer" style={{color:"#1457e8",fontWeight:700}}>Open programme stream ↗</a>}
      {admin&&<div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}>{item.status!=="published"&&<button type="button" onClick={()=>void changeStatus(item,"published")}>Publish</button>}{item.status!=="cancelled"&&<button type="button" onClick={()=>void changeStatus(item,"cancelled")}>Cancel</button>}{item.status!=="draft"&&<button type="button" onClick={()=>void changeStatus(item,"draft")}>Move to draft</button>}</div>}
      </div></article>)}</div>}
  </section>;
}
