"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Reward = { id:string; title:string; description:string|null; points_cost:number; active:boolean };
type Account = { id:string; customer_user_id:string; points_balance:number; lifetime_points:number };
export default function LoyaltyDashboard({businessId}:{businessId:string}) {
  const db=createClient();
  const [enabled,setEnabled]=useState(false);
  const [unit,setUnit]=useState("1000");
  const [rewards,setRewards]=useState<Reward[]>([]);
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [cost,setCost]=useState("100");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    const [settingsResult,rewardResult,accountResult]=await Promise.all([
      db.from("business_loyalty_settings").select("enabled,points_per_reward_unit").eq("business_id",businessId).maybeSingle(),
      db.from("business_loyalty_rewards").select("id,title,description,points_cost,active").eq("business_id",businessId).order("created_at",{ascending:false}),
      db.from("customer_loyalty_accounts").select("id,customer_user_id,points_balance,lifetime_points").eq("business_id",businessId).order("lifetime_points",{ascending:false}).limit(100)
    ]);
    const firstError=settingsResult.error||rewardResult.error||accountResult.error;
    if(firstError)setError(firstError.message);
    if(settingsResult.data){setEnabled(settingsResult.data.enabled);setUnit(String(settingsResult.data.points_per_reward_unit));}
    setRewards((rewardResult.data??[]) as Reward[]);
    setAccounts((accountResult.data??[]) as Account[]);
    setLoading(false);
  },[db,businessId]);
  useEffect(()=>{void load();},[load]);
  async function saveSettings(){
    const value=Number(unit);
    if(!Number.isInteger(value)||value<1){setError("Points conversion must be a whole number above zero.");return;}
    setBusy(true);setError("");setNotice("");
    const {error}=await db.from("business_loyalty_settings").upsert({business_id:businessId,enabled,points_per_reward_unit:value,updated_at:new Date().toISOString()},{onConflict:"business_id"});
    if(error)setError(error.message);else setNotice("Loyalty programme settings saved.");
    setBusy(false);
  }
  async function addReward(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();const points=Number(cost);
    if(!Number.isInteger(points)||points<1){setError("Reward points must be a whole number above zero.");return;}
    setBusy(true);setError("");setNotice("");
    const {error}=await db.from("business_loyalty_rewards").insert({business_id:businessId,title:title.trim(),description:description.trim()||null,points_cost:points,active:true});
    if(error)setError(error.message);else{setTitle("");setDescription("");setCost("100");setNotice("Reward added.");await load();}
    setBusy(false);
  }
  async function toggleReward(reward:Reward){
    setBusy(true);setError("");setNotice("");
    const {error}=await db.from("business_loyalty_rewards").update({active:!reward.active}).eq("id",reward.id).eq("business_id",businessId);
    if(error)setError(error.message);else{setNotice(reward.active?"Reward paused.":"Reward activated.");await load();}
    setBusy(false);
  }
  return <section style={{display:"grid",gap:16}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><h3 style={{margin:0}}>Customer Loyalty & Rewards</h3><p style={{margin:"4px 0",color:"#64748b"}}>Reward returning customers and build repeat business.</p></div><button type="button" onClick={()=>void load()} disabled={loading}>Refresh</button></div>
    {error&&<p role="alert" style={{color:"#b91c1c"}}>{error}</p>}{notice&&<p role="status" style={{color:"#166534"}}>{notice}</p>}
    <div className="sen-card" style={{margin:0,display:"grid",gap:12}}>
      <h3 style={{margin:0}}>Programme settings</h3>
      <label style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Enable loyalty programme for this business</label>
      <label style={{display:"grid",gap:5}}>Customer earns 1 point for every <input type="number" min="1" step="1" value={unit} onChange={e=>setUnit(e.target.value)} style={{maxWidth:180}}/> spent (in the shop currency)</label>
      <small style={{color:"#64748b"}}>Points are awarded automatically only after an order is marked Completed. Only signed-in customers can collect points. Cancelled and pending orders earn nothing.</small>
      <button type="button" className="sen-primary" onClick={()=>void saveSettings()} disabled={busy}>{busy?"Saving…":"Save loyalty settings"}</button>
    </div>
    <div className="sen-card" style={{margin:0,display:"grid",gap:12}}>
      <h3 style={{margin:0}}>Create a reward</h3>
      <form onSubmit={e=>void addReward(e)} style={{display:"grid",gap:9}}>
        <input required minLength={2} maxLength={100} placeholder="Reward name (e.g. 10% off next order)" value={title} onChange={e=>setTitle(e.target.value)}/>
        <textarea rows={2} placeholder="Description (optional)" value={description} onChange={e=>setDescription(e.target.value)}/>
        <label style={{display:"grid",gap:5}}>Points required<input type="number" min="1" step="1" required value={cost} onChange={e=>setCost(e.target.value)}/></label>
        <button className="sen-primary" type="submit" disabled={busy}>Add reward</button>
      </form>
      <div style={{display:"grid",gap:8}}>
        {!rewards.length?<p>No rewards created yet.</p>:rewards.map(reward=><article key={reward.id} style={{border:"1px solid #e2e8f0",borderRadius:12,padding:12,display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <div><b>{reward.title}</b><div style={{fontSize:13,color:"#64748b"}}>{reward.points_cost.toLocaleString()} points{reward.description?" · "+reward.description:""}</div><small style={{color:reward.active?"#15803d":"#64748b"}}>{reward.active?"Available":"Paused"}</small></div>
          <button type="button" onClick={()=>void toggleReward(reward)} disabled={busy}>{reward.active?"Pause reward":"Activate reward"}</button>
        </article>)}
      </div>
    </div>
    <div className="sen-card" style={{margin:0}}>
      <h3 style={{marginTop:0}}>Loyal customers</h3>
      <p style={{color:"#64748b"}}>Customers who have earned points from completed orders. Customer identities remain private to this business workspace.</p>
      {loading?<p>Loading customers…</p>:!accounts.length?<p>No loyalty members yet. Points appear here after an eligible customer completes an order.</p>:<div style={{display:"grid",gap:8}}>{accounts.map((account,index)=><div key={account.id} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"10px 0",borderBottom:"1px solid #e2e8f0"}}><span><b>Loyalty member {index+1}</b><small style={{display:"block",color:"#64748b"}}>Lifetime points: {account.lifetime_points.toLocaleString()}</small></span><strong>{account.points_balance.toLocaleString()} pts</strong></div>)}</div>}
    </div>
  </section>;
}
