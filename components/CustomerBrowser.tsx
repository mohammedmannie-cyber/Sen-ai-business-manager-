"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import ShopLocationMap from "@/components/ShopLocationMap";
import CustomerLoyaltyCard from "@/components/CustomerLoyaltyCard";

type ChatBusiness = { id: string; name: string; profile_image_url: string | null };
type ChatAttachment = { name: string; content_type: string; signedUrl?: string | null; size?: number };
type ChatMessage = { id: string; sender: "customer" | "owner" | "assistant"; content: string; created_at: string; attachments?: ChatAttachment[] };

type Shop = {
  business_id: string;
  business_name: string;
  business_type: string;
  city: string | null;
  country: string | null;
  profile_image_url: string | null;
};
type ShopProduct = {
  id: string;
  name: string;
  description: string;
  price: number | string;
  currency_code: string;
  image_url: string | null;
  image_urls?: string[];
  track_inventory?: boolean;
  stock_quantity?: number | null;
};
type ShopDetail = {
  business_id: string;
  business_name: string;
  business_type: string;
  store_description: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  profile_image_url: string | null;
  currency_code: string;
  map_latitude: number | null;
  map_longitude: number | null;
  products: ShopProduct[];
};

function ProductTile({ product, currency, quantity, onChangeQuantity }: { product: ShopProduct; currency: string; quantity: number; onChangeQuantity: (delta: number) => void }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const photos = (product.image_urls?.length ? product.image_urls : product.image_url ? [product.image_url] : []).slice(0, 10);
  const currentPhoto = photos[photoIndex] || photos[0];
  const money = (value: number | string, code: string) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(value)) + " " + code;
  return <article style={{ border: "1px solid #e5eaf2", borderRadius: 12, overflow: "hidden" }}>
    {currentPhoto ? <div style={{position:"relative"}}><img src={currentPhoto} alt={product.name} style={{ width: "100%", height: 150, objectFit: "cover" }} />
      {photos.length > 1 && <><button type="button" aria-label="Previous product photo" onClick={()=>setPhotoIndex(i=>(i-1+photos.length)%photos.length)} style={{position:"absolute",left:6,top:"45%",border:0,borderRadius:99,background:"#111a",color:"#fff",padding:"5px 9px"}}>‹</button><button type="button" aria-label="Next product photo" onClick={()=>setPhotoIndex(i=>(i+1)%photos.length)} style={{position:"absolute",right:6,top:"45%",border:0,borderRadius:99,background:"#111a",color:"#fff",padding:"5px 9px"}}>›</button><small style={{position:"absolute",bottom:5,right:6,background:"#111a",color:"#fff",padding:"2px 6px",borderRadius:8}}>{photoIndex+1}/{photos.length}</small></>}</div> : <div style={{ height: 70, background: "#f1f5f9", display: "grid", placeItems: "center", fontSize: 26 }}>🛍️</div>}
    {photos.length>1 && <div style={{display:"flex",gap:4,padding:"5px 6px",overflowX:"auto"}}>{photos.map((url,i)=><button type="button" key={url} onClick={()=>setPhotoIndex(i)} aria-label={`Show photo ${i+1}`} style={{padding:0,border:i===photoIndex?"2px solid #1457e8":"1px solid #ddd",borderRadius:5,background:"white",flex:"0 0 auto"}}><img src={url} alt="" style={{width:32,height:32,objectFit:"cover",display:"block",borderRadius:4}}/></button>)}</div>}
    <div style={{ padding: 10 }}><b style={{ display: "block" }}>{product.name}</b><small style={{ color: "#667085" }}>{product.description}</small><strong style={{ display: "block", marginTop: 7, color: "#1457e8" }}>{money(product.price, product.currency_code || currency)}</strong>{product.track_inventory && <small style={{ display: "block", marginTop: 5, color: Number(product.stock_quantity || 0) > 0 ? "#166534" : "#b91c1c" }}>{Number(product.stock_quantity || 0) > 0 ? "In stock · " + product.stock_quantity + " available" : "Out of stock"}</small>}<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 9 }}><button type="button" aria-label={"Remove one " + product.name} disabled={quantity===0} onClick={() => onChangeQuantity(-1)} style={{ border: "1px solid #dbe2ef", borderRadius: 8, padding: "4px 10px", background: "#fff", opacity: quantity===0 ? .45 : 1 }}>−</button><b>{quantity}</b><button type="button" aria-label={"Add one " + product.name} disabled={product.track_inventory === true && quantity >= Number(product.stock_quantity || 0)} onClick={() => onChangeQuantity(1)} style={{ border: 0, borderRadius: 8, padding: "4px 10px", background: "#1457e8", color: "#fff", opacity: product.track_inventory === true && quantity >= Number(product.stock_quantity || 0) ? .45 : 1 }}>+</button></div></div>
  </article>;
}

