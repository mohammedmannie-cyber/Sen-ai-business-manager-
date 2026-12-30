"use client";
import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
type Destination={id:string;platform:string;display_name:string;rtmp_url:string;enabled:boolean};
type Session={id:string;egress_id:string;status:string;started_at:string;destination_ids?:string[]};
const ACTIVE_EGRESS_STATES=["starting","active","live","running"];
export default function LiveStudio({businessId}:{businessId:string}){
 const db=createClient();const [items,setItems]=useState<Destination[]>([]);const [selected,setSelected]=useState<string[]>([]);
 const [platform,setPlatform]=useState("youtube");const [name,setName]=useState("");const [url,setUrl]=useState("");const [streamKey,setStreamKey]=useState("");
 const [session,setSession]=useState<Session|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 async function call(action:string,extra:Record<string,unknown>={}){const {data,error:invokeError}=await db.functions.invoke("livekit-multistream",{body:{action,businessId,...extra}});if(invokeError){let detail:any;try{detail=await invokeError.context?.json?.()}catch{};throw new Error(detail?.error||invokeError.message);}if(data?.error)throw new Error(data.error);return data;}
 async function refresh(){
   const data=await call("list");setItems(data.destinations||[]);
   // Restore the running egress session after reload so users can still stop it.
   const {data:rows,error:queryError}=await db.from("live_stream_broadcasts").select("id,egress_id,status,started_at,destination_ids").eq("business_id",businessId).in("status",ACTIVE_EGRESS_STATES).order("started_at",{ascending:false}).limit(1);
   if(queryError)throw queryError;
   const active=rows?.[0] as Session|undefined;
   if(active){setSession(active);setSelected(active.destination_ids||[]);}
   else setSession(null);
 }
 useEffect(()=>{let cancelled=false;void (async()=>{try{await refresh();}catch(e){if(!cancelled)setError(e instanceof Error?e.message:"Could not load Live Studio.");}})();return()=>{cancelled=true;};},[businessId]);
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{await call("save",{platform,displayName:name,rtmpUrl:url,streamKey});setStreamKey("");setName("");setUrl("");await refresh();setNotice("Destination saved. Stream key is stored privately and never returned to the browser.");}catch(e){setError(e instanceof Error?e.message:"Could not save destination.");}finally{setBusy(false);}}
 async function remove(id:string){setBusy(true);setError("");try{await call("delete",{id});setSelected(s=>s.filter(x=>x!==id));await refresh();}catch(e){setError(e instanceof Error?e.message:"Could not delete destination.");}finally{setBusy(false);}}
 async function start(){setBusy(true);setError("");setNotice("");try{const data=await call("start",{destinationIds:selected});setSession(data.broadcast);setNotice("Multistream output is starting. Confirm the platforms receive the broadcast.");}catch(e){setError(e instanceof Error?e.message:"Could not start multistream.");}finally{setBusy(false);}}
 async function end(){if(!session)return;setBusy(true);setError("");try{await call("end",{broadcastId:session.id});setSession(null);setNotice("Multistream output ended.");}catch(e){setError(e instanceof Error?e.message:"Could not end broadcast.");}finally{setBusy(false);}}
 return <section className="sen-card" style={{marginTop:12}}>
 <h2>🎥 Multi-platform Live Studio</h2><p>Select destinations and send your active SEN AI LiveKit broadcast to several platforms at once.</p>
 {session&&<p role="status">Multistream session {session.status} · started {session.started_at?new Date(session.started_at).toLocaleString():"recently"}</p>}
 <div style={{display:"grid",gap:10}}>{items.map(item=><label key={item.id} style={{display:"flex",gap:10,alignItems:"center",padding:10,border:"1px solid #d6d9e0",borderRadius:12}}>
 <input type="checkbox" checked={selected.includes(item.id)} disabled={!!session||!item.enabled} onChange={e=>setSelected(s=>e.target.checked?[...s,item.id]:s.filter(id=>id!==item.id))}/>
 <span style={{flex:1}}><b>{item.display_name}</b><small style={{display:"block",color:"#9ca3af"}}>{item.platform} · {item.rtmp_url}</small></span><button type="button" disabled={busy||!!session} onClick={()=>void remove(item.id)}>Remove</button></label>)}
 {!items.length&&<p>No output destinations added yet.</p>}</div>
 <form onSubmit={save} style={{display:"grid",gap:9,marginTop:14}}>
 <h3>Add a platform output</h3><select aria-label="Platform" value={platform} onChange={e=>setPlatform(e.target.value)}><option value="youtube">YouTube</option><option value="facebook">Facebook</option><option value="tiktok">TikTok</option><option value="twitch">Twitch</option><option value="custom">Custom RTMP</option></select>
 <input aria-label="Platform label" placeholder="Destination label (e.g. SEN AI Facebook)" value={name} onChange={e=>setName(e.target.value)} maxLength={80} required/>
 <input aria-label="RTMP server URL" type="url" placeholder="RTMP server URL (rtmps://…)" value={url} onChange={e=>setUrl(e.target.value)} required/>
 <input aria-label="Private stream key" type="password" autoComplete="new-password" placeholder="Stream key (private)" value={streamKey} onChange={e=>setStreamKey(e.target.value)} required/>
 <button className="sen-primary" disabled={busy||!!session}>{busy?"Working…":"Save destination"}</button></form>
 <div style={{display:"flex",gap:8,marginTop:14,flexWrap:"wrap"}}>{session?<button className="sen-primary" disabled={busy} onClick={()=>void end()}>{busy?"Stopping…":"Stop multistream"}</button>:<button className="sen-primary" disabled={busy||!selected.length} onClick={()=>void start()}>{busy?"Starting…":`Go Live to ${selected.length} platform(s)`}</button>}</div>
 <p style={{fontSize:12,color:"#9ca3af"}}>Prerequisite: the phone/OBS broadcast in SEN AI must already be live. Each destination requires a platform-issued RTMP server address and stream key. Connections are optional; this uses RTMP output rather than assuming Unipile social messaging connections can stream video.</p>
 {error&&<p className="sen-error" role="alert">{error}</p>}{notice&&<p className="sen-message" role="status">{notice}</p>}
 </section>;
}
