"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ShopVerificationAdmin from "@/components/ShopVerificationAdmin";
import IdentityVerification from "@/components/IdentityVerification";
import AdminOperations from "@/components/AdminOperations";

type Section =
  | "Overview" | "Users" | "Business Verification" | "Reports & Bans"
  | "Chats" | "Orders" | "Cheat Detection" | "Live Streaming"
  | "Programmes & Events" | "Payments" | "Activity & Audit Logs"
  | "Settings & Admin Permissions";

const sections: { name: Section; icon: string; detail: string }[] = [
  { name: "Overview", icon: "▦", detail: "Platform activity and operational health" },
  { name: "Users", icon: "♙", detail: "Accounts, access and account status" },
  { name: "Business Verification", icon: "✓", detail: "Identity, shop evidence and approval queue" },
  { name: "Reports & Bans", icon: "⚑", detail: "Reported content, accounts and enforcement" },
  { name: "Chats", icon: "▤", detail: "Reported conversations and messaging safety" },
  { name: "Orders", icon: "▣", detail: "Order tracking, complaints and disputes" },
  { name: "Cheat Detection", icon: "⌕", detail: "Suspicious activity and fraud investigations" },
  { name: "Live Streaming", icon: "◉", detail: "Agora broadcasts, viewers and live moderation" },
  { name: "Programmes & Events", icon: "▣", detail: "Review and publish submitted programmes" },
  { name: "Payments", icon: "＄", detail: "Payment status, refunds and financial review" },
  { name: "Activity & Audit Logs", icon: "≡", detail: "Administrator actions and review history" },
  { name: "Settings & Admin Permissions", icon: "⚙", detail: "Staff roles, permissions and platform settings" },
];

function isAdmin(user: { email?: string | null; app_metadata?: Record<string, unknown> | null }) {
  return user.email?.trim().toLowerCase() === "info@nexoranews.world" || user.app_metadata?.role === "admin";
}

type Metric = { label: string; value: string; note: string; tone: string };

