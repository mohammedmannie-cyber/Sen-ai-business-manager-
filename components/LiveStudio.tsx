"use client";

export default function LiveStudio({ businessId: _businessId }: { businessId: string }) {
  return (
    <section className="sen-card" style={{ marginTop: 12 }}>
      <h2>🎥 Multi-platform Live Studio</h2>
      <p>Connect your social accounts first, then choose the accounts you want to broadcast to.</p>
      <div className="sen-empty-state" style={{ marginTop: 14 }}>
        <b>Platform authorisation is not active yet</b>
        <p>SEN AI will send you to the platform's official sign-in and permission page, then return you here when that provider integration is configured.</p>
        <p><b>No manual RTMP server URL or stream key is required in this studio.</b></p>
      </div>
      <p style={{ fontSize: 12, color: "#64748b" }}>We have temporarily removed manual RTMP destination entry and the Go Live action until secure platform authorisation and broadcast delivery are connected and tested. We will not ask businesses to paste private stream keys into SEN AI.</p>
    </section>
  );
}
