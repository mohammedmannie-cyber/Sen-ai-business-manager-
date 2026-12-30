"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { Room, RoomEvent, Track, VideoPresets } from "livekit-client";

type LiveSettings = {
  business_id: string;
  title: string;
  is_live: boolean;
};
type Comment = {
  id: string;
  user_id: string;
  display_name: string;
  message: string;
  parent_id: string | null;
  created_at: string;
};
type ObsConnection = { ingressId: string; serverUrl: string; streamKey: string };

function attachLiveKitTrack(track: any, videoContainer: HTMLDivElement | null, audioContainer: HTMLDivElement | null, muted = false) {
  const element = track.attach() as HTMLMediaElement;
  element.autoplay = true;
  if (element instanceof HTMLVideoElement) {
    element.playsInline = true;
    element.muted = muted;
    element.style.width = "100%";
    element.style.height = "100%";
    element.style.objectFit = "contain";
    videoContainer?.replaceChildren(element);
  } else {
    element.muted = muted;
    element.style.display = "none";
    audioContainer?.appendChild(element);
  }
  void element.play().catch(() => undefined);
  return element;
}

export default function LiveTV({
  businessId,
  ownerId,
  isAdmin,
}: {
  businessId: string;
  ownerId: string;
  isAdmin: boolean;
}) {
  const db = createClient();
  const hostRoomRef = useRef<Room | null>(null);
  const viewerRoomRef = useRef<Room | null>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<LiveSettings | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [title, setTitle] = useState("SEN AI Live TV");
  const [userId, setUserId] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [obsInfo, setObsInfo] = useState<ObsConnection | null>(null);
  const [studioMode, setStudioMode] = useState<"phone" | "obs">("phone");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function invokeStudio(action: string, extra: Record<string, unknown> = {}) {
    const { data, error: invokeError } = await db.functions.invoke("livekit-studio", {
      body: { action, businessId, ...extra },
    });
    if (invokeError) throw invokeError;
    if (data?.error) throw new Error(String(data.error));
    return data as Record<string, any>;
  }

  async function load() {
    const [{ data: stream, error: streamError }, { data: rows, error: commentsError }, { data: userResult }] = await Promise.all([
      db.from("live_tv_public_streams")
        .select("business_id,title,is_live")
        .eq("business_id", businessId).maybeSingle(),
      db.from("live_tv_comments")
        .select("id,user_id,display_name,message,parent_id,created_at")
        .eq("business_id", businessId).order("created_at", { ascending: true }).limit(120),
      db.auth.getUser(),
    ]);
    if (streamError) setError(streamError.message);
    if (commentsError) setError(commentsError.message);
    const currentUser = userResult?.user;
    if (currentUser) {
      setUserId(currentUser.id);
      setCanManage(isAdmin || currentUser.id === ownerId);
    }
    if (stream) {
      const value = stream as LiveSettings;
      setSettings(value);
      setTitle(value.title || "SEN AI Live TV");
    } else {
      setSettings(null);
    }
    setComments((rows ?? []) as Comment[]);
  }

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data: business } = await db.from("businesses")
        .select("identity_verification_status,shop_verification_status")
        .eq("id", businessId).maybeSingle();
      if (alive) setVerified(
        business?.identity_verification_status === "verified" &&
        business?.shop_verification_status === "verified"
      );
      await load();
    })();
    const channel = db.channel("sen-ai-live-" + businessId)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "live_tv_comments",
        filter: "business_id=eq." + businessId,
      }, (payload) => {
        if (payload.eventType === "INSERT") {
          const item = payload.new as Comment;
          setComments((current) => current.some((row) => row.id === item.id) ? current : [...current, item].slice(-120));
        }
      })
      .subscribe();
    return () => {
      alive = false;
      void db.removeChannel(channel);
      void hostRoomRef.current?.disconnect();
      void viewerRoomRef.current?.disconnect();
      hostRoomRef.current = null;
      viewerRoomRef.current = null;
    };
  }, [businessId, ownerId, isAdmin]);

  useEffect(() => {
    let active = true;
    const refreshPublicStream = async () => {
      const { data, error: streamError } = await db.from("live_tv_public_streams")
        .select("business_id,title,is_live")
        .eq("business_id", businessId).maybeSingle();
      if (!active || streamError) return;
      setSettings(data ? data as LiveSettings : null);
      if (data?.title) setTitle((current) => current === "SEN AI Live TV" ? data.title : current);
    };
    const timer = window.setInterval(() => { void refreshPublicStream(); }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [businessId]);

  async function syncBroadcastStatus() {
    const result = await invokeStudio("sync_status");
    if (typeof result.isLive === "boolean") {
      setSettings((current) => current ? { ...current, is_live: result.isLive } : current);
    }
    return Boolean(result.isLive);
  }

  useEffect(() => {
    if (!broadcasting && !obsInfo) return;
    const timer = window.setInterval(() => {
      void syncBroadcastStatus().catch((e) => setError(e instanceof Error ? e.message : "Could not check broadcast status."));
    }, 3000);
    return () => window.clearInterval(timer);
  }, [broadcasting, obsInfo, businessId]);

  useEffect(() => {
    if (!settings?.is_live || hostRoomRef.current || viewerRoomRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const credentials = await invokeStudio("viewer_token");
        const room = new Room({ adaptiveStream: true, dynacast: true });
        room.on(RoomEvent.TrackSubscribed, (track) => {
          if (!cancelled) attachLiveKitTrack(track, playerRef.current, audioRef.current, false);
        });
        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          track.detach().forEach((element) => element.remove());
        });
        await room.connect(credentials.wsUrl, credentials.token);
        if (cancelled) {
          await room.disconnect();
          return;
        }
        viewerRoomRef.current = room;
        for (const participant of room.remoteParticipants.values()) {
          for (const publication of participant.trackPublications.values()) {
            if (publication.track) attachLiveKitTrack(publication.track, playerRef.current, audioRef.current, false);
          }
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not connect to the live broadcast.");
      }
    })();
    return () => {
      cancelled = true;
      void viewerRoomRef.current?.disconnect();
      viewerRoomRef.current = null;
      playerRef.current?.replaceChildren();
      audioRef.current?.replaceChildren();
    };
  }, [settings?.is_live, businessId]);

  async function startPhoneBroadcast() {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const credentials = await invokeStudio("host_token", { title });
      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
      });
      hostRoomRef.current = room;
      room.on(RoomEvent.TrackSubscribed, (track) => {
        attachLiveKitTrack(track, playerRef.current, audioRef.current, true);
      });
      await room.connect(credentials.wsUrl, credentials.token);
      await room.localParticipant.setCameraEnabled(true);
      await room.localParticipant.setMicrophoneEnabled(true);
      const camera = room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (!camera?.track) throw new Error("Camera did not start. Check browser camera permission and try again.");
      attachLiveKitTrack(camera.track, playerRef.current, audioRef.current, true);
      hostRoomRef.current = room;
      setBroadcasting(true);
      setSettings((current) => ({
        business_id: businessId,
        title: title.trim() || current?.title || "SEN AI Live TV",
        is_live: false,
      }));
      setNotice("Phone is connected. SEN AI will show LIVE after the server confirms your audio/video tracks.");
      await syncBroadcastStatus().catch(() => undefined);
    } catch (e) {
      await hostRoomRef.current?.disconnect();
      hostRoomRef.current = null;
      setBroadcasting(false);
      try { await invokeStudio("end_broadcast"); } catch { /* clean up a partially started room */ }
      setError(e instanceof Error ? e.message : "Could not start the phone broadcast.");
    } finally {
      setBusy(false);
    }
  }

  async function createObsConnection() {
    if (busy) return;
    setBusy(true); setError(""); setNotice(""); setObsInfo(null);
    try {
      const result = await invokeStudio("create_obs_ingress", { title });
      setObsInfo({ ingressId: result.ingressId, serverUrl: result.serverUrl, streamKey: result.streamKey });
      setNotice("Private OBS ingest details are ready. Enter them in OBS, then start streaming from your computer.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the OBS connection.");
    } finally {
      setBusy(false);
    }
  }

  async function endBroadcast() {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const host = hostRoomRef.current;
      hostRoomRef.current = null;
      if (host) {
        for (const publication of host.localParticipant.trackPublications.values()) publication.track?.stop();
        await host.disconnect();
      }
      await invokeStudio("end_broadcast", { title });
      setBroadcasting(false);
      setObsInfo(null);
      setSettings((current) => current ? { ...current, is_live: false } : current);
      playerRef.current?.replaceChildren();
      audioRef.current?.replaceChildren();
      setNotice("Broadcast ended.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not end the broadcast.");
    } finally {
      setBusy(false);
    }
  }

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(label + " copied.");
    } catch {
      setError("Clipboard access was blocked. Select and copy the value manually.");
    }
  }

  async function sendComment(e: FormEvent) {
    e.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { data: { user }, error: authError } = await db.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Please sign in to comment.");
      const displayName = String(user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Viewer").slice(0, 60);
      const { data, error: insertError } = await db.from("live_tv_comments").insert({
        business_id: businessId,
        user_id: user.id,
        display_name: displayName,
        message,
        parent_id: replyTo?.id ?? null,
      }).select("id,user_id,display_name,message,parent_id,created_at").single();
      if (insertError) throw insertError;
      const item = data as Comment;
      setComments((current) => current.some((row) => row.id === item.id) ? current : [...current, item]);
      setDraft("");
      setReplyTo(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send comment.");
    } finally {
      setBusy(false);
    }
  }

  const roots = comments.filter((item) => !item.parent_id);
  const canStart = canManage && verified;
  const isLive = Boolean(settings?.is_live);

  return (
    <section className="sen-card" style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>{settings?.title || "Live TV"}</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {isLive && <button type="button" onClick={() => void copyValue(window.location.origin + "/live/" + businessId, "Public live link")} style={{ fontSize: 12, padding: "6px 9px" }}>Copy public link</button>}
          <span style={{ fontSize: 12, fontWeight: 800, color: isLive ? "#dc2626" : "#64748b" }}>{isLive ? "● LIVE" : "OFFLINE"}</span>
        </div>
      </div>
      <div style={{ width: "100%", aspectRatio: "16 / 9", minHeight: 190, background: "#080b12", borderRadius: 14, overflow: "hidden", display: "grid", placeItems: "center", color: "#fff", position: "relative" }}>
        <div ref={playerRef} style={{ width: "100%", height: "100%", display: "grid", placeItems: "center" }}>
          {!isLive && !broadcasting && <div style={{ padding: 20, textAlign: "center" }}><b>No live broadcast right now</b><p style={{ color: "#cbd5e1", fontSize: 13, margin: "8px auto 0", maxWidth: 420 }}>When a verified business starts a broadcast, viewers around the world can watch here.</p></div>}
          {broadcasting && !isLive && <p style={{ color: "#cbd5e1", padding: 18, textAlign: "center" }}>Connecting your live audio and video…</p>}
        </div>
        <div ref={audioRef} aria-hidden="true" />
      </div>
      {isLive && <p style={{ margin: "8px 2px 0", fontSize: 12, color: "#64748b" }}>Live video and audio are delivered through SEN AI Global Studio. If your phone blocks autoplay sound, tap the video controls.</p>}

      {canManage && (
        <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12, marginTop: 12 }}>
          <h3 style={{ margin: "0 0 8px" }}>SEN AI Global Studio</h3>
          <p style={{ margin: "0 0 10px", color: "#64748b", fontSize: 13 }}>Host from your phone or connect OBS on your computer. One business can run one broadcast at a time.</p>
          {!verified && <p className="sen-error" role="alert">Go Live is locked until both identity verification and shop verification are approved. Admin accounts cannot bypass this requirement.</p>}
          <input aria-label="Broadcast title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Broadcast title" style={{ width: "100%", marginBottom: 10 }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <button type="button" className={studioMode === "phone" ? "sen-primary" : ""} onClick={() => setStudioMode("phone")}>Phone Studio</button>
            <button type="button" className={studioMode === "obs" ? "sen-primary" : ""} onClick={() => setStudioMode("obs")}>OBS Studio</button>
          </div>
          {studioMode === "phone" ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {!broadcasting ? <button type="button" className="sen-primary" disabled={!canStart || busy || isLive} onClick={() => void startPhoneBroadcast()}>{busy ? "Connecting…" : "Go Live from Phone"}</button> : <button type="button" disabled={busy} onClick={() => void endBroadcast()}>{busy ? "Ending…" : "End Broadcast"}</button>}
              <small style={{ color: "#64748b" }}>Camera and microphone permissions are requested when you start.</small>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 9 }}>
              {!obsInfo ? <button type="button" className="sen-primary" disabled={!canStart || busy || isLive} onClick={() => void createObsConnection()}>{busy ? "Preparing OBS…" : "Create OBS Connection"}</button> : (
                <>
                  <p style={{ margin: 0, fontSize: 13 }}>In OBS, choose <b>Settings → Stream → Custom</b>, then enter these private connection details:</p>
                  <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 700 }}>Server URL
                    <input readOnly value={obsInfo.serverUrl} aria-label="OBS server URL" />
                    <button type="button" onClick={() => void copyValue(obsInfo.serverUrl, "Server URL")}>Copy server URL</button>
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 700 }}>Stream key
                    <input readOnly type="password" value={obsInfo.streamKey} aria-label="OBS stream key" />
                    <button type="button" onClick={() => void copyValue(obsInfo.streamKey, "Stream key")}>Copy stream key</button>
                  </label>
                  <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>Keep the stream key private. Start streaming in OBS; SEN AI will mark the broadcast LIVE only after it detects the OBS media tracks.</p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" onClick={() => void syncBroadcastStatus()} disabled={busy}>Check OBS connection</button>
                    <button type="button" onClick={() => void endBroadcast()} disabled={busy}>End Broadcast</button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}><h3 style={{ margin: 0 }}>Live comments</h3><small>{comments.length} recent</small></div>
        <div aria-live="polite" style={{ display: "grid", gap: 9, maxHeight: 320, overflowY: "auto", padding: 10, border: "1px solid #e2e8f0", borderRadius: 12, background: "#f8fafc" }}>
          {!roots.length ? <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>Be the first to join the conversation.</p> : roots.map((item) => (
            <article key={item.id} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, padding: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b style={{ fontSize: 13 }}>{item.display_name}</b><small style={{ color: "#64748b" }}>{new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></div>
              <p style={{ margin: "5px 0 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 14 }}>{item.message}</p>
              {userId && <button type="button" onClick={() => setReplyTo(item)} style={{ marginTop: 6, padding: "3px 8px", fontSize: 12 }}>Reply</button>}
              {comments.filter((reply) => reply.parent_id === item.id).map((reply) => (
                <div key={reply.id} style={{ margin: "8px 0 0 16px", padding: 8, borderLeft: "3px solid #cbd5e1", background: "#f8fafc", borderRadius: 6 }}>
                  <b style={{ fontSize: 12 }}>{reply.display_name}</b>
                  <p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 13 }}>{reply.message}</p>
                </div>
              ))}
            </article>
          ))}
        </div>
        {userId ? (
          <form onSubmit={sendComment} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, marginTop: 9 }}>
            <div style={{ minWidth: 0 }}>
              {replyTo && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#64748b", marginBottom: 4 }}>Replying to {replyTo.display_name}<button type="button" onClick={() => setReplyTo(null)}>Cancel</button></div>}
              <input aria-label={replyTo ? "Write a reply" : "Write a live comment"} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={replyTo ? "Write a reply…" : "Write a comment…"} maxLength={1000} required style={{ width: "100%" }} />
            </div>
            <button className="sen-primary" type="submit" disabled={busy || !draft.trim()} style={{ width: "auto", padding: "10px 14px" }}>{busy ? "Sending…" : "Send"}</button>
          </form>
        ) : (
          <p style={{ margin: "10px 0 0", color: "#64748b", fontSize: 13 }}>Sign in to SEN AI to post a comment or reply. Everyone can watch and read live comments.</p>
        )}
        <small style={{ display: "block", marginTop: 6, color: "#64748b" }}>Comments update live for viewers around the world.</small>
      </div>
      {error && <p className="sen-error" role="alert">{error}</p>}
      {notice && <p className="sen-message" role="status">{notice}</p>}
    </section>
  );
}
