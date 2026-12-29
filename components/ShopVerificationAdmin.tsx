"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import IdentityVerificationAdmin from "@/components/IdentityVerificationAdmin";

type Submission = {
  id:string; business_id:string; owner_id:string; latitude:number; longitude:number;
  accuracy_m:number; photo_path:string; captured_at:string; submitted_at:string;
  status:string; business_name:string; photo_url:string|null;
};
export default function ShopVerificationAdmin() {
  const db=useMemo(()=>createClient(),[]);
  const [items,setItems]=useState<Submission[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const refresh=useCallback(async()=>{
    setBusy(true);setError("");
    try {
      const {data,error:invokeError}=await db.functions.invoke("shop-verification",{body:{action:"admin_queue"}});
      if(invokeError||data?.error) throw new Error(data?.error||invokeError?.message||"Could not load queue.");
      setItems((data.queue||[]) as Submission[]);
    } catch(e) {setError(e instanceof Error?e.message:"Queue load failed.");}
    finally {setBusy(false);}
  },[db]);
  useEffect(()=>{void refresh();},[refresh]);
  async function review(item:Submission,decision:"approved"|"rejected") {
    setBusy(true);setError("");setNotice("");
    try {
      const {data,error:invokeError}=await db.functions.invoke("shop-verification",{body:{action:"admin_review",submissionId:item.id,decision,notes:decision==="rejected"?"Please submit a clear daylight photo of the actual shop, not paper or a printed image.":""}});
      if(invokeError||data?.error) throw new Error(data?.error||invokeError?.message||"Review could not be saved.");
      setNotice(decision==="approved"?"Shop verification approved.":"Shop verification rejected.");
      await refresh();
    } catch(e) {setError(e instanceof Error?e.message:"Review failed.");}
    finally {setBusy(false);}
  }
  return <><section className="sen-card" style={{display:"grid",gap:12}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}><h2 style={{margin:0}}>Shop Verification Review</h2><button type="button" onClick={()=>void refresh()} disabled={busy}>{busy?"Loading…":"Refresh queue"}</button></div>
    <p>Review the live storefront photo and GPS evidence. Approve only if the capture is a real shop image in daylight—not a photo of paper, a printed image, or a screen.</p>
    {error&&<p className="sen-error" role="alert">{error}</p>}{notice&&<p className="sen-message" role="status">{notice}</p>}
    {!busy&&items.length===0&&!error&&<p>No pending shop verifications.</p>}
    {items.map(item=><article key={item.id} className="sen-card" style={{border:"1px solid #dbe4ee",display:"grid",gap:10}}>
      <h3 style={{margin:0}}>{item.business_name}</h3>
      {item.photo_url?<img src={item.photo_url} alt={`Submitted storefront photo for ${item.business_name}`} style={{width:"100%",maxWidth:520,maxHeight:420,objectFit:"contain",background:"#111",borderRadius:10}}/>:<p>Secure image link unavailable; refresh queue.</p>}
      <p style={{margin:0}}>GPS: {Number(item.latitude).toFixed(6)}, {Number(item.longitude).toFixed(6)} · Accuracy: {Math.round(item.accuracy_m)} m</p>
      <p style={{margin:0}}>Captured: {new Date(item.captured_at).toLocaleString()} · Submitted: {new Date(item.submitted_at).toLocaleString()}</p>
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}><button className="sen-primary" type="button" disabled={busy||!item.photo_url} onClick={()=>void review(item,"approved")}>Approve verification</button><button type="button" disabled={busy} onClick={()=>void review(item,"rejected")}>Reject photo</button></div>
    </article>)}
  </section><IdentityVerificationAdmin/></>;
}
