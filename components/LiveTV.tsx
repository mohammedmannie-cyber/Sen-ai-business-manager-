"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import MobileObsStudio from "@/components/MobileObsStudio";

type LiveSettings = { business_id:string; title:string; embed_url:string|null; is_live:boolean };
type Comment = { id:string; user_id:string; display_name:string; message:string; created_at:string };

export default function LiveTV({businessId,isAdmin}:{businessId:string;isAdmin:boolean}) {
  const db=createClient();
  const [settings,setSettings]=useState<LiveSettings|null>(null);
  const [comments,setComments]=useState<Comment[]>([]);
  const [draft,setDraft]=useState("");
  const [title,setTitle]=useState("SEN AI Live TV");
  const [embedUrl,setEmbedUrl]=useState("");
  const [isLive,setIsLive]=useState(false);
  const [busy,setBusy]=useState(false);
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");

  async function load() {
    const [{data:stream,error:streamError},{data:rows,error:commentError}]=await Promise.all([
      db.from("live_tv_streams").select("business_id,title,embed_url,is_live").eq("business_id",businessId).maybeSingle(),
      db.from("live_tv_comments").select("id,user_id,display_name,message,created_at").eq("business_id",businessId).order("created_at",{ascending:false}).limit(80)
    ]);
    if(streamError)setError(streamError.message);
    if(commentError)setError(commentError.message);
    if(stream){const value=stream as LiveSettings;setSettings(value);setTitle(value.title||"SEN AI Live TV");setEmbedUrl(value.embed_url||"");setIsLive(value.is_live);}
    setComments((rows??[]) as Comment[]);
  }

  useEffect(()=>{
    let alive=true;
    void load();
    const channel=db.channel("live-tv-"+businessId)
      .on("postgres_changes",{event:"*",schema:"public",table:"live_tv_comments",filter:"business_id=eq."+businessId},payload=>{
        if(payload.eventType==="INSERT"){
          const item=payload.new as Comment;
          setComments(current=>current.some(row=>row.id===item.id)?current:[item,...current].slice(0,80));
        }
      })
      .on("postgres_changes",{event:"*",schema:"public",table:"live_tv_streams",filter:"business_id=eq."+businessId},()=>{
        if(alive)void load();
      }).subscribe();
    return()=>{alive=false;void db.removeChannel(channel);};
  },[businessId]);

  async function saveSettings(e:FormEvent) {
    e.preventDefault();setSaving(true);setError("");setNotice("");
    try {
      const {data:{user},error:authError}=await db.auth.getUser();
      if(authError)throw authError;
      if(!user||(user.email?.trim().toLowerCase()!=="info@nexoranews.world"&&user.app_metadata?.role!=="admin"))throw new Error("Only the authorised SEN AI administrator can manage Live TV.");
      const clean=embedUrl.trim();
      if(clean){const parsed=new URL(clean);if(parsed.protocol!=="https:")throw new Error("The video player URL must use HTTPS.");}
      const {data,error:saveError}=await db.from("live_tv_streams").upsert({
        business_id:businessId,title:title.trim()||"SEN AI Live TV",embed_url:clean||null,is_live:isLive,updated_by:user.id,updated_at:new Date().toISOString()
      },{onConflict:"business_id"}).select("business_id,title,embed_url,is_live").single();
      if(saveError)throw saveError;
      setSettings(data as LiveSettings);setNotice("Live TV settings saved.");
    } catch(err) {setError(err instanceof Error?err.message:"Could not save Live TV settings.");}
    finally {setSaving(false);}
  }

  async function sendComment(e:FormEvent) {
    e.preventDefault();const message=draft.trim();if(!message||busy)return;
    setBusy(true);setError("");setNotice("");
    try {
      const {data:{user},error:authError}=await db.auth.getUser();
      if(authError)throw authError;if(!user)throw new Error("Please sign in to comment.");
      const displayName=String(user.user_metadata?.full_name||user.user_metadata?.name||user.email?.split("@")[0]||"Viewer").slice(0,60);
      const {data,error:insertError}=await db.from("live_tv_comments").insert({business_id:businessId,user_id:user.id,display_name:displayName,message}).select("id,user_id,display_name,message,created_at").single();
      if(insertError)throw insertError;
      const item=data as Comment;setComments(current=>current.some(row=>row.id===item.id)?current:[item,...current].slice(0,80));setDraft("");
    } catch(err){setError(err instanceof Error?err.message:"Could not send comment.");}
    finally{setBusy(false);}
  }

  const playerUrl=settings?.embed_url;
  return <section className="sen-card" style={{marginTop:14}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginBottom:10}}>
      <h2 style={{margin:0}}>📺 {settings?.title||"Live TV"}</h2>
      <span style={{fontSize:12,fontWeight:800,color:settings?.is_live?"#dc2626":"#64748b"}}>{settings?.is_live?"● LIVE":"OFFLINE"}</span>
    </div>
    <div style={{width:"100%",aspectRatio:"16 / 9",minHeight:190,background:"#080b12",borderRadius:14,overflow:"hidden",display:"grid",placeItems:"center",color:"#fff"}}>
      {settings?.is_live&&playerUrl?<iframe title={settings.title||"SEN AI Live TV"} src={playerUrl} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" style={{width:"100%",height:"100%",border:0}}/>:
        <div style={{padding:20,textAlign:"center"}}><div style={{fontSize:44}}>📺</div><b>{settings?.is_live?"Live player link is not configured":"No live broadcast right now"}</b><p style={{color:"#cbd5e1",fontSize:13,margin:"8px auto 0",maxWidth:420}}>{settings?.is_live?"The administrator must add the Restream website-player embed URL.":"When SEN AI starts a broadcast, viewers will be able to watch it here."}</p></div>}
    </div>
    {settings?.is_live&&playerUrl&&<p style={{margin:"8px 2px 0",fontSize:12,color:"#64748b"}}>🔊 Tap Play in the video and turn up the speaker if you cannot hear the presenter. Phones may require a tap before live audio starts.</p>}
    {isAdmin&&<MobileObsStudio isAdmin={isAdmin}/>}
    {isAdmin&&<details style={{marginTop:12}}>
      <summary style={{cursor:"pointer",fontWeight:700}}>Admin · Live TV settings</summary>
      <form onSubmit={saveSettings} style={{display:"grid",gap:9,paddingTop:12}}>
        <input aria-label="Live TV title" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Live TV title" maxLength={120}/>
        <input aria-label="Restream player embed URL" type="url" value={embedUrl} onChange={e=>setEmbedUrl(e.target.value)} placeholder="Paste Restream website-player embed URL (https://…)" />
        <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={isLive} onChange={e=>setIsLive(e.target.checked)}/> Mark broadcast as LIVE for viewers</label>
        <button className="sen-primary" disabled={saving}>{saving?"Saving…":"Save Live TV settings"}</button>
        <small style={{color:"#64748b"}}>Use the player embed URL from Restream’s Embed Stream settings, not the ordinary channel or dashboard link.</small>
      </form>
    </details>}
    <div style={{marginTop:14}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}><h3 style={{margin:0}}>💬 Live comments</h3><small>{comments.length} recent</small></div>
      <div aria-live="polite" style={{display:"grid",gap:9,maxHeight:280,overflowY:"auto",padding:10,border:"1px solid #e2e8f0",borderRadius:12,background:"#f8fafc"}}>
        {!comments.length?<p style={{margin:0,color:"#64748b",fontSize:13}}>Be the first to join the conversation.</p>:comments.slice().reverse().map(item=><article key={item.id} style={{background:"#fff",border:"1px solid #e5e7eb",borderRadius:10,padding:10}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:8}}><b style={{fontSize:13}}>{item.display_name}</b><small style={{color:"#64748b"}}>{new Date(item.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</small></div>
          <p style={{margin:"5px 0 0",whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:14}}>{item.message}</p>
        </article>)}
      </div>
      <form onSubmit={sendComment} style={{display:"flex",gap:8,marginTop:9}}>
        <input aria-label="Write a live comment" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a comment…" maxLength={1000} required style={{flex:1,minWidth:0}}/>
        <button className="sen-primary" type="submit" disabled={busy||!draft.trim()} style={{width:"auto",padding:"10px 14px"}}>{busy?"Sending…":"Send"}</button>
      </form>
      <small style={{display:"block",marginTop:6,color:"#64748b"}}>Sign in to comment. Comments appear live for other viewers.</small>
    </div>
    {error&&<p className="sen-error" role="alert">{error}</p>}{notice&&<p className="sen-message" role="status">{notice}</p>}
  </section>;
}