export default function AdminDashboard() {
  const db = useMemo(() => createClient(), []);
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const [active, setActive] = useState<Section>("Overview");
  const [search, setSearch] = useState("");
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [loadError, setLoadError] = useState("");
  const [adminEmail, setAdminEmail] = useState("");

  useEffect(() => {
    let alive = true;
    async function start() {
      const { data: { user }, error } = await db.auth.getUser();
      if (!alive) return;
      if (error || !user) {
        router.replace("/login");
        return;
      }
      if (!isAdmin(user)) {
        setChecking(false);
        setAuthorized(false);
        return;
      }
      setAdminEmail(user.email ?? "Administrator");
      setAuthorized(true);
      const results = await Promise.all([
        db.from("businesses").select("id", { count: "exact", head: true }),
        db.from("business_orders").select("id", { count: "exact", head: true }),
        db.from("upcoming_programmes").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
      ]);
      if (!alive) return;
      const [businesses, orders, programmes] = results;
      const failures = results.filter(result => result.error);
      if (failures.length) setLoadError("Some dashboard totals could not be loaded with the current database permissions or available tables.");
      setMetrics([
        { label: "Businesses", value: businesses.error ? "—" : String(businesses.count ?? 0), note: "Registered business workspaces", tone: "blue" },
        { label: "Orders", value: orders.error ? "—" : String(orders.count ?? 0), note: "Orders recorded in SEN AI", tone: "green" },
        { label: "Programmes awaiting review", value: programmes.error ? "—" : String(programmes.count ?? 0), note: "Submissions marked pending review", tone: "orange" },
        { label: "Live broadcasts", value: "Not connected", note: "Agora live operations are a later roadmap phase", tone: "purple" },
      ]);
      setChecking(false);
    }
    void start();
    return () => { alive = false; };
  }, [db, router]);

  async function logout() {
    await db.auth.signOut();
    router.replace("/login");
  }

  if (checking) return <main className="sen-admin-loading">SEN AI · Checking administrator access…</main>;
  if (!authorized) return <main className="sen-admin-loading"><h2>Administrator access required</h2><p>This area is restricted to authorised administrators.</p><button onClick={() => router.replace("/")}>Return to SEN AI</button></main>;

  const current = sections.find(item => item.name === active)!;
  const filtered = sections.filter(item => item.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <main className="sen-admin-shell">
      <aside className="sen-admin-sidebar">
        <div className="sen-admin-brand"><span className="sen-admin-mark">S</span><span><b>SEN AI</b><small>ADMINISTRATION</small></span></div>
        <div className="sen-admin-nav-label">WORKSPACE</div>
        <nav aria-label="Admin dashboard sections">
          {sections.map(item => (
            <button key={item.name} type="button" className={active === item.name ? "active" : ""} onClick={() => setActive(item.name)}>
              <span className="sen-admin-nav-icon">{item.icon}</span><span>{item.name}</span>
            </button>
          ))}
        </nav>
        <div className="sen-admin-sidebar-bottom"><span className="sen-admin-status-dot"/> Admin access active <button type="button" onClick={() => router.push("/")}>Business app ↗</button></div>
      </aside>

      <section className="sen-admin-content">
        <header className="sen-admin-topbar">
          <div className="sen-admin-breadcrumb">SEN AI <span>/</span> Administration <span>/</span> <b>{active}</b></div>
          <div className="sen-admin-top-actions">
            <label className="sen-admin-search"><span>⌕</span><input aria-label="Search admin sections" placeholder="Search admin sections…" value={search} onChange={event => setSearch(event.target.value)}/></label>
            <div className="sen-admin-profile"><span className="sen-admin-avatar">A</span><span><b>Administrator</b><small>{adminEmail}</small></span></div>
            <button className="sen-admin-logout" type="button" onClick={() => void logout()}>Sign out</button>
          </div>
        </header>

        {search && <div className="sen-admin-search-results"><b>Matching sections</b>{filtered.length ? filtered.map(item => <button key={item.name} onClick={() => { setActive(item.name); setSearch(""); }}>{item.name}</button>) : <span>No matching section.</span>}</div>}

        <div className="sen-admin-page-heading"><div><div className="sen-admin-eyebrow">SEN AI CONTROL CENTRE</div><h1>{active}</h1><p>{current.detail}</p></div><span className="sen-admin-live-pill"><i/> SECURE ADMIN AREA</span></div>

        {active === "Overview" ? (
          <>
            <div className="sen-admin-metrics">
              {metrics.map(metric => <article className={`sen-admin-metric ${metric.tone}`} key={metric.label}><div>{metric.label}</div><strong>{metric.value}</strong><small>{metric.note}</small></article>)}
            {!metrics.length && <article className="sen-admin-metric"><div>Loading platform totals</div><strong>…</strong><small>Reading available SEN AI records</small></article>}
          </div>
          {loadError && <p className="sen-admin-notice">{loadError}</p>}
          <div className="sen-admin-panels">
            <article className="sen-admin-panel"><div className="sen-admin-panel-heading"><div><h2>Administration work queue</h2><p>Choose a section to review its records and take authorised action.</p></div><span>12 AREAS</span></div>
              <div className="sen-admin-quick-grid">{sections.slice(1).map(item => <button key={item.name} onClick={() => setActive(item.name)}><span>{item.icon}</span><b>{item.name}</b><small>{item.detail}</small><em>Open section →</em></button>)}</div>
            </article>
            <article className="sen-admin-panel sen-admin-principles"><h2>Platform operating rules</h2><ul><li>Business verification must be approved before restricted business features are enabled.</li><li>Live streaming is native SEN AI Live, powered by Agora, with built-in SEN AI chat.</li><li>No user video uploads or recorded-video playback are included in this roadmap.</li><li>Payment, security, policy and applicable legal reviews precede public launch.</li></ul></article>
          </div>
          </>
        ) : active === "Business Verification" ? (
          <div className="sen-admin-verification-stack"><div className="sen-admin-panel"><div className="sen-admin-panel-heading"><div><h2>Shop location verification</h2><p>Review storefront photo and GPS evidence. This is separate from identity approval.</p></div></div><ShopVerificationAdmin/></div><div className="sen-admin-panel"><div className="sen-admin-panel-heading"><div><h2>Identity verification</h2><p>Review ID front, ID back and live selfie evidence. Approvals generate the private owner certificate.</p></div></div><IdentityVerification businessId="" businessName="" isAdmin={true} ownerId=""/></div></div>
        ) : active === "Reports & Bans" || active === "Chats" || active === "Orders" || active === "Payments" || active === "Activity & Audit Logs" ? (
          <AdminOperations section={active}/>
        ) : (
          <article className="sen-admin-panel sen-admin-coming">
            <span className="sen-admin-coming-icon">{current.icon}</span>
            <h2>{active}</h2>
            <p>This section is included in the Admin Dashboard structure. Its data connection, permissions and actions must be implemented and tested in its roadmap phase before it is presented as operational.</p>
            {active === "Live Streaming" && <div className="sen-admin-info"><b>Agreed live-streaming design</b><span>Native SEN AI Live using Agora · Built-in live chat · Verified eligible business hosts · Admin monitoring and emergency moderation.</span><small>Not connected yet. No stream controls are shown as active.</small></div>}
            {active === "Reports & Bans" && <div className="sen-admin-info"><b>Moderation scope</b><span>Reports about accounts, shops, products, customer messages and live broadcasts; review decisions and audit history.</span></div>}
            {active === "Orders" && <div className="sen-admin-info"><b>Order operations</b><span>Order tracking, customer complaints, delivery status, suspicious orders and dispute review.</span></div>}
            {active === "Payments" && <div className="sen-admin-info"><b>Payment readiness</b><span>Payment records, transaction status, failed payments, refunds and financial reconciliation.</span></div>}
          </article>
        )}
        <footer className="sen-admin-footer">SEN AI · Administration · Access and actions must remain protected by backend permissions and audit records.</footer>
      </section>
    </main>
  );
}
