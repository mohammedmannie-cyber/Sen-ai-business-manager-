"use client";
import { useCallback,useEffect,useRef,useState } from "react";
import { createClient } from "@/lib/supabase/client";
import ShopLocationMap from "@/components/ShopLocationMap";
type Order={id:string;customer_name:string;status:string;total_amount:number|string;currency_code:string;created_at:string;delivery_address:string|null;customer_note:string|null};
type Item={order_id:string;product_name:string;quantity:number;line_total:number|string;image_url:string|null};
type DeliveryLocation={order_id:string;latitude:number;longitude:number;updated_at:string;sharing:boolean};
const steps=["pending","confirmed","preparing","ready","completed"];
export default function CustomerOrders(){
 const db=createClient();
 const [orders,setOrders]=useState<Order[]>([]);
 const [items,setItems]=useState<Item[]>([]);
 const [locations,setLocations]=useState<Record<string,DeliveryLocation>>({});
 const orderIdsRef=useRef<string[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const loadLocations=useCallback(async(orderIds:string[])=>{
  if(!orderIds.length){setLocations({});return;}
  const {data,error}=await db.from("order_delivery_locations").select("order_id,latitude,longitude,updated_at,sharing").in("order_id",orderIds).eq("sharing",true);
  if(error){setError(error.message);return;}
  const next:Record<string,DeliveryLocation>={};
  for(const row of (data||[]) as DeliveryLocation[])next[row.order_id]=row;
  setLocations(next);
 },[db]);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const {data,error}=await db.from("business_orders").select("id,customer_name,status,total_amount,currency_code,created_at,delivery_address,customer_note").order("created_at",{ascending:false});
  if(error){setError(error.message);setLoading(false);return;}
  const rows=(data||[]) as Order[];orderIdsRef.current=rows.map(o=>o.id);setOrders(rows);
  if(rows.length){
   const {data:lines,error:lineError}=await db.from("business_order_items").select("order_id,product_name,quantity,line_total,image_url").in("order_id",rows.map(o=>o.id));
   if(lineError)setError(lineError.message);
   setItems((lines||[]) as Item[]);
   await loadLocations(rows.map(o=>o.id));
  }else{setItems([]);setLocations({});}
  setLoading(false);
 },[db,loadLocations]);
 useEffect(()=>{
  let alive=true;let channel:any;
  void db.auth.getUser().then(({data})=>{
   if(data.user&&alive){
    channel=db.channel("customer-delivery-location-"+data.user.id)
     .on("postgres_changes",{event:"*",schema:"public",table:"order_delivery_locations",filter:"customer_user_id=eq."+data.user.id},()=>{
      if(alive)void loadLocations(orderIdsRef.current);
     }).subscribe();
   }
  });
  void load();
  const orderTimer=setInterval(()=>{if(alive)void load();},15000);
  const locationTimer=setInterval(()=>{if(alive)void loadLocations(orderIdsRef.current);},10000);
  return()=>{alive=false;clearInterval(orderTimer);clearInterval(locationTimer);if(channel)void db.removeChannel(channel);};
 },[load,loadLocations,db]);
 return <section style={{display:"grid",gap:14}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap"}}><p>Track your shop orders and see the delivery location when the shop shares it.</p><button type="button" onClick={()=>void load()}>Refresh</button></div>
  {loading&&<p>Loading your orders…</p>}{error&&<p role="alert" style={{color:"#b91c1c"}}>{error}</p>}
  {!loading&&!error&&!orders.length&&<p>You have not placed any shop orders with this account yet.</p>}
  {orders.map(o=>{
   const location=locations[o.id];
   const isStale=location?Date.now()-new Date(location.updated_at).getTime()>45000:false;
   return <article key={o.id} style={{border:"1px solid #dbe2f0",borderRadius:14,padding:14,display:"grid",gap:10}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><strong>Order #{o.id.slice(0,8)}</strong><strong style={{textTransform:"capitalize",color:o.status==="pending"?"#b45309":"#166534"}}>{o.status}</strong></div>
    <div style={{display:"flex",gap:5,flexWrap:"wrap",fontSize:12}}>{steps.map((s,i)=><span key={s} style={{padding:"5px 7px",borderRadius:8,background:steps.indexOf(o.status)>=i?"#dbeafe":"#f1f5f9",color:steps.indexOf(o.status)>=i?"#1d4ed8":"#64748b",textTransform:"capitalize"}}>{s}</span>)}</div>
    {items.filter(i=>i.order_id===o.id).map((it,i)=><div key={i} style={{display:"flex",gap:9,alignItems:"center"}}>{it.image_url&&<img src={it.image_url} alt={it.product_name} style={{width:48,height:48,objectFit:"cover",borderRadius:8}}/>}<span>{it.product_name} × {it.quantity} — {Number(it.line_total).toLocaleString()} {o.currency_code}</span></div>)}
    <strong>Total: {Number(o.total_amount).toLocaleString()} {o.currency_code}</strong>
    {o.delivery_address&&<small>Delivery address: {o.delivery_address}</small>}{o.customer_note&&<small>Note: {o.customer_note}</small>}
    <small>Placed {new Date(o.created_at).toLocaleString()}</small>
    {location?<div style={{display:"grid",gap:7}}>
      <strong style={{color:isStale?"#a16207":"#166534"}}>{isStale?"Last known delivery location":"Live delivery location"}</strong>
      <ShopLocationMap latitude={location.latitude} longitude={location.longitude} height={220}/>
      <small>{isStale?"Location has not updated recently.": "The shop is sharing its location with you."} Last update: {new Date(location.updated_at).toLocaleTimeString()}</small>
    </div>:["confirmed","preparing","ready"].includes(o.status)?<small>Live location will appear here when the shop starts sharing during delivery.</small>:null}
   </article>;
  })}
 </section>;
}
