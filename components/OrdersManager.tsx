"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Order = { id:string; customer_name:string; customer_phone:string; customer_email:string|null; delivery_address:string|null; customer_note:string|null; status:string; total_amount:number|string; currency_code:string; source:string; created_at:string };
type Item = { order_id:string; product_name:string; unit_price:number|string; quantity:number; line_total:number|string; image_url:string|null };

export default function OrdersManager({businessId}:{businessId:string}) {
  const db=createClient();
  const [orders,setOrders]=useState<Order[]>([]);
  const [items,setItems]=useState<Item[]>([]);
  const [busy,setBusy]=useState<string|null>(null);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    setError("");
    const {data,error}=await db.from("business_orders").select("id,customer_name,customer_phone,customer_email,delivery_address,customer_note,status,total_amount,currency_code,source,created_at").eq("business_id",businessId).order("created_at",{ascending:false});
    if(error){setError(error.message);return;}
    const rows=(data||[]) as Order[]; setOrders(rows);
    if(rows.length){const {data:lines,error:lineError}=await db.from("business_order_items").select("order_id,product_name,unit_price,quantity,line_total,image_url").in("order_id",rows.map(o=>o.id)); if(lineError){setError(lineError.message);return;} setItems((lines||[]) as Item[]);} else setItems([]);
  },[db,businessId]);
  useEffect(()=>{void load();},[load]);
  async function approve(order:Order){
    setBusy(order.id);setNotice("");setError("");
    const {error}=await db.from("business_orders").update({status:"confirmed",updated_at:new Date().toISOString()}).eq("id",order.id).eq("business_id",businessId).eq("status","pending");
    if(error)setError(error.message);else {setNotice("Order approved and marked confirmed.");await load();}
    setBusy(null);
  }
  return <section style={{display:"grid",gap:14}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap"}}><p>Orders from Browse shops appear here as Pending. Review the details and approve each order.</p><button type="button" onClick={()=>void load()}>Refresh orders</button></div>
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
    </article>)}
  </section>;
}
