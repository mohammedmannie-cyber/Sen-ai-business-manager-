"use client";
import { useCallback,useEffect,useMemo,useState,type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Report={id:string;reporter_user_id:string;reported_user_id:string|null;related_conversation_id:string|null;related_order_id:string|null;report_type:string;urgency:string;summary:string;status:string;created_at:string};
type Order={id:string;customer_name:string;status:string;total_amount:number|string;currency_code:string;created_at:string;customer_user_id:string|null;business_id:string};
type Audit={id:number;action:string;target_type:string;target_id:string|null;reason:string;created_at:string};

export default function AdminOperations({section}:{section:"Reports & Bans"|"Chats"|"Orders"|"Payments"|"Activity & Audit Logs"}) {
 const db=useMemo(()=>createClient() as any,[]);
 const [reports,setReports]=useState<Report[]>([]);const [orders,setOrders]=useState<Order[]>([]);const [audit,setAudit]=useState<Audit[]>([]);
 const [reason,setReason]=useState("");const [buyerNote,setBuyerNote]=useState("");\n const [targetUserId,setTargetUserId]=useState("");const [reportType,setReportType]=useState("user");const [urgency,setUrgency]=useState("normal");const [reportSummary,setReportSummary]=useState("");const [relatedConversationId,setRelatedConversationId]=useState("");
 const [caseNotes,setCaseNotes]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState<string|null>(null);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  setError("");
  if(section==="Reports & Bans"||section==="Chats"){
   const {data,error}=await db.from("sen_ai_admin_reports").select("id,reporter_user_id,reported_user_id,related_conversation_id,related_order_id,report_type,urgency,summary,status,created_at").order("created_at",{ascending:false}).limit(100);
   if(error){setError(error.message);return;}setReports((data||[]) as Report[]);
  }
  if(section==="Orders"||section==="Payments"){
   const {data,error}=await db.from("business_orders").select("id,customer_name,status,total_amount,currency_code,created_at,customer_user_id,business_id").order("created_at",{ascending:false}).limit(100);
   if(error){setError(error.message);return;}setOrders((data||[]) as Order[]);
  }
  if(section==="Activity & Audit Logs"){
   const {data,error}=await db.from("sen_ai_admin_audit_log").select("id,action,target_type,target_id,reason,created_at").order("created_at",{ascending:false}).limit(100);
   if(error){setError(error.message);return;}setAudit((data||[]) as Audit[]);
  }
 },[db,section]);
 useEffect(()=>{void load();},[load]);
 async function submitReport(e:FormEvent){e.preventDefault();if(reportSummary.trim().length<5){setError("Describe the reported issue in at least 5 characters.");return;}setBusy("new-report");setError("");setNotice("");const {data:{user},error:authError}=await db.auth.getUser();if(authError||!user){setError(authError?.message||"Please sign in again.");setBusy(null);return;}const {error}=await db.from("sen_ai_admin_reports").insert({reporter_user_id:user.id,reported_user_id:targetUserId.trim()||null,related_conversation_id:relatedConversationId.trim()||null,report_type:reportType,urgency,summary:reportSummary.trim()});if(error)setError(error.message);else{setNotice("Report case created and added to the review queue.");setTargetUserId("");setReportSummary("");setRelatedConversationId("");setUrgency("normal");await load();}setBusy(null);}\n async function reportAction(r:Report,status:"investigating"|"resolved"|"dismissed"){
  setBusy(r.id);setError("");setNotice("");
  const note=caseNotes[r.id]||"";
  const {data,error}=await db.rpc("sen_ai_admin_report_action",{p_report_id:r.id,p_status:status,p_owner_note:note});
  if(error)setError(error.message);else {setNotice(status==="investigating"?"Report assigned for investigation.":(data?.account_owner_notified?"Report decision saved; reported account owner was notified.":"Report decision saved."));await load();}
  setBusy(null);
 }
 async function chatAction(r:Report,action:"block_chat"|"unblock_chat"){
  if(!r.related_conversation_id){setError("This report is not linked to a conversation.");return;}
  const why=caseNotes[r.id]||reason;
  if(why.trim().length<5){setError("Enter a case reason (at least 5 characters) before restricting the chat.");return;}
  setBusy(r.id);setError("");setNotice("");
  const {error}=await db.rpc("sen_ai_admin_chat_action",{p_conversation_id:r.related_conversation_id,p_action:action,p_reason:why,p_report_id:r.id});
  if(error)setError(error.message);else {setNotice(action==="block_chat"?"Chat restricted for both participants. Chat content remains protected.":"Chat restriction lifted.");await load();}
  setBusy(null);
 }
 async function orderAction(o:Order,action:"block_order"|"request_refund"){
  if(reason.trim().length<5||buyerNote.trim().length<5){setError("Enter both a reason and a buyer-facing note (at least 5 characters each).");return;}
  setBusy(o.id);setError("");setNotice("");
  const {data,error}=await db.rpc("sen_ai_admin_order_action",{p_order_id:o.id,p_action:action,p_reason:reason,p_buyer_note:buyerNote});
  if(error)setError(error.message);else {setNotice(action==="request_refund"?(data?.refund_provider_execution==="not_connected"?"Refund request recorded and buyer notified. Payment provider is not connected; money has not been sent yet.":"Refund request recorded."):"Order blocked and buyer notified.");setReason("");setBuyerNote("");await load();}
  setBusy(null);
 }
 const panelStyle={border:"1px solid #e2e8f0",borderRadius:12,padding:14,display:"grid",gap:10} as const;
 const btnStyle={padding:"8px 12px",borderRadius:8,border:"1px solid #cbd5e1",background:"#fff",cursor:"pointer"} as const;
 return <section style={{display:"grid",gap:14}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><p style={{margin:0,color:"#64748b"}}>{section==="Chats"?"Reported-chat cases only. Admin controls can restrict a conversation, but do not expose private message contents.":section==="Reports & Bans"?"Review account reports and urgent cases. Reported users receive an in-app notice when a case decision includes a note.":section==="Orders"||section==="Payments"?"Review orders, block problem orders, and record refund requests with a buyer-facing explanation.":"Administrator action history for moderation and order controls."}</p><button style={btnStyle} onClick={()=>void load()}>Refresh</button></div>
  {error&&<p role="alert" style={{color:"#b91c1c"}}>{error}</p>}{notice&&<p role="status" style={{color:"#166534"}}>{notice}</p>}
  {(section==="Reports & Bans"||section==="Chats")&&<form onSubmit={submitReport} style={panelStyle}><b>Create a report case</b><input value={targetUserId} onChange={e=>setTargetUserId(e.target.value)} placeholder="Reported account user UUID (optional)" style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/><select value={reportType} onChange={e=>setReportType(e.target.value)} style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}><option value="user">User account</option><option value="chat">Chat</option><option value="order">Order</option><option value="business">Business</option><option value="live">Live stream</option><option value="other">Other</option></select><select value={urgency} onChange={e=>setUrgency(e.target.value)} style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}><option value="normal">Normal priority</option><option value="urgent">Urgent</option></select><input value={relatedConversationId} onChange={e=>setRelatedConversationId(e.target.value)} placeholder="Related conversation UUID (optional)" style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/><textarea value={reportSummary} onChange={e=>setReportSummary(e.target.value)} rows={3} placeholder="Describe what happened and the complaint details" style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/><button type="submit" style={{...btnStyle,background:"#b91c1c",color:"#fff"}} disabled={busy==="new-report"}>{busy==="new-report"?"Submitting…":"Create report case"}</button><small>Use an account or conversation UUID from a verified complaint. Chat content remains private in this admin queue.</small></form>}\n  {(section==="Reports & Bans"||section==="Chats")&&reports.map(r=><article key={r.id} style={panelStyle}>
   <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><strong>{r.report_type.toUpperCase()} report · #{r.id.slice(0,8)}</strong><span style={{fontWeight:700,color:r.urgency==="urgent"?"#c2410c":"#475569"}}>{r.urgency.toUpperCase()} · {r.status}</span></div>
   <p style={{margin:0,whiteSpace:"pre-wrap"}}>{r.summary}</p><small>Submitted {new Date(r.created_at).toLocaleString()} · Reporter ID {r.reporter_user_id.slice(0,8)} · Reported account {r.reported_user_id?.slice(0,8)||"not supplied"}</small>
   {r.related_conversation_id&&<small>Conversation case ID: {r.related_conversation_id.slice(0,8)} (contents are not displayed)</small>}
   <textarea value={caseNotes[r.id]||""} onChange={e=>setCaseNotes(v=>({...v,[r.id]:e.target.value}))} placeholder="Decision / message to reported account owner, or case reason for chat restriction" rows={3} style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/>
   <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button style={btnStyle} disabled={busy===r.id} onClick={()=>void reportAction(r,"investigating")}>Investigate</button><button style={btnStyle} disabled={busy===r.id} onClick={()=>void reportAction(r,"resolved")}>Resolve & notify owner</button><button style={btnStyle} disabled={busy===r.id} onClick={()=>void reportAction(r,"dismissed")}>Dismiss</button>{r.related_conversation_id&&<><button style={{...btnStyle,color:"#b91c1c"}} disabled={busy===r.id} onClick={()=>void chatAction(r,"block_chat")}>Block chat</button><button style={btnStyle} disabled={busy===r.id} onClick={()=>void chatAction(r,"unblock_chat")}>Lift chat block</button></>}</div>
  </article>)}
  {(section==="Orders"||section==="Payments")&&<div style={{...panelStyle,background:"#fffafa"}}><b>Admin reason</b><input value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason for blocking / refund request" style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/><b>Buyer-facing note</b><textarea value={buyerNote} onChange={e=>setBuyerNote(e.target.value)} rows={3} placeholder="Explain the issue and what happens next to the buyer" style={{padding:10,border:"1px solid #cbd5e1",borderRadius:8}}/><small>Refund action creates a request and in-app notice. Payment-provider execution is not connected, so it does not move money.</small></div>}
  {(section==="Orders"||section==="Payments")&&orders.map(o=><article key={o.id} style={panelStyle}><div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>Order #{o.id.slice(0,8)} · {o.customer_name}</b><strong style={{color:o.status==="blocked"?"#b91c1c":o.status==="refund_requested"?"#c2410c":"#166534"}}>{o.status}</strong></div><b>{Number(o.total_amount).toLocaleString()} {o.currency_code}</b><small>Placed {new Date(o.created_at).toLocaleString()} · buyer account {o.customer_user_id?.slice(0,8)||"guest"}</small><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button style={{...btnStyle,color:"#b91c1c"}} disabled={busy===o.id} onClick={()=>void orderAction(o,"block_order")}>Block order & notify buyer</button><button style={btnStyle} disabled={busy===o.id} onClick={()=>void orderAction(o,"request_refund")}>Request refund & notify buyer</button></div></article>)}
  {section==="Activity & Audit Logs"&&audit.map(a=><article key={a.id} style={panelStyle}><b>{a.action} · {a.target_type} {a.target_id?.slice(0,8)}</b><p style={{margin:0}}>{a.reason}</p><small>{new Date(a.created_at).toLocaleString()}</small></article>)}
  {((section==="Reports & Bans"||section==="Chats")&&!reports.length||(section==="Orders"||section==="Payments")&&!orders.length||section==="Activity & Audit Logs"&&!audit.length)&&!error&&<div style={panelStyle}>No records to display yet.</div>}
 </section>;
}
