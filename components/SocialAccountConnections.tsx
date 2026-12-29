"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type RequestRow = {
  id: string;
  business_id: string;
  owner_id: string;
  provider: string;
  status: "pending" | "approved" | "rejected" | "connected" | "failed" | "revoked";
  requested_at: string;
  reviewed_at?: string | null;
  review_note?: string | null;
  account_name?: string | null;
  connected_at?: string | null;
  last_error?: string | null;
};

const providers = [
  ["linkedin", "LinkedIn"], ["whatsapp", "WhatsApp"], ["instagram", "Instagram"],
  ["facebook", "Facebook"], ["telegram", "Telegram"], ["google", "Google"],
  ["outlook", "Outlook"], ["imap", "Other email (IMAP)"],
];

const statusLabels: Record<RequestRow["status"], string> = {
  pending: "Pending admin approval", approved: "Approved — ready to connect",
  rejected: "Rejected", connected: "Connected", failed: "Connection failed", revoked: "Revoked",
};

export default function SocialAccountConnections({
  businessId, ownerId, userId, isAdmin,
}: { businessId: string; ownerId: string; userId: string; isAdmin: boolean }) {
  const [db] = useState(() => createClient());
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [provider, setProvider] = useState("whatsapp");
  const [busy, setBusy] = useState(false);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canRequest = ownerId === userId;

  const refresh = useCallback(async () => {
    if (!businessId) return;
    const { data, error: invokeError } = await db.functions.invoke("unipile-connection-management", {
      body: { action: "list", ...(isAdmin ? {} : { business_id: businessId }) },
    });
    if (invokeError) throw new Error(invokeError.message || "Could not load connection requests.");
    if (data?.error) throw new Error(String(data.error));
    setRows(Array.isArray(data?.requests) ? data.requests as RequestRow[] : []);
  }, [db, businessId]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try { await refresh(); }
      catch (err) { if (alive) setError(err instanceof Error ? err.message : "Could not load connected accounts."); }
    })();
    return () => { alive = false; };
  }, [refresh]);

  async function requestConnection() {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: invokeError } = await db.functions.invoke("unipile-connection-management", {
        body: { action: "request", business_id: businessId, provider },
      });
      if (invokeError) throw new Error(invokeError.message || "Could not submit request.");
      if (data?.error) throw new Error(String(data.error));
      setNotice(String(data?.message || "Request submitted for administrator approval."));
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not submit the request."); }
    finally { setBusy(false); }
  }

  async function review(id: string, decision: "approved" | "rejected") {
    setWorkingId(id); setError(""); setNotice("");
    try {
      const { data, error: invokeError } = await db.functions.invoke("unipile-connection-management", {
        body: { action: "review", request_id: id, decision },
      });
      if (invokeError) throw new Error(invokeError.message || "Could not review request.");
      if (data?.error) throw new Error(String(data.error));
      setNotice(String(data?.message || "Review saved."));
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not review request."); }
    finally { setWorkingId(""); }
  }

  async function connect(id: string) {
    setWorkingId(id); setError(""); setNotice("");
    try {
      const { data, error: invokeError } = await db.functions.invoke("unipile-connection-management", {
        body: { action: "connect", request_id: id },
      });
      if (invokeError) throw new Error(invokeError.message || "Could not open secure connection.");
      if (data?.error) throw new Error(String(data.error));
      if (typeof data?.link !== "string" || !data.link.startsWith("https://")) throw new Error("Unipile did not return a valid secure connection link.");
      window.location.assign(data.link);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the connection.");
      setWorkingId("");
    }
  }

  return <section className="sen-card" style={{ marginTop: 14, padding: 16 }}>
    <h3 style={{ marginTop: 0 }}>Social account connections</h3>
    <p style={{ margin: "6px 0 12px", color: "#9ca3af" }}>
      Request access to connect a business-owned social or messaging account. An administrator must approve each request before sign-in is enabled.
    </p>
    {canRequest && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
      <select aria-label="Platform to connect" value={provider} onChange={e => setProvider(e.target.value)} style={{ minWidth: 190, flex: "1 1 190px", padding: 10, borderRadius: 9 }}>
        {providers.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <button type="button" className="sen-primary" onClick={() => void requestConnection()} disabled={busy} style={{ width: "auto", padding: "10px 16px" }}>
        {busy ? "Submitting…" : "Request connection"}
      </button>
    </div>}
    {error && <p className="sen-error" role="alert">{error}</p>}
    {notice && <p className="sen-message" role="status">{notice}</p>}
    <div style={{ display: "grid", gap: 10 }}>
      {!rows.length ? <p style={{ color: "#9ca3af", margin: 0 }}>No social account connection requests yet.</p> : rows.map(row => {
        const label = providers.find(([value]) => value === row.provider)?.[1] || row.provider;
        return <article key={row.id} style={{ border: "1px solid rgba(212,175,55,.28)", borderRadius: 10, padding: 12, display: "grid", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <strong>{label}{row.account_name ? " · " + row.account_name : ""}</strong>
            <span style={{ fontSize: 12, color: row.status === "connected" ? "#22c55e" : row.status === "pending" ? "#eab308" : "#9ca3af" }}>{statusLabels[row.status]}</span>
          </div>
          <small style={{ color: "#9ca3af" }}>Requested {new Date(row.requested_at).toLocaleString()}</small>{isAdmin && <small style={{ color: "#9ca3af", overflowWrap: "anywhere" }}>Business workspace: {row.business_id} · Owner: {row.owner_id}</small>}
          {row.review_note && <small>Admin note: {row.review_note}</small>}
          {row.last_error && <small className="sen-error">{row.last_error}</small>}
          {isAdmin && row.status === "pending" && <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="sen-primary" disabled={workingId === row.id} onClick={() => void review(row.id, "approved")} style={{ width: "auto", padding: "8px 12px" }}>Approve</button>
            <button type="button" disabled={workingId === row.id} onClick={() => void review(row.id, "rejected")} style={{ width: "auto", padding: "8px 12px" }}>Reject</button>
          </div>}
          {canRequest && row.status === "approved" && <button type="button" className="sen-primary" disabled={workingId === row.id} onClick={() => void connect(row.id)} style={{ width: "auto", padding: "8px 12px" }}>{workingId === row.id ? "Opening secure sign-in…" : "Connect account"}</button>}
        </article>;
      })}
    </div>
    <button type="button" onClick={() => { setError(""); void refresh().catch(err => setError(err instanceof Error ? err.message : "Refresh failed.")); }} style={{ marginTop: 12, padding: "8px 12px", borderRadius: 8 }}>Refresh requests</button>
    <p style={{ margin: "10px 0 0", fontSize: 12, color: "#9ca3af" }}>Connected accounts are mapped to this business only. They do not open the customer shop browser. Message delivery into Unit Box is handled separately.</p>
  </section>;
}
