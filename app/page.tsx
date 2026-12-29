"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import CustomerBrowser from "@/components/CustomerBrowser";
import StoreManager from "@/components/StoreManager";
import OrdersManager from "@/components/OrdersManager";
import CustomerOrders from "@/components/CustomerOrders";
import PromotionBookings from "@/components/PromotionBookings";
import ProgrammesFeed from "@/components/ProgrammesFeed";
import UpcomingProgrammes from "@/components/UpcomingProgrammes";
import AgoraCalls from "@/components/AgoraCalls";
import "./mobile.css";

const ROBOT = "https://media.easy-peasy.ai/8d7177bc-dc15-4f04-ac4d-cb7e09b72cd9/ff3cefb4-59e3-4e3c-91d7-3ae90422ca63_medium.webp";

function cleanSourceUrl(value: unknown): string { let raw=String(value??"").trim().replace(/\\([&()])/g,"$1").replace(/&amp;/g,"&"); const marker=raw.indexOf("]("); if(marker>=0&&raw.endsWith(")")) raw=raw.slice(marker+2,-1); raw=raw.replace(/\\([&()])/g,"$1"); try { const url=new URL(raw); return url.protocol==="https:"||url.protocol==="http:"?url.toString():""; } catch { return ""; } }
function formatInboxContent(value: unknown): string {
  return String(value ?? "")
    .replace(/\\r\\n|\\n|\\r/g, "\n")
    .replace(/[\u200B-\u200F\u2060\uFEFF]/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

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

type Business = { id: string; owner_id: string; name: string; business_type: string; website: string | null; knowledge: Record<string, unknown> | null; created_at: string; profile_image_url?: string | null; account_code: string };
type InboxConversation = { id:string; channel:string; customer_name:string|null; status:string; last_message:string|null; updated_at:string; external_account_id:string|null; external_chat_id:string|null };
type InboxMessage = { id:string; sender:string; content:string; created_at:string; attachments?:unknown[]; is_important?:boolean; conversation_id?:string };
const pages = ["home","inbox","reports","orders","my-orders","bookings","customers","live-streaming","settings","help","plans","promotions","programmes","menu"] as const;
type Page = typeof pages[number];
const labels: Record<Page,string> = {home:"Home",inbox:"Unit Box",reports:"Reports",orders:"Orders", "my-orders":"My Orders", bookings:"Reservations",customers:"Customers","live-streaming":"Live Streaming",settings:"Settings",help:"Help & Support",plans:"Upgrade plan",promotions:"Book Promotions",programmes:"Programmes Feed",menu:"Menu"};
const STREAMING_PLATFORMS = ["YouTube","Facebook","Instagram","TikTok","Twitch","Kick","LinkedIn","X","Rumble","Telegram","Amazon Live","Bilibili","Dailymotion","Douyu","FC2 Live","Huya","Mixcloud","Naver TV","Nimo TV","Patreon","Picarto.TV","Slack","SOOP","Steam","Substack","Vaughn Live","Breakers.TV","Custom RTMP"];

export default function Home() {
  const db = createClient();
  const [sessionReady,setSessionReady] = useState(false);
  const [userEmail,setUserEmail] = useState("");
  const [isAdmin,setIsAdmin] = useState(false);
  const [currentUserId,setCurrentUserId] = useState("");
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

  const [inboxConversations,setInboxConversations] = useState<InboxConversation[]>([]);
  const [selectedConversationId,setSelectedConversationId] = useState("");
  const [inboxMessages,setInboxMessages] = useState<InboxMessage[]>([]);
  const [importantMessages,setImportantMessages] = useState<InboxMessage[]>([]);
  const [replyText,setReplyText] = useState("");
  const [inboxSearch,setInboxSearch] = useState("");
  const [mobileChatOpen,setMobileChatOpen] = useState(false);
  const [inboxLoading,setInboxLoading] = useState(false);
  const [sendingReply,setSendingReply] = useState(false);
  const [pendingOrderCount,setPendingOrderCount] = useState(0);
  const [browserLaunchSignal,setBrowserLaunchSignal] = useState(0);
  const [restreamConnected,setRestreamConnected] = useState(false);
  const [restreamScopes,setRestreamScopes] = useState<string[]>([]);
  const [restreamBusy,setRestreamBusy] = useState(false);
  const [restreamStatusMessage,setRestreamStatusMessage] = useState("");
  const [restreamChannels,setRestreamChannels] = useState<{id:string;platformId:number;displayName:string;channelUrl:string;active:boolean}[]>([]);
  const [selectedRestreamChannels,setSelectedRestreamChannels] = useState<string[]>([]);
  const [restreamChannelsBusy,setRestreamChannelsBusy] = useState(false);
  const [restreamSelectionMessage,setRestreamSelectionMessage] = useState("");

  useEffect(()=>{ if(!activeBusiness){setPendingOrderCount(0);return;} let alive=true; const refresh=async()=>{const {count,error}=await db.from("business_orders").select("id",{count:"exact",head:true}).eq("business_id",activeBusiness.id).eq("status","pending"); if(alive&&!error)setPendingOrderCount(count??0);}; void refresh(); const timer=setInterval(()=>void refresh(),30000); return ()=>{alive=false;clearInterval(timer);};},[db,activeBusiness?.id]);

  async function loadBusinesses() {
    const {data:{user},error:authError}=await db.auth.getUser();
    if(authError) {setError(authError.message);return;}
    if(!user) {setSessionReady(true);return;}
    setUserEmail(user.email??"");setCurrentUserId(user.id);setIsAdmin(user.email?.toLowerCase()==="info@nexoranews.world"&&user.app_metadata?.role==="admin");
    // Restrict workspaces to this user: owned businesses plus inbox memberships.
    const {data:memberships,error:membershipError}=await db.from("business_inbox_members").select("business_id").eq("user_id",user.id);
    if(membershipError){setError(membershipError.message);setSessionReady(true);return;}
    const memberIds=new Set((memberships??[]).map(item=>item.business_id as string));
    const businessQuery=db.from("businesses").select("id,owner_id,name,business_type,website,knowledge,created_at,profile_image_url,account_code");
    const scopedQuery=memberIds.size
      ? businessQuery.or(`owner_id.eq.${user.id},id.in.(${[...memberIds].join(",")})`)
      : businessQuery.eq("owner_id",user.id);
    const {data,error:queryError}=await scopedQuery.order("created_at",{ascending:true});
    if(queryError){setError(queryError.message);setSessionReady(true);return;}
    const rows=(data??[]) as Business[];
    // Show businesses owned by the signed-in user first; keep shared workspaces available after them.
    rows.sort((a,b)=>Number(b.owner_id===user.id)-Number(a.owner_id===user.id)||Date.parse(a.created_at)-Date.parse(b.created_at));
    setBusinesses(rows);
    const ownedBusiness=rows.find(item=>item.owner_id===user.id)??null;
    setActiveBusiness(ownedBusiness??rows[0]??null);const restreamResult=new URLSearchParams(window.location.search).get("restream");const adminAccess=user.email?.toLowerCase()==="info@nexoranews.world"&&user.app_metadata?.role==="admin";setPage(restreamResult&&adminAccess?"live-streaming":"home");if(restreamResult){setMessage(restreamResult==="connected"?"Restream connected successfully.":"Restream connection did not complete. Please try again.");window.history.replaceState({}, "", window.location.pathname);}setWebsite(rows[0]?.website??"");setKnowledge(rows[0]?.knowledge??null);setSessionReady(true);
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
      else {setUserEmail("");setIsAdmin(false);setCurrentUserId("");setBusinesses([]);setActiveBusiness(null);setPage("home");setSessionReady(true);}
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
      const {data,error:insertError}=await db.from("businesses").insert({name:businessName.trim(),business_type:businessType.trim(),website:normalizedWebsite,owner_id:user.id}).select("id,owner_id,name,business_type,website,knowledge,created_at,account_code,profile_image_url").single();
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
    const {data:updated,error:updateError}=await db.from("business_messages").update({is_important:next}).eq("id",item.id).select("id,is_important").maybeSingle();
    if(updateError){setError(updateError.message);return;}
    if(!updated){setError("The message was not updated. Please confirm you have Inbox access, then refresh and try again.");return;}
    setInboxMessages(current=>current.map(row=>row.id===item.id?{...row,is_important:updated.is_important}:row));
    setImportantMessages(current=>updated.is_important?[{...item,is_important:true},...current.filter(row=>row.id!==item.id)].slice(0,20):current.filter(row=>row.id!==item.id));
    await refreshInbox();
  }

  async function copyAccountCode() {
    if (!activeBusiness?.account_code) return;
    try {
      await navigator.clipboard.writeText(activeBusiness.account_code);
      setMessage("Customer chat account code copied.");
    } catch {
      setError("Could not copy the account code. Please select and copy it manually.");
    }
  }

  // Streaming authorization is always tied to the currently selected business workspace. Never silently fall back to an administrator or another owned workspace.
  const restreamBusiness = isAdmin && activeBusiness?.owner_id === currentUserId ? activeBusiness : null;

  async function loadRestreamChannels() {
    if (!restreamBusiness) {
      setRestreamConnected(false);
      setRestreamChannels([]);
      setSelectedRestreamChannels([]);
      setRestreamStatusMessage("Streaming is blocked for this workspace. Select a business you own.");
      return;
    }
    setRestreamChannelsBusy(true);
    setRestreamStatusMessage("");
    try {
      const { data, error: invokeError } = await db.functions.invoke("restream-oauth", {
        body: { action: "channels", businessId: restreamBusiness.id },
      });
      if (invokeError) {
        let detail: any = null;
        try { detail = await invokeError.context?.json?.(); } catch {}
        throw new Error(detail?.error || invokeError.message || "Could not load connected platforms.");
      }
      if (data?.connected !== true) {
        setRestreamConnected(false);
        setRestreamChannels([]);
        setRestreamStatusMessage("Connect Restream in Profile settings first.");
        return;
      }
      const channels = Array.isArray(data.channels) ? data.channels : [];
      setRestreamConnected(true);
      setRestreamChannels(channels);
      const savedIds = Array.isArray(data.selectedChannelIds) ? data.selectedChannelIds.map(String) : [];
      setSelectedRestreamChannels(savedIds.length ? savedIds.filter((id:string) => channels.some((channel:any) => channel.id === id)) : channels.filter((channel:any) => channel.active).map((channel:any) => channel.id));
      setRestreamSelectionMessage("");
      if (!channels.length) setRestreamStatusMessage("No streaming platforms are connected to this Restream account yet. Add platforms in Restream, then refresh here.");
    } catch (err) {
      setRestreamStatusMessage(err instanceof Error ? err.message : "Could not load connected platforms.");
    } finally {
      setRestreamChannelsBusy(false);
    }
  }

  async function saveRestreamChannelSelection() {
    if (!restreamBusiness || !selectedRestreamChannels.length) return;
    setRestreamChannelsBusy(true);
    setRestreamSelectionMessage("");
    try {
      const { data, error: invokeError } = await db.functions.invoke("restream-oauth", {
        body: { action: "saveSelection", businessId: restreamBusiness.id, channelIds: selectedRestreamChannels },
      });
      if (invokeError) {
        let detail: any = null;
        try { detail = await invokeError.context?.json?.(); } catch {}
        throw new Error(detail?.error || invokeError.message || "Could not save platform selection.");
      }
      if (data?.saved !== true) throw new Error(data?.error || "Platform selection was not saved.");
      setSelectedRestreamChannels(Array.isArray(data.selectedChannelIds) ? data.selectedChannelIds : selectedRestreamChannels);
      setRestreamSelectionMessage("Your platform selection is saved to this business account.");
    } catch (err) {
      setRestreamSelectionMessage(err instanceof Error ? err.message : "Could not save platform selection.");
    } finally {
      setRestreamChannelsBusy(false);
    }
  }

  useEffect(() => {
    if (page === "live-streaming") void loadRestreamChannels();
  }, [page, restreamBusiness?.id]);

  async function connectRestream() {
    if (!restreamBusiness) {
      setRestreamStatusMessage("Connection blocked: select a business workspace that you own. SEN AI will not connect using an administrator’s or another business’s account.");
      return;
    }
    setRestreamBusy(true);
    setError("");
    setRestreamStatusMessage("");
    try {
      const { data, error: invokeError } = await db.functions.invoke("restream-oauth", {
        body: { action: "start", businessId: restreamBusiness.id },
      });
      if (invokeError) {
        let detail: any = null;
        try { detail = await invokeError.context?.json?.(); } catch {}
        throw new Error(detail?.error || invokeError.message || "Could not start Restream connection.");
      }
      if (!data?.authorizeUrl || typeof data.authorizeUrl !== "string") {
        throw new Error(data?.error || "Restream did not return an authorization link.");
      }
      window.location.assign(data.authorizeUrl);
    } catch (err) {
      setRestreamStatusMessage(err instanceof Error ? err.message : "Could not connect Restream.");
      setRestreamBusy(false);
    }
  }

  useEffect(() => {
    if (page !== "settings") return;
    if (!restreamBusiness) {
      setRestreamConnected(false);
      setRestreamScopes([]);
      setRestreamStatusMessage("Streaming is blocked for this workspace. Select a business you own.");
      return;
    }
    let alive = true;
    void (async () => {
      const { data, error: invokeError } = await db.functions.invoke("restream-oauth", {
        body: { action: "status", businessId: restreamBusiness.id },
      });
      if (!alive) return;
      if (invokeError) {
        setRestreamStatusMessage(invokeError.message || "Could not check Restream status.");
        return;
      }
      setRestreamConnected(data?.connected === true);
      setRestreamScopes(Array.isArray(data?.scopes) ? data.scopes.map(String) : []);
      setRestreamStatusMessage(data?.error ? String(data.error) : "");
    })();
    return () => { alive = false; };
  }, [page, restreamBusiness?.id, currentUserId]);

  async function sendInboxReply() {
    if(!selectedConversationId){setError("Please select a customer conversation before replying.");return;}
    if(!replyText.trim()){setError("Type your reply in the message box first.");return;}
    setSendingReply(true);setError("");
    try{
      const {data,error:invokeError}=await db.functions.invoke("send-customer-message",{body:{conversationId:selectedConversationId,message:replyText.trim()}});
      if(invokeError){let detail:any=null;try{detail=await invokeError.context?.json?.()}catch{};throw new Error(detail?.error||invokeError.message||"Message could not be sent.");}
      if(data?.error)throw new Error(String(data.error));
      if(data?.sent!==true||!data?.message?.id){throw new Error("The server did not confirm that your reply was saved. Please try again.");}
      const savedMessage=data.message as InboxMessage;
      setInboxMessages(current=>current.some(item=>item.id===savedMessage.id)?current:[...current,savedMessage]);
      setReplyText("");
      await loadInboxMessages(selectedConversationId);
      await refreshInbox();
    }catch(err){setError(err instanceof Error?err.message:"Message could not be sent.");}
    finally{setSendingReply(false);}
  }

  useEffect(()=>{
    if(page!=="inbox"||!activeBusiness)return;
    void refreshInbox();
    const timer=window.setInterval(()=>{void refreshInbox();},5000);
    return()=>window.clearInterval(timer);
  },[page,activeBusiness?.id,selectedConversationId]);

  async function logout(){await db.auth.signOut();setPage("home");setMessage("You are logged out.");}
  const go=(next:Page)=>{if(next==="live-streaming"&&!isAdmin){setError("Live Streaming is restricted to the authorised administrator.");return;}setError("");setPage(next);if(next==="inbox")void refreshInbox();window.scrollTo({top:0,behavior:"smooth"});};

  if(!sessionReady)return <div className="sen-mobile-loading">SEN AI 🇸🇳<p>Loading your secure workspace…</p></div>;
  if(!userEmail)return <><div className="sen-auth" id="auth"><div className="sen-auth-card"><div className="sen-robot"><img src={ROBOT} alt="SEN AI robot" /></div><h1>SEN AI 🇸🇳</h1><p className="sen-muted">Your mobile business manager</p><div className="sen-auth-tabs"><button className={mode==="login"?"active":""} onClick={()=>setMode("login")}>Log in</button><button className={mode==="signup"?"active":""} onClick={()=>setMode("signup")}>Create account</button></div><form onSubmit={authSubmit}><input type="email" autoComplete="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" autoComplete={mode==="login"?"current-password":"new-password"} placeholder="Password (8+ characters)" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} required/><button className="sen-primary" disabled={loading}>{loading?"Please wait…":mode==="login"?"Log in":"Create account"}</button></form>{error&&<p className="sen-error" role="alert">{error}</p>}{message&&<p className="sen-message" role="status">{message}</p>}</div></div><CustomerBrowser launchSignal={browserLaunchSignal} /></>;

  return <div className={`sen-app${page==="inbox"?" sen-app-inbox":""}`}>
    <header className="sen-header"><div><b>SEN <i>AI</i></b> 🇸🇳<small>{activeBusiness?.name??"Your business"}</small></div>{businesses.length>1&&<select className="sen-business-switcher" aria-label="Choose business workspace" value={activeBusiness?.id??""} onChange={e=>{const selected=businesses.find(item=>item.id===e.target.value)??null;setActiveBusiness(selected);setPage("home");setWebsite(selected?.website??"");setKnowledge(selected?.knowledge??null);setAnalysisMessage("");setError("");setMessage("");}}>{businesses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>}<div style={{display:"flex",alignItems:"center",gap:5,flexShrink:0}}><button type="button" onClick={()=>setBrowserLaunchSignal(signal=>signal+1)} aria-label="Place Order — open shop browser" title="Place Order" style={{border:0,borderRadius:10,width:34,height:34,padding:0,display:"grid",placeItems:"center",background:"#1457e8",color:"#fff",fontSize:18}}>🛍️</button>{activeBusiness&&currentUserId&&<AgoraCalls db={db} businessId={activeBusiness.id} accountCode={activeBusiness.account_code} userId={currentUserId}/>}<button type="button" className="sen-avatar" aria-label="Open profile settings" title="Profile settings" style={{width:48,height:48,minWidth:48,borderRadius:"50%",overflow:"hidden",padding:0}} onClick={()=>go("settings")}>{activeBusiness?.profile_image_url?<img src={activeBusiness.profile_image_url} alt="Shop profile" style={{width:"100%",height:"100%",objectFit:"cover",borderRadius:"50%"}}/>:"👤"}</button></div></header>
    <main className="sen-main">
      {page==="home"&&<section className="sen-page">
        <div className="sen-card sen-hero"><div className="sen-hero-robot"><img src={ROBOT} alt="SEN AI robot" /></div><div><h1>Welcome back!</h1><p>Your AI Business Manager is here to help your business grow.</p></div></div>
        <section className="sen-card" style={{marginTop:14}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:10}}><h2 style={{margin:0}}>📺 Live TV</h2><span style={{fontSize:12,fontWeight:700,color:"#64748b"}}>LIVE BROADCAST</span></div>
          <div style={{width:"100%",aspectRatio:"16 / 9",minHeight:190,background:"#080b12",borderRadius:14,display:"grid",placeItems:"center",padding:18,textAlign:"center",color:"#fff",boxSizing:"border-box"}}>
            <div><div style={{fontSize:46,marginBottom:8}}>📺</div><b style={{fontSize:18}}>No live broadcast right now</b><p style={{color:"#cbd5e1",fontSize:13,margin:"8px auto 0",maxWidth:420}}>When the live broadcast player is connected, your live programme will appear here.</p></div>
          </div>
          {isAdmin&&<button type="button" onClick={()=>go("live-streaming")} style={{marginTop:12,width:"auto",padding:"9px 14px"}}>🔴 Open Live Streaming controls</button>}
        </section>
        {activeBusiness&&<ProgrammesFeed businessId={activeBusiness.id} isAdmin={isAdmin}/>}
        {!activeBusiness?<div className="sen-card"><h2>Set up your business</h2><p>Add your business details to start using SEN AI.</p><form className="sen-setup" onSubmit={saveBusiness}><input placeholder="Business name" value={businessName} onChange={e=>setBusinessName(e.target.value)} required/><input placeholder="Business type (shop, restaurant…)" value={businessType} onChange={e=>setBusinessType(e.target.value)} required/><input type="url" placeholder="Website URL (optional)" value={website} onChange={e=>setWebsite(e.target.value)}/><button className="sen-primary" disabled={loading}>{loading?"Saving…":"Save business"}</button></form></div>:<><div className="sen-card sen-row"><div><h2>No data yet</h2><small>Customer growth</small></div><button onClick={()=>go("reports")}>View analytics</button></div>
        <div className="sen-grid"><div className="sen-stat blue">💬 New messages<strong>0</strong></div><button type="button" className="sen-stat green" onClick={()=>go("orders")} style={{textAlign:"left",cursor:"pointer"}} aria-label="Open pending orders">🛒 New orders<strong>{pendingOrderCount}</strong><small>Pending · Tap to review</small></button><div className="sen-stat orange">📅 Reservations<strong>0</strong></div><div className="sen-stat purple">👥 Customers<strong>0</strong></div></div>
        <div className="sen-card"><h2>Inbox</h2><p>No data yet</p><button onClick={()=>go("inbox")}>View all</button></div>
        <div className="sen-card"><h2>Business overview</h2><p>Last 30 days: No data yet</p><small>🔵 Visitors 🟢 Orders 🟣 Revenue</small></div>
        <div className="sen-card"><h2>Business tools</h2><div className="sen-grid sen-tools">{isAdmin&&<button onClick={()=>go("live-streaming")}>🔴<br/>Live Streaming</button>}<button onClick={()=>go("programmes")}>📅<br/>Programmes Feed</button><button onClick={()=>go("promotions")}>📣<br/>Book Promotions</button><button onClick={()=>go("inbox")}>💬<br/>Manual chat</button><button onClick={()=>go("bookings")}>📅<br/>Manage bookings</button><button onClick={()=>go("orders")}>📦<br/>Track orders</button><button onClick={()=>go("inbox")}>✉️<br/>Inbox</button><button onClick={()=>go("reports")}>📊<br/>Sales reports</button></div></div>
        </>}
      </section>}
      {page!=="home"&&<section className="sen-page"><div className="sen-card">{page!=="inbox"&&<h2>{labels[page]}</h2>}{page==="inbox"?<><div className="sen-inbox-codebar"><strong>{activeBusiness?.account_code ?? "Loading…"}</strong><button type="button" onClick={()=>void copyAccountCode()} aria-label="Copy business account code" title="Copy account code">Copy</button></div>
<details className="sen-important-drawer"><summary>Important Messages ({importantMessages.length})</summary>{importantMessages.length===0?<p>No important messages.</p>:importantMessages.map(item=><div key={item.id} className="sen-row" style={{alignItems:"center",gap:8}}><div style={{flex:1,minWidth:0}}><b>{inboxConversations.find(row=>row.id===item.conversation_id)?.customer_name||"Customer"}</b><p style={{margin:"4px 0",overflowWrap:"anywhere"}}>{formatInboxContent(item.content)}</p><small>{inboxConversations.find(row=>row.id===item.conversation_id)?.channel||"Connected account"} · {new Date(item.created_at).toLocaleString()}</small></div><button onClick={()=>void toggleImportantMessage(item)} aria-label="Remove from important messages">★</button></div>)}</details>{inboxLoading&&<p>Loading conversations…</p>}{inboxConversations.length===0?<div className="sen-empty-state"><b>No customer messages yet</b><p>When a customer enters your account code and sends the first message, the conversation will appear here.</p></div>:<div className={`sen-inbox-layout${mobileChatOpen?" sen-mobile-chat-open":""}`} style={{display:"grid",gridTemplateColumns:"minmax(220px,0.85fr) minmax(0,1.5fr)",gap:0,minHeight:520,background:"#fff",border:"1px solid #e2e8f0",borderRadius:16,overflow:"hidden"}}><div className="sen-inbox-list" style={{borderRight:"1px solid #e5e7eb",padding:10,background:"#f8fafc",maxHeight:560,overflowY:"auto"}}><div className="sen-chat-list-heading"><b>Chats</b><small>{inboxConversations.length} conversations</small></div><input aria-label="Search chats" value={inboxSearch} onChange={e=>setInboxSearch(e.target.value)} placeholder="Search conversations" className="sen-chat-search"/>{inboxConversations.filter(conversation=>(conversation.customer_name||"Customer").toLowerCase().includes(inboxSearch.toLowerCase())||(conversation.last_message||"").toLowerCase().includes(inboxSearch.toLowerCase())).map(conversation=><button key={conversation.id} onClick={()=>{setSelectedConversationId(conversation.id);setMobileChatOpen(true);void loadInboxMessages(conversation.id);}} style={{display:"block",width:"100%",textAlign:"left",padding:10,marginBottom:6,borderRadius:10,border:selectedConversationId===conversation.id?"1px solid #2563eb":"1px solid #e5e7eb",background:selectedConversationId===conversation.id?"#eff6ff":"white",color:"#172033"}}><b>{conversation.customer_name||"Customer"}</b><small style={{display:"block",opacity:.7}}>{conversation.channel==="website"?"SEN AI Chat":conversation.channel}</small><small style={{display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{formatInboxContent(conversation.last_message||"Open conversation")}</small></button>)}</div><div className="sen-inbox-chat" style={{padding:14,minWidth:0,background:"#f7f8fa"}}>{selectedConversationId?<><div className="sen-chat-topbar"><button type="button" className="sen-chat-back" onClick={()=>setMobileChatOpen(false)} aria-label="Back to chats">←</button><div className="sen-chat-avatar">{(inboxConversations.find(row=>row.id===selectedConversationId)?.customer_name||"C").trim().slice(0,1).toUpperCase()}</div><div className="sen-chat-person"><b>{inboxConversations.find(row=>row.id===selectedConversationId)?.customer_name||"Customer"}</b><small>{inboxConversations.find(row=>row.id===selectedConversationId)?.channel} · Customer chat</small></div></div><div className="sen-chat-messages" style={{minHeight:300,maxHeight:440,overflowY:"auto",padding:14,margin:"12px 0",borderRadius:14,background:"#efeae2"}}>{inboxMessages.map(item=><div key={item.id} style={{display:"flex",justifyContent:item.sender==="customer"?"flex-start":"flex-end",marginBottom:8}}><div style={{maxWidth:"85%",padding:"9px 12px",borderRadius:item.sender==="customer"?"14px 14px 14px 4px":"14px 14px 4px 14px",background:item.sender==="customer"?"#ffffff":"#d9fdd3",color:"#172033",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}} >{formatInboxContent(item.content)}<small style={{display:"block",opacity:.6,marginTop:4}}>{new Date(item.created_at).toLocaleString()}</small><button type="button" onClick={()=>void toggleImportantMessage(item)} aria-label={item.is_important?"Remove from important messages":"Mark as important"} style={{display:"block",marginTop:4,fontSize:12,background:"transparent",border:0,color:item.is_important?"#b7791f":"#64748b"}}>{item.is_important?"★ Important":"☆ Mark important"}</button></div></div>)}</div><div style={{fontSize:12,color:"#64748b",marginBottom:6}}>Private customer chat · Both sides reply manually</div><form onSubmit={e=>{e.preventDefault();void sendInboxReply();}} className="sen-chat-composer" style={{display:"flex",gap:8,alignItems:"end"}}><textarea aria-label="Reply to customer" placeholder="Tap here and type your reply…" value={replyText} onChange={e=>setReplyText(e.target.value)} rows={5} inputMode="text" autoCapitalize="sentences" enterKeyHint="send" style={{flex:1,minWidth:0,width:"100%",resize:"vertical",fontSize:16,lineHeight:1.45,minHeight:132,padding:14,border:"1px solid #cbd5e1",borderRadius:14,background:"#fff",color:"#172033",pointerEvents:"auto",touchAction:"manipulation",position:"relative",zIndex:2}}/><button type="submit" className="sen-primary" disabled={sendingReply} style={{width:"auto",minWidth:76,alignSelf:"end",padding:"12px 14px"}}>{sendingReply?"Sending…":"Send reply"}</button></form></>:<p>Select a conversation to read messages.</p>}</div></div>}</>:page==="menu"?<div className="sen-grid sen-menu">{(["orders","my-orders","bookings","customers","live-streaming","programmes","promotions","reports","settings","help","plans"] as Page[]).filter(p=>isAdmin||p!=="live-streaming").map(p=><button key={p} onClick={()=>go(p)}>{labels[p]}</button>)}</div>:<>{page==="orders"?(activeBusiness?<OrdersManager businessId={activeBusiness.id}/>:<p>Create your business profile first.</p>):page==="my-orders"?<CustomerOrders/> :page==="live-streaming"&&!isAdmin?<p className="sen-error" role="alert">Live Streaming is restricted to the authorised administrator.</p>:page==="live-streaming"?<section className="sen-card" style={{marginTop:16}}><h2>Live Streaming</h2>{activeBusiness&&<UpcomingProgrammes businessId={activeBusiness.id}/>}<p>Select the connected platforms you want to broadcast to before starting your live stream.</p><div style={{display:"flex",gap:8,flexWrap:"wrap",margin:"12px 0"}}><button type="button" className="sen-primary" onClick={()=>void connectRestream()} disabled={restreamBusy||!restreamBusiness} style={{width:"auto",padding:"9px 14px"}}>{restreamBusy?"Opening Restream…":restreamConnected?"Reconnect Restream":"Connect Restream"}</button><button type="button" onClick={()=>void loadRestreamChannels()} disabled={restreamChannelsBusy} style={{width:"auto",padding:"9px 14px"}}>{restreamChannelsBusy?"Loading platforms…":"Refresh platforms"}</button></div>{!restreamBusiness&&<p className="sen-error" role="alert">Streaming is locked for this workspace. Select a business you own to connect its own streaming accounts. Other users cannot access the administrator’s connected accounts.</p>}<div style={{margin:"14px 0"}}><b>Streaming platforms</b><p style={{fontSize:12,color:"#64748b",margin:"4px 0 10px"}}>Choose destinations connected to this business. Each business owner authorizes their own accounts; administrator connections are not shared.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(135px,1fr))",gap:7}}>{STREAMING_PLATFORMS.map(platform=>{const key=platform.toLowerCase().replace(/[^a-z0-9]/g,"");const connected=restreamChannels.some(channel=>{const source=(channel.displayName+" "+channel.channelUrl).toLowerCase().replace(/[^a-z0-9]/g,"");return source.includes(key)||(platform==="X"&&source.includes("twitter"))||(platform==="YouTube"&&source.includes("youtube"));});return <div key={platform} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6,padding:"9px 10px",border:"1px solid #e2e8f0",borderRadius:10,background:connected?"#eff6ff":"#fff"}}><span style={{fontSize:13,fontWeight:600}}>{platform}</span><small style={{fontSize:10,color:connected?"#15803d":"#64748b"}}>{connected?"Connected":"Not connected"}</small></div>;})}</div><small style={{display:"block",marginTop:8,color:"#64748b"}}>These are Restream-supported destinations. Availability and simultaneous channel limits depend on your platform account and Restream plan.</small></div>{restreamStatusMessage&&<p className="sen-error" role="alert">{restreamStatusMessage}</p>}{restreamChannels.length>0&&<><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,margin:"14px 0"}}><b>Connected destinations</b><small>{selectedRestreamChannels.length} selected</small></div><div style={{display:"grid",gap:8}}>{restreamChannels.map(channel=><label key={channel.id} style={{display:"flex",alignItems:"center",gap:12,padding:12,border:"1px solid #e2e8f0",borderRadius:12,background:selectedRestreamChannels.includes(channel.id)?"#eff6ff":"#fff",cursor:"pointer"}}><input type="checkbox" checked={selectedRestreamChannels.includes(channel.id)} onChange={event=>{setSelectedRestreamChannels(current=>event.target.checked?[...current,channel.id]:current.filter(id=>id!==channel.id));setRestreamSelectionMessage("");}}/><span style={{flex:1,minWidth:0}}><b>{channel.displayName}</b><small style={{display:"block",color:"#64748b"}}>{channel.channelUrl||"Connected platform"}</small></span><small style={{color:channel.active?"#15803d":"#64748b"}}>{channel.active?"Connected":"Inactive"}</small></label>)}</div><button type="button" className="sen-primary" onClick={saveRestreamChannelSelection} disabled={!selectedRestreamChannels.length} style={{marginTop:14}}>Save platform selection</button>{restreamSelectionMessage&&<p className="sen-message" role="status">{restreamSelectionMessage}</p>}<p style={{fontSize:12,color:"#64748b",marginTop:12}}>Your selection is saved to this business account. Live broadcast controls will use these destinations once the Go Live workflow is enabled.</p></>}</section>:page==="settings"?(activeBusiness?<section className="sen-card" style={{marginTop:16}}><h2>Profile settings</h2><p>Edit your shop profile and add products one at a time with each product’s photo and price.</p>{isAdmin&&<div className="sen-card" style={{margin:"14px 0",padding:16,border:"1px solid #dbe4ee"}}><h3 style={{marginTop:0}}>Live streaming · Restream</h3><p style={{margin:"6px 0 12px"}}>{restreamConnected?"Your Restream account is connected to this business.":"Connect this business’s own Restream account. The connection is stored separately for this business and cannot open another business’s or the administrator’s saved connection."}</p>{restreamConnected&&<p style={{fontSize:12,color:"#64748b",overflowWrap:"anywhere"}}>Permissions: {restreamScopes.length?restreamScopes.join(", "):"Granted permissions are being checked."}</p>}{restreamStatusMessage&&<p className="sen-error" role="alert">{restreamStatusMessage}</p>}<button type="button" className="sen-primary" onClick={()=>void connectRestream()} disabled={restreamBusy||!restreamBusiness} style={{width:"auto",padding:"10px 16px"}}>{restreamBusy?"Opening Restream…":restreamConnected?"Reconnect Restream":"Connect Restream"}</button></div>}<button type="button" onClick={()=>void logout()} style={{margin:"8px 0 16px",border:0,borderRadius:10,padding:"10px 14px",background:"#b91c1c",color:"#fff",fontWeight:700}}>Log out</button><StoreManager businessId={activeBusiness.id} onClose={()=>{void loadBusinesses();go("home");}}/></section>:<p>Create your business profile first.</p>):page==="programmes"?(activeBusiness?<ProgrammesFeed businessId={activeBusiness.id} isAdmin={isAdmin}/>:<p>Create your business profile first.</p>):page==="promotions"?(activeBusiness?<PromotionBookings businessId={activeBusiness.id}/>:<p>Create your business profile first.</p>):page==="help"||page==="plans"?<p>Coming soon</p>:<p>No data yet</p>}</>}</div></section>}
      {error&&<p className="sen-error" role="alert">{error}</p>}{message&&<p className="sen-message" role="status">{message}</p>}
    </main>
    <CustomerBrowser />
    <nav className="sen-nav">{(["home","inbox","reports"] as Page[]).map((p)=> <button className={page===p?"on":""} key={p} onClick={()=>go(p)}>{p==="home"?"📥":p==="inbox"?"📊":"☰"}<br/>{p==="home"?"Home":p==="inbox"?"Unit Box":"Reports"}</button>)}</nav>
  </div>;
}
