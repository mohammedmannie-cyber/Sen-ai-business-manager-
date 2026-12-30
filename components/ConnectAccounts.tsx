"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type RequestRow = {
  id: string;
  provider: string;
  status: string;
  account_name?: string | null;
  requested_at: string;
  review_note?: string | null;
  business_id: string;
};

const providers = [
  { name: "LinkedIn", provider: "linkedin", mark: "in", color: "#0a66c2" },
  { name: "WhatsApp", provider: "whatsapp", mark: "W", color: "#1db954" },
  { name: "Telegram", provider: "telegram", mark: "T", color: "#229ed9" },
  { name: "Instagram", provider: "instagram", mark: "I", color: "#c13584" },
  { name: "Facebook", provider: "facebook", mark: "F", color: "#1877f2" },
  { name: "Google", provider: "google", mark: "G", color: "#ea4335" },
  { name: "Outlook", provider: "outlook", mark: "O", color: "#0078d4" },
  { name: "IMAP", provider: "imap", mark: "IM", color: "#2563eb" },
];

export default function ConnectAccounts({ businessId, isAdmin = false }: { businessId: string; isAdmin?: boolean }) {
  const db = createClient();
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [busyProvider, setBusyProvider] = useState("");
  const [busyRequest, setBusyRequest] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const invoke = useCallback(async (action: string, extra: Record<string, unknown> = {}) => {
    const { data, error: invokeError } = await db.functions.invoke("unipile-connection-management", {
      body: { action, business_id: businessId, ...extra },
    });
    if (invokeError) {
      let detail: any = null;
      try { detail = await invokeError.context?.json?.(); } catch {}
      throw new Error(detail?.error || invokeError.message);
    }
    if (data?.error) throw new Error(String(data.error));
    return data;
  }, [db, businessId]);

  const refresh = useCallback(async () => {
    if (!businessId && !isAdmin) return;
    const data = await invoke("list");
    setRequests((data.requests || []) as RequestRow[]);
  }, [businessId, isAdmin, invoke]);

  useEffect(() => { void refresh().catch(e => setError(e instanceof Error ? e.message : "Could not load account connections.")); }, [refresh]);

  async function requestConnection(provider: string) {
    setBusyProvider(provider); setError(""); setNotice("");
    try {
      const data = await invoke("request", { provider });
      setNotice(data.message || "Connection request submitted for admin review.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not request this connection."); }
    finally { setBusyProvider(""); }
  }

  async function connect(row: RequestRow) {
    setBusyRequest(row.id); setError(""); setNotice("");
    try {
      const data = await invoke("connect", { request_id: row.id });
      if (!data.link || typeof data.link !== "string") throw new Error("The platform did not return a secure sign-in link.");
      window.location.assign(data.link);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start platform sign-in."); setBusyRequest(""); }
  }

  async function review(row: RequestRow, decision: "approved" | "rejected") {
    setBusyRequest(row.id); setError(""); setNotice("");
    try {
      const data = await invoke("review", { request_id: row.id, decision });
      setNotice(data.message || "Review saved.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not review connection request."); }
    finally { setBusyRequest(""); }
  }

  return (
    <section className="sen-card sen-connect-accounts">
      <h1>Connect an account</h1>
      <p>Choose a provider. You will be taken to its official sign-in page to approve access, then returned to SEN AI.</p>
      {error && <p className="sen-error" role="alert">{error}</p>}
      {notice && <p className="sen-message" role="status">{notice}</p>}
      {!isAdmin && <div className="sen-connect-provider-list">
        {providers.map(provider => {
          const existing = requests.find(row => row.provider === provider.provider && ["pending", "approved", "connected"].includes(row.status));
          return <div className="sen-connect-provider" key={provider.provider}>
            <span className="sen-connect-provider-mark" style={{ background: provider.color }}>{provider.mark}</span>
            <strong>{provider.name}</strong>
            {existing?.status === "connected" ? <span>Connected{existing.account_name ? `: ${existing.account_name}` : ""}</span>
              : existing?.status === "pending" ? <span>Pending admin approval</span>
              : existing?.status === "approved" ? <button type="button" disabled={!!busyProvider || !!busyRequest} onClick={() => void connect(existing)}>{busyRequest === existing.id ? "Opening…" : "Connect account"}</button>
              : <button type="button" disabled={!!busyProvider || !!busyRequest} onClick={() => void requestConnection(provider.provider)}>{busyProvider === provider.provider ? "Requesting…" : "Request connection"}</button>}
          </div>;
        })}
      </div>}
      {isAdmin && <div>
        <h2>Platform connection requests</h2>
        {!requests.length ? <p>No connection requests yet.</p> : requests.map(row => <article key={row.id} style={{ borderTop: "1px solid #e5e7eb", padding: 12 }}>
          <b>{row.provider}</b> · {row.status} <small>{new Date(row.requested_at).toLocaleString()}</small>
          {row.review_note && <p>{row.review_note}</p>}
          {row.status === "pending" && <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" disabled={!!busyRequest} onClick={() => void review(row, "approved")}>Approve</button>
            <button type="button" disabled={!!busyRequest} onClick={() => void review(row, "rejected")}>Reject</button>
          </div>}
        </article>)}
      </div>}
      <p className="sen-connect-note">Connections require approved identity and shop verification, and admin approval. SEN AI never asks you to paste a stream key here.</p>
    </section>
  );
}
