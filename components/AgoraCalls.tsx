"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type CallRow = {
  id: string;
  conversation_id: string;
  caller_business_id: string;
  callee_business_id: string;
  initiated_by: string;
  status: "ringing" | "accepted" | "declined" | "cancelled" | "ended" | "missed";
  channel_name: string;
  caller_uid: number;
  callee_uid: number | null;
  expires_at: string;
  created_at: string;
};
type Props = { db: SupabaseClient; businessId: string; accountCode: string; userId: string };
type AgoraClient = { join: (appId:string, channel:string, token:string|null, uid:number)=>Promise<void>; leave:()=>Promise<void>; publish:(tracks:any[])=>Promise<void>; subscribe:(user:any, mediaType:"audio"|"video")=>Promise<void>; on:(event:string,cb:(...args:any[])=>void)=>void; off:(event:string,cb:(...args:any[])=>void)=>void };
type AgoraTrack = { stop:()=>void; close:()=>void; play:(element?:string|HTMLElement)=>void; setEnabled:(enabled:boolean)=>Promise<void> };

export default function AgoraCalls({db,businessId,accountCode,userId}:Props) {
  const [open,setOpen]=useState(false);
  const [targetCode,setTargetCode]=useState("");
  const [kind,setKind]=useState<"audio"|"video">("audio");
  const [call,setCall]=useState<CallRow|null>(null);
  const [phase,setPhase]=useState<"idle"|"ringing"|"incoming"|"connecting"|"active">("idle");
  const [status,setStatus]=useState("");
  const [callHistory,setCallHistory]=useState<Array<CallRow & {otherName:string;otherCode:string}>>([]);
  const [muted,setMuted]=useState(false);
  const [cameraOff,setCameraOff]=useState(false);
  const clientRef=useRef<AgoraClient|null>(null);
  const tracksRef=useRef<AgoraTrack[]>([]);
  const localVideoRef=useRef<HTMLDivElement|null>(null);
  const remoteVideoRef=useRef<HTMLDivElement|null>(null);
  const mounted=useRef(true);

  const cleanupMedia=useCallback(async()=>{
    const client=clientRef.current;
    clientRef.current=null;
    try{await client?.leave();}catch{}
    for(const track of tracksRef.current){try{track.stop();track.close();}catch{}}
    tracksRef.current=[];
  },[]);

  const joinCall=useCallback(async(row:CallRow,mode:"audio"|"video")=>{
    setPhase("connecting");setStatus("Connecting securely…");
    try{
      const {data,error}=await db.functions.invoke("agora-call-token",{body:{callId:row.id}});
      if(error) {let details:any=null;try{details=await error.context?.json?.();}catch{};throw new Error(details?.error||error.message);}
      if(!data?.token||!data?.appId||!data?.channel||!Number.isInteger(data?.uid))throw new Error(data?.error||"The call token response is incomplete.");
      const Agora=(await import("agora-rtc-sdk-ng")).default;
      const rtc=Agora.createClient({mode:"rtc",codec:"vp8"}) as unknown as AgoraClient;
      clientRef.current=rtc;
      rtc.on("user-published",async(user:any,mediaType:"audio"|"video")=>{
        try{await rtc.subscribe(user,mediaType);if(mediaType==="video"&&remoteVideoRef.current)user.videoTrack?.play(remoteVideoRef.current);if(mediaType==="audio")user.audioTrack?.play();}catch{}
      });
      rtc.on("user-unpublished",(user:any,mediaType:string)=>{if(mediaType==="video"&&remoteVideoRef.current)remoteVideoRef.current.innerHTML="";});
      await rtc.join(data.appId,data.channel,data.token,data.uid);
      const local=mode==="video"?await Agora.createMicrophoneAndCameraTracks():[await Agora.createMicrophoneAudioTrack()];
      tracksRef.current=local as unknown as AgoraTrack[];
      await rtc.publish(local);
      if(mode==="video"&&localVideoRef.current)(local as any)[1]?.play(localVideoRef.current);
      if(mounted.current){setPhase("active");setStatus("Connected. Calls use your account code; your private phone number is not shared.");}
    }catch(err){await cleanupMedia();if(mounted.current){setPhase("idle");setStatus(err instanceof Error?err.message:"Could not connect the call.");}}
  },[db,cleanupMedia]);

  const refreshHistory=useCallback(async()=>{
    const {data,error}=await db.from("business_network_calls").select("*").or("caller_business_id.eq."+businessId+",callee_business_id.eq."+businessId).order("created_at",{ascending:false}).limit(15);
    if(error||!data)return;
    const stale=(data as CallRow[]).filter(row=>row.status==="ringing"&&row.callee_business_id===businessId&&new Date(row.expires_at).getTime()<Date.now());
    for(const row of stale){await db.from("business_network_calls").update({status:"missed"}).eq("id",row.id).eq("status","ringing");}
    const rows=(data as CallRow[]).map(row=>({...row,status:stale.some(x=>x.id===row.id)?"missed":row.status}));
    const otherIds=[...new Set(rows.map(row=>row.caller_business_id===businessId?row.callee_business_id:row.caller_business_id))];
    const {data:businesses}=await db.from("businesses").select("id,name,account_code").in("id",otherIds);
    const lookup=new Map((businesses??[]).map((b:any)=>[b.id,b]));
    setCallHistory(rows.map(row=>{const other=lookup.get(row.caller_business_id===businessId?row.callee_business_id:row.caller_business_id) as any;return {...row,otherName:other?.name??"Business",otherCode:other?.account_code??""};}));
  },[db,businessId]);

  const refreshCall=useCallback(async(id:string)=>{
    const {data,error}=await db.from("business_network_calls").select("*").eq("id",id).maybeSingle();
    if(!error&&data&&mounted.current){setCall(data as CallRow);if(data.status==="accepted"&&phase!=="active"&&phase!=="connecting")void joinCall(data as CallRow,kind);else if(data.status==="declined"||data.status==="cancelled"){setPhase("idle");setStatus(data.status==="declined"?"The call was declined.":"The call was cancelled.");setCall(null);}}
  },[db,phase,kind,joinCall]);

  useEffect(()=>{
    mounted.current=true;
    if(!businessId)return;
    const channel=db.channel("sen-ai-call-invitations-"+businessId)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"business_network_calls",filter:"callee_business_id=eq."+businessId},(payload:any)=>{
        const row=payload.new as CallRow;if(row.status==="ringing"&&mounted.current){setCall(row);setPhase("incoming");setKind(row.channel_name.includes("-video-")?"video":"audio");setOpen(true);setStatus("Incoming call invitation. Accept to connect.");}
      })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"business_network_calls",filter:"caller_business_id=eq."+businessId},(payload:any)=>{
        const row=payload.new as CallRow;if(call?.id===row.id){setCall(row);if(row.status==="accepted")void joinCall(row,kind);if(row.status==="declined"||row.status==="cancelled"){setPhase("idle");setStatus(row.status==="declined"?"Call declined.":"Call cancelled.");void cleanupMedia();}}
      });
    void channel.subscribe();
    void refreshHistory();
    const historyTimer=window.setInterval(()=>void refreshHistory(),10000);
    const timer=window.setInterval(()=>{if(call&&(phase==="ringing"||phase==="incoming"))void refreshCall(call.id);},2500);
    return()=>{mounted.current=false;window.clearInterval(timer);window.clearInterval(historyTimer);void db.removeChannel(channel);void cleanupMedia();};
  },[db,businessId,call?.id,phase,kind,joinCall,refreshCall,refreshHistory,cleanupMedia]);

  async function startCall(mode:"audio"|"video",overrideCode?:string){
    setKind(mode);setStatus("Looking up business account code…");
    const code=(overrideCode??targetCode).trim().toUpperCase();
    if(!code||code===accountCode){setStatus("Enter another business’s account code.");return;}
    const {data:recipient,error:lookupError}=await db.from("businesses").select("id,name,account_code").eq("account_code",code).maybeSingle();
    if(lookupError||!recipient){setStatus(lookupError?.message||"No business was found for that account code.");return;}
    if(recipient.id===businessId){setStatus("You cannot call your own business.");return;}
    try{
      const channelName="senai-"+mode+"-"+crypto.randomUUID().replace(/-/g,"");
      const callerUid=crypto.getRandomValues(new Uint32Array(1))[0]%2_000_000_000+1;
      const [businessAId,businessBId]=[businessId,recipient.id].sort((a,b)=>a.localeCompare(b));
      // Reuse the unique business-pair conversation if it already exists.
      // ignoreDuplicates handles concurrent callers without violating pair uniqueness.
      const {data:createdConversation,error:convError}=await db.from("business_network_conversations").upsert({business_a_id:businessAId,business_b_id:businessBId,created_by:userId},{onConflict:"business_a_id,business_b_id",ignoreDuplicates:true}).select("id").maybeSingle();
      if(convError)throw convError;
      let conversation=createdConversation;
      if(!conversation){
        const {data:existingConversation,error:existingError}=await db.from("business_network_conversations").select("id").eq("business_a_id",businessAId).eq("business_b_id",businessBId).maybeSingle();
        if(existingError)throw existingError;
        if(!existingConversation)throw new Error("The existing business connection could not be loaded. Please refresh and try again.");
        conversation=existingConversation;
      }
      const {data:newCall,error:callError}=await db.from("business_network_calls").insert({conversation_id:conversation.id,caller_business_id:businessId,callee_business_id:recipient.id,initiated_by:userId,status:"ringing",provider:"agora",channel_name:channelName,caller_uid:callerUid,expires_at:new Date(Date.now()+45_000).toISOString()}).select("*").single();
      if(callError)throw callError;
      setCall(newCall as CallRow);setPhase("ringing");setOpen(true);setStatus("Calling "+recipient.name+"… waiting for acceptance.");void refreshHistory();
    }catch(err){const detail=err as {message?:string;details?:string;hint?:string;code?:string};const reason=[detail?.message,detail?.details,detail?.hint,detail?.code?`Code: ${detail.code}`:""].filter(Boolean).join(" · ");setStatus(reason||"Could not start the call. Please check that your account is a member of the calling business.");}
  }

  async function acceptCall(){
    if(!call)return;setStatus("Accepting invitation…");
    const {data,error}=await db.from("business_network_calls").update({status:"accepted",answered_at:new Date().toISOString()}).eq("id",call.id).eq("status","ringing").select("*").single();
    if(error){setStatus(error.message);return;}
    const row=data as CallRow;setCall(row);void joinCall(row,kind);
  }
  async function declineCall(){
    if(!call)return;const {error}=await db.from("business_network_calls").update({status:"declined"}).eq("id",call.id).eq("status","ringing");
    if(error){setStatus(error.message);return;}setCall(null);setPhase("idle");setStatus("Call declined.");void refreshHistory();
  }
  async function endCall(){
    if(call&&phase==="ringing"){const {error}=await db.from("business_network_calls").update({status:"cancelled"}).eq("id",call.id).eq("status","ringing");if(error)setStatus(error.message);}
    else if(call&&phase==="active"){const {error}=await db.from("business_network_calls").update({status:"ended"}).eq("id",call.id).eq("status","accepted");if(error)setStatus(error.message);}
    await cleanupMedia();setPhase("idle");setCall(null);setStatus("");setMuted(false);setCameraOff(false);setOpen(false);void refreshHistory();
  }
  async function toggleMute(){const next=!muted;const audio=tracksRef.current.find((track:any)=>track.trackMediaType==="audio"||track.getTrackId?.());if(audio)await audio.setEnabled(!next);setMuted(next);}
  async function toggleCamera(){const next=!cameraOff;const video=tracksRef.current.find((track:any)=>track.trackMediaType==="video");if(video)await video.setEnabled(!next);setCameraOff(next);}

  return <><button type="button" onClick={()=>{setKind("video");setOpen(true);}} aria-label="Video call" title="Video call" style={{border:0,borderRadius:"50%",width:34,height:34,padding:0,display:"grid",placeItems:"center",background:"#1457e8",color:"#fff",fontSize:16}}>🎥</button><button type="button" onClick={()=>{setKind("audio");setOpen(true);}} aria-label="Voice call" title="Voice call" style={{border:0,borderRadius:"50%",width:34,height:34,padding:0,display:"grid",placeItems:"center",background:"#1457e8",color:"#fff",fontSize:16}}>📞</button>
  {open&&<div role="dialog" aria-modal="true" aria-label="SEN AI account-code call" style={{position:"fixed",zIndex:1000,inset:0,background:"rgba(9,18,38,.55)",display:"grid",placeItems:"center",padding:16}}><div style={{width:"min(440px,100%)",maxHeight:"90vh",overflowY:"auto",background:"#fff",color:"#172033",borderRadius:18,padding:18,boxShadow:"0 18px 60px rgba(0,0,0,.25)"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><h3 style={{margin:0}}>SEN AI {kind==="video"?"Video":"Voice"} Call</h3><button type="button" onClick={()=>setOpen(false)} aria-label="Close call window" style={{border:0,borderRadius:9,background:"#e2e8f0",color:"#172033",fontSize:14,fontWeight:800,padding:"9px 13px",cursor:"pointer"}}>Close ×</button></div>
  {phase==="idle"&&callHistory.length>0&&<section style={{margin:"12px 0",padding:12,background:"#f8fafc",border:"1px solid #e2e8f0",borderRadius:12}}><h4 style={{margin:"0 0 8px"}}>Recent calls</h4>{callHistory.map(row=><div key={row.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"8px 0",borderBottom:"1px solid #e2e8f0"}}><div style={{minWidth:0}}><b>{row.otherName}</b><div style={{fontSize:12,color:row.status==="missed"?"#b91c1c":"#64748b"}}>{row.status==="missed"?"Missed call":row.status==="declined"?"Declined":row.status==="accepted"||row.status==="ended"?"Call completed":row.status==="cancelled"?"Cancelled":"Calling"} · {new Date(row.created_at).toLocaleString()}</div></div>{row.otherCode&&<button onClick={()=>{const mode=row.channel_name.includes("-video-")?"video":"audio";setKind(mode);void startCall(mode,row.otherCode);}} style={{...controlStyle,background:"#1457e8",color:"#fff",whiteSpace:"nowrap"}}>Call back</button>}</div>)}</section>}
  {phase==="active"?<><p style={{color:"#15803d",fontWeight:700}}>● Connected</p>{kind==="video"&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}><div ref={localVideoRef} style={{minHeight:160,background:"#111827",borderRadius:12,overflow:"hidden"}}/><div ref={remoteVideoRef} style={{minHeight:160,background:"#111827",borderRadius:12,overflow:"hidden"}}/></div>}<p>{status}</p><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button onClick={()=>void toggleMute()} style={controlStyle}>{muted?"Unmute mic":"Mute mic"}</button>{kind==="video"&&<button onClick={()=>void toggleCamera()} style={controlStyle}>{cameraOff?"Turn camera on":"Turn camera off"}</button>}<button onClick={()=>void endCall()} style={{...controlStyle,background:"#b91c1c",color:"#fff"}}>Hang up</button></div></>:phase==="incoming"?<><p>{status}</p><div style={{display:"flex",gap:8}}><button onClick={()=>void acceptCall()} style={{...controlStyle,background:"#15803d",color:"#fff"}}>Accept</button><button onClick={()=>void declineCall()} style={{...controlStyle,background:"#b91c1c",color:"#fff"}}>Decline</button></div></>:<><p style={{color:"#64748b"}}>Call a business using its SEN AI account code. Personal phone numbers are not used.</p><label htmlFor="sen-ai-call-code" style={{fontWeight:700}}>Business account code</label><input id="sen-ai-call-code" value={targetCode} onChange={e=>setTargetCode(e.target.value.toUpperCase())} placeholder="Enter account code" autoCapitalize="characters" style={{width:"100%",boxSizing:"border-box",padding:12,border:"1px solid #cbd5e1",borderRadius:10,margin:"8px 0 12px",fontSize:16}}/><div style={{display:"flex",gap:8}}><button onClick={()=>void startCall("video")} style={{...controlStyle,background:"#1457e8",color:"#fff",flex:1}}>Start video</button><button onClick={()=>void startCall("audio")} style={{...controlStyle,background:"#1457e8",color:"#fff",flex:1}}>Start voice</button></div>{phase==="ringing"&&<button onClick={()=>void endCall()} style={{...controlStyle,background:"#b91c1c",color:"#fff",marginTop:8}}>Cancel call</button>}</>}
  {status&&<p role="status" style={{fontSize:13,color:"#475569",overflowWrap:"anywhere"}}>{status}</p>}</div></div>}</>;
}
const controlStyle:React.CSSProperties={border:0,borderRadius:10,padding:"11px 14px",fontWeight:700,cursor:"pointer",background:"#e2e8f0",color:"#172033"};
