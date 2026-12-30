"use client";

import "./admin.css";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ShopVerificationAdmin from "@/components/ShopVerificationAdmin";
import IdentityVerification from "@/components/IdentityVerification";
import { LayoutDashboard, Users, ShieldCheck, Flag, PhoneCall, Search, Menu, X, RefreshCw, Ban, MessageSquareOff, CheckCircle2, Clock3, Download, ShieldAlert } from "lucide-react";

type Section = "overview" | "users" | "verification" | "reports" | "calls";
type AdminUser = {id:string;email:string|null;created_at:string;last_sign_in_at:string|null;banned_until:string|null};
type Report = {id:string;reporter_user_id:string;reported_user_id:string|null;related_conversation_id:string|null;related_order_id:string|null;report_type:string;urgency:string;summary:string;status:string;created_at:string};
type Call = {id:string;caller_business_id:string;callee_business_id:string;initiated_by:string;status:string;provider:string;created_at:string;answered_at:string|null;ended_at:string|null};
type Order = {id:string;business_id:string;owner_id:string;customer_name:string;customer_email:string|null;customer_phone:string|null;total_amount:number|string;currency_code:string;status:string;created_at:string};
type ConversationDetail = {businesses:{id:string;owner_id:string;name:string;account_code:string|null}[];messages:{id:string;sender_business_id:string;content:string;created_at:string}[]};

const nav: {id:Section;label:string;icon:any}[] = [
 {id:"overview",label:"Overview",icon:LayoutDashboard},{id:"users",label:"Users",icon:Users},{id:"verification",label:"Verification",icon:ShieldCheck},{id:"reports",label:"Reports & Bans",icon:Flag},{id:"calls",label:"Calls & Recordings",icon:PhoneCall}
];
const dateLabel=(value:string|null)=>value?new Date(value).toLocaleString():"—";
const statusTone=(value:string)=>value==="resolved"||value==="approved"||value==="verified"?"good":value==="dismissed"||value==="rejected"?"muted":value==="investigating"||value==="pending"?"warn":"";