export default function CustomerBrowser({ launchSignal = 0 }: { launchSignal?: number }) {
  const [db] = useState(() => createClient());
  useEffect(() => { if (launchSignal > 0) setOpen(true); }, [launchSignal]);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [shops, setShops] = useState<Shop[]>([]);
  const [selected, setSelected] = useState<ShopDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [checkout, setCheckout] = useState(false);
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "", note: "" });
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");
  const [chatMode, setChatMode] = useState(false);
  const [chatPhone, setChatPhone] = useState("");
  const [chatBusiness, setChatBusiness] = useState<ChatBusiness | null>(null);
  const [chatName, setChatName] = useState("");
  const [chatFirstMessage, setChatFirstMessage] = useState("");
  const [chatConversationId, setChatConversationId] = useState("");
  const [chatToken, setChatToken] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const [showChatTools, setShowChatTools] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);


  async function lookupChatBusiness(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChatBusy(true); setChatError("");
    try {
      const { data, error: requestError } = await db.functions.invoke("business-chat", {
        body: { action: "lookup", phone_number: chatPhone.trim() }
      });
      if (requestError) {
        let detail: any = null; try { detail = await requestError.context?.json?.(); } catch {}
        throw new Error(detail?.error || requestError.message || "Could not find this business.");
      }
      if (data?.error) throw new Error(String(data.error));
      setChatBusiness(data.business as ChatBusiness);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Could not find this business.");
      setChatBusiness(null);
    } finally { setChatBusy(false); }
  }

  async function startAccountChat(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatBusiness) return;
    setChatBusy(true); setChatError("");
    try {
      const { data, error: requestError } = await db.functions.invoke("business-chat", {
        body: { action: "start", phone_number: chatPhone.trim(), customer_name: chatName.trim(), message: chatFirstMessage.trim() }
      });
      if (requestError) {
        let detail: any = null; try { detail = await requestError.context?.json?.(); } catch {}
        throw new Error(detail?.error || requestError.message || "Could not start the chat.");
      }
      if (data?.error) throw new Error(String(data.error));
      setChatConversationId(String(data.conversation_id));
      setChatToken(String(data.access_token));
      setChatMessages((data.messages ?? []) as ChatMessage[]);
      setChatFirstMessage("");
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Could not start the chat.");
    } finally { setChatBusy(false); }
  }

  async function uploadChatFile(file: File) {
    if (!chatConversationId || !chatToken) return;
    if (file.size > 8 * 1024 * 1024) { setChatError("Files must be smaller than 8 MB."); return; }
    const allowed = ["image/jpeg","image/png","image/webp","application/pdf","audio/webm","audio/mp4","audio/mpeg","audio/wav","audio/ogg"];
    if (!allowed.includes(file.type.split(";")[0])) { setChatError("Please choose a JPG, PNG, WebP, PDF or audio file."); return; }
    setChatBusy(true); setChatError("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      const { data, error: requestError } = await db.functions.invoke("business-chat", {
        body: { action: "attachment", conversation_id: chatConversationId, access_token: chatToken, file_name: file.name, content_type: file.type.split(";")[0], file_base64: btoa(binary) }
      });
      if (requestError) { let detail: any = null; try { detail = await requestError.context?.json?.(); } catch {} throw new Error(detail?.error || requestError.message || "Attachment could not be sent."); }
      if (data?.error) throw new Error(String(data.error));
      if (data?.message) setChatMessages(current => [...current, data.message as ChatMessage]);
      await refreshAccountChat();
    } catch (err) { setChatError(err instanceof Error ? err.message : "Attachment could not be sent."); }
    finally { setChatBusy(false); }
  }

  async function startVoiceRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setChatError("Voice recording is not supported in this browser."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus","audio/mp4","audio/webm"].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      voiceChunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) voiceChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(voiceChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        stream.getTracks().forEach(track => track.stop());
        if (blob.size) void uploadChatFile(new File([blob], "voice-message." + (blob.type.includes("mp4") ? "m4a" : "webm"), { type: blob.type }));
      };
      recorderRef.current = recorder; recorder.start(); setRecordingVoice(true); setChatError("");
    } catch { setChatError("Allow microphone access to record a voice message."); }
  }
  function stopVoiceRecording() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    recorderRef.current = null; setRecordingVoice(false);
  }

  async function refreshAccountChat() {
    if (!chatConversationId || !chatToken) return;
    const { data, error: requestError } = await db.functions.invoke("business-chat", {
      body: { action: "messages", conversation_id: chatConversationId, access_token: chatToken }
    });
    if (!requestError && !data?.error) setChatMessages((data?.messages ?? []) as ChatMessage[]);
  }

  async function sendAccountChatMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatConversationId || !chatToken || !chatFirstMessage.trim()) return;
    setChatBusy(true); setChatError("");
    try {
      const { data, error: requestError } = await db.functions.invoke("business-chat", {
        body: { action: "reply", conversation_id: chatConversationId, access_token: chatToken, message: chatFirstMessage.trim() }
      });
      if (requestError) {
        let detail: any = null; try { detail = await requestError.context?.json?.(); } catch {}
        throw new Error(detail?.error || requestError.message || "Message could not be sent.");
      }
      if (data?.error) throw new Error(String(data.error));
      setChatFirstMessage("");
      await refreshAccountChat();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Message could not be sent.");
    } finally { setChatBusy(false); }
  }

  useEffect(() => {
    if (!chatConversationId || !chatToken) return;
    let alive = true;
    const refresh = async () => {
      const { data, error: requestError } = await db.functions.invoke("business-chat", {
        body: { action: "messages", conversation_id: chatConversationId, access_token: chatToken }
      });
      if (alive && !requestError && !data?.error) setChatMessages((data?.messages ?? []) as ChatMessage[]);
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 4000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [db, chatConversationId, chatToken]);

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = term.trim();
    if (query.length < 2) {
      setError("Enter at least 2 letters of the shop name.");
      return;
    }
    setBusy(true);
    setError("");
    setSelected(null);
    setSearched(true);
    try {
      const { data, error: requestError } = await db.rpc("search_customer_shops", { search_term: query });
      if (requestError) throw requestError;
      setShops((data ?? []) as Shop[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Shop search is temporarily unavailable.");
      setShops([]);
    } finally {
      setBusy(false);
    }
  }

  async function openShop(shop: Shop) {
    setBusy(true);
    setError("");
    try {
      const { data, error: requestError } = await db.rpc("get_customer_shop", { business_id_input: shop.business_id });
      if (requestError) throw requestError;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error("This shop is not available right now.");
      const detail = row as ShopDetail;
      setSelected({ ...detail, products: Array.isArray(detail.products) ? detail.products : [] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open this shop.");
    } finally {
      setBusy(false);
    }
  }

  const cartProducts = selected?.products.filter(product => (cart[product.id] || 0) > 0) ?? [];
  const cartTotal = cartProducts.reduce((sum, product) => sum + Number(product.price) * (cart[product.id] || 0), 0);
  const changeQuantity = (productId: string, delta: number) => setCart(current => {
    const product = selected?.products.find(item => item.id === productId);
    const maximum = product?.track_inventory ? Math.max(0, Math.min(99, Number(product.stock_quantity || 0))) : 99;
    const next = Math.max(0, Math.min(maximum, (current[productId] || 0) + delta));
    const updated = { ...current };
    if (next === 0) delete updated[productId]; else updated[productId] = next;
    return updated;
  });
  async function placeOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !cartProducts.length) return;
    const { data: authData, error: authError } = await db.auth.getUser();
    if (authError || !authData.user) { setError("Please sign in to place an order. After checkout, track it under Menu → My Orders."); return; }
    setOrderBusy(true); setOrderMessage(""); setError("");
    try {
      const { data, error: orderError } = await db.functions.invoke("customer-shop-order", {
        body: { business_id: selected.business_id, customer_name: customer.name.trim(), customer_phone: customer.phone.trim(), delivery_address: customer.address.trim(), customer_note: customer.note.trim(), items: cartProducts.map(product => ({ product_id: product.id, quantity: cart[product.id] })) }
      });
      if (orderError) {
        let detail: any = null; try { detail = await orderError.context?.json?.(); } catch {}
        throw new Error(detail?.error || orderError.message || "Order could not be submitted.");
      }
      setOrderMessage("Order placed successfully! Order reference: " + String(data?.order_id || "") + ". Track its status under Menu → My Orders.");
      setCart({}); setCheckout(false); setCustomer({ name: "", phone: "", address: "", note: "" });
    } catch (err) { setError(err instanceof Error ? err.message : "Order could not be submitted."); }
    finally { setOrderBusy(false); }
  }

  const close = () => {
    setOpen(false);
    setSelected(null);
    setError("");
  };
  const money = (value: number | string, currency: string) =>
    new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(value)) + " " + currency;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-label="Open customer shop browser"
        title="Browse shops"
        style={{ position: "fixed", right: 20, bottom: 92, zIndex: 1200, border: 0, borderRadius: 999, padding: "13px 17px", background: "#1457e8", color: "white", fontWeight: 700, boxShadow: "0 8px 28px rgba(20,87,232,.28)", cursor: "pointer" }}
      >
        🛍️ Browse shops
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Customer shop browser" style={{ position: "fixed", inset: 0, zIndex: 1300, background: "rgba(10,18,40,.42)", display: "flex", justifyContent: "flex-end", alignItems: "flex-end", padding: 14 }}>
          <section style={{ width: "min(440px, 100%)", maxHeight: "min(82vh, 760px)", overflow: "auto", background: "#fff", color: "#101828", borderRadius: 20, boxShadow: "0 18px 60px rgba(0,0,0,.24)", padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14 }}>
              <div><small style={{ color: "#526079", fontWeight: 700, letterSpacing: ".06em" }}>CUSTOMER BROWSER</small><h2 style={{ margin: "4px 0 0", fontSize: 22 }}>{chatMode ? (chatBusiness?.name || "Chat by phone number") : selected ? selected.business_name : "Find a shop"}</h2></div>
              <button type="button" onClick={close} aria-label="Close shop browser" style={{ border: "1px solid #dbe2ef", background: "#f8fafc", borderRadius: 10, padding: "8px 12px", cursor: "pointer" }}>✕</button>
            </div>
            <div style={{display:"flex",gap:8,marginBottom:14}}>
              <button type="button" onClick={()=>{setChatMode(false);setChatError("");}} style={{flex:1,border:chatMode?"1px solid #dbe2ef":"1px solid #1457e8",borderRadius:10,padding:10,background:chatMode?"#fff":"#eaf1ff",color:"#1457e8",fontWeight:700}}>🛍️ Browse shops</button>
              <button type="button" onClick={()=>{setChatMode(true);setChatError("");}} style={{flex:1,border:chatMode?"1px solid #1457e8":"1px solid #dbe2ef",borderRadius:10,padding:10,background:chatMode?"#eaf1ff":"#fff",color:"#1457e8",fontWeight:700}}>💬 Chat by phone</button>
            </div>
            {chatMode ? (
              <section>
                {!chatBusiness ? (
                  <>
                    <p style={{color:"#526079",marginTop:0}}>Enter the phone number registered with SEN AI to find the business and open a private chat.</p>
                    <form onSubmit={lookupChatBusiness} style={{display:"grid",gap:10}}>
                      <input value={chatPhone} onChange={e=>setChatPhone(e.target.value)} placeholder="+221 77 123 4567" aria-label="Registered phone number" type="tel" autoComplete="tel" inputMode="tel" required style={{border:"1px solid #cfd8e6",borderRadius:11,padding:"13px",fontSize:18}}/>
                      <button type="submit" disabled={chatBusy||chatPhone.trim().replace(/[\s().-]/g,"").length<8} style={{border:0,borderRadius:11,background:"#1457e8",color:"#fff",padding:12,fontWeight:700}}>{chatBusy?"Checking…":"Find business"}</button>
                    </form>
                  </>
                ) : !chatConversationId ? (
                  <>
                    <button type="button" onClick={()=>setChatBusiness(null)} style={{border:0,background:"transparent",color:"#1457e8",padding:"4px 0 12px"}}>← Change phone number</button>
                    <div style={{display:"flex",alignItems:"center",gap:12,padding:12,border:"1px solid #e5eaf2",borderRadius:13,marginBottom:14}}>
                      {chatBusiness.profile_image_url?<img src={chatBusiness.profile_image_url} alt="" style={{width:48,height:48,borderRadius:12,objectFit:"cover"}}/>:<span style={{width:48,height:48,borderRadius:12,background:"#eef4ff",display:"grid",placeItems:"center",fontSize:22}}>🏪</span>}
                      <div><b>{chatBusiness.name}</b><small style={{display:"block",color:"#667085"}}>Business account</small></div>
                    </div>
                    <form onSubmit={startAccountChat} style={{display:"grid",gap:10}}>
                      <input value={chatName} onChange={e=>setChatName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={100} minLength={2} required style={{border:"1px solid #cfd8e6",borderRadius:10,padding:12}}/>
                      <textarea value={chatFirstMessage} onChange={e=>setChatFirstMessage(e.target.value)} placeholder="Write your first message…" aria-label="First message" maxLength={4000} required rows={4} style={{border:"1px solid #cfd8e6",borderRadius:10,padding:12,resize:"vertical"}}/>
                      <button type="submit" disabled={chatBusy||!chatName.trim()||!chatFirstMessage.trim()} style={{border:0,borderRadius:11,background:"#1457e8",color:"#fff",padding:12,fontWeight:700}}>{chatBusy?"Starting chat…":"Start chat"}</button>
                    </form>
                  </>
                ) : (
                  <>
                    <div style={{display:"flex",alignItems:"center",gap:10,paddingBottom:12,borderBottom:"1px solid #e5eaf2"}}>
                      {chatBusiness.profile_image_url?<img src={chatBusiness.profile_image_url} alt="" style={{width:42,height:42,borderRadius:"50%",objectFit:"cover"}}/>:<span style={{width:42,height:42,borderRadius:"50%",background:"#eef4ff",display:"grid",placeItems:"center"}}>🏪</span>}
                      <div><b>{chatBusiness.name}</b><small style={{display:"block",color:"#16803c"}}>Private chat</small></div>
                    </div>
                    <div style={{height:300,overflowY:"auto",padding:12,margin:"12px 0",borderRadius:12,background:"#efeae2",display:"flex",flexDirection:"column",gap:8}}>
                      {chatMessages.map(item=><div key={item.id} style={{alignSelf:item.sender==="customer"?"flex-end":"flex-start",maxWidth:"88%",padding:"9px 12px",borderRadius:item.sender==="customer"?"13px 13px 4px 13px":"13px 13px 13px 4px",background:item.sender==="customer"?"#d9fdd3":"#fff",color:"#172033",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.content}{(item.attachments||[]).map((attachment,index)=>attachment.signedUrl?<div key={index} style={{marginTop:6}}>{attachment.content_type.startsWith("image/")?<a href={attachment.signedUrl} target="_blank" rel="noreferrer"><img src={attachment.signedUrl} alt={attachment.name} style={{maxWidth:"100%",maxHeight:220,borderRadius:9}}/></a>:attachment.content_type.startsWith("audio/")?<audio controls src={attachment.signedUrl} style={{maxWidth:"100%"}}/>:<a href={attachment.signedUrl} target="_blank" rel="noreferrer">📎 {attachment.name}</a>}</div>:null)}<small style={{display:"block",opacity:.55,fontSize:10,marginTop:5}}>{new Date(item.created_at).toLocaleString()}</small></div>)}
                    </div>
                    <div style={{position:"relative",display:"flex",alignItems:"center",gap:7,padding:"7px 9px",border:"1px solid #dbe2ef",borderRadius:28,background:"#fff"}}>
                      <button type="button" onClick={()=>setShowChatTools(value=>!value)} aria-label="Add attachment" style={{border:0,background:"transparent",fontSize:28,color:"#172033",padding:"4px 7px"}}>＋</button>
                      <textarea value={chatFirstMessage} onChange={e=>setChatFirstMessage(e.target.value)} placeholder="Message" aria-label="Chat message" maxLength={4000} rows={1} style={{flex:1,minWidth:0,border:0,outline:"none",padding:"10px 2px",resize:"none",fontSize:16}}/>
                      <button type="button" onClick={()=>setShowEmojiPicker(value=>!value)} aria-label="Choose emoji" style={{border:0,background:"transparent",fontSize:23,padding:5}}>☺</button>
                      <button type="button" onClick={()=>cameraInputRef.current?.click()} aria-label="Take or choose photo" style={{border:0,background:"transparent",fontSize:23,padding:5}}>📷</button>
                      {chatFirstMessage.trim()?<button type="button" onClick={e=>{const form=e.currentTarget.parentElement?.nextElementSibling as HTMLFormElement|null;form?.requestSubmit();}} disabled={chatBusy} style={{border:0,borderRadius:22,background:"#1457e8",color:"#fff",padding:"10px 14px",fontWeight:700}}>Send</button>:<button type="button" onClick={()=>recordingVoice?stopVoiceRecording():void startVoiceRecording()} aria-label={recordingVoice?"Stop and send voice message":"Record voice message"} style={{border:0,borderRadius:50,background:recordingVoice?"#b42318":"#111827",color:"#fff",width:44,height:44,fontSize:21}}>{recordingVoice?"■":"🎙"}</button>}
                    </div>
                    <form onSubmit={sendAccountChatMessage} style={{display:"none"}}/>
                    <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{display:"none"}} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadChatFile(file);e.currentTarget.value="";}}/>
                    <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadChatFile(file);e.currentTarget.value="";}}/>
                    {showChatTools&&<div style={{display:"flex",gap:12,flexWrap:"wrap",padding:"10px 4px"}}><button type="button" onClick={()=>fileInputRef.current?.click()} style={{border:0,background:"transparent",color:"#1457e8"}}>📎 Document / photo</button><button type="button" onClick={()=>cameraInputRef.current?.click()} style={{border:0,background:"transparent",color:"#1457e8"}}>📷 Camera</button></div>}
                    {showEmojiPicker&&<div style={{display:"flex",gap:8,flexWrap:"wrap",padding:8}}>{["😀","😂","🥰","😍","👍","🙏","❤️","🎉","🔥","😢","👏","😊"].map(emoji=><button key={emoji} type="button" onClick={()=>{setChatFirstMessage(value=>value+emoji);setShowEmojiPicker(false);}} style={{border:0,background:"#f1f5f9",borderRadius:8,padding:7,fontSize:20}}>{emoji}</button>)}</div>}
                    {recordingVoice&&<small style={{color:"#b42318",display:"block",padding:"4px 8px"}}>Recording… tap stop to send.</small>}
                  </>
                )}
                {chatError && <p role="alert" style={{color:"#b42318",fontSize:13}}>{chatError}</p>}
              </section>
            ) : selected ? (
              <>
                <button type="button" onClick={() => setSelected(null)} style={{ border: 0, background: "transparent", color: "#1457e8", padding: "4px 0 12px", cursor: "pointer" }}>← Back to search</button>
                {selected.profile_image_url && <img src={selected.profile_image_url} alt={selected.business_name} style={{ width: "100%", height: 150, objectFit: "cover", borderRadius: 14, marginBottom: 12 }} />}
                <p style={{ color: "#526079" }}>{selected.store_description || selected.business_type}{selected.city ? " · " + selected.city : ""}{selected.country ? " · " + selected.country : ""}</p>
                <CustomerLoyaltyCard businessId={selected.business_id}/>
                {selected.address && <p style={{ margin: "6px 0", fontSize: 14 }}>📍 {selected.address}</p>}
                {selected.phone && <p style={{ margin: "6px 0", fontSize: 14 }}>☎ {selected.phone}</p>}
                {selected.map_latitude !== null && selected.map_longitude !== null && <section style={{display:"grid",gap:8,marginTop:14,padding:10,border:"1px solid #e5eaf2",borderRadius:14}}>
                  <h3 style={{margin:"2px 0"}}>📍 Find this shop</h3>
                  <ShopLocationMap latitude={selected.map_latitude} longitude={selected.map_longitude} height={220}/>
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${selected.map_latitude},${selected.map_longitude}`} target="_blank" rel="noopener noreferrer" style={{display:"block",textAlign:"center",padding:11,borderRadius:10,background:"#1457e8",color:"#fff",fontWeight:700,textDecoration:"none"}}>Get directions</a>
                </section>}

                <h3 style={{ margin: "18px 0 10px" }}>Products</h3>
                {orderMessage && <p role="status" style={{ padding: 12, borderRadius: 12, background: "#ecfdf3", color: "#027a48" }}>{orderMessage}</p>}
                {error && <p role="alert" style={{ color: "#b42318", fontSize: 13 }}>{error}</p>}
                {selected.products.length === 0 ? <p style={{ color: "#667085" }}>This shop has not added available products yet.</p> : <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 }}>
                  {selected.products.map(product => <ProductTile key={product.id} product={product} currency={selected.currency_code} quantity={cart[product.id] || 0} onChangeQuantity={delta => changeQuantity(product.id, delta)} />)}
                </div>}
                {cartProducts.length > 0 && <section style={{ marginTop: 16, padding: 14, border: "1px solid #dbe2ef", borderRadius: 14 }}>
                  <h3 style={{ margin: "0 0 8px" }}>🛒 Your cart ({cartProducts.reduce((n, p) => n + (cart[p.id] || 0), 0)})</h3>
                  {cartProducts.map(product => <p key={product.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, margin: "6px 0" }}><span>{product.name} × {cart[product.id]}</span><b>{money(Number(product.price) * cart[product.id], product.currency_code || selected.currency_code)}</b></p>)}
                  <p style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #e5eaf2", paddingTop: 10 }}><b>Total</b><strong>{money(cartTotal, selected.currency_code)}</strong></p>
                  {!checkout ? <button type="button" onClick={() => setCheckout(true)} style={{ width: "100%", border: 0, borderRadius: 11, background: "#1457e8", color: "white", padding: 12, fontWeight: 700 }}>Place order</button> : <form onSubmit={placeOrder} style={{ display: "grid", gap: 9 }}>
                    <input required maxLength={100} value={customer.name} onChange={e => setCustomer({ ...customer, name: e.target.value })} placeholder="Your full name" aria-label="Your full name" style={{ border: "1px solid #cfd8e6", borderRadius: 10, padding: 11 }} />
                    <input required maxLength={30} value={customer.phone} onChange={e => setCustomer({ ...customer, phone: e.target.value })} placeholder="Phone number" aria-label="Phone number" style={{ border: "1px solid #cfd8e6", borderRadius: 10, padding: 11 }} />
                    <input maxLength={300} value={customer.address} onChange={e => setCustomer({ ...customer, address: e.target.value })} placeholder="Delivery address (optional)" aria-label="Delivery address" style={{ border: "1px solid #cfd8e6", borderRadius: 10, padding: 11 }} />
                    <textarea maxLength={500} value={customer.note} onChange={e => setCustomer({ ...customer, note: e.target.value })} placeholder="Order note (optional)" aria-label="Order note" style={{ border: "1px solid #cfd8e6", borderRadius: 10, padding: 11 }} />
                    <button disabled={orderBusy} type="submit" style={{ border: 0, borderRadius: 11, background: "#1457e8", color: "white", padding: 12, fontWeight: 700 }}>{orderBusy ? "Submitting…" : "Confirm order"}</button>
                    <button type="button" onClick={() => setCheckout(false)} style={{ border: "1px solid #dbe2ef", borderRadius: 11, background: "#fff", padding: 10 }}>Back to cart</button>
                  </form>}
                </section>}
              </>
            ) : (
              <>
                <p style={{ color: "#526079", marginTop: 0 }}>Search by the exact shop name. Shops appear only when you look for them.</p>
                <form onSubmit={search} style={{ display: "flex", gap: 8 }}>
                  <input value={term} onChange={event => setTerm(event.target.value)} placeholder="Enter shop name…" aria-label="Shop name" style={{ flex: 1, minWidth: 0, border: "1px solid #cfd8e6", borderRadius: 11, padding: "12px 13px", fontSize: 15 }} />
                  <button type="submit" disabled={busy} style={{ border: 0, borderRadius: 11, background: "#1457e8", color: "white", padding: "0 15px", fontWeight: 700 }}>{busy ? "…" : "Search"}</button>
                </form>
                {error && <p role="alert" style={{ color: "#b42318", fontSize: 13 }}>{error}</p>}
                {searched && !busy && !error && shops.length === 0 && <p style={{ color: "#667085", padding: 12, background: "#f8fafc", borderRadius: 12 }}>No matching shop with available products was found. Check the shop name and try again.</p>}
                <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
                  {shops.map(shop => <button key={shop.business_id} type="button" onClick={() => void openShop(shop)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", border: "1px solid #e5eaf2", borderRadius: 12, background: "#fff", padding: 10, cursor: "pointer" }}>
                    {shop.profile_image_url ? <img src={shop.profile_image_url} alt="" style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover" }} /> : <span style={{ width: 48, height: 48, display: "grid", placeItems: "center", borderRadius: 10, background: "#eef4ff", fontSize: 22 }}>🏪</span>}
                    <span style={{ flex: 1 }}><b style={{ display: "block" }}>{shop.business_name}</b><small style={{ color: "#667085" }}>{shop.business_type}{shop.city ? " · " + shop.city : ""}</small></span><span style={{ color: "#1457e8" }}>›</span>
                  </button>)}
                </div>
              </>
            )}
            {busy && selected && <p style={{ color: "#667085" }}>Loading shop…</p>}
          </section>
        </div>
      )}
    </>
  );
}
