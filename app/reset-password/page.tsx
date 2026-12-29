"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { LockKeyhole, ShieldCheck } from "lucide-react";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (password.length < 8) {
      setError("Your password must contain at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setMessage("Your password has been updated. You can now sign in.");
      setPassword("");
      setConfirmPassword("");
      window.setTimeout(() => router.replace("/login"), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not update your password. Please request a new reset link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <div className="auth-lock-logo" aria-hidden="true"><LockKeyhole size={58} strokeWidth={1.7}/><span>SLL</span></div>
          <div className="auth-logo-copy"><div className="auth-brand-name">SEN AI<sup>™</sup></div><div className="auth-brand-sub">Business Manager</div></div>
        </div>
        <h1>Reset <span>password</span></h1>
        <p className="auth-description">Choose a new password for your SEN AI account.</p>
        <form onSubmit={submit} className="auth-form">
          <div className="auth-input-wrap"><LockKeyhole className="auth-field-icon" size={26}/><input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="New password" aria-label="New password"/></div>
          <div className="auth-input-wrap"><LockKeyhole className="auth-field-icon" size={26}/><input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Confirm new password" aria-label="Confirm new password"/></div>
          {error && <div className="auth-error" role="alert">{error}</div>}
          {message && <div className="auth-message" role="status">{message}</div>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Updating…" : "Save new password"}</button>
        </form>
        <div className="auth-security"><ShieldCheck size={17}/>Your password is protected by Supabase authentication.</div>
      </section>
      <div className="auth-footer">SEN AI Business Manager · Built around your business, under your control.</div>
    </main>
  );
}
