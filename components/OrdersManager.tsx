"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Order = { id:string; owner_id:string; customer_user_id:string|null; customer_name:string; customer_phone:string; customer_email:string|null; delivery_address:string|null; customer_note:string|null; status:string; total_amount:number|string; currency_code:string; source:string; created_at:string };
type Item = { order_id:string; product_name:string; unit_price:number|string; quantity:number; line_total:number|string; image_url:string|null };

export default function OrdersManager({businessId}:{businessId:string}) {
  const db=createClient();
  const [orders,setOrders]=useState<Order[]>([]);
  const [items,setItems]=useState<Item[]>([]);
  const [busy,setBusy]=useState<string|null>(null);
  const [trackingId,setTrackingId]=useState<string|null>(null);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const watchRef=useRef<number|null>(null);
  const lastSentRef=useRef(0);
  const load=useCallback(async()=>{
    setError("");
    const {data,error}=await db.from("business_orders").select("id,owner_id,customer_user_id,customer_name,customer_phone,customer_email,delivery_address,customer_note,status,total_amount,currency_code,source,created_at").eq("business_id",businessId).order("created_at",{ascending:false});
    if(error){setError(error.message);return;}
    const rows=(data||[]) as Order[]; setOrders(rows);
    if(rows.length){const {data:lines,error:lineError}=await db.from("business_order_items").select("order_id,product_name,unit_price,quantity,line_total,image_url").in("order_id",rows.map(o=>o.id)); if(lineError){setError(lineError.message);return;} setItems((lines||[]) as Item[]);} else setItems([]);
  },[db,businessId]);
  useEffect(()=>{void load();return()=>{if(watchRef.current!==null)navigator.geolocation?.clearWatch(watchRef.current);};},[load]);
  async function approve(order:Order){
    setBusy(order.id);setNotice("");setError("");
    const {error}=await db.from("business_orders").update({status:"confirmed",updated_at:new Date().toISOString()}).eq("id",order.id).eq("business_id",businessId).eq("status","pending");
    if(error)setError(error.message);else {setNotice("Order approved and marked confirmed.");await load();}
    setBusy(null);
  }
  async function advanceOrder(order:Order,nextStatus:"preparing"|"ready"|"completed"){
    setBusy(order.id);setNotice("");setError("");
    const {data,error}=await db.from("business_orders").update({status:nextStatus,updated_at:new Date().toISOString()}).eq("id",order.id).eq("business_id",businessId).eq("status",order.status).select("id").maybeSingle();
    if(error){setError(error.message);setBusy(null);return;}
    if(!data){setError("This order changed elsewhere. Refresh the order list and try again.");setBusy(null);await load();return;}
    if(nextStatus==="completed"){
      if(trackingId===order.id)stopBrowserWatch();
      const {error:locationError}=await db.from("order_delivery_locations").update({sharing:false,updated_at:new Date().toISOString()}).eq("order_id",order.id).eq("business_id",businessId);
      setNotice(locationError?"Order completed and loyalty points processed. Please check delivery tracking sharing separately.":"Delivery confirmed. Order completed and eligible loyalty points have been awarded.");
    } else {
      setNotice(nextStatus==="preparing"?"Order status updated to Preparing.":"Order is Ready for delivery. Live driver tracking remains available.");
    }
    await load();setBusy(null);
  }
  async function publishLocation(order:Order,position:GeolocationPosition){
    const {error}=await db.from("order_delivery_locations").upsert({
      order_id:order.id,business_id:businessId,owner_id:order.owner_id,
      customer_user_id:order.customer_user_id,latitude:position.coords.latitude,
      longitude:position.coords.longitude,sharing:true,updated_at:new Date().toISOString()
    },{onConflict:"order_id"});
    if(error)throw error;
  }
  function stopBrowserWatch(){
    if(watchRef.current!==null){navigator.geolocation.clearWatch(watchRef.current);watchRef.current=null;}
    setTrackingId(null);
  }
  function locationErrorMessage(error:unknown){
    if(typeof window!=="undefined"&&!window.isSecureContext)return "Location sharing requires a secure HTTPS page. Open the app using its https:// address.";
    const geo=error as GeolocationPositionError;
    if(typeof geo?.code==="number"){
      if(geo.code===1)return "Location permission was denied. On iPhone, open Settings → Privacy & Security → Location Services, allow Chrome while using the app and turn on Precise Location. Then open the site settings in Chrome and set Location to Allow. Reload and try again.";
      if(geo.code===2)return "Your device could not determine its location. Turn on Location Services and GPS, move somewhere with a clearer signal, then try again.";
      if(geo.code===3)return "Getting your GPS location took too long. Turn on Location Services, keep this page open, and try again.";
    }
    if(error instanceof Error)return error.message;
    return "The browser could not access your location. Check that Location Services and this website's location permission are enabled.";
  }
  async function startTracking(order:Order){
    if(!navigator.geolocation){setError("Location sharing is not supported by this browser.");return;}
    if(!order.customer_user_id){setError("Live tracking is available when the customer places the order while signed in.");return;}
    if(!["confirmed","preparing","ready"].includes(order.status)){setError("Approve the order first. You can share delivery location while it is confirmed, preparing or ready.");return;}
    setBusy(order.id);setError("");setNotice("");
    try{
      const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:5000}));
      await publishLocation(order,position);
      stopBrowserWatch();
      lastSentRef.current=Date.now();
      watchRef.current=navigator.geolocation.watchPosition(async next=>{
        if(Date.now()-lastSentRef.current<7000)return;
        lastSentRef.current=Date.now();
        try{await publishLocation(order,next);}catch(e){setError(e instanceof Error?e.message:"Could not update delivery location.");stopBrowserWatch();}
      },geoError=>setError(geoError.message||"Location permission was interrupted."),{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
      setTrackingId(order.id);setNotice("Live delivery location is now being shared with this customer.");
    }catch(e){setError(locationErrorMessage(e));}
    setBusy(null);
  }
  async function stopTracking(order:Order){
    setBusy(order.id);setError("");setNotice("");
    stopBrowserWatch();
    const {error}=await db.from("order_delivery_locations").update({sharing:false,updated_at:new Date().toISOString()}).eq("order_id",order.id).eq("owner_id",order.owner_id);
    if(error)setError(error.message);else setNotice("Live location sharing stopped.");
    setBusy(null);
  }
  return <section style={{display:"grid",gap:14}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap"}}><p>Review and approve orders, prepare them, share live delivery location, then confirm delivery when the customer has received the order.</p><button type="button" onClick={()=>void load()}>Refresh orders</button></div>
    {error&&<p role="alert" style={{color:"#b91c1c"}}>{error}</p>}{notice&&<p role="status">{notice}</p>}
    {!orders.length&&!error&&<p>No orders yet. Customer orders will show here when submitted.</p>}
    {orders.map(order=><article key={order.id} style={{border:"1px solid #dbe2f0",borderRadius:14,padding:14,display:"grid",gap:10}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><strong>Order #{order.id.slice(0,8)}</strong><span style={{fontWeight:700,color:order.status==="pending"?"#b45309":"#166534",textTransform:"capitalize"}}>{order.status}</span></div>
      <div><strong>{order.customer_name}</strong> · {order.customer_phone}{order.customer_email?<> · {order.customer_email}</>:null}</div>
      {order.delivery_address&&<div>Delivery: {order.delivery_address}</div>}{order.customer_note&&<div>Note: {order.customer_note}</div>}
      <div style={{display:"grid",gap:8}}>{items.filter(i=>i.order_id===order.id).map((item,index)=><div key={order.id+"-"+index} style={{display:"flex",gap:10,alignItems:"center"}}>{item.image_url&&<img src={item.image_url} alt={item.product_name} style={{width:56,height:56,objectFit:"cover",borderRadius:8}}/>}<span>{item.product_name} × {item.quantity} — {Number(item.line_total).toLocaleString()} {order.currency_code}</span></div>)}</div>
      <strong>Total: {Number(order.total_amount).toLocaleString()} {order.currency_code}</strong>
      <small>{new Date(order.created_at).toLocaleString()} · Source: {order.source}</small>
      {order.status==="pending"&&<button type="button" disabled={busy===order.id} onClick={()=>void approve(order)}>{busy===order.id?"Approving…":"Approve order"}</button>}
      {order.status==="confirmed"&&<button type="button" disabled={busy===order.id} onClick={()=>void advanceOrder(order,"preparing")}>{busy===order.id?"Updating…":"Start preparing order"}</button>}
      {order.status==="preparing"&&<button type="button" disabled={busy===order.id} onClick={()=>void advanceOrder(order,"ready")}>{busy===order.id?"Updating…":"Mark ready for delivery"}</button>}
      {order.status==="ready"&&<button type="button" disabled={busy===order.id} onClick={()=>void advanceOrder(order,"completed")}>{busy===order.id?"Completing…":"Confirm delivery & complete order"}</button>}
      {["confirmed","preparing","ready"].includes(order.status)&&<div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
        {trackingId===order.id?<><span style={{fontSize:13,color:"#166534",fontWeight:700}}>Sharing live location</span><button type="button" disabled={busy===order.id} onClick={()=>void stopTracking(order)}>Stop sharing</button></>:<button type="button" disabled={busy===order.id} onClick={()=>void startTracking(order)}>{busy===order.id?"Starting…":"Start live delivery tracking"}</button>}
        {!order.customer_user_id&&<small>Customer must be signed in to view live tracking.</small>}
      </div>}
      {order.status==="completed"&&<small>Delivery completed. Eligible loyalty points are handled automatically.</small>}
    </article>)}
  </section>;
}
