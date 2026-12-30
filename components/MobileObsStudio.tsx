"use client";

import { useEffect, useRef, useState } from "react";

/**
 * SEN AI Global Studio input panel.
 * Phone mode provides a real local camera/microphone preview.
 * OBS mode presents the setup handoff; publishing must be wired to the configured
 * ingest provider before this panel can start a public broadcast.
 */
export default function MobileObsStudio({ isAdmin }: { isAdmin: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [mode, setMode] = useState<"phone" | "obs">("phone");
  const [previewOn, setPreviewOn] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function startPhonePreview() {
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is unavailable. Open SEN AI over HTTPS on a supported phone or browser.");
      }
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: true,
      });
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = media;
      if (videoRef.current) {
        videoRef.current.srcObject = media;
        await videoRef.current.play();
      }
      setPreviewOn(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not access camera and microphone. Check browser permissions.");
    }
  }

  function stopPhonePreview() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setPreviewOn(false);
  }

  if (!isAdmin) return null;

  return (
    <section className="sen-card" style={{ marginTop: 14 }}>
      <h3 style={{ marginTop: 0 }}>🎬 SEN AI Global Studio</h3>
      <p style={{ fontSize: 13, color: "#64748b" }}>
        Choose a phone camera input or connect your desktop OBS Studio.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
        <button type="button" className={mode === "phone" ? "sen-primary" : ""} onClick={() => setMode("phone")}>📱 Phone Studio</button>
        <button type="button" className={mode === "obs" ? "sen-primary" : ""} onClick={() => setMode("obs")}>🖥️ OBS Studio</button>
      </div>
      {mode === "phone" ? (
        <>
          <div style={{ background: "#080b12", borderRadius: 12, overflow: "hidden", aspectRatio: "16 / 9", display: "grid", placeItems: "center" }}>
            <video ref={videoRef} muted playsInline autoPlay style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            {!previewOn && <span style={{ color: "#cbd5e1", padding: 18, textAlign: "center" }}>Camera preview appears here after you grant camera and microphone access.</span>}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            {!previewOn ? <button type="button" className="sen-primary" onClick={() => void startPhonePreview()}>Start camera preview</button> : <button type="button" onClick={stopPhonePreview}>Stop preview</button>}
          </div>
          <small style={{ display: "block", color: "#64748b", marginTop: 8 }}>This currently tests your local camera and microphone only; it does not publish to viewers.</small>
        </>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          <p style={{ margin: 0 }}>On your computer, open OBS Studio and set its stream service to a SEN AI-compatible custom RTMP ingest host.</p>
          <ol style={{ paddingLeft: 22, margin: 0, lineHeight: 1.7 }}>
            <li>Choose <b>Settings → Stream</b> in OBS.</li>
            <li>Select <b>Custom</b> service.</li>
            <li>Enter the ingest server URL and stream key supplied by SEN AI’s configured broadcast provider.</li>
            <li>Apply settings, check your audio/video, then use the SEN AI admin Go Live control when provider publishing is connected.</li>
          </ol>
          <p style={{ fontSize: 12, color: "#b45309", margin: 0 }}>The ingest URL and stream key are not available until a streaming host is configured. Never share a stream key publicly.</p>
        </div>
      )}
      {error && <p className="sen-error" role="alert">{error}</p>}
    </section>
  );
}
