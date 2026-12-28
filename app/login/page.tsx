"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, LoaderCircle, ShieldCheck } from "lucide-react";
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
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <div className="auth-robot"><Bot size={27}/></div>
          <div><div className="auth-brand-name">SEN AI</div><div className="auth-brand-sub">BUSINESS MANAGER</div></div>
        </div>
        <div className="auth-eyebrow">YOUR BUSINESS WORKSPACE</div>
        <h1>{mode === "login" ? "Welcome back" : "Create your workspace login"}</h1>
        <p className="auth-description">{mode === "login" ? "Sign in securely to continue managing your business." : "Create an owner account to get started with SEN AI."}</p>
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
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17}/> : null}{busy ? "Please wait..." : mode === "login" ? "Sign in securely" : "Create account"}</button>
        </form>
        <div className="auth-security"><ShieldCheck size={16}/> Your account is protected by Supabase authentication.</div>
      </section>
      <CustomerBrowser />
      <div className="auth-footer">SEN AI Business Manager · Built around your business, under your control.</div>
    </main>
  );
}
