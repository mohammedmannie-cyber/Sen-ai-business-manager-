"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Eye, EyeOff, Mail, LockKeyhole, LogIn, UserPlus, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
const CustomerBrowser = dynamic(() => import("@/components/CustomerBrowser"), { ssr: false });
type Mode = "login" | "signup" | "forgot";
export default function LoginPage() {
 const router=useRouter(); const [mode,setMode]=useState<Mode>("login"); const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [showPassword,setShowPassword]=useState(false); const [busy,setBusy]=useState(false); const [message,setMessage]=useState(""); const [error,setError]=useState("");
 function changeMode(m:Mode){setMode(m);setError("");setMessage("");setShowPassword(false);}
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError("");setMessage("");try{const supabase=createClient();if(mode==="forgot"){const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:`${window.location.origin}/auth/callback?next=/reset-password`});if(error)throw error;setMessage("If an account exists for this email, a password reset link has been sent.");}else if(mode==="login"){const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;router.replace(new URLSearchParams(window.location.search).get("next")||"/");router.refresh();}else{const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:`${window.location.origin}/auth/callback`}});if(error)throw error;if(data.session){router.replace("/");router.refresh();}else setMessage("Check your email for a confirmation link. After confirmation, sign in to continue to business verification.");}}catch(err){setError(err instanceof Error?err.message:"We could not complete that request. Please try again.");}finally{setBusy(false);}}
 const description=mode==="login"?"Sign in to continue to your business":mode==="signup"?"Create your SEN AI Business Manager account":"Enter your email and we’ll send a reset link";
 return <main className="auth-page"><section className="auth-card">
 <div className="auth-brand"><div className="auth-lock-logo" aria-hidden="true"><LockKeyhole size={58} strokeWidth={1.7}/><span>SLL</span></div><div className="auth-logo-copy"><div className="auth-brand-name">SEN AI<sup>™</sup></div><div className="auth-brand-sub">Business Manager</div></div></div>
 <h1>{mode==="login"?<>Welcome <span>back</span></>:mode==="signup"?"Create account":"Forgot password?"}</h1><p className="auth-description">{description}</p>
 <form onSubmit={submit} className="auth-form"><div className="auth-input-wrap"><Mail className="auth-field-icon" size={26}/><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email address" aria-label="Email address"/></div>
 {mode!=="forgot"&&<div className="auth-input-wrap"><LockKeyhole className="auth-field-icon" size={26}/><input type={showPassword?"text":"password"} autoComplete={mode==="login"?"current-password":"new-password"} minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password" aria-label="Password"/><button className="auth-eye" type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<Eye size={24}/>:<EyeOff size={24}/>}</button></div>}
 {mode==="login"&&<button className="auth-forgot" type="button" onClick={()=>changeMode("forgot")}>Forgot password?</button>}
 {error&&<div className="auth-error" role="alert">{error}</div>}{message&&<div className="auth-message" role="status">{message}</div>}
 <button className="auth-submit" type="submit" disabled={busy}>{busy?"Please wait…":mode==="login"?<><LogIn size={27}/>Sign in</>:mode==="signup"?<><UserPlus size={27}/>Create account</>:"Send reset link"}</button></form>
 {mode!=="forgot"&&<div className="auth-or"><span/>or<span/></div>}
 <button className="auth-create" type="button" onClick={()=>changeMode(mode==="signup"||mode==="forgot"?"login":"signup")}>{mode==="signup"||mode==="forgot"?<><LogIn size={25}/>Back to sign in</>:<><UserPlus size={27}/>Create account</>}</button>
 <div className="auth-security"><ShieldCheck size={17}/>Your account is protected by Supabase authentication.</div></section><CustomerBrowser/><div className="auth-footer">SEN AI Business Manager · Built around your business, under your control.</div></main>;
}