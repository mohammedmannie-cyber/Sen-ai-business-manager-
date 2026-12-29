"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import "./login-theme.css";
import { createClient } from "@/lib/supabase/client";
import CustomerBrowser from "@/components/CustomerBrowser";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    <main className="auth-page auth-lock-theme">
      <section className="auth-card auth-lock-card">
        <div className="auth-brand auth-lock-brand">
          <svg className="sen-lock-logo" viewBox="0 0 320 300" role="img" aria-label="SEN AI hardened silver padlock logo">
            <defs><linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff"/><stop offset=".3" stopColor="#9ca3af"/><stop offset=".5" stopColor="#f8fafc"/><stop offset=".8" stopColor="#737782"/><stop offset="1" stopColor="#fff"/></linearGradient><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff1a6"/><stop offset=".5" stopColor="#fbbf24"/><stop offset="1" stopColor="#a16207"/></linearGradient><linearGradient id="bodymetal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f8fafc"/><stop offset=".5" stopColor="#aeb4bf"/><stop offset="1" stopColor="#737782"/></linearGradient><pattern id="diamond" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M9 0L18 9 9 18 0 9Z" fill="none" stroke="#555b66" strokeWidth="1.2"/></pattern></defs>
            <ellipse cx="160" cy="270" rx="116" ry="10" fill="#fbbf24" opacity=".2"/><path d="M92 120V73a68 68 0 0 1 136 0v47" fill="none" stroke="#080808" strokeWidth="34" strokeLinecap="round"/><path d="M92 120V73a68 68 0 0 1 136 0v47" fill="none" stroke="url(#chrome)" strokeWidth="27" strokeLinecap="round"/><text x="160" y="35" textAnchor="middle" fontSize="13" fontWeight="800" letterSpacing="1.4" fill="#f8fafc">HARDENED</text>
            <path d="M47 119Q160 104 273 119L286 220Q284 247 258 251H62Q36 247 34 220Z" fill="#080808" stroke="url(#gold)" strokeWidth="2"/><path d="M47 121Q160 108 273 121L279 218Q278 239 255 242H65Q42 239 41 218Z" fill="url(#bodymetal)" stroke="url(#chrome)" strokeWidth="3"/><path d="M47 121Q160 108 273 121L279 218Q278 239 255 242H65Q42 239 41 218Z" fill="url(#diamond)"/>
            <path d="M139 132h42l12 13-8 30-25 16-25-16-8-30Z" fill="#101319" stroke="url(#chrome)" strokeWidth="3"/><text x="160" y="164" textAnchor="middle" fontSize="19" fontWeight="900" fill="#fff">SLL</text><text x="160" y="201" textAnchor="middle" fontSize="30" fontWeight="900" fill="#fff" stroke="#111827" strokeWidth="1">SEN AI</text><text x="160" y="220" textAnchor="middle" fontSize="12" fontWeight="800" fill="#111827">Business Manager</text><circle cx="160" cy="239" r="25" fill="url(#gold)" stroke="#fff2b3" strokeWidth="2"/><rect x="154" y="226" width="12" height="26" rx="3" fill="#111"/><circle cx="160" cy="233" r="5" fill="#111"/>
          </svg><div className="auth-brand-name">SEN AI<span>™</span></div><div className="auth-brand-sub">BUSINESS MANAGER</div>
        </div>
        <div className="auth-eyebrow">YOUR BUSINESS WORKSPACE</div>
        <h1>{mode === "login" ? <>Welcome <span>back</span></> : "Create your workspace login"}</h1>
        <p className="auth-description">{mode === "login" ? "Sign in to continue to your business" : "Create an owner account to get started with SEN AI."}</p>
        <div className="auth-tabs">
          <button type="button" className={mode === "login" ? "selected" : ""} onClick={() => {setMode("login");setError("");setMessage("");}}>Sign in</button>
          <button type="button" className={mode === "signup" ? "selected" : ""} onClick={() => {setMode("signup");setError("");setMessage("");}}>Create account</button>
        </div>
        <form onSubmit={submit} className="auth-form">
          <label htmlFor="email">Business email</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@business.com"/>
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/>
          {error && <div className="auth-error" role="alert">{error}</div>}
          {message && <div className="auth-message" role="status">{message}</div>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17}/> : null}{busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}</button>
        </form>
        <div className="auth-security"><ShieldCheck size={16}/> Your account is protected by Supabase authentication.</div>
      </section>
      <CustomerBrowser />
      <div className="auth-footer">SEN AI Business Manager · Built around your business, under your control.</div>
    </main>
  );
}
