"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Business = { id: string; name: string; account_code: string; business_type?: string | null; profile_image_url?: string | null };
type Conversation = { id: string; business_a_id: string; business_b_id: string; last_message_at: string };
type NetworkMessage = { id: string; conversation_id: string; sender_business_id: string; sender_user_id: string; content: string; created_at: string };
type NetworkCall = { id: string; conversation_id: string; caller_business_id: string; callee_business_id: string; status: string; channel_name: string; created_at: string; expires_at: string };

function prettyTime(value: string) {
  return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function BusinessNetwork({ activeBusiness, businesses }: { activeBusiness: Business | null; businesses: Business[] }) {
  const db = useMemo(() => createClient(), []);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Business[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [directory, setDirectory] = useState<Record<string, Business>>({});
  const [selectedId, setSelectedId] = useState("");
  const [messages, setMessages] = useState<NetworkMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [calls, setCalls] = useState<NetworkCall[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const ownIds = useMemo(() => new Set(businesses.map((item) => item.id)), [businesses]);
  const selected = conversations.find((item) => item.id === selectedId) ?? null;
  const otherBusinessId = selected && activeBusiness
    ? (selected.business_a_id === activeBusiness.id ? selected.business_b_id : selected.business_a_id)
    : "";
  const otherBusiness = otherBusinessId ? directory[otherBusinessId] : undefined;

  const refresh = useCallback(async () => {
    if (!activeBusiness) return;
    const { data, error: listError } = await db.from("business_network_conversations")
      .select("id,business_a_id,business_b_id,last_message_at")
      .or(`business_a_id.eq.${activeBusiness.id},business_b_id.eq.${activeBusiness.id}`)
      .order("last_message_at", { ascending: false }).limit(100);
    if (listError) { setError(listError.message); return; }
    const rows = (data ?? []) as Conversation[];
    setConversations(rows);
    const otherIds = [...new Set(rows.map((row) => row.business_a_id === activeBusiness.id ? row.business_b_id : row.business_a_id))];
    for (const id of otherIds) {
      if (directory[id]) continue;
      const { data: found } = await db.rpc("sen_ai_search_business_directory", { p_query: id });
      const business = (found ?? [])[0] as Business | undefined;
      if (business) setDirectory((current) => ({ ...current, [id]: business }));
    }
    if (!selectedId && rows[0]) setSelectedId(rows[0].id);
    if (selectedId && !rows.some((row) => row.id === selectedId)) setSelectedId(rows[0]?.id ?? "");
    const { data: callRows, error: callError } = await db.from("business_network_calls")
      .select("id,conversation_id,caller_business_id,callee_business_id,status,channel_name,created_at,expires_at")
      .or(`caller_business_id.eq.${activeBusiness.id},callee_business_id.eq.${activeBusiness.id}`)
      .in("status", ["ringing", "accepted"]).order("created_at", { ascending: false }).limit(10);
    if (!callError) setCalls((callRows ?? []) as NetworkCall[]);
  }, [db, activeBusiness?.id, selectedId, directory]);

  const loadMessages = useCallback(async (conversationId: string) => {
    const { data, error: messageError } = await db.from("business_network_messages")
      .select("id,conversation_id,sender_business_id,sender_user_id,content,created_at")
      .eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(300);
    if (messageError) setError(messageError.message);
    else setMessages((data ?? []) as NetworkMessage[]);
  }, [db]);

  useEffect(() => {
    if (!activeBusiness) return;
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 5000);
    return () => window.clearInterval(timer);
  }, [activeBusiness?.id, refresh]);

  useEffect(() => {
    if (!selectedId) { setMessages([]); return; }
    void loadMessages(selectedId);
    const timer = window.setInterval(() => { void loadMessages(selectedId); }, 3000);
    return () => window.clearInterval(timer);
  }, [selectedId, loadMessages]);

  async function searchBusinesses(event: FormEvent) {
    event.preventDefault();
    if (query.trim().length < 2) { setError("Enter a shop name or the 10-character account code."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: searchError } = await db.rpc("sen_ai_search_business_directory", { p_query: query.trim() });
      if (searchError) throw searchError;
      const found = ((data ?? []) as Business[]).filter((item) => !ownIds.has(item.id));
      setResults(found);
      if (!found.length) setNotice("No matching business found. Check the shop name or account code.");
    } catch (err) { setError(err instanceof Error ? err.message : "Business search failed."); }
    finally { setBusy(false); }
  }

  async function openConversation(target: Business) {
    if (!activeBusiness || target.id === activeBusiness.id) return;
    setBusy(true); setError(""); setNotice("");
    const [a, b] = [activeBusiness.id, target.id].sort();
    try {
      let { data, error: findError } = await db.from("business_network_conversations")
        .select("id,business_a_id,business_b_id,last_message_at")
        .eq("business_a_id", a).eq("business_b_id", b).maybeSingle();
      if (findError) throw findError;
      if (!data) {
        const created = await db.from("business_network_conversations")
          .insert({ business_a_id: a, business_b_id: b, created_by: (await db.auth.getUser()).data.user?.id })
          .select("id,business_a_id,business_b_id,last_message_at").single();
        if (created.error && created.error.code !== "23505") throw created.error;
        data = created.data;
        if (!data) {
          const retry = await db.from("business_network_conversations").select("id,business_a_id,business_b_id,last_message_at")
            .eq("business_a_id", a).eq("business_b_id", b).single();
          if (retry.error) throw retry.error;
          data = retry.data;
        }
      }
      setDirectory((current) => ({ ...current, [target.id]: target }));
      setConversations((current) => [data as Conversation, ...current.filter((row) => row.id !== data!.id)]);
      setSelectedId((data as Conversation).id);
      setResults([]);
      setQuery("");
      setNotice(`Private business chat with ${target.name} is ready.`);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not open the business chat."); }
    finally { setBusy(false); }
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    if (!selected || !activeBusiness || !draft.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: insertError } = await db.from("business_network_messages").insert({
        conversation_id: selected.id,
        sender_business_id: activeBusiness.id,
        sender_user_id: (await db.auth.getUser()).data.user?.id,
        content: draft.trim(),
      });
      if (insertError) throw insertError;
      setDraft("");
      await loadMessages(selected.id);
      await db.from("business_network_conversations").update({ last_message_at: new Date().toISOString() }).eq("id", selected.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Message could not be sent."); }
    finally { setBusy(false); }
  }

  async function startCall() {
    if (!selected || !activeBusiness || !otherBusinessId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const uid = new Uint32Array(1);
      crypto.getRandomValues(uid);
      const channel = `senai_${crypto.randomUUID().replaceAll("-", "")}`;
      const { error: callError } = await db.from("business_network_calls").insert({
        conversation_id: selected.id,
        caller_business_id: activeBusiness.id,
        callee_business_id: otherBusinessId,
        initiated_by: (await db.auth.getUser()).data.user?.id,
        channel_name: channel,
        caller_uid: Number(uid[0] % 2000000000) + 1,
      });
      if (callError) throw callError;
      setNotice("Voice-call invitation sent. Live audio needs the Agora app credentials and secure token service to be configured.");
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not send the call invitation."); }
    finally { setBusy(false); }
  }

  async function updateCall(call: NetworkCall, status: "accepted" | "declined" | "cancelled") {
    setBusy(true); setError(""); setNotice("");
    const patch: Record<string, string> = { status };
    if (status === "accepted") patch.answered_at = new Date().toISOString();
    if (status === "declined" || status === "cancelled") patch.ended_at = new Date().toISOString();
    const { error: updateError } = await db.from("business_network_calls").update(patch).eq("id", call.id);
    if (updateError) setError(updateError.message);
    else {
      setNotice(status === "accepted" ? "Invitation accepted. Audio will connect after Agora credentials are configured." : `Call ${status}.`);
      await refresh();
    }
    setBusy(false);
  }

  if (!activeBusiness) return <div className="sen-empty-state">Create your business workspace before using Business Network.</div>;

  return <div style={{ display: "grid", gap: 14 }}>
    <div className="sen-card" style={{ background: "#f8fbff", border: "1px solid #dbe7ff" }}>
      <b>Business Network</b>
      <p style={{ margin: "6px 0 12px", color: "#64748b" }}>Find another shop by its name or account code. Your private phone number is not shown.</p>
      <form onSubmit={searchBusinesses} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input aria-label="Search business by name or account code" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Shop name or 10-character account code" style={{ flex: "1 1 220px", minWidth: 0, padding: 13, border: "1px solid #cbd5e1", borderRadius: 10, fontSize: 16 }} />
        <button className="sen-primary" disabled={busy} style={{ width: "auto", padding: "11px 18px" }}>{busy ? "Please wait…" : "Search"}</button>
      </form>
      {results.length > 0 && <div style={{ display: "grid", gap: 8, marginTop: 12 }}>{results.map((item) => <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, background: "#fff", border: "1px solid #e2e8f0" }}>
        {item.profile_image_url ? <img src={item.profile_image_url} alt="" style={{ width: 42, height: 42, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: "50%", background: "#eaf0ff" }}>🏪</span>}
        <div style={{ flex: 1, minWidth: 0 }}><b>{item.name}</b><small style={{ display: "block", color: "#64748b" }}>{item.account_code} · {item.business_type || "Business"}</small></div>
        <button type="button" onClick={() => void openConversation(item)} disabled={busy} className="sen-primary" style={{ width: "auto", padding: "9px 12px" }}>Chat</button>
      </div>)}</div>}
    </div>

    {calls.filter((call) => call.status === "ringing" && call.callee_business_id === activeBusiness.id).map((call) => <div key={call.id} className="sen-card" style={{ border: "1px solid #f4d28b", background: "#fffaf0" }}>
      <b>Incoming business call</b><p style={{ margin: "6px 0", color: "#64748b" }}>A business is calling your shop.</p>
      <div style={{ display: "flex", gap: 8 }}><button type="button" className="sen-primary" disabled={busy} onClick={() => void updateCall(call, "accepted")}>Accept</button><button type="button" onClick={() => void updateCall(call, "declined")} disabled={busy}>Decline</button></div>
    </div>)}

    <div className="sen-inbox-layout" style={{ display: "grid", gridTemplateColumns: "minmax(130px,.75fr) minmax(0,1.6fr)", minHeight: 430, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, overflow: "hidden" }}>
      <div style={{ padding: 8, background: "#f8fafc", borderRight: "1px solid #e2e8f0", maxHeight: 540, overflowY: "auto" }}>
        <b style={{ display: "block", padding: 8, fontSize: 13 }}>Business chats</b>
        {conversations.map((item) => {
          const otherId = item.business_a_id === activeBusiness.id ? item.business_b_id : item.business_a_id;
          const other = directory[otherId];
          return <button type="button" key={item.id} onClick={() => setSelectedId(item.id)} style={{ width: "100%", textAlign: "left", border: selectedId === item.id ? "1px solid #2563eb" : "1px solid #e2e8f0", borderRadius: 10, background: selectedId === item.id ? "#eff6ff" : "#fff", padding: 9, marginBottom: 6, color: "#172033" }}>
            <b style={{ display: "block", overflowWrap: "anywhere" }}>{other?.name ?? "Business"}</b><small style={{ color: "#64748b" }}>{other?.account_code ?? "Private chat"}</small>
          </button>;
        })}
        {!conversations.length && <p style={{ padding: 8, fontSize: 12, color: "#64748b" }}>Search for a shop above to start a private chat.</p>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0, padding: 12, background: "#f7f8fa" }}>
        {selected ? <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, paddingBottom: 10, borderBottom: "1px solid #e2e8f0" }}>
            <div><b>{otherBusiness?.name ?? "Business chat"}</b><small style={{ display: "block", color: "#64748b" }}>{otherBusiness?.account_code ?? "Account code private"}</small></div>
            <button type="button" onClick={() => void startCall()} disabled={busy} aria-label="Send voice call invitation" title="Voice call" style={{ border: 0, borderRadius: 10, padding: 11, background: "#e8efff", color: "#244fc2" }}>📞</button>
          </div>
          <div style={{ flex: 1, minHeight: 260, maxHeight: 390, overflowY: "auto", padding: "12px 2px" }}>
            {messages.map((item) => <div key={item.id} style={{ display: "flex", justifyContent: item.sender_business_id === activeBusiness.id ? "flex-end" : "flex-start", marginBottom: 8 }}>
              <div style={{ maxWidth: "88%", padding: "9px 12px", borderRadius: 13, background: item.sender_business_id === activeBusiness.id ? "#d9fdd3" : "#fff", color: "#172033", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {item.content}<small style={{ display: "block", marginTop: 4, opacity: .55, fontSize: 10 }}>{prettyTime(item.created_at)}</small>
              </div>
            </div>)}
            {!messages.length && <p style={{ textAlign: "center", color: "#64748b", fontSize: 12 }}>Start the conversation. Phone numbers are blocked in this chat.</p>}
          </div>
          <form onSubmit={sendMessage} style={{ display: "flex", gap: 8, alignItems: "end" }}>
            <textarea aria-label="Business message" value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder="Write a business message…" style={{ flex: 1, minWidth: 0, fontSize: 16, minHeight: 76, padding: 12, border: "1px solid #cbd5e1", borderRadius: 12, background: "#fff", color: "#172033", resize: "vertical" }} />
            <button type="submit" className="sen-primary" disabled={busy || !draft.trim()} style={{ width: "auto", padding: "12px 14px" }}>Send</button>
          </form>
        </> : <div style={{ margin: "auto", textAlign: "center", color: "#64748b", padding: 20 }}><b>Private business messaging</b><p>Choose a conversation or search for a shop to begin.</p></div>}
      </div>
    </div>
    {calls.filter((call) => call.status === "ringing" && call.caller_business_id === activeBusiness.id).map((call) => <div key={call.id} className="sen-card"><b>Calling…</b><p style={{ color: "#64748b" }}>Waiting for the other business to respond.</p><button type="button" onClick={() => void updateCall(call, "cancelled")} disabled={busy}>Cancel invitation</button></div>)}
    {notice && <p className="sen-message" role="status">{notice}</p>}
    {error && <p className="sen-error" role="alert">{error}</p>}
    <p style={{ fontSize: 11, color: "#64748b", margin: 0 }}>SEN AI chat blocks phone-number patterns. Voice-call invitations are ready; live audio still requires Agora credentials and a secure token function.</p>
  </div>;
}
