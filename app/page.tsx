"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import NanoDocPanel from "@/components/NanoDocPanel";
import CustomerBrowser from "@/components/CustomerBrowser";
import StoreManager from "@/components/StoreManager";
import "./mobile.css";

const ROBOT = "https://media.easy-peasy.ai/8d7177bc-dc15-4f04-ac4d-cb7e09b72cd9/ff3cefb4-59e3-4e3c-91d7-3ae90422ca63_medium.webp";

function cleanSourceUrl(value: unknown): string { let raw=String(value??"").trim().replace(/\\([&()])/g,"$1").replace(/&amp;/g,"&"); const marker=raw.indexOf("]("); if(marker>=0&&raw.endsWith(")")) raw=raw.slice(marker+2,-1); raw=raw.replace(/\\([&()])/g,"$1"); try { const url=new URL(raw); return url.protocol==="https:"||url.protocol==="http:"?url.toString():""; } catch { return ""; } }
function parseBranch(value: unknown): Record<string, unknown> | null { if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>; if (typeof value === "string") { try { const parsed=JSON.parse(value); return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null; } catch { return null; } } return null; }

function renderKnowledgeValue(value: unknown): ReactNode {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") {
    const url = cleanSourceUrl(value);
    if (url) return <a href={url} target="_blank" rel="noreferrer">{url}</a>;
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return <ul className="sen-knowledge-list">{value.map((item, index) => <li key={index}>{renderKnowledgeValue(item)}</li>)}</ul>;
  if (typeof value === "object") return <div className="sen-knowledge-object">{Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== null && item !== "").map(([key, item]) => <div className="sen-knowledge-field" key={key}><b>{key.replace(/_/g, " ").replace(/\\b\\w/g, letter => letter.toUpperCase())}</b><div>{renderKnowledgeValue(item)}</div></div>)}</div>;
  return String(value);
}

function getBusinessImageUrls(knowledge: Record<string, unknown>): string[] { const branch=parseBranch(knowledge.branch); const values=[...(Array.isArray(knowledge.image_urls)?knowledge.image_urls:[]),...(Array.isArray(branch?.image_urls)?branch.image_urls:[]),branch?.image_url,knowledge.image_url]; return [...new Set(values.map(cleanSourceUrl).filter(Boolean))]; }

type Business = { id: string; name: string; business_type: string; website: string | null; knowledge: Record<string, unknown> | null; created_at: string };
type ConnectedAccount = { account_id:string; provider:string; account_name:string|null; status:string };
type InboxConversation = { id:string; channel:string; customer_name:string|null; status:string; last_message:string|null; updated_at:string; external_account_id:string|null; external_chat_id:string|null };
type InboxMessage = { id:string; sender:string; content:string; created_at:string; attachments?:unknown[]; is_important?:boolean; conversation_id?:string };
const pages = ["home","inbox","reports","connect","orders","bookings","customers","settings","help","plans","menu"] as const;
type Page = typeof pages[number];
const labels: Record<Page,string> = {home:"Home",inbox:"AI Inbox",reports:"Reports",connect:"Connect",orders:"Orders",bookings:"Reservations",customers:"Customers",settings:"Settings",help:"Help & Support",plans:"Upgrade plan",menu:"Menu"};

