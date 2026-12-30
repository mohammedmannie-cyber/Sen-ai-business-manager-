"use client";
import {useCallback,useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
type Notice={id:string;message:string;category:string;created_at:string};
export default function AccountNotices(){
 const db=createClient() as any;const [rows,setRows]=useState<Notice[]>([]);const [error,setError]=useState("");
 const load=useCallback(async()=>{const {data:{user},error:authError}=await db.auth.getUser();if(authError||!user){setRows([]);return;}const {data,error}=await db.from("sen_ai_account_notices").select("id,message,category,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(15);if(error){setError(error.message);return;}setError("");setRows((data||[]) as Notice[]);},[db]);
 useEffect(()=>{void load();const timer=setInterval(()=>void load(),30000);return()=>clearInterval(timer);},[load]);
 if(!rows.length&&!error)return null;
 return <section aria-label="Account notices" style={{margin:"0 0 14px",display:"grid",gap:8}}>{error&&<small role="alert" style={{color:"#b91c1c"}}>{error}</small>}{rows.map(row=><article key={row.id} role="status" style={{border:"1px solid #f4d28b",background:"#fffaf0",borderRadius:12,padding:12,display:"grid",gap:5}}><b style={{textTransform:"capitalize"}}>SEN AI account notice · {row.category.replaceAll("_"," ")}</b><p style={{margin:0,whiteSpace:"pre-wrap"}}>{row.message}</p><small>{new Date(row.created_at).toLocaleString()}</small></article>)}</section>;
}
