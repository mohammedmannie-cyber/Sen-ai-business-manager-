"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Phone, ShieldCheck, Store } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CustomerBrowser from "@/components/CustomerBrowser";

type Mode = "login" | "register" | "migrate";
type Stage = "phone" | "otp";

function normalizeSenegalPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("221")) digits = digits.slice(3);
  if (digits.startsWith("0") && digits.length === 10) digits = digits.slice(1);
  if (digits.length !== 9) throw new Error("Enter a valid 9-digit Senegal phone number.");
  return `+221${digits}`;
}

function safeNextPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [stage, setStage] = useState<Stage>("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (stage !== "otp" || countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [stage, countdown]);

  function changeMode(nextMode: Mode) {
    setMode(nextMode);
    setStage("phone");
    setOtp("");
    setCountdown(0);
    setError("");
    setMessage("");
  }

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "register" && (!businessName.trim() || !businessType.trim())) {
        throw new Error("Enter your shop or company name and business type before continuing.");
      }
      const normalized = normalizeSenegalPhone(phoneInput);
      const supabase = createClient();

      if (mode === "migrate") {
        if (!email.trim() || !password) throw new Error("Enter your current account email and password to link your phone once.");
        const { error: loginError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (loginError) throw loginError;
        const { error: updateError } = await supabase.auth.updateUser({ phone: normalized });
        if (updateError) throw updateError;
      } else {
        const { error: sendError } = await supabase.auth.signInWithOtp({
          phone: normalized,
          options: {
            shouldCreateUser: mode === "register",
            ...(mode === "register"
              ? { data: { business_name: businessName.trim(), business_type: businessType.trim() } }
              : {}),
          },
        });
        if (sendError) throw sendError;
      }

      setPhone(normalized);
      setStage("otp");
      setCountdown(60);
      setMessage(`We sent a 6-digit verification code to ${normalized}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not send the verification code. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(otp)) {
      setError("Enter the 6-digit code from your SMS.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    const supabase = createClient();
    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        phone,
        token: otp,
        type: mode === "migrate" ? "phone_change" : "sms",
      });
      if (verifyError) throw verifyError;
      if (!data.user) throw new Error("Verification succeeded but no account session was returned.");

      if (mode === "register") {
        const { data: existingBusiness, error: lookupError } = await supabase
          .from("businesses").select("id").eq("owner_id", data.user.id).limit(1);
        if (lookupError) throw lookupError;
        if (!existingBusiness?.length) {
          const { error: createBusinessError } = await supabase.from("businesses").insert({
            name: businessName.trim(),
            business_type: businessType.trim(),
            owner_id: data.user.id,
          });
          if (createBusinessError) throw createBusinessError;
        }
      } else if (mode === "login") {
        const { data: ownedBusinesses, error: businessError } = await supabase
          .from("businesses").select("id").eq("owner_id", data.user.id).limit(1);
        if (businessError) throw businessError;
        let hasWorkspace = Boolean(ownedBusinesses?.length);
        if (!hasWorkspace) {
          const { data: memberships, error: membershipError } = await supabase
            .from("business_inbox_members").select("business_id").eq("user_id", data.user.id).limit(1);
          if (membershipError) throw membershipError;
          hasWorkspace = Boolean(memberships?.length);
        }
        if (!hasWorkspace) {
          await supabase.auth.signOut();
          throw new Error("This phone number is not linked to a registered SEN AI business. Register your shop or company, or ask the business owner to add you.");
        }
      }

      router.replace(safeNextPath());
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The code could not be verified. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    if (countdown > 0 || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const supabase = createClient();
      const result = mode === "migrate"
        ? await supabase.auth.resend({ type: "phone_change", phone })
        : await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: mode === "register" } });
      if (result.error) throw result.error;
      setCountdown(60);
      setMessage("A new verification code has been requested.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not resend the code. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "login" ? "Welcome back" : mode === "register" ? "Register your business" : "Connect your existing account";
  const description = mode === "login"
    ? "Sign in securely with your Senegal phone number. We will send you a one-time code."
    : mode === "register"
      ? "Create your SEN AI account with your phone number and registered shop or company details."
      : "Use your current account once to connect and verify your phone. After that, sign in with phone OTP.";

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <div className="auth-lock-logo" aria-hidden="true"><Store size={42} strokeWidth={1.7} /><span>SEN</span></div>
          <div className="auth-logo-copy"><div className="auth-brand-name">SEN AI<sup>™</sup></div><div className="auth-brand-sub">BUSINESS MANAGER</div></div>
        </div>

        {stage === "phone" ? (
          <>
            <h1>{title}</h1>
            <p className="auth-description">{description}</p>
            <div className="auth-tabs" role="tablist" aria-label="Account access">
              <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "selected" : ""} onClick={() => changeMode("login")}>Phone login</button>
              <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "selected" : ""} onClick={() => changeMode("register")}>New business</button>
            </div>

            <form onSubmit={sendCode} className="auth-form">
              {mode === "register" && (
                <>
                  <label htmlFor="business-name">Shop or company name</label>
                  <div className="auth-input-wrap"><Store className="auth-field-icon" size={22} /><input id="business-name" type="text" autoComplete="organization" required value={businessName} onChange={(event) => setBusinessName(event.target.value)} placeholder="Your shop or company name" /></div>
                  <label htmlFor="business-type">Business type</label>
                  <div className="auth-input-wrap"><Store className="auth-field-icon" size={22} /><input id="business-type" type="text" required value={businessType} onChange={(event) => setBusinessType(event.target.value)} placeholder="Shop, restaurant, services…" /></div>
                </>
              )}

              {mode === "migrate" && (
                <>
                  <label htmlFor="existing-email">Current account email</label>
                  <input id="existing-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Your current email address" />
                  <label htmlFor="existing-password">Current account password (one-time migration only)</label>
                  <input id="existing-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Current password" />
                </>
              )}

              <label htmlFor="phone-number">Senegal phone number</label>
              <div className="auth-input-wrap"><Phone className="auth-field-icon" size={22} /><span aria-hidden="true" style={{ color: "#536177", fontWeight: 700, whiteSpace: "nowrap" }}>+221</span><input id="phone-number" type="tel" inputMode="numeric" autoComplete="tel-national" required value={phoneInput} onChange={(event) => setPhoneInput(event.target.value)} placeholder="77 123 45 67" aria-label="Senegal phone number" /></div>

              {error && <div className="auth-error" role="alert">{error}</div>}
              {message && <div className="auth-message" role="status">{message}</div>}
              <button className="auth-submit" type="submit" disabled={busy}>
                {busy ? "Please wait…" : <><Phone size={20} /> {mode === "migrate" ? "Connect phone and send code" : "Send verification code"}</>}
              </button>
            </form>

            {mode === "login" && <button type="button" className="auth-create" onClick={() => changeMode("migrate")}>Already have an account? Connect your phone once</button>}
            {mode === "migrate" && <button type="button" className="auth-create" onClick={() => changeMode("login")}>Back to phone login</button>}
            <div className="auth-security"><ShieldCheck size={17} />Secure phone verification powered by SEN AI.</div>
          </>
        ) : (
          <>
            <button type="button" className="auth-forgot" onClick={() => { setStage("phone"); setOtp(""); setError(""); setMessage(""); }}><ArrowLeft size={16} /> Change phone number</button>
            <h1>Verify your phone</h1>
            <p className="auth-description">Enter the 6-digit code sent to <strong>{phone}</strong>.</p>
            <form onSubmit={verifyCode} className="auth-form">
              <label htmlFor="otp-code">Verification code</label>
              <div className="auth-input-wrap"><ShieldCheck className="auth-field-icon" size={22} /><input id="otp-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Enter 6-digit code" /></div>
              {error && <div className="auth-error" role="alert">{error}</div>}
              {message && <div className="auth-message" role="status">{message}</div>}
              <button className="auth-submit" type="submit" disabled={busy || otp.length !== 6}>{busy ? "Verifying…" : <><CheckCircle2 size={20} /> Verify and continue</>}</button>
            </form>
            <div className="auth-security">
              {countdown > 0 ? `You can request another code in ${countdown}s.` : "Didn't receive the SMS?"}
              {countdown === 0 && <button type="button" className="auth-forgot" onClick={() => void resendCode()} disabled={busy}>Resend code</button>}
            </div>
          </>
        )}
      </section>
      <CustomerBrowser />
      <div className="auth-footer">SEN AI Business Manager · Built around your business, under your control.</div>
    </main>
  );
}
