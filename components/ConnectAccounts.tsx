"use client";

const providers = [
  { name: "LinkedIn", mark: "in", color: "#0a66c2" },
  { name: "WhatsApp", mark: "W", color: "#1db954" },
  { name: "Telegram", mark: "T", color: "#229ed9" },
  { name: "Instagram", mark: "I", color: "#c13584" },
  { name: "Facebook", mark: "F", color: "#1877f2", beta: true },
  { name: "Google Messages", mark: "GM", color: "#1a73e8", beta: true },
  { name: "Google", mark: "G", color: "#ea4335" },
  { name: "Outlook", mark: "O", color: "#0078d4" },
  { name: "IMAP", mark: "IM", color: "#2563eb" },
];

export default function ConnectAccounts() {
  return (
    <section className="sen-card sen-connect-accounts">
      <h1>Connect an account</h1>
      <p>Choose a provider to get started.</p>
      <div className="sen-connect-provider-list">
        {providers.map((provider) => (
          <div className="sen-connect-provider" key={provider.name}>
            <span className="sen-connect-provider-mark" style={{ background: provider.color }}>{provider.mark}</span>
            <strong>{provider.name}{provider.beta && <small> Beta</small>}</strong>
            <button type="button" disabled aria-label={`Connect ${provider.name} — coming soon`}>Connect</button>
          </div>
        ))}
      </div>
      <p className="sen-connect-note">Account connections will be available after identity and shop verification.</p>
    </section>
  );
}
