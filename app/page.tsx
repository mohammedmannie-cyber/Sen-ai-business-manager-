"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  Activity, ArrowUpRight, Bell, Bot, CalendarDays, CheckCircle2, ChevronRight,
  CircleHelp, Command, CreditCard, LayoutDashboard, Mail, Menu, MessageCircle,
  Plus, Search, Send, Settings, ShoppingBag, Users, X
} from "lucide-react";

const navItems = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "AI Assistant", icon: Bot },
  { label: "Messages", icon: MessageCircle },
  { label: "Customers", icon: Users },
  { label: "Orders", icon: ShoppingBag },
  { label: "Reports", icon: Activity },
];
type Business = { id: string; name: string; slug: string | null; created_at: string };

function WorkspacePanel() {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(false);

  async function loadBusinesses() {
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) {
        setMessage("Sign in to create and manage your business workspace.");
        return;
      }
      const { data, error: queryError } = await supabase
        .from("businesses")
        .select("id, name, slug, created_at")
        .order("created_at", { ascending: true });
      if (queryError) throw queryError;
      setBusinesses((data ?? []) as Business[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your business workspace.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadBusinesses(); }, []);

  async function createBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const businessName = name.trim();
    if (businessName.length < 2) {
      setError("Enter a business name with at least 2 characters.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Please sign in again before creating a workspace.");
      const { data, error: insertError } = await supabase
        .from("businesses")
        .insert({ name: businessName, owner_id: user.id })
        .select("id, name, slug, created_at")
        .single();
      if (insertError) throw insertError;
      setBusinesses((current) => [...current, data as Business]);
      setName("");
      setShowForm(false);
      setMessage("Your business workspace has been created. Its owner membership was added securely.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your business workspace.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel workspace-panel">
      <div className="panel-heading">
        <div><div className="panel-title">Your business workspaces</div><div className="panel-subtitle">Each business has its own protected workspace and team membership.</div></div>
        <span className="status-pill">{loading ? "Loading" : `${businesses.length} business${businesses.length === 1 ? "" : "es"}`}</span>
      </div>
      {loading ? <div className="empty-note">Loading your secure workspace...</div> : businesses.length > 0 ? (
        <div className="workspace-list">
          {businesses.map((business) => <div className="workspace-business" key={business.id}><div className="workspace-business-icon"><Bot size={17}/></div><div className="workspace-business-copy"><strong>{business.name}</strong><span>Owner workspace · Created {new Date(business.created_at).toLocaleDateString()}</span></div><span className="workspace-secure"><CheckCircle2 size={14}/> Protected</span></div>)}
        </div>
      ) : <div className="empty-note">You have not created a business workspace yet. Start by adding your shop, restaurant, company, or other business.</div>}
      {error && <div className="workspace-error" role="alert">{error}</div>}
      {message && <div className="workspace-success" role="status">{message}</div>}
      {showForm && <form className="workspace-form" onSubmit={createBusiness}><label htmlFor="business-name">Business name</label><input id="business-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Dakar Fresh Market" maxLength={120} required/><div className="workspace-form-actions"><button type="button" className="workspace-cancel" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? "Creating..." : "Create workspace"}</button></div></form>}
      {!showForm && <button className="workspace-add" onClick={() => { setError(""); setMessage(""); setShowForm(true); }}><Plus size={15}/> Add a business workspace</button>}
    </section>
  );
}

const stats = [
  { label: "Total customers", value: "—", note: "Connect your customer data", icon: Users, tint: "#edf1ff", color: "#5572e8" },
  { label: "Messages to review", value: "—", note: "Your inbox will appear here", icon: Mail, tint: "#e9f8f3", color: "#1a9d78" },
  { label: "Orders this month", value: "—", note: "Track orders in one place", icon: ShoppingBag, tint: "#fff4e9", color: "#df9349" },
  { label: "Tasks completed", value: "—", note: "Your activity will appear here", icon: CheckCircle2, tint: "#f3edff", color: "#8962d8" },
];

