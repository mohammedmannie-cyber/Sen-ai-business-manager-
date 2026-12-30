"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Programme = {
  id: string;
  business_id: string;
  title: string;
  description: string;
  poster_url: string | null;
  starts_at: string;
  stream_url: string | null;
  status: "draft" | "pending_review" | "published" | "rejected" | "cancelled";
};

export default function ProgrammeSubmission({ businessId, isAdmin = false }: { businessId: string; isAdmin?: boolean }) {
  const db = createClient();
  const [items, setItems] = useState<Programme[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [streamUrl, setStreamUrl] = useState("");
  const [poster, setPoster] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    let query = db.from("upcoming_programmes")
      .select("id,business_id,title,description,poster_url,starts_at,stream_url,status")
      .order("created_at", { ascending: false });
    if (!isAdmin) query = query.eq("business_id", businessId);
    const { data, error: queryError } = await query;
    if (queryError) setError(queryError.message);
    else setItems((data ?? []) as Programme[]);
    setLoading(false);
  }

  useEffect(() => { void load(); }, [businessId, isAdmin]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data: { user }, error: authError } = await db.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Please sign in again.");
      if (new Date(startsAt).getTime() <= Date.now()) throw new Error("Choose a future date and time.");
      let normalizedStreamUrl: string | null = null;
      if (streamUrl.trim()) {
        const parsed = new URL(streamUrl.trim());
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Use a valid HTTP or HTTPS programme link.");
        normalizedStreamUrl = parsed.toString();
      }
      let posterUrl: string | null = null;
      if (poster) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(poster.type)) throw new Error("Poster must be JPG, PNG, or WebP.");
        if (poster.size > 10 * 1024 * 1024) throw new Error("Poster must be 10 MB or smaller.");
        const safeName = poster.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${businessId}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await db.storage.from("programme-posters").upload(path, poster, { contentType: poster.type, upsert: false });
        if (uploadError) throw uploadError;
        posterUrl = db.storage.from("programme-posters").getPublicUrl(path).data.publicUrl;
      }
      const { error: insertError } = await db.from("upcoming_programmes").insert({
        business_id: businessId,
        title: title.trim(),
        description: description.trim(),
        poster_url: posterUrl,
        starts_at: new Date(startsAt).toISOString(),
        stream_url: normalizedStreamUrl,
        status: "pending_review",
        created_by: user.id,
      });
      if (insertError) throw insertError;
      setNotice("Your programme has been submitted. It will appear publicly after admin approval.");
      setTitle("");
      setDescription("");
      setStartsAt("");
      setStreamUrl("");
      setPoster(null);
      const fileInput = document.getElementById("programme-poster-upload") as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit programme.");
    } finally {
      setBusy(false);
    }
  }

  async function review(item: Programme, status: "published" | "rejected") {
    setBusy(true);
    setError("");
    setNotice("");
    const { error: updateError } = await db.from("upcoming_programmes")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", item.id)
      .eq("status", "pending_review");
    if (updateError) setError(updateError.message);
    else {
      setNotice(status === "published" ? "Programme approved and published." : "Programme rejected.");
      await load();
    }
    setBusy(false);
  }

  return (
    <section className="sen-card" style={{ marginTop: 14 }}>
      <h2>📅 Upcoming Programmes</h2>
      {isAdmin ? (
        <p>Review business submissions before they appear in the public Programmes Feed.</p>
      ) : (
        <p>Announce an upcoming event or live programme. Your submission will be reviewed before it becomes public.</p>
      )}
      {error && <p className="sen-error" role="alert">{error}</p>}
      {notice && <p className="sen-message" role="status">{notice}</p>}
      {!isAdmin && (
        <form onSubmit={submit} style={{ display: "grid", gap: 10, padding: 14, border: "1px solid #dbe4ee", borderRadius: 14, background: "#f8fafc", marginBottom: 16 }}>
          <h3 style={{ margin: "0 0 4px" }}>Publish an Upcoming Programme</h3>
          <input aria-label="Programme title" placeholder="Programme title" value={title} onChange={e => setTitle(e.target.value)} required minLength={3} maxLength={180} />
          <textarea aria-label="Programme description" placeholder="Description / announcement" value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={5000} />
          <label style={{ fontSize: 13, fontWeight: 600 }}>Programme date and time
            <input aria-label="Programme date and time" type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} required min={new Date().toISOString().slice(0, 16)} style={{ display: "block", width: "100%", marginTop: 6 }} />
          </label>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Programme poster (JPG, PNG, WebP; max 10 MB)
            <input id="programme-poster-upload" aria-label="Upload programme poster" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setPoster(e.target.files?.[0] ?? null)} style={{ display: "block", width: "100%", marginTop: 6 }} />
          </label>
          <input aria-label="Programme information or stream link" type="url" placeholder="Programme information / stream link (optional)" value={streamUrl} onChange={e => setStreamUrl(e.target.value)} />
          <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>Your programme stays private to you and the review team until it is approved.</p>
          <button type="submit" className="sen-primary" disabled={busy || !title.trim() || !startsAt}>{busy ? "Submitting…" : "Submit for Admin Approval"}</button>
        </form>
      )}
      <h3>{isAdmin ? "Submissions awaiting review" : "Your programme submissions"}</h3>
      {loading ? <p>Loading submissions…</p> : items.length === 0 ? (
        <div className="sen-empty-state"><b>{isAdmin ? "No pending submissions" : "No programmes submitted yet"}</b><p>{isAdmin ? "New business submissions will appear here for review." : "Your submitted programmes and their review status will appear here."}</p></div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {items.filter(item => !isAdmin || item.status === "pending_review").map(item => (
            <article key={item.id} style={{ border: "1px solid #e2e8f0", borderRadius: 14, overflow: "hidden", background: "#fff" }}>
              {item.poster_url && <img src={item.poster_url} alt={item.title + " poster"} loading="lazy" style={{ width: "100%", maxHeight: 220, objectFit: "cover" }} />}
              <div style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                  <h4 style={{ margin: 0 }}>{item.title}</h4>
                  <small style={{ fontWeight: 700 }}>{item.status.replace("_", " ")}</small>
                </div>
                {item.description && <p style={{ whiteSpace: "pre-wrap" }}>{item.description}</p>}
                <p style={{ fontWeight: 700, color: "#1457e8" }}>🗓 {new Date(item.starts_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p>
                {item.stream_url && <a href={item.stream_url} target="_blank" rel="noreferrer">Programme information / stream link ↗</a>}
                {isAdmin && item.status === "pending_review" && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                    <button type="button" className="sen-primary" disabled={busy} onClick={() => void review(item, "published")}>Approve & Publish</button>
                    <button type="button" disabled={busy} onClick={() => void review(item, "rejected")}>Reject</button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