export default function Home() {
  const db = createClient();
  const [sessionReady,setSessionReady] = useState(false);
  const [userEmail,setUserEmail] = useState("");
  const [businesses,setBusinesses] = useState<Business[]>([]);
  const [activeBusiness,setActiveBusiness] = useState<Business|null>(null);
  const [page,setPage] = useState<Page>("home");
  const [mode,setMode] = useState<"login"|"signup">("login");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [businessName,setBusinessName] = useState("");
  const [businessType,setBusinessType] = useState("");
  const [website,setWebsite] = useState("");
  const [analysisBusy,setAnalysisBusy] = useState(false);
  const [analysisMessage,setAnalysisMessage] = useState("");
  const [knowledge,setKnowledge] = useState<Record<string, unknown> | null>(null);
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [connectBusy,setConnectBusy] = useState<string|null>(null);
  const [connectNotice,setConnectNotice] = useState("");
  const [connectedAccounts,setConnectedAccounts] = useState<ConnectedAccount[]>([]);
  const [inboxConversations,setInboxConversations] = useState<InboxConversation[]>([]);
  const [selectedConversationId,setSelectedConversationId] = useState("");
  const [inboxMessages,setInboxMessages] = useState<InboxMessage[]>([]);
  const [importantMessages,setImportantMessages] = useState<InboxMessage[]>([]);
  const [replyText,setReplyText] = useState("");
  const [inboxLoading,setInboxLoading] = useState(false);
  const [sendingReply,setSendingReply] = useState(false);

  async function loadBusinesses() {
    const {data:{user},error:authError}=await db.auth.getUser();
    if(authError) {setError(authError.message);return;}
    if(!user) {setSessionReady(true);return;}
    setUserEmail(user.email??"");
    const {data,error:queryError}=await db.from("businesses").select("id,name,business_type,website,knowledge,created_at").order("created_at",{ascending:true});
    if(queryError){setError(queryError.message);setSessionReady(true);return;}
    const rows=(data??[]) as Business[];
    setBusinesses(rows);setActiveBusiness(rows[0]??null);setWebsite(rows[0]?.website??"");setKnowledge(rows[0]?.knowledge??null);if(rows[0]) void loadConnectedAccounts(rows[0].id);setSessionReady(true);
  }

  useEffect(()=> {
    let alive=true;
    db.auth.getSession().then(({data:{session}})=>{
      if(!alive)return;
      if(session) void loadBusinesses(); else setSessionReady(true);
    });
    const {data:{subscription}}=db.auth.onAuthStateChange((_event,session)=>{
      if(!alive)return;
      if(session) {setSessionReady(false);void loadBusinesses();}
      else {setUserEmail("");setBusinesses([]);setActiveBusiness(null);setSessionReady(true);}
    });
    return ()=>{alive=false;subscription.unsubscribe();};
  },[]);

  async function authSubmit(e:FormEvent) {
    e.preventDefault();setLoading(true);setError("");setMessage("");
    try {
      const result= mode==="login"
        ? await db.auth.signInWithPassword({email:email.trim(),password})
        : await db.auth.signUp({email:email.trim(),password});
      if(result.error) throw result.error;
      if(mode==="signup"&&!result.data.session){setMessage("Check your email to confirm your account, then log in.");return;}
      setMessage("Signed in successfully.");await loadBusinesses();
    } catch(err) {setError(err instanceof Error?err.message:"Authentication failed.");}
    finally {setLoading(false);}
  }

  async function saveBusiness(e:FormEvent) {
    e.preventDefault();if(!businessName.trim()||!businessType.trim())return;
    setLoading(true);setError("");setMessage("");
    try {
      const {data:{user},error:userError}=await db.auth.getUser();
      if(userError)throw userError;if(!user)throw new Error("Please log in again.");
      const normalizedWebsite=website.trim()?( /^https?:\/\//i.test(website.trim()) ? website.trim() : "https://"+website.trim() ):null;
      const {data,error:insertError}=await db.from("businesses").insert({name:businessName.trim(),business_type:businessType.trim(),website:normalizedWebsite,owner_id:user.id}).select("id,name,business_type,website,knowledge,created_at").single();
      if(insertError)throw insertError;
      const row=data as Business;setBusinesses(current=>[...current,row]);setActiveBusiness(row);setWebsite(row.website??"");setKnowledge(row.knowledge??null);setBusinessName("");setBusinessType("");setMessage("Business saved successfully.");if(row.website)go("settings");
    } catch(err){setError(err instanceof Error?err.message:"Could not save your business.");}
    finally{setLoading(false);}
  }

  async function saveAndAnalyzeWebsite(){
    if(!activeBusiness){setError("Create your business workspace first.");return;}
    const normalized=website.trim()?( /^https?:\/\//i.test(website.trim()) ? website.trim() : "https://"+website.trim() ):null;
    setAnalysisBusy(true);setAnalysisMessage("Saving website…");setError("");setMessage("");
    try{
      const {data:current,error:readError}=await db.from("businesses").select("website").eq("id",activeBusiness.id).eq("owner_id",(await db.auth.getUser()).data.user?.id).single();
      if(readError)throw readError;
      const changed=(current.website??"")!==(normalized??"");
      // Preserve previously saved knowledge until a new analysis completes successfully.
      const {error:updateError}=await db.from("businesses").update({website:normalized}).eq("id",activeBusiness.id);
      if(updateError)throw updateError;
      setActiveBusiness({...activeBusiness,website:normalized,knowledge:activeBusiness.knowledge});
      if(!normalized){setAnalysisMessage("Website removed. Save a website address to analyse it.");return;}
      setAnalysisMessage("Reading and analysing your website. This can take a minute…");
      const result=await db.functions.invoke("analyze-website",{body:{id:activeBusiness.id}});
      if(result.error){let body:any=null;try{body=await result.error.context?.json?.()}catch{};throw new Error(body?.error||result.error.message||"Website analysis failed.");}
      const facts=(result.data?.knowledge??null) as Record<string,unknown>|null;setKnowledge(facts);setActiveBusiness({...activeBusiness,website:normalized,knowledge:facts});setAnalysisMessage(`Analysis complete. Review the details below. Website status: ${result.data?.review?.status??"not available"}.`);
    }catch(err){setAnalysisMessage("Analysis not completed.");setError(err instanceof Error?err.message:"Could not analyse the website.");}
    finally{setAnalysisBusy(false);}
  }

  async function loadConnectedAccounts(businessId:string) {
    const {data,error:queryError}=await db.from("connected_accounts").select("account_id,provider,account_name,status").eq("business_id",businessId).order("created_at",{ascending:true});
    if(queryError){setError(queryError.message);return;}
    setConnectedAccounts((data??[]) as ConnectedAccount[]);
  }

  async function loadInboxMessages(conversationId:string) {
    const {data,error:queryError}=await db.from("business_messages").select("id,sender,content,created_at,attachments,is_important,conversation_id").eq("conversation_id",conversationId).order("created_at",{ascending:true}).limit(200);
    if(queryError){setError(queryError.message);return;}
    setInboxMessages((data??[]) as InboxMessage[]);
  }

  async function refreshInbox() {
    if(!activeBusiness)return;
    const {data,error:queryError}=await db.from("business_conversations").select("id,channel,customer_name,status,last_message,updated_at,external_account_id,external_chat_id").eq("business_id",activeBusiness.id).order("updated_at",{ascending:false}).limit(100);
    if(queryError){setError(queryError.message);return;}
    const rows=(data??[]) as InboxConversation[];setInboxConversations(rows);
    if(rows.length){const {data:important,error:importantError}=await db.from("business_messages").select("id,sender,content,created_at,attachments,is_important,conversation_id").in("conversation_id",rows.map(row=>row.id)).eq("is_important",true).order("created_at",{ascending:false}).limit(20);if(importantError){setError(importantError.message);}else setImportantMessages((important??[]) as InboxMessage[]);}else setImportantMessages([]);
    const chosen=selectedConversationId&&rows.some(row=>row.id===selectedConversationId)?selectedConversationId:(rows[0]?.id??"");
    if(chosen!==selectedConversationId)setSelectedConversationId(chosen);
    if(chosen)await loadInboxMessages(chosen);else setInboxMessages([]);
  }

  async function toggleImportantMessage(item:InboxMessage) {
    const next=!item.is_important;
    const {error:updateError}=await db.from("business_messages").update({is_important:next}).eq("id",item.id);
    if(updateError){setError(updateError.message);return;}
    setInboxMessages(current=>current.map(row=>row.id===item.id?{...row,is_important:next}:row));
    setImportantMessages(current=>next?[{...item,is_important:true},...current.filter(row=>row.id!==item.id)].slice(0,20):current.filter(row=>row.id!==item.id));
  }

  async function sendInboxReply() {
    if(!selectedConversationId||!replyText.trim())return;
    setSendingReply(true);setError("");
    try{
      const {data,error:invokeError}=await db.functions.invoke("send-customer-message",{body:{conversationId:selectedConversationId,message:replyText.trim()}});
      if(invokeError){let detail:any=null;try{detail=await invokeError.context?.json?.()}catch{};throw new Error(detail?.error||invokeError.message||"Message could not be sent.");}
      if(data?.error)throw new Error(String(data.error));
      setReplyText("");await refreshInbox();
    }catch(err){setError(err instanceof Error?err.message:"Message could not be sent.");}
    finally{setSendingReply(false);}
  }

  useEffect(()=>{
    if(!sessionReady||!userEmail||typeof window==="undefined")return;
    const params=new URLSearchParams(window.location.search);
    if(params.get("unipile_callback")!=="1")return;
    const accountId=params.get("account_id")||"";const state=params.get("state")||"";
    if(!accountId||!state){setError("Unipile did not return the account details. Please try connecting again.");params.delete("unipile_callback");window.history.replaceState({}, "", window.location.pathname+"?page=connect");return;}
    let active=true;
    (async()=>{
      const {data,error:invokeError}=await db.functions.invoke("unipile-account-callback",{body:{account_id:accountId,state}});
      if(!active)return;
      if(invokeError||data?.error){let detail:any=null;try{detail=await invokeError?.context?.json?.()}catch{};setError(detail?.error||data?.error||invokeError?.message||"Could not save the connected account.");}
      else{setConnectNotice("Account connected successfully.");const selectedBusinessId=state.split(":")[1];const business=businesses.find(item=>item.id===selectedBusinessId);if(business)setActiveBusiness(business);await loadConnectedAccounts(selectedBusinessId);}
      window.history.replaceState({}, "", window.location.pathname+"?page=connect");
    })();
    return()=>{active=false;};
  },[sessionReady,userEmail]);

  useEffect(()=>{
    if(page!=="inbox"||!activeBusiness)return;
    void refreshInbox();
    const timer=window.setInterval(()=>{void refreshInbox();},5000);
    return()=>window.clearInterval(timer);
  },[page,activeBusiness?.id,selectedConversationId]);

  async function startConnect(provider:string) {
    setConnectBusy(provider);setConnectNotice("");setError("");
    try {
      if(!activeBusiness)throw new Error("Create or select a business before connecting an account.");
      const {data,error:invokeError}=await db.functions.invoke("unipile-connect-link",{body:{provider,businessId:activeBusiness.id}});
      if(invokeError) {
        let details: any = null;
        try { details = await invokeError.context?.json?.(); } catch {}
        throw new Error(details?.error || details?.message || invokeError.message || "The account provider rejected the connection request.");
      }
      if(data?.error) throw new Error(String(data.error));
      const url=typeof data?.url==="string"?data.url:"";
      if(!url||!url.startsWith("https://")) throw new Error(data?.error||"Could not create the provider connection link.");
      window.location.assign(url);
    } catch(err) {
      setError(err instanceof Error?err.message:"Could not start provider connection.");
      setConnectBusy(null);
    }
  }

  async function logout(){await db.auth.signOut();setPage("home");setMessage("You are logged out.");}
  const go=(next:Page)=>{setPage(next);if(next==="connect"&&activeBusiness)void loadConnectedAccounts(activeBusiness.id);if(next==="inbox")void refreshInbox();window.scrollTo({top:0,behavior:"smooth"});};

  if(!sessionReady)return <div className="sen-mobile-loading">SEN AI 🇸🇳<p>Loading your secure workspace…</p></div>;
  if(!userEmail)return <div className="sen-auth" id="auth"><div className="sen-auth-card"><div className="sen-robot"><img src={ROBOT} alt="SEN AI robot" /></div><h1>SEN AI 🇸🇳</h1><p className="sen-muted">Your mobile business manager</p><div className="sen-auth-tabs"><button className={mode==="login"?"active":""} onClick={()=>setMode("login")}>Log in</button><button className={mode==="signup"?"active":""} onClick={()=>setMode("signup")}>Create account</button></div><form onSubmit={authSubmit}><input type="email" autoComplete="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" autoComplete={mode==="login"?"current-password":"new-password"} placeholder="Password (8+ characters)" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} required/><button className="sen-primary" disabled={loading}>{loading?"Please wait…":mode==="login"?"Log in":"Create account"}</button></form>{error&&<p className="sen-error" role="alert">{error}</p>}{message&&<p className="sen-message" role="status">{message}</p>}</div></div>;

  return <div className="sen-app">
    <header className="sen-header"><div><b>SEN <i>AI</i></b> 🇸🇳<small>{activeBusiness?.name??"Your business"}</small></div>{businesses.length>1&&<select className="sen-business-switcher" aria-label="Choose business workspace" value={activeBusiness?.id??""} onChange={e=>{const selected=businesses.find(item=>item.id===e.target.value)??null;setActiveBusiness(selected);setWebsite(selected?.website??"");setKnowledge(selected?.knowledge??null);if(selected)void loadConnectedAccounts(selected.id);setAnalysisMessage("");setError("");setMessage("");}}>{businesses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>}<span>🔔</span><button onClick={logout}>Log out</button><button type="button" className="sen-avatar" aria-label="Open profile settings" title="Profile settings" onClick={()=>go("settings")}>👤</button></header>
    <main className="sen-main">
      {page==="home"&&<section className="sen-page">
        <div className="sen-card sen-hero"><div className="sen-hero-robot"><img src={ROBOT} alt="SEN AI robot" /></div><div><h1>Welcome back!</h1><p>Your AI Business Manager is here to help your business grow.</p></div></div>
        {!activeBusiness?<div className="sen-card"><h2>Set up your business</h2><p>Add your business details to start using SEN AI.</p><form className="sen-setup" onSubmit={saveBusiness}><input placeholder="Business name" value={businessName} onChange={e=>setBusinessName(e.target.value)} required/><input placeholder="Business type (shop, restaurant…)" value={businessType} onChange={e=>setBusinessType(e.target.value)} required/><input type="url" placeholder="Website URL (optional)" value={website} onChange={e=>setWebsite(e.target.value)}/><button className="sen-primary" disabled={loading}>{loading?"Saving…":"Save business"}</button></form></div>:<><div className="sen-card sen-row"><div><h2>No data yet</h2><small>Customer growth</small></div><button onClick={()=>go("reports")}>View analytics</button></div>
        <div className="sen-grid"><div className="sen-stat blue">💬 New messages<strong>0</strong></div><div className="sen-stat green">🛒 New orders<strong>0</strong></div><div className="sen-stat orange">📅 Reservations<strong>0</strong></div><div className="sen-stat purple">👥 Customers<strong>0</strong></div></div>
        <div className="sen-card"><h2>AI Inbox</h2><p>No data yet</p><button onClick={()=>go("inbox")}>View all</button></div>
        <div className="sen-card"><h2>Business overview</h2><p>Last 30 days: No data yet</p><small>🔵 Visitors 🟢 Orders 🟣 Revenue</small></div>
        <div className="sen-card"><h2>Business tools</h2><div className="sen-grid sen-tools"><button onClick={()=>go("inbox")}>💬<br/>Auto reply</button><button onClick={()=>go("bookings")}>📅<br/>Manage bookings</button><button onClick={()=>go("orders")}>📦<br/>Track orders</button><button onClick={()=>go("connect")}>✉️<br/>Email assistant</button><button onClick={()=>go("reports")}>📊<br/>Sales reports</button></div></div>
        <div className="sen-card sen-connect-banner"><h2>No accounts connected yet</h2><p>WhatsApp and email are not connected.</p><button onClick={()=>go("connect")}>Manage connections</button></div></>}
      </section>}
      {page!=="home"&&<section className="sen-page"><div className="sen-card"><h2>{labels[page]}</h2>{page==="connect"?<><p>Choose a provider to securely connect your account. Connected accounts are ready to receive customer messages in your unified inbox.</p>{[{name:"LinkedIn",key:"LINKEDIN",icon:"in"},{name:"WhatsApp",key:"WHATSAPP",icon:"W"},{name:"Telegram",key:"TELEGRAM",icon:"T"},{name:"Instagram",key:"INSTAGRAM",icon:"I"},{name:"Facebook Messenger",key:"MESSENGER",icon:"f"},{name:"Google / Gmail",key:"GOOGLE",icon:"G"},{name:"Outlook",key:"OUTLOOK",icon:"O"},{name:"IMAP Email",key:"IMAP",icon:"@"}].map(p=>{const expected=p.key==="MESSENGER"?"FACEBOOK":p.key;const linked=connectedAccounts.find(a=>a.provider.toUpperCase()===expected&&["OK","CONNECTED","RUNNING"].includes(a.status.toUpperCase()));return <div className="sen-row sen-provider" key={p.key}><div><b>{p.icon}</b><span>{p.name}{linked&&<small style={{display:"block",color:"#16834a"}}>Connected · {linked.account_name||"Account linked"}</small>}</span></div><button disabled={connectBusy!==null||!!linked} onClick={()=>startConnect(p.key)}>{linked?"Connected":connectBusy===p.key?"Opening…":"Connect"}</button></div>})}{connectNotice&&<p role="status" className="sen-message">{connectNotice}</p>}</>:page==="inbox"?<><p>All your connected channels in one place. Open a conversation to read and reply.</p><div className="sen-card"><h3>Important Messages</h3>{importantMessages.length===0?<p>No important messages marked yet. Use the star on a message to keep it here.</p>:importantMessages.map(item=><div key={item.id} className="sen-row" style={{alignItems:"center",gap:8}}><div style={{flex:1,minWidth:0}}><b>{inboxConversations.find(row=>row.id===item.conversation_id)?.customer_name||"Customer"}</b><p style={{margin:"4px 0",overflowWrap:"anywhere"}}>{item.content}</p><small>{inboxConversations.find(row=>row.id===item.conversation_id)?.channel||"Connected account"} · {new Date(item.created_at).toLocaleString()}</small></div><button onClick={()=>void toggleImportantMessage(item)} aria-label="Remove from important messages">★</button></div>)}</div>{inboxLoading&&<p>Loading conversations…</p>}{inboxConversations.length===0?<div className="sen-empty-state"><b>No customer messages yet</b><p>When a customer messages one of your connected accounts, the conversation will appear here.</p><button onClick={()=>go("connect")}>Connect an account</button></div>:<div className="sen-inbox-layout" style={{display:"grid",gridTemplateColumns:"minmax(120px,0.85fr) minmax(0,1.5fr)",gap:12,minHeight:420}}><div className="sen-inbox-list" style={{borderRight:"1px solid #e5e7eb",paddingRight:8}}>{inboxConversations.map(conversation=><button key={conversation.id} onClick={()=>{setSelectedConversationId(conversation.id);void loadInboxMessages(conversation.id);}} style={{display:"block",width:"100%",textAlign:"left",padding:10,marginBottom:6,borderRadius:10,border:selectedConversationId===conversation.id?"1px solid #2563eb":"1px solid #e5e7eb",background:selectedConversationId===conversation.id?"#eff6ff":"white",color:"#172033"}}><b>{conversation.customer_name||"Customer"}</b><small style={{display:"block",opacity:.7}}>{conversation.channel}</small><small style={{display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{conversation.last_message||"Open conversation"}</small></button>)}</div><div className="sen-inbox-chat">{selectedConversationId?<><div style={{paddingBottom:10,borderBottom:"1px solid #e5e7eb"}}><b>{inboxConversations.find(row=>row.id===selectedConversationId)?.customer_name||"Customer"}</b><small style={{display:"block",opacity:.7}}>{inboxConversations.find(row=>row.id===selectedConversationId)?.channel} · Conversation</small></div><div style={{minHeight:260,maxHeight:380,overflowY:"auto",padding:"12px 2px"}}>{inboxMessages.map(item=><div key={item.id} style={{display:"flex",justifyContent:item.sender==="customer"?"flex-start":"flex-end",marginBottom:8}}><div style={{maxWidth:"85%",padding:"9px 12px",borderRadius:12,background:item.sender==="customer"?"#f1f5f9":"#dbeafe",color:"#172033",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.content}<small style={{display:"block",opacity:.6,marginTop:4}}>{new Date(item.created_at).toLocaleString()}</small><button type="button" onClick={()=>void toggleImportantMessage(item)} aria-label={item.is_important?"Remove from important messages":"Mark as important"} style={{display:"block",marginTop:4,fontSize:12,background:"transparent",border:0,color:item.is_important?"#b7791f":"#64748b"}}>{item.is_important?"★ Important":"☆ Mark important"}</button></div></div>)}</div><form onSubmit={e=>{e.preventDefault();void sendInboxReply();}} style={{display:"flex",gap:8,alignItems:"end"}}><textarea aria-label="Reply to customer" placeholder="Write your reply…" value={replyText} onChange={e=>setReplyText(e.target.value)} rows={2} style={{flex:1,minWidth:0,resize:"vertical"}}/><button className="sen-primary" disabled={sendingReply||!replyText.trim()}>{sendingReply?"Sending…":"Send"}</button></form></>:<p>Select a conversation to read messages.</p>}</div></div>}</>:page==="menu"?<div className="sen-grid sen-menu">{(["orders","bookings","customers","reports","connect","settings","help","plans"] as Page[]).map(p=><button key={p} onClick={()=>go(p)}>{labels[p]}</button>)}</div>:<>{page==="settings"?<><div className="sen-website-settings"><p>Save your official business website. SEN AI will read the available pages and check whether the information matches your business profile.</p><input type="url" placeholder="Website URL (optional)" value={website} onChange={e=>setWebsite(e.target.value)}/><button className="sen-primary" onClick={saveAndAnalyzeWebsite} disabled={analysisBusy}>{analysisBusy?"SEN AI is working…":"Save and analyse"}</button>{analysisBusy&&<div className="sen-ai-working" role="status" aria-live="polite"><img src={ROBOT} alt="SEN AI robot working" /><div className="sen-ai-working-copy"><strong>SEN AI is analysing your website</strong><span>Reading business information and preparing your knowledge…</span><span className="sen-ai-dots"><i></i><i></i><i></i></span></div></div>}{analysisMessage&&<p role="status" className="sen-analysis-status">{analysisMessage}</p>}{knowledge&&<div className="sen-knowledge"><h3>Business knowledge for customer replies</h3><p>SEN AI will use these saved details to answer customers.</p>{typeof knowledge.summary==="string"&&<div className="sen-knowledge-summary"><b>About this business</b><p>{knowledge.summary}</p></div>}{!!knowledge.branch_details&&typeof knowledge.branch_details==="object"&&<div><b>Branch location & contact</b><p>{Object.entries(knowledge.branch_details as Record<string,unknown>).filter(([k,v])=>k!=="hours"&&v!==null&&v!=="").map(([k,v])=>k.replace(/_/g," ")+": "+String(v)).join(" · ")}</p>{!!(knowledge.branch_details as Record<string,unknown>).hours&&<p><b>Opening hours</b><br/>{Object.entries((knowledge.branch_details as Record<string,unknown>).hours as Record<string,string>).map(([day,hours])=>day+": "+hours).join(" | ")}</p>}</div>}{getBusinessImageUrls(knowledge).length>0&&<div className="sen-business-photo-section"><b>Business photos</b><div className="sen-knowledge-images">{getBusinessImageUrls(knowledge).map((src,i)=><a key={i} href={src} target="_blank" rel="noreferrer"><img src={"/api/business-image?src="+encodeURIComponent(src)} alt={String(knowledge.business_name||parseBranch(knowledge.branch)?.name||"Business")+" photo"} loading="lazy" onError={e=>{e.currentTarget.style.display="none";}}/></a>)}</div></div>}{Array.isArray(knowledge.faqs)&&knowledge.faqs.length>0&&<div><b>Customer FAQs</b>{(knowledge.faqs as {question:string;answer:string}[]).map((faq,i)=><p key={i}><strong>{faq.question}</strong><br/>{faq.answer}</p>)}</div>}{!!parseBranch(knowledge.branch)&&<div className="sen-branch-details"><b>Branch location & contact</b>{Object.entries(parseBranch(knowledge.branch)!).filter(([k,v])=>k!=="opening_hours"&&k!=="coordinates"&&k!=="image_url"&&k!=="image_urls"&&v!==null&&v!=="").map(([k,v])=><p key={k}>{k.replace(/_/g," ")}: {String(v)}</p>)}{!!parseBranch(knowledge.branch)!.opening_hours&&<p><b>Opening hours</b><br/>{Object.entries(parseBranch(knowledge.branch)!.opening_hours as Record<string,string>).map(([day,hours])=><span key={day}>{day}: {String(hours)}<br/></span>)}</p>}{typeof parseBranch(knowledge.branch)!.maps_url==="string"&&<p><a href={cleanSourceUrl(parseBranch(knowledge.branch)!.maps_url)} target="_blank" rel="noreferrer">Open in Google Maps</a></p>}</div>}{Object.entries(knowledge).filter(([key,value])=>!["branch","branch_info","source_urls","reviewed_at","identity_signals","contradictions","confidence_score","review_status","review_reason","summary","branch_details","image_urls","faqs","customer_reply_context"].includes(key)&&value!==null&&value!==""&&(!Array.isArray(value)||value.length>0)).map(([key,value])=><div key={key}><b>{key.replace(/_/g," ").toUpperCase()}</b><p>{renderKnowledgeValue(value)}</p></div>)}{typeof knowledge.customer_reply_context==="string"&&<div><b>AI customer response guidance</b><p>{knowledge.customer_reply_context}</p></div>}</div>}</div>{activeBusiness&&<NanoDocPanel businessId={activeBusiness.id}/ >}{activeBusiness&&<section className="sen-card" style={{marginTop:16}}><h2>Profile settings</h2><p>Manage your shop profile, upload its image, and add products with prices for customers browsing your shop.</p><StoreManager businessId={activeBusiness.id}/></section>}</>:page==="help"||page==="plans"?<p>Coming soon</p>:<p>No data yet</p>}</>}</div></section>}
      {error&&<p className="sen-error" role="alert">{error}</p>}{message&&<p className="sen-message" role="status">{message}</p>}
    </main>
    <CustomerBrowser />
    <nav className="sen-nav">{(["home","inbox","reports","connect","menu"] as Page[]).map((p,i)=><button className={page===p?"on":""} key={p} onClick={()=>go(p)}>{["🏠","💬","📊","🔗","☰"][i]}<br/>{labels[p]}</button>)}</nav>
  </div>;
}