export default function Home() {
  const [active, setActive] = useState("Overview");
  const [prompt, setPrompt] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const choose = (label: string) => { setActive(label); setMobileOpen(false); if (label !== "Overview") setNotice(label + " workspace is being prepared. Connect your business data to activate it."); else setNotice(""); };
  const ask = () => { if (!prompt.trim()) return; setNotice("AI connection is not configured yet. Your request is ready for the next setup step."); setPrompt(""); };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Bot size={23} strokeWidth={2.2}/></div>
          <div><div className="brand-name">SEN AI</div><div className="brand-sub">BUSINESS MANAGER</div></div>
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="nav-list">
          {navItems.map(({label,icon:Icon}) => <button key={label} onClick={() => choose(label)} className={`nav-item ${active===label?"active":""}`}><span className="nav-icon"><Icon size={17}/></span>{label}</button>)}
        </nav>
        <div className="nav-label" style={{marginTop:20}}>PREFERENCES</div>
        <nav className="nav-list">
          <button className="nav-item" onClick={() => choose("Settings")}><span className="nav-icon"><Settings size={17}/></span>Settings</button>
          <button className="nav-item" onClick={() => choose("Help & support")}><span className="nav-icon"><CircleHelp size={17}/></span>Help &amp; support</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="plan-card"><strong>Your workspace is ready</strong><p>Connect your business information to let SEN AI understand how your business works.</p><button className="plan-link" onClick={() => choose("Settings")}>Set up business <ArrowUpRight size={12}/></button></div>
          <div className="profile"><div className="avatar">S</div><div><div className="profile-name">Business owner</div><div className="profile-role">Workspace administrator</div></div></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="crumb"><span>Workspace</span><span style={{padding:"0 8px"}}>/</span><b>{active}</b></div>
          <div className="top-actions">
            <div className="date-chip"><CalendarDays size={13} style={{display:"inline",marginRight:7,verticalAlign:"-2px"}}/>Your business workspace</div>
            <button className="icon-button" aria-label="Search" onClick={() => setNotice("Search will be available when your business data is connected.")}><Search size={17}/></button>
            <button className="icon-button" aria-label="Notifications" onClick={() => setNotice("You have no notifications yet.")}><Bell size={17}/><span className="notification-dot"/></button>
            <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen?<X size={18}/>:<Menu size={18}/>}</button>
          </div>
        </header>

        {mobileOpen && <div className="panel" style={{marginBottom:18}}><div className="nav-list">{navItems.map(({label,icon:Icon})=><button key={label} onClick={()=>choose(label)} className="nav-item" style={{color:"#42516a"}}><Icon size={17}/>{label}</button>)}</div></div>}

        <section className="page-heading">
          <div><div className="eyebrow">YOUR BUSINESS AT A GLANCE</div><h1>Good day. Welcome back.</h1><div className="subheading">Here is your business workspace. Your data will appear as you connect your tools.</div></div>
          <button className="primary-button" onClick={() => choose("Settings")}><Plus size={15} style={{display:"inline",marginRight:6,verticalAlign:"-3px"}}/>Set up your business</button>
        </section>

        {notice && <div role="status" className="panel" style={{padding:"12px 15px",fontSize:12,color:"#53658a",background:"#f0f4ff",borderColor:"#dce5ff",marginBottom:17}}>{notice}<button onClick={()=>setNotice("")} style={{float:"right",border:0,background:"transparent",color:"#53658a"}} aria-label="Dismiss"><X size={14}/></button></div>}

        <WorkspacePanel />\n\n        <section className="stats-grid">
          {stats.map(({label,value,note,icon:Icon,tint,color})=><div className="stat-card" key={label}><div className="stat-top"><span className="stat-label">{label}</span><span className="stat-icon" style={{background:tint,color}}><Icon size={16}/></span></div><div className="stat-value">{value}</div><div className="stat-foot">{note}</div></div>)}
        </section>

        <div className="content-grid">
          <div>
            <section className="panel assistant-panel">
              <div className="assistant-top"><div className="robot"><Bot size={25}/></div><div><div className="assistant-title">Meet your SEN AI assistant</div><div className="online">● Workspace assistant ready</div></div></div>
              <p className="assistant-copy">Ask questions about your business, prepare customer replies, organize daily work, and understand what needs your attention. Your assistant will use your verified business information.</p>
              <div className="prompt-row"><input className="prompt-input" value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")ask()}} placeholder="Ask SEN AI about your business..."/><button className="send-button" onClick={ask} aria-label="Send message"><Send size={16}/></button></div>
              <div className="quick-prompts"><button onClick={()=>setPrompt("Help me organize today's tasks")}>Organize my day</button><button onClick={()=>setPrompt("Help me reply to a customer")}>Reply to a customer</button><button onClick={()=>setPrompt("Summarize my business activity")}>Business summary</button></div>
            </section>

            <section className="panel">
              <div className="panel-heading"><div><div className="panel-title">Recent activity</div><div className="panel-subtitle">A clear view of what is happening in your business</div></div><button className="text-link" onClick={()=>choose("Reports")}>View all <ChevronRight size={13} style={{display:"inline",verticalAlign:"-3px"}}/></button></div>
              <div className="empty-note">Your business activity will appear here when you connect your email, messages, orders, or other business tools. Nothing is being read or sent yet.</div>
            </section>
          </div>

          <div>
            <section className="panel">
              <div className="panel-heading"><div><div className="panel-title">Getting started</div><div className="panel-subtitle">Set up your workspace step by step</div></div><span className="status-pill">0 of 4 done</span></div>
              {["Add your business profile","Confirm products and services","Connect your business email","Choose how AI can assist you"].map((task,i)=><div className="task-row" key={task}><div className="task-left"><span className="task-dot"/>{task}</div><button className="text-link" onClick={()=>choose(i===0?"Settings":"AI Assistant")}>Start <ChevronRight size={12} style={{display:"inline",verticalAlign:"-2px"}}/></button></div>)}
            </section>
            <section className="panel">
              <div className="panel-heading"><div><div className="panel-title">Your business, your control</div><div className="panel-subtitle">Safety comes first</div></div><span style={{color:"#1aa77a"}}><CheckCircle2 size={19}/></span></div>
              <div className="empty-note" style={{paddingTop:0}}>SEN AI will not send customer messages, publish posts, or change business records without the permissions and approval rules you choose.</div>
            </section>
          </div>
        </div>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {[{label:"Home",icon:LayoutDashboard,target:"Overview"},{label:"Assistant",icon:Bot,target:"AI Assistant"},{label:"Messages",icon:MessageCircle,target:"Messages"},{label:"Customers",icon:Users,target:"Customers"},{label:"Settings",icon:Settings,target:"Settings"}].map(({label,icon:Icon,target})=><button key={label} onClick={()=>choose(target)} className={active===target?"active":""}><Icon/><span>{label}</span></button>)}
      </nav>
    </div>
  );
}