export default function AdminPage(){
 const db=useMemo(()=>createClient(),[]);const router=useRouter();
 const [section,setSection]=useState<Section>("overview");const [mobileOpen,setMobileOpen]=useState(false);
 const [checking,setChecking]=useState(true);const [allowed,setAllowed]=useState(false);const [adminId,setAdminId]=useState("");
 const [users,setUsers]=useState<AdminUser[]>([]);const [reports,setReports]=useState<Report[]>([]);const [calls,setCalls]=useState<Call[]>([]);
 const [search,setSearch]=useState("");const [statusFilter,setStatusFilter]=useState("all");const [reasonFilter,setReasonFilter]=useState("all");
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");const [notes,setNotes]=useState<Record<string,string>>({});
 const [actionReason,setActionReason]=useState<Record<string,string>>({});
 const [orders,setOrders]=useState<Order[]>([]);const [conversationDetails,setConversationDetails]=useState<Record<string,ConversationDetail>>({});const [warningRecipient,setWarningRecipient]=useState<Record<string,string>>({});
 const [businesses,setBusinesses]=useState<{id:string;owner_id:string;name:string;shop_verification_status:string;identity_verification_status:string;created_at:string}[]>([]);

 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try{
   const [userResult,reportResult,callResult,businessResult,orderResult]=await Promise.all([
    db.functions.invoke("admin-account-action",{body:{action:"list_users"}}),
    db.from("sen_ai_admin_reports").select("id,reporter_user_id,reported_user_id,related_conversation_id,related_order_id,report_type,urgency,summary,status,created_at").order("created_at",{ascending:false}).limit(250),
    db.from("business_network_calls").select("id,caller_business_id,callee_business_id,initiated_by,status,provider,created_at,answered_at,ended_at").order("created_at",{ascending:false}).limit(250),
    db.from("businesses").select("id,owner_id,name,shop_verification_status,identity_verification_status,created_at").order("created_at",{ascending:false}).limit(500),
    db.from("business_orders").select("id,business_id,owner_id,customer_name,customer_email,customer_phone,total_amount,currency_code,status,created_at").order("created_at",{ascending:false}).limit(250)
   ]);
   if(userResult.error)throw new Error(userResult.error.message);if(userResult.data?.error)throw new Error(userResult.data.error);
   if(reportResult.error)throw reportResult.error;if(callResult.error)throw callResult.error;if(businessResult.error)throw businessResult.error;if(orderResult.error)throw orderResult.error;
   setUsers((userResult.data?.users||[]) as AdminUser[]);setReports((reportResult.data||[]) as Report[]);setCalls((callResult.data||[]) as Call[]);setBusinesses((businessResult.data||[]) as typeof businesses);setOrders((orderResult.data||[]) as Order[]);
  }catch(e){setError(e instanceof Error?e.message:"Could not load admin data.");}
  finally{setBusy(false);}
 },[db]);

 useEffect(()=>{let alive=true;(async()=>{const {data:{user},error:e}=await db.auth.getUser();if(!alive)return;if(e||!user){router.replace("/login");return;}const ok=user.email?.trim().toLowerCase()==="info@nexoranews.world"||user.app_metadata?.role==="admin";setAllowed(Boolean(ok));setAdminId(user.id);setChecking(false);if(ok)void load();})();return()=>{alive=false;};},[db,router,load]);

 async function accountAction(user:AdminUser,action:"ban"|"unban"){
  const reason=(actionReason[user.id]||"").trim();if(action==="ban"&&reason.length<5){setError("Please enter a clear reason (at least 5 characters) before banning an account.");return;}
  if(user.id===adminId){setError("You cannot ban the administrator account currently signed in.");return;}
  if(!window.confirm(action==="ban"?`Ban ${user.email||user.id} from signing in?`:`Lift the ban for ${user.email||user.id}?`))return;
  setBusy(true);setError("");setNotice("");
  try{const {data,error:e}=await db.functions.invoke("admin-account-action",{body:{action,userId:user.id,reason}});if(e||data?.error)throw new Error(data?.error||e?.message||"Account action failed.");setNotice(action==="ban"?"Account banned successfully.":"Account ban lifted.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Account action failed.");}finally{setBusy(false);}
 }
 async function reportAction(report:Report,status:"investigating"|"resolved"|"dismissed"){
  setBusy(true);setError("");setNotice("");
  try{const {data,error:e}=await db.rpc("sen_ai_admin_report_action",{p_report_id:report.id,p_status:status,p_owner_note:notes[report.id]||""});if(e||data?.ok!==true)throw new Error(e?.message||"Report could not be updated.");setNotice("Report updated.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Report update failed.");}finally{setBusy(false);}
 }
 async function chatAction(report:Report,action:"block_chat"|"unblock_chat"){
  if(!report.related_conversation_id){setError("This report has no linked conversation.");return;}
  const reason=(actionReason[report.id]||notes[report.id]||report.summary).trim();if(reason.length<5){setError("A reason of at least 5 characters is required.");return;}
  setBusy(true);setError("");setNotice("");
  try{const {data,error:e}=await db.rpc("sen_ai_admin_chat_action",{p_conversation_id:report.related_conversation_id,p_action:action,p_reason:reason,p_report_id:report.id});if(e||data?.ok!==true)throw new Error(e?.message||"Chat restriction failed.");setNotice(action==="block_chat"?"Chat blocked.":"Chat unblocked.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Chat action failed.");}finally{setBusy(false);}
 }

 async function investigateConversation(report:Report){
  if(!report.related_conversation_id)return;setBusy(true);setError("");
  try{const {data,error:e}=await db.rpc("sen_ai_admin_conversation_detail",{p_conversation_id:report.related_conversation_id});if(e)throw e;setConversationDetails(v=>({...v,[report.id]:data as ConversationDetail}));}
  catch(e){setError(e instanceof Error?e.message:"Could not load conversation investigation.");}finally{setBusy(false);}
 }
 async function sendWarning(report:Report){
  if(!report.related_conversation_id){setError("This report has no linked business conversation.");return;}
  const reason=(actionReason[report.id]||notes[report.id]||"").trim();if(reason.length<5){setError("Enter a warning reason of at least 5 characters.");return;}
  setBusy(true);setError("");setNotice("");
  try{const {data,error:e}=await db.rpc("sen_ai_admin_send_warning",{p_conversation_id:report.related_conversation_id,p_recipient:warningRecipient[report.id]||"both",p_reason:reason,p_report_id:report.id});if(e||data?.ok!==true)throw new Error(e?.message||"Warning could not be sent.");setNotice("Warning sent and recorded in the admin audit log.");}
  catch(e){setError(e instanceof Error?e.message:"Warning failed.");}finally{setBusy(false);}
 }
 async function holdOrder(order:Order){
  const reason=(actionReason[order.id]||"").trim();if(reason.length<5){setError("Enter a reason of at least 5 characters to hold this order.");return;}
  if(!window.confirm("Place this order on hold and notify the buyer and seller?"))return;
  setBusy(true);setError("");setNotice("");
  try{const {data,error:e}=await db.rpc("sen_ai_admin_hold_order",{p_order_id:order.id,p_reason:reason});if(e||data?.ok!==true)throw new Error(e?.message||"Order could not be placed on hold.");setNotice("Order placed on hold. Buyer and seller have been notified.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Order hold failed.");}finally{setBusy(false);}
 }

 const filteredUsers=users.filter(u=>(u.email||u.id).toLowerCase().includes(search.toLowerCase()));
 const filteredReports=reports.filter(r=>(statusFilter==="all"||r.status===statusFilter)&&(reasonFilter==="all"||r.report_type===reasonFilter)&&[r.summary,r.report_type,r.reported_user_id||"",r.reporter_user_id].join(" ").toLowerCase().includes(search.toLowerCase()));
 const owners=new Set(businesses.map(b=>b.owner_id));const pendingVerifications=businesses.filter(b=>b.shop_verification_status==="pending"||b.identity_verification_status==="pending").length;
 const banned=users.filter(u=>u.banned_until&&new Date(u.banned_until).getTime()>Date.now()).length;
 const openReports=reports.filter(r=>r.status==="open"||r.status==="investigating").length;
 const nameFor=(id:string)=>businesses.find(b=>b.id===id)?.name||id.slice(0,8)+"…";
 const exportReports=()=>{const rows=[["Report ID","Type","Urgency","Status","Summary","Reported user","Created"],...filteredReports.map(r=>[r.id,r.report_type,r.urgency,r.status,r.summary,r.reported_user_id||"",r.created_at])];const csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="sen-ai-reports.csv";a.click();URL.revokeObjectURL(url);};

 if(checking)return <div className="admin-loading">Checking administrator access…</div>;
 if(!allowed)return <div className="admin-denied"><ShieldAlert size={34}/><h1>Administrator access only</h1><p>This area is restricted to the authorised SEN AI administrator.</p><button onClick={()=>router.replace("/")}>Return to SEN AI</button></div>;

 return <div className="admin-shell">
  <aside className={`admin-sidebar ${mobileOpen?"open":""}`}>
   <div className="admin-brand"><span className="admin-brand-icon"><ShieldCheck size={25}/></span><div><b>SEN AI</b><small>ADMIN CONTROL CENTRE</small></div><button className="admin-mobile-close" onClick={()=>setMobileOpen(false)} aria-label="Close menu"><X/></button></div>
   <nav>{nav.map(item=>{const Icon=item.icon;return <button key={item.id} className={section===item.id?"active":""} onClick={()=>{setSection(item.id);setMobileOpen(false);setSearch("");}}><Icon size={18}/><span>{item.label}</span>{item.id==="reports"&&openReports>0&&<em>{openReports}</em>}</button>;})}</nav>
   <div className="admin-sidebar-note"><ShieldCheck size={28}/><b>Keep your platform safe</b><span>Review reports and verification requests regularly.</span></div>
   <div className="admin-sidebar-user"><span className="admin-avatar">A</span><div><b>Platform Administrator</b><small>info@nexoranews.world</small></div></div>
  </aside>
  <main className="admin-main">
   <header className="admin-topbar"><button className="admin-menu-toggle" onClick={()=>setMobileOpen(true)} aria-label="Open menu"><Menu/></button><div className="admin-search"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search users, emails, reports…"/></div><button className="admin-refresh" onClick={()=>void load()} disabled={busy}><RefreshCw size={17}/><span>Refresh</span></button><span className="admin-top-profile"><span className="admin-avatar">A</span><b>Super Admin</b></span></header>
   <div className="admin-content">
    <div className="admin-heading"><div><div className="admin-breadcrumb">Home / {nav.find(n=>n.id===section)?.label}</div><h1>{section==="overview"?"Admin Overview":section==="users"?"User Management":section==="verification"?"Verification Reviews":section==="reports"?"Reports & Bans":"Calls & Recordings"}</h1><p>{section==="overview"?"Platform activity, account safety and verification status.":section==="users"?"Search accounts, review activity and manage account access.":section==="verification"?"Review shop, GPS, identity, NINEA and RCCM evidence.":section==="reports"?"Review reported accounts, manage chat restrictions and keep orders safe.":"Review call history and recording availability."}</p></div>{section==="reports"&&<button className="admin-outline" onClick={exportReports}><Download size={16}/> Export CSV</button>}</div>
    {error&&<div className="admin-alert error">{error}</div>}{notice&&<div className="admin-alert success">{notice}</div>}
    {section==="overview"&&<><div className="admin-stats"><article><span className="stat-icon red"><Flag/></span><div><small>Total reports</small><strong>{reports.length}</strong><em>{openReports} need review</em></div></article><article><span className="stat-icon orange"><Ban/></span><div><small>Banned accounts</small><strong>{banned}</strong><em>Active account restrictions</em></div></article><article><span className="stat-icon blue"><Users/></span><div><small>Registered accounts</small><strong>{users.length}</strong><em>{owners.size} business owners</em></div></article><article><span className="stat-icon gold"><ShieldCheck/></span><div><small>Pending verification</small><strong>{pendingVerifications}</strong><em>Shop or identity review</em></div></article></div>
     <div className="admin-overview-grid"><section className="admin-panel"><div className="admin-panel-head"><h2>Recent reports</h2><button onClick={()=>setSection("reports")}>View all</button></div>{reports.slice(0,5).map(r=><div className="admin-list-row" key={r.id}><span className="report-dot"/><div><b>{r.report_type.replace(/_/g," ")}</b><small>{r.summary}</small></div><span className={`admin-pill ${statusTone(r.status)}`}>{r.status}</span></div>)}{!reports.length&&<p className="admin-empty">No reports have been submitted.</p>}</section><section className="admin-panel"><div className="admin-panel-head"><h2>Verification queue</h2><button onClick={()=>setSection("verification")}>Review</button></div>{businesses.filter(b=>b.shop_verification_status==="pending"||b.identity_verification_status==="pending").slice(0,6).map(b=><div className="admin-list-row" key={b.id}><span className="verify-dot"/><div><b>{b.name}</b><small>Shop: {b.shop_verification_status||"—"} · Identity: {b.identity_verification_status||"—"}</small></div><span className="admin-pill warn">Pending</span></div>)}{!pendingVerifications&&<p className="admin-empty">No pending verification cases found.</p>}</section></div>
    </>}
    {section==="users"&&<section className="admin-panel"><div className="admin-panel-head"><h2>Registered accounts</h2><span>{filteredUsers.length} accounts</span></div><div className="admin-table-wrap"><table><thead><tr><th>Account</th><th>Joined</th><th>Last sign-in</th><th>Status</th><th>Action</th></tr></thead><tbody>{filteredUsers.map(u=>{const isBanned=Boolean(u.banned_until&&new Date(u.banned_until).getTime()>Date.now());return <tr key={u.id}><td><b>{u.email||"Email unavailable"}</b><small>{u.id}</small></td><td>{dateLabel(u.created_at)}</td><td>{dateLabel(u.last_sign_in_at)}</td><td><span className={`admin-pill ${isBanned?"bad":"good"}`}>{isBanned?"Banned":"Active"}</span></td><td><div className="admin-action-cell">{!isBanned&&<input aria-label="Ban reason" placeholder="Reason (required)" value={actionReason[u.id]||""} onChange={e=>setActionReason(v=>({...v,[u.id]:e.target.value}))}/>}<button className={isBanned?"action-green":"action-red"} disabled={busy||u.id===adminId} onClick={()=>void accountAction(u,isBanned?"unban":"ban")}>{isBanned?"Unban":"Ban account"}</button></div></td></tr>;})}</tbody></table>{!filteredUsers.length&&<p className="admin-empty">No matching accounts.</p>}</div></section>}
    {section==="verification"&&<div className="admin-verification"><ShopVerificationAdmin/><IdentityVerification businessId="" businessName="" isAdmin ownerId=""/></div>}
    {section==="reports"&&<section className="admin-panel"><div className="admin-panel-head admin-report-filters"><div><h2>Reported accounts and activity</h2><small>{filteredReports.length} reports</small></div><div><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select><select value={reasonFilter} onChange={e=>setReasonFilter(e.target.value)}><option value="all">All reasons</option><option value="user">User</option><option value="chat">Chat</option><option value="order">Order</option><option value="business">Business</option><option value="live">Live</option><option value="other">Other</option></select></div></div><div className="admin-report-list">{filteredReports.map(r=><article key={r.id} className="admin-report-card"><div className="admin-report-top"><div><span className={`admin-pill ${r.urgency==="urgent"?"bad":"warn"}`}>{r.urgency}</span> <span className="admin-pill">{r.report_type}</span><h3>{r.summary}</h3><small>Reported account: {r.reported_user_id||"Not specified"} · Submitted {dateLabel(r.created_at)}</small></div><span className={`admin-pill ${statusTone(r.status)}`}>{r.status}</span></div><textarea value={notes[r.id]||""} onChange={e=>setNotes(v=>({...v,[r.id]:e.target.value}))} placeholder="Admin note / reason for action (optional for status update; required to block chat)" rows={2}/><div className="admin-report-actions"><button disabled={busy||r.status==="investigating"} onClick={()=>void reportAction(r,"investigating")}>Investigate</button><button className="action-green" disabled={busy||r.status==="resolved"} onClick={()=>void reportAction(r,"resolved")}>Resolve</button><button className="action-muted" disabled={busy||r.status==="dismissed"} onClick={()=>void reportAction(r,"dismissed")}>Dismiss</button>{r.related_conversation_id&&<><button disabled={busy} onClick={()=>void investigateConversation(r)}>Investigate chat</button><button className="action-red" disabled={busy} onClick={()=>void chatAction(r,"block_chat")}><MessageSquareOff size={15}/> Block chat</button><button className="action-green" disabled={busy} onClick={()=>void chatAction(r,"unblock_chat")}>Unblock chat</button></>}</div>{conversationDetails[r.id]&&<div className="admin-investigation"><h4>Business conversation investigation</h4><div className="admin-investigation-businesses">{conversationDetails[r.id].businesses.map(b=><div key={b.id}><b>{b.name}</b><small>Owner ID: {b.owner_id}</small><small>Account code: {b.account_code||"Not set"}</small></div>)}</div><div className="admin-chat-transcript">{conversationDetails[r.id].messages.map(m=><div key={m.id}><b>{conversationDetails[r.id].businesses.find(b=>b.id===m.sender_business_id)?.name||"Business user"}</b><small>{dateLabel(m.created_at)}</small><p>{m.content}</p></div>)}{!conversationDetails[r.id].messages.length&&<p>No messages found.</p>}</div><div className="admin-warning-tools"><select value={warningRecipient[r.id]||"both"} onChange={e=>setWarningRecipient(v=>({...v,[r.id]:e.target.value}))}><option value="both">Warn both owners</option><option value="a">Warn business A owner</option><option value="b">Warn business B owner</option></select><button disabled={busy} onClick={()=>void sendWarning(r)}>Send warning</button></div></div>}</article>)}{!filteredReports.length&&<p className="admin-empty">No reports match these filters.</p>}</div><section className="admin-panel admin-orders"><div className="admin-panel-head"><h2>Order protection & investigation</h2><span>{orders.length} recent orders</span></div><div className="admin-table-wrap"><table><thead><tr><th>Order</th><th>Buyer</th><th>Business</th><th>Amount</th><th>Status</th><th>Reason & action</th></tr></thead><tbody>{orders.map(o=><tr key={o.id}><td><b>{o.id.slice(0,8)}</b><small>{dateLabel(o.created_at)}</small></td><td>{o.customer_name}<small>{o.customer_email||o.customer_phone}</small></td><td>{nameFor(o.business_id)}<small>Owner: {o.owner_id.slice(0,8)}</small></td><td>{Number(o.total_amount).toLocaleString()} {o.currency_code}</td><td><span className={`admin-pill ${o.status==="on_hold"?"bad":statusTone(o.status)}`}>{o.status.replace(/_/g," ")}</span></td><td><div className="admin-action-cell"><input placeholder="Investigation / hold reason" value={actionReason[o.id]||""} onChange={e=>setActionReason(v=>({...v,[o.id]:e.target.value}))}/><button className="action-red" disabled={busy||o.status==="on_hold"||o.status==="completed"||o.status==="cancelled"} onClick={()=>void holdOrder(o)}>Place on hold</button></div></td></tr>)}</tbody></table>{!orders.length&&<p className="admin-empty">No orders found.</p>}</div></section></section>}
    {section==="calls"&&<><section className="admin-panel"><div className="admin-panel-head"><h2>Call activity</h2><span>{calls.length} recorded call records</span></div><div className="admin-table-wrap"><table><thead><tr><th>Call</th><th>Caller business</th><th>Recipient business</th><th>Started</th><th>Duration</th><th>Status</th><th>Recording</th></tr></thead><tbody>{calls.filter(c=>[c.id,c.status,nameFor(c.caller_business_id),nameFor(c.callee_business_id)].join(" ").toLowerCase().includes(search.toLowerCase())).map(c=>{const seconds=c.answered_at&&c.ended_at?Math.max(0,Math.round((Date.parse(c.ended_at)-Date.parse(c.answered_at))/1000)):null;return <tr key={c.id}><td><small>{c.id.slice(0,8)}</small></td><td>{nameFor(c.caller_business_id)}</td><td>{nameFor(c.callee_business_id)}</td><td>{dateLabel(c.created_at)}</td><td>{seconds===null?"—":Math.floor(seconds/60)+"m "+seconds%60+"s"}</td><td><span className="admin-pill">{c.status}</span></td><td><span className="admin-pill muted">Not available</span></td></tr>;})}</tbody></table>{!calls.length&&<p className="admin-empty">No call records found.</p>}</div></section><div className="admin-alert info"><PhoneCall size={18}/><span><b>Recording review is not connected yet.</b> Existing Agora call records do not contain recording files or participant-consent records. This screen currently shows call history only; no recording is being captured or displayed.</span></div></>}
    <footer className="admin-footer">SEN AI Business Manager · Secure administration · <button onClick={()=>router.push("/")}>Return to business workspace</button></footer>
   </div>
  </main>
 </div>;
}
