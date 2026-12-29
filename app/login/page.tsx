"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, LoaderCircle, Mail, LockKeyhole, ShieldCheck, ArrowRightToLine, UserRoundPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CustomerBrowser from "@/components/CustomerBrowser";

function SenAILockLogo() {
  return (
    <div className="sen-lock-logo" aria-label="SEN AI Business Manager logo">
      <svg viewBox="0 0 220 220" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff"/><stop offset=".22" stopColor="#8d929b"/><stop offset=".43" stopColor="#f8f8fa"/><stop offset=".66" stopColor="#707782"/><stop offset=".86" stopColor="#fdfdfd"/><stop offset="1" stopColor="#858b94"/>
          </linearGradient>
          <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0a3"/><stop offset=".45" stopColor="#e9b52c"/><stop offset="1" stopColor="#9a6100"/></linearGradient>
          <pattern id="facets" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M0 0L9 4L18 0L14 9L18 18L9 14L0 18L4 9Z" fill="#c5c9ce" stroke="#7b8088" strokeWidth=".7"/><path d="M0 0L9 4L4 9Z" fill="#fff" opacity=".8"/></pattern>
        </defs>
        <path d="M58 91V54a52 52 0 0 1 104 0v37" fill="none" stroke="#25282e" strokeWidth="27" strokeLinecap="round"/>
        <path d="M58 91V54a52 52 0 0 1 104 0v37" fill="none" stroke="url(#chrome)" strokeWidth="21" strokeLinecap="round"/>
        <path d="M24 87Q24 77 36 77H184Q196 77 196 89V177Q196 190 183 190H37Q24 190 24 177Z" fill="#25282e" stroke="url(#gold)" strokeWidth="3"/>
        <path d="M30 91H190V176Q190 184 182 184H38Q30 184 30 176Z" fill="url(#chrome)"/>
        <path d="M34 95H186V174H34Z" fill="url(#facets)" opacity=".95"/>
        <path d="M91 99L110 91L129 99V121L110 133L91 121Z" fill="#111318" stroke="url(#gold)" strokeWidth="2"/>
        <text x="110" y="116" textAnchor="middle" fontSize="12" fontWeight="900" fill="#f5f5f6">SLL</text>
        <text x="110" y="151" textAnchor="middle" fontSize="29" fontWeight="900" letterSpacing="-1.5" fill="#111318" stroke="#f5f5f5" strokeWidth=".6">SEN AI</text>
        <text x="110" y="165" textAnchor="middle" fontSize="9.8" fontWeight="800" fill="#111318">BUSINESS MANAGER</text>
        <circle cx="110" cy="177" r="13" fill="url(#gold)" stroke="#6f4a08" strokeWidth="1.5"/>
        <rect x="107" y="170" width="6" height="13" rx="1.5" fill="#151515"/><circle cx="110" cy="170" r="4" fill="#151515"/>
      </svg>
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const supabase = createClient();
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(new URLSearchParams(window.location.search).get("next") || "/");
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (error) throw error;
        if (data.session) {
          router.replace("/");
          router.refresh();
        } else {
          setMessage("Check your email for a confirmation link. Once confirmed, you can sign in to your workspace.");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not complete that request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page auth-page-premium">
      <section className="auth-card auth-card-premium">
        <div className="auth-brand auth-brand-premium">
          <SenAILockLogo />
          <div className="auth-brand-copy"><div className="auth-brand-name">SEN AI</div><div className="auth-brand-sub">BUSINESS MANAGER</div></div>
        </div>
        <div className="auth-eyebrow">YOUR BUSINESS WORKSPACE</div>
        <h1>{mode === "login" ? <>Welcome <span>back</span></> : <>Create your <span>account</span></>}</h1>
        <p className="auth-description">{mode === "login" ? "Sign in to continue to your business." : "Create an owner account to get started with SEN AI."}</p>
        <div className="auth-tabs auth-tabs-premium">
          <button type="button" className={mode === "login" ? "selected" : ""} onClick={() => {setMode("login");setError("");setMessage("");}}>Sign in</button>
          <button type="button" className={mode === "signup" ? "selected" : ""} onClick={() => {setMode("signup");setError("");setMessage("");}}>Create account</button>
        </div>
        <form onSubmit={submit} className="auth-form auth-form-premium">
          <label htmlFor="email">Business email</label>
          <div className="auth-input-wrap"><Mail size={19}/><input id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email address"/></div>
          <label htmlFor="password">Password</label>
          <div className="auth-input-wrap"><LockKeyhole size={19}/><input id="password" type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password"/><button type="button" className="auth-password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={()=>setShowPassword(v=>!v)}>{showPassword ? <EyeOff size={19}/> : <Eye size={19}/>}</button></div>
          {mode === "login" && <div className="auth-forgot">Password protected · Secure sign in</div>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          {message && <div className="auth-message" role="status">{message}</div>}
          <button className="auth-submit auth-submit-premium" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18}/> : <ArrowRightToLine size={20}/>} {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}</button>
        </form>
        <div className="auth-security auth-security-premium"><ShieldCheck size={16}/> Your account is protected by secure authentication.</div>
        <div className="auth-create-cta"><UserRoundPlus size={18}/> {mode === "login" ? "New to SEN AI? Create your account above." : "Already have an account? Sign in above."}</div>
      </section>
      <CustomerBrowser />
      <div className="auth-footer auth-footer-premium">SEN AI Business Manager · Built around your business, under your control.</div>
    </main>
  );
}
