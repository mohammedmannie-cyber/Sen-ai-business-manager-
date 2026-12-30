"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Props = { businessId: string; businessName: string; accountCode?: string | null; isAdmin: boolean; ownerId: string };
type CaseItem = { id:string; business_id:string; owner_id:string; shop_name:string; submitted_at:string; id_front_url:string|null; id_back_url:string|null; selfie_url:string|null };

const steps = [{key:"front",label:"ID card — front"},{key:"back",label:"ID card — back"},{key:"selfie",label:"Live selfie"}] as const;
type CaptureKey = typeof steps[number]["key"];
type Captures = Record<CaptureKey,string>;

function compressCapture(source: HTMLVideoElement): string {
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,1280/source.videoWidth);
  canvas.width=Math.max(1,Math.round(source.videoWidth*scale));canvas.height=Math.max(1,Math.round(source.videoHeight*scale));
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Camera capture is unavailable.");
  ctx.drawImage(source,0,0,canvas.width,canvas.height);
  return canvas.toDataURL("image/jpeg",0.66).split(",")[1]||"";
}

export default function IdentityVerification({businessId,businessName,accountCode,isAdmin,ownerId}:Props){
 const db=useMemo(()=>createClient(),[]);const videoRef=useRef<HTMLVideoElement>(null);const streamRef=useRef<MediaStream|null>(null);
 const [status,setStatus]=useState("not_started");const [captures,setCaptures]=useState<Partial<Captures>>({});const [step,setStep]=useState(0);
 const [cameraBusy,setCameraBusy]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [queue,setQueue]=useState<CaseItem[]>([]);const [queueBusy,setQueueBusy]=useState(false);const [notes,setNotes]=useState<Record<string,string>>({});
 const stopCamera=useCallback(()=>{streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;if(videoRef.current)videoRef.current.srcObject=null;},[]);
 useEffect(()=>()=>stopCamera(),[stopCamera]);
 const refreshStatus=useCallback(async()=>{const {data,error:e}=await db.from("businesses").select("identity_verification_status").eq("id",businessId).maybeSingle();if(!e&&data?.identity_verification_status)setStatus(String(data.identity_verification_status));},[db,businessId]);
 useEffect(()=>{if(!isAdmin&&businessId)void refreshStatus();},[isAdmin,businessId,refreshStatus]);
 async function startCamera(){setError("");setCameraBusy(true);stopCamera();try{const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:step===2?"user":"environment",width:{ideal:1280},height:{ideal:720}},audio:false});streamRef.current=stream;if(videoRef.current){videoRef.current.srcObject=stream;await videoRef.current.play();}}catch(e){setError(e instanceof Error?e.message:"Camera permission is required to capture verification evidence.");}finally{setCameraBusy(false);}}
 function capture(){const video=videoRef.current;if(!video||!video.videoWidth){setError("Wait for the camera preview, then capture.");return;}try{const image=compressCapture(video);const key=steps[step].key;setCaptures(current=>({...current,[key]:image}));setError("");stopCamera();if(step<2)setStep(step+1);}catch(e){setError(e instanceof Error?e.message:"Could not capture image.");}}
 async function submit(){if(!captures.front||!captures.back||!captures.selfie){setError("Capture the ID card front, back, and live selfie first.");return;}setBusy(true);setError("");setNotice("");try{const {data,error:e}=await db.functions.invoke("identity-verification",{body:{action:"submit",businessId,idFrontBase64:captures.front,idBackBase64:captures.back,selfieBase64:captures.selfie}});if(e||data?.error)throw new Error(data?.error||e?.message||"Submission failed.");setStatus("pending");setCaptures({});setStep(0);setNotice("Identity evidence submitted securely. Your verification is awaiting admin review.");}catch(e){setError(e instanceof Error?e.message:"Could not submit verification.");}finally{setBusy(false);}}
 async function openCertificate(){setBusy(true);setError("");try{const {data,error:e}=await db.functions.invoke("identity-verification",{body:{action:"certificate_link",businessId}});if(e||data?.error||!data?.certificateUrl)throw new Error(data?.error||e?.message||"Certificate is not available.");window.location.assign(data.certificateUrl);}catch(e){setError(e instanceof Error?e.message:"Could not open certificate.");}finally{setBusy(false);}}
 async function refreshQueue(){setQueueBusy(true);setError("");try{const {data,error:e}=await db.functions.invoke("identity-verification",{body:{action:"admin_queue"}});if(e||data?.error)throw new Error(data?.error||e?.message||"Could not load review queue.");setQueue((data.queue||[]) as CaseItem[]);}catch(e){setError(e instanceof Error?e.message:"Queue failed.");}finally{setQueueBusy(false);}}
 useEffect(()=>{if(isAdmin)void refreshQueue();},[isAdmin]);
 async function review(item:CaseItem,decision:"verified"|"rejected"){setQueueBusy(true);setError("");setNotice("");try{const {data,error:e}=await db.functions.invoke("identity-verification",{body:{action:"admin_review",caseId:item.id,decision,notes:notes[item.id]||""}});if(e||data?.error)throw new Error(data?.error||e?.message||"Review action failed.");setNotice(decision==="verified"?"Approved. The private certificate was generated.":"Rejected. The owner can resubmit.");await refreshQueue();}catch(e){setError(e instanceof Error?e.message:"Review failed.");}finally{setQueueBusy(false);}}
 return <section className="sen-card" style={{display:"grid",gap:12,marginTop:16}}>
  <h2 style={{margin:0}}>Business Identity Verification</h2>
  {error&&<p className="sen-error" role="alert">{error}</p>}{notice&&<p className="sen-message" role="status">{notice}</p>}
  {!isAdmin&&<div style={{display:"grid",gap:10}}>
   <p style={{margin:0}}>Shop: <b>{businessName}</b></p>
   <p style={{margin:0}}>Status: <b>{status.replace(/_/g," ").toUpperCase()}</b></p>
   {status==="verified"?<button className="sen-primary" type="button" disabled={busy} onClick={()=>void openCertificate()}>{busy?"Preparing secure link…":"Open verification certificate"}</button>:status==="pending"?<p>Your ID card and selfie are privately stored and awaiting authorized review. The account code and certificate remain unavailable until approval.</p>:<>
    <p>Use the camera to capture the front and back of your ID card, followed by a live selfie. Evidence is uploaded to private storage for the authorized reviewer only.</p>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{steps.map((item,index)=><button key={item.key} type="button" onClick={()=>{setStep(index);stopCamera();}} style={{width:"auto",padding:"8px 12px",border:index===step?"1px solid #b88924":"1px solid #dbe4ee",background:index===step?"#fff7e6":"#fff"}}>{item.label}{captures[item.key]?" ✓":""}</button>)}</div>
    <p style={{margin:0,fontWeight:700}}>{steps[step].label}</p>
    <video ref={videoRef} playsInline muted aria-label="Live camera preview" style={{width:"100%",maxWidth:520,aspectRatio:"4/3",objectFit:"cover",background:"#111",borderRadius:12}}/>
    {captures[steps[step].key]&&<img src={"data:image/jpeg;base64,"+captures[steps[step].key]} alt={"Captured "+steps[step].label} style={{width:"100%",maxWidth:520,maxHeight:240,objectFit:"contain",background:"#111",borderRadius:12}}/>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" onClick={()=>void startCamera()} disabled={cameraBusy||busy}>{cameraBusy?"Starting camera…":"Start camera"}</button><button type="button" className="sen-primary" onClick={capture} disabled={!streamRef.current||busy}>Capture</button></div>
    {captures.front&&captures.back&&captures.selfie&&<button className="sen-primary" type="button" onClick={()=>void submit()} disabled={busy}>{busy?"Submitting securely…":"Submit identity verification"}</button>}
   </>}
  </div>}
  {isAdmin&&<div style={{display:"grid",gap:12}}>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}><h3 style={{margin:0}}>Pending identity reviews</h3><button type="button" onClick={()=>void refreshQueue()} disabled={queueBusy}>{queueBusy?"Loading…":"Refresh queue"}</button></div>
   {!queue.length&&!queueBusy&&<p>No pending identity reviews.</p>}
   {queue.map(item=><article key={item.id} className="sen-card" style={{display:"grid",gap:10,border:"1px solid #dbe4ee"}}>
    <h3 style={{margin:0}}>{item.shop_name}</h3><p style={{margin:0,fontSize:12}}>Submitted: {new Date(item.submitted_at).toLocaleString()} · Case: {item.id}</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:8}}>{([[item.id_front_url,"ID card front"],[item.id_back_url,"ID card back"],[item.selfie_url,"Live selfie"]] as [string|null,string][]).map(([url,label])=><div key={label}><b>{label}</b>{url?<img src={url} alt={label+" secure review image"} style={{display:"block",width:"100%",maxHeight:280,objectFit:"contain",background:"#111",borderRadius:8}}/>:<p>Temporary image link unavailable.</p>}</div>)}</div>
    <textarea aria-label={"Reviewer notes for "+item.shop_name} value={notes[item.id]||""} onChange={e=>setNotes(current=>({...current,[item.id]:e.target.value}))} placeholder="Optional review notes" rows={3}/>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="sen-primary" type="button" disabled={queueBusy||!item.id_front_url||!item.id_back_url||!item.selfie_url} onClick={()=>void review(item,"verified")}>Approve and generate certificate</button><button type="button" disabled={queueBusy} onClick={()=>void review(item,"rejected")}>Reject</button></div>
   </article>)}
  </div>}
 </section>;
}
