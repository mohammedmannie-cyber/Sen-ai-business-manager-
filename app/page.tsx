"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  Activity, ArrowUpRight, Bell, Bot, CalendarDays, CheckCircle2, ChevronRight,
  CircleHelp, LayoutDashboard, Mail, Menu, MessageCircle,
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


type BusinessProfile = {
  business_id: string;
  industry: string;
  description: string;
  country_code: string;
  currency_code: string;
  timezone: string;
  preferred_language: "fr" | "en" | "wo" | "ar";
  ai_approval_mode: "manual_only" | "draft_for_approval" | "auto_approved_actions";
};

function BusinessProfilePanel() {
  const [businesses, setBusinesses] = useState<{id:string;name:string}[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [profile, setProfile] = useState<Omit<BusinessProfile, "business_id">>({
    industry: "", description: "", country_code: "SN", currency_code: "XOF",
    timezone: "Africa/Dakar", preferred_language: "fr", ai_approval_mode: "draft_for_approval"
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) return;
        const { data, error: queryError } = await supabase
          .from("businesses").select("id, name").order("created_at", { ascending: true });
        if (queryError) throw queryError;
        if (!alive) return;
        const rows = data ?? [];
        setBusinesses(rows);
        if (rows.length) setBusinessId(rows[0].id);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Could not load business profiles.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    void load();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    async function loadProfile() {
      if (!businessId) return;
      setError("");
      setMessage("");
      setLoading(true);
      try {
        const supabase = createClient();
        const { data, error: queryError } = await supabase
          .from("business_profiles").select("business_id, industry, description, country_code, currency_code, timezone, preferred_language, ai_approval_mode")
          .eq("business_id", businessId).maybeSingle();
        if (queryError) throw queryError;
        if (!alive) return;
        setProfile(data ? {
          industry: data.industry, description: data.description, country_code: data.country_code,
          currency_code: data.currency_code, timezone: data.timezone,
          preferred_language: data.preferred_language, ai_approval_mode: data.ai_approval_mode
        } as Omit<BusinessProfile, "business_id"> : {
          industry: "", description: "", country_code: "SN", currency_code: "XOF",
          timezone: "Africa/Dakar", preferred_language: "fr", ai_approval_mode: "draft_for_approval"
        });
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Could not load this business profile.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    void loadProfile();
    return () => { alive = false; };
  }, [businessId]);

  function update<K extends keyof Omit<BusinessProfile, "business_id">>(key: K, value: Omit<BusinessProfile, "business_id">[K]) {
    setProfile(current => ({ ...current, [key]: value }));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!businessId) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const supabase = createClient();
      const { error: saveError } = await supabase.from("business_profiles").upsert({
        business_id: businessId, ...profile,
        country_code: profile.country_code.trim().toUpperCase(),
        currency_code: profile.currency_code.trim().toUpperCase()
      }, { onConflict: "business_id" });
      if (saveError) throw saveError;
      setMessage("Business profile saved. SEN AI can use these details as owner-provided business context.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the business profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel profile-panel">
      <div className="panel-heading">
        <div><div className="panel-title">Business profile & AI permissions</div><div className="panel-subtitle">Tell SEN AI how your business works and choose its approval level.</div></div>
        <span className="status-pill">Owner controlled</span>
      </div>
      {businesses.length > 1 && <label className="profile-field"><span>Choose business</span><select value={businessId} onChange={event => setBusinessId(event.target.value)}>{businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
      {loading ? <div className="empty-note">Loading business profile...</div> : businesses.length === 0 ? <div className="empty-note">Create a business workspace first. Its profile settings will appear here.</div> : (
        <form className="profile-form" onSubmit={saveProfile}>
          <div className="profile-form-grid">
            <label className="profile-field"><span>Industry</span><input value={profile.industry} maxLength={80} onChange={e => update("industry", e.target.value)} placeholder="e.g. Restaurant, retail, hotel"/></label>
            <label className="profile-field"><span>Country code</span><input value={profile.country_code} maxLength={2} onChange={e => update("country_code", e.target.value.toUpperCase())} placeholder="SN" required/></label>
            <label className="profile-field"><span>Currency code</span><input value={profile.currency_code} maxLength={3} onChange={e => update("currency_code", e.target.value.toUpperCase())} placeholder="XOF" required/></label>
            <label className="profile-field"><span>Time zone</span><input value={profile.timezone} maxLength={80} onChange={e => update("timezone", e.target.value)} placeholder="Africa/Dakar" required/></label>
            <label className="profile-field"><span>Preferred language</span><select value={profile.preferred_language} onChange={e => update("preferred_language", e.target.value as BusinessProfile["preferred_language"])}><option value="fr">French</option><option value="en">English</option><option value="wo">Wolof</option><option value="ar">Arabic</option></select></label>
            <label className="profile-field"><span>AI approval mode</span><select value={profile.ai_approval_mode} onChange={e => update("ai_approval_mode", e.target.value as BusinessProfile["ai_approval_mode"])}><option value="manual_only">Manual only — AI suggests, owner acts</option><option value="draft_for_approval">Draft for approval — owner approves each action</option></select></label>
          </div>
          <label className="profile-field"><span>About this business</span><textarea value={profile.description} maxLength={1200} rows={4} onChange={e => update("description", e.target.value)} placeholder="Describe what you sell, your customers, opening hours, and important business rules. Add only information you have verified."/></label>
          <div className="profile-form-footer"><span>Only the business owner can change these settings. Unknown business facts must still be confirmed.</span><button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving..." : "Save business profile"}</button></div>
        </form>
      )}
      {error && <div className="workspace-error" role="alert">{error}</div>}
      {message && <div className="workspace-success" role="status">{message}</div>}
    </section>
  );
}


type AssistantMessage = { role: "user" | "assistant"; content: string };

function AssistantPanel() {
  const [businesses, setBusinesses] = useState<{id:string;name:string}[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("");

  useEffect(() => {
    let alive = true;
    async function loadBusinesses() {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) return;
        const { data, error: queryError } = await supabase
          .from("businesses").select("id, name").order("created_at", { ascending: true });
        if (queryError) throw queryError;
        if (!alive) return;
        const rows = data ?? [];
        setBusinesses(rows);
        if (rows.length) setBusinessId(rows[0].id);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Could not load your business workspaces.");
      }
    }
    void loadBusinesses();
    return () => { alive = false; };
  }, []);

  async function ask(event?: FormEvent<HTMLFormElement>, suggested?: string) {
    event?.preventDefault();
    const question = (suggested ?? input).trim();
    if (!question || loading) return;
    if (!businessId) {
      setError("Create a business workspace and sign in before chatting with SEN AI.");
      return;
    }
    const previous = messages.slice(-6);
    setMessages(current => [...current, { role: "user", content: question }]);
    setInput("");
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId, message: question, history: previous }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "SEN AI could not answer. Please try again.");
      setProvider(result.provider ?? "");
      setMessages(current => [...current, { role: "assistant", content: result.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "SEN AI could not answer. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel assistant-panel">
      <div className="assistant-top">
        <div className="robot"><Bot size={25}/></div>
        <div><div className="assistant-title">Meet your SEN AI assistant</div><div className="online">● Secure business assistant {provider ? "· " + (provider === "gemini" ? "Gemini" : "OpenAI") : "· waiting for AI key"}</div></div>
      </div>
      <p className="assistant-copy">Ask questions, plan work, and draft customer replies. SEN AI uses the selected business profile and searches its verified Supabase knowledge. Live products, customer records, inboxes and orders are not connected yet.</p>
      {businesses.length > 1 && <label className="assistant-business-select"><span>Business workspace</span><select value={businessId} onChange={event => {setBusinessId(event.target.value);setMessages([]);setError("");}}>{businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
      {businesses.length === 0 && <div className="assistant-empty">Create a business workspace above to start a private conversation.</div>}
      {messages.length > 0 && <div className="assistant-transcript" role="log" aria-live="polite">
        {messages.map((item, index) => <div className={"assistant-message " + item.role} key={index}><span>{item.role === "assistant" ? "SEN AI" : "You"}</span><p>{item.content}</p></div>)}
        {loading && <div className="assistant-message assistant"><span>SEN AI</span><p className="assistant-thinking">Thinking...</p></div>}
      </div>}
      {error && <div className="assistant-error" role="alert">{error}</div>}
      <form className="prompt-row" onSubmit={ask}>
        <input className="prompt-input" value={input} onChange={event => setInput(event.target.value)} placeholder="Ask SEN AI about your business..." maxLength={2000} disabled={loading || businesses.length === 0}/>
        <button className="send-button" type="submit" aria-label="Send message" disabled={loading || !input.trim() || !businessId}><Send size={16}/></button>
      </form>
      <div className="quick-prompts">
        <button type="button" onClick={() => void ask(undefined, "Help me organize today's tasks")} disabled={loading || !businessId}>Organize my day</button>
        <button type="button" onClick={() => void ask(undefined, "Help me draft a polite customer reply")} disabled={loading || !businessId}>Draft a customer reply</button>
        <button type="button" onClick={() => void ask(undefined, "Summarize the business information you know")} disabled={loading || !businessId}>Business summary</button>
      </div>
    </section>
  );
}


type KnowledgeItem = { id: string; title: string; content: string; source_type: string; created_at: string };

function BusinessKnowledgePanel() {
  const [businesses, setBusinesses] = useState<{id:string;name:string}[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [sourceType, setSourceType] = useState("owner_note");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    async function loadBusinesses() {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) return;
        const { data, error: queryError } = await supabase.from("businesses").select("id, name").order("created_at", { ascending: true });
        if (queryError) throw queryError;
        if (!alive) return;
        const rows = data ?? [];
        setBusinesses(rows);
        if (rows.length) setBusinessId(rows[0].id);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Could not load business workspaces.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    void loadBusinesses();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    async function loadKnowledge() {
      if (!businessId) { setItems([]); return; }
      setLoading(true);
      try {
        const supabase = createClient();
        const { data, error: queryError } = await supabase.from("business_knowledge")
          .select("id, title, content, source_type, created_at")
          .eq("business_id", businessId).order("created_at", { ascending: false }).limit(20);
        if (queryError) throw queryError;
        if (alive) setItems((data ?? []) as KnowledgeItem[]);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Could not load saved business knowledge.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    void loadKnowledge();
    return () => { alive = false; };
  }, [businessId]);

  async function addKnowledge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!businessId || saving) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const supabase = createClient();
      const { data, error: invokeError } = await supabase.functions.invoke("business-knowledge", {
        body: { action: "add", businessId, title: title.trim(), content: details.trim(), sourceType },
      });
      if (invokeError) throw new Error(invokeError.message || "Could not connect to the Supabase knowledge service.");
      if (data?.error) throw new Error(data.error);
      setTitle(""); setDetails("");
      const { data: rows, error: listError } = await supabase.from("business_knowledge")
        .select("id, title, content, source_type, created_at")
        .eq("business_id", businessId).order("created_at", { ascending: false }).limit(20);
      if (listError) throw listError;
      setItems((rows ?? []) as KnowledgeItem[]);
      setMessage("Saved and indexed. SEN AI can now search this verified information by meaning.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this information.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel knowledge-panel">
      <div className="panel-heading">
        <div><div className="panel-title">Verified business knowledge</div><div className="panel-subtitle">Add facts SEN AI is allowed to use when answering customers.</div></div>
        <span className="status-pill">Supabase AI search</span>
      </div>
      {businesses.length > 1 && <label className="profile-field knowledge-business-select"><span>Business workspace</span><select value={businessId} onChange={event => setBusinessId(event.target.value)}>{businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
      {loading && businesses.length === 0 ? <div className="empty-note">Loading your workspaces...</div> : businesses.length === 0 ? <div className="empty-note">Create a business workspace first. Only its owner can add verified knowledge.</div> : (
        <>
          <form className="knowledge-form" onSubmit={addKnowledge}>
            <label className="profile-field"><span>Information type</span><select value={sourceType} onChange={event => setSourceType(event.target.value)}><option value="owner_note">Business information</option><option value="product">Product</option><option value="service">Service</option><option value="policy">Business policy</option><option value="faq">Frequently asked question</option></select></label>
            <label className="profile-field"><span>Title</span><input value={title} onChange={event => setTitle(event.target.value)} maxLength={120} minLength={2} placeholder="e.g. Return policy or Fresh mango juice" required/></label>
            <label className="profile-field"><span>Verified details</span><textarea value={details} onChange={event => setDetails(event.target.value)} rows={3} maxLength={5000} minLength={2} placeholder="Enter the exact facts, prices, conditions, or answer SEN AI should know. Do not add guesses." required/></label>
            <div className="knowledge-form-footer"><span>Only the business owner can save these facts. Each entry is converted into a searchable embedding by Supabase.</span><button type="submit" className="primary-button" disabled={saving || !title.trim() || !details.trim()}>{saving ? "Saving and indexing..." : "Save verified information"}</button></div>
          </form>
          {error && <div className="workspace-error" role="alert">{error}</div>}
          {message && <div className="workspace-success" role="status">{message}</div>}
          <div className="knowledge-list-heading">Saved knowledge <span>{items.length}</span></div>
          {items.length ? <div className="knowledge-list">{items.map(item => <article className="knowledge-item" key={item.id}><div className="knowledge-item-top"><strong>{item.title}</strong><span>{item.source_type.replace("_", " ")}</span></div><p>{item.content}</p></article>)}</div> : <div className="empty-note">No verified information saved yet. Add a product, service, policy, or business fact above.</div>}
        </>
      )}
    </section>
  );
}


function ReferenceMobileApp({
  section,
  setSection,
  onNotice,
}: {
  section: "Home" | "Inbox" | "Reports" | "Connect" | "Assistant";
  setSection: (section: "Home" | "Inbox" | "Reports" | "Connect" | "Assistant") => void;
  onNotice: (message: string) => void;
}) {
  const providers = [
    { name: "LinkedIn", mark: "in", color: "#0a66c2" },
    { name: "WhatsApp", mark: "W", color: "#20b85a" },
    { name: "Telegram", mark: "T", color: "#27a5df" },
    { name: "Instagram", mark: "I", color: "#c13584" },
    { name: "Facebook", mark: "f", color: "#1877f2" },
    { name: "Google Messages", mark: "GM", color: "#1a73e8" },
    { name: "Google", mark: "G", color: "#ea4335" },
    { name: "Email", mark: "@", color: "#7656d6" },
    { name: "Outlook", mark: "O", color: "#0879d9" },
  ];

  return (
    <div className="reference-mobile-app">
      {section === "Home" && (
        <>
          <section className="reference-welcome">
            <div className="reference-robot-art" role="img" aria-label="SEN AI friendly blue and white robot assistant">
              <svg className="reference-robot-illustration" viewBox="0 0 320 260" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <defs>
                  <linearGradient id="robotShell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff"/><stop offset="1" stopColor="#c9d9f5"/></linearGradient>
                  <linearGradient id="robotBlue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#55b7ff"/><stop offset="1" stopColor="#0750d6"/></linearGradient>
                  <radialGradient id="robotFace"><stop offset="0" stopColor="#163c77"/><stop offset="1" stopColor="#071a43"/></radialGradient>
                  <filter id="robotShadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="8" stdDeviation="7" floodColor="#1749a4" floodOpacity=".22"/></filter>
                </defs>
                <ellipse cx="160" cy="238" rx="105" ry="12" fill="#477bd2" opacity=".18"/>
                <g filter="url(#robotShadow)">
                  <path d="M76 112 Q45 98 49 63 Q53 35 79 31 Q105 28 119 53" fill="none" stroke="url(#robotBlue)" strokeWidth="17" strokeLinecap="round"/>
                  <path d="M244 112 Q275 98 271 63 Q267 35 241 31 Q215 28 201 53" fill="none" stroke="url(#robotBlue)" strokeWidth="17" strokeLinecap="round"/>
                  <rect x="88" y="46" width="144" height="140" rx="55" fill="url(#robotShell)" stroke="#a9c6f4" strokeWidth="4"/>
                  <rect x="104" y="67" width="112" height="91" rx="37" fill="url(#robotFace)"/>
                  <ellipse cx="137" cy="111" rx="10" ry="15" fill="#45c7ff"/>
                  <ellipse cx="183" cy="111" rx="10" ry="15" fill="#45c7ff"/>
                  <circle cx="134" cy="106" r="4" fill="#d8f7ff"/><circle cx="180" cy="106" r="4" fill="#d8f7ff"/>
                  <path d="M145 137 Q160 148 175 137" fill="none" stroke="#6ccfff" strokeWidth="4" strokeLinecap="round"/>
                  <rect x="143" y="12" width="34" height="34" rx="17" fill="url(#robotBlue)" stroke="#dceaff" strokeWidth="5"/>
                  <circle cx="160" cy="29" r="5" fill="#d9f7ff"/>
                  <path d="M116 178 Q160 194 204 178 L214 217 Q160 241 106 217Z" fill="url(#robotShell)" stroke="#a9c6f4" strokeWidth="4"/>
                  <circle cx="160" cy="205" r="13" fill="url(#robotBlue)"/><circle cx="156" cy="201" r="4" fill="#d9f7ff"/>
                  <path d="M218 188 Q247 175 259 151" fill="none" stroke="#d6e3f8" strokeWidth="18" strokeLinecap="round"/>
                  <path d="M259 151 L263 116 Q265 104 276 108 Q285 111 282 123 L278 153 Q276 169 261 169" fill="url(#robotShell)" stroke="#a9c6f4" strokeWidth="4" strokeLinejoin="round"/>
                  <path d="M266 119 Q271 108 278 115" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round"/>
                  <path d="M103 188 Q76 179 67 199" fill="none" stroke="#d6e3f8" strokeWidth="18" strokeLinecap="round"/>
                </g>
              </svg>
            </div>
            <div className="reference-welcome-copy">
              <h1>Welcome back!</h1>
              <p>Your AI Business Manager is here to help your business grow.</p>
            </div>
          </section>
          <section className="reference-analytics">
            <div><strong>Business overview</strong><p>Live results will appear when your business accounts are connected.</p></div>
            <button type="button" onClick={() => setSection("Reports")}>View analytics</button>
          </section>
          <section className="reference-stats" aria-label="Business statistics">
            <article className="reference-stat messages"><span>💬 New messages</span><strong>—</strong><small>Connect an inbox to see messages</small></article>
            <article className="reference-stat orders"><span>🛒 New orders</span><strong>—</strong><small>Connect your order system</small></article>
            <article className="reference-stat reservations"><span>📅 Reservations</span><strong>—</strong><small>Connect your booking system</small></article>
            <article className="reference-stat customers"><span>👥 Customers</span><strong>—</strong><small>Customer totals will appear here</small></article>
          </section>
          <section className="reference-business-tools">
            <h2>Business tools</h2>
            <button type="button" onClick={() => setSection("Assistant")}>🤖 AI Assistant <span>Open</span></button>
            <button type="button" onClick={() => setSection("Inbox")}>💬 Customer inbox <span>Open</span></button>
            <button type="button" onClick={() => setSection("Connect")}>🔗 Connect accounts <span>Open</span></button>
          </section>
        </>
      )}

      {section === "Inbox" && (
        <section className="reference-inbox">
          <h1>AI Inbox <span className="reference-live-dot"/> Live</h1>
          <div className="reference-empty-inbox">
            <div className="reference-empty-icon">💬</div>
            <h2>Your customer messages will appear here</h2>
            <p>No messaging account is connected yet. Connect a supported account to receive real conversations and let SEN AI prepare replies.</p>
            <button type="button" onClick={() => setSection("Connect")}>Connect an account</button>
          </div>
        </section>
      )}

      {section === "Reports" && (
        <section className="reference-reports">
          <h1>Business reports</h1>
          <p>Reports will use your real business activity. Connect your business systems to begin collecting data.</p>
          <div className="reference-report-card"><strong>Messages</strong><span>Not connected</span></div>
          <div className="reference-report-card"><strong>Orders</strong><span>Not connected</span></div>
          <div className="reference-report-card"><strong>Reservations</strong><span>Not connected</span></div>
          <div className="reference-report-card"><strong>Customers</strong><span>Not connected</span></div>
        </section>
      )}

      {section === "Assistant" && (
        <section className="reference-ai-workspace">
          <button type="button" className="reference-ai-back" onClick={() => setSection("Home")}>← Back to Home</button>
          <WorkspacePanel />
          <BusinessProfilePanel />
          <AssistantPanel />
          <BusinessKnowledgePanel />
        </section>
      )}

      {section === "Connect" && (
        <section className="reference-connect">
          <h1>Connect an account</h1>
          <p>Choose a provider to get started.</p>
          {providers.map((provider) => (
            <div className="reference-provider" key={provider.name}>
              <span className="reference-provider-mark" style={{ background: provider.color }}>{provider.mark}</span>
              <strong>{provider.name}</strong>
              <button type="button" onClick={() => onNotice(provider.name + " connection is not configured yet. No account has been connected.")}>Connect</button>
            </div>
          ))}
        </section>
      )}

      <nav className="reference-bottom-nav" aria-label="Main navigation">
        {([
          { name: "Home", icon: "🏠" },
          { name: "Inbox", icon: "💬" },
          { name: "Reports", icon: "📊" },
          { name: "Connect", icon: "🔗" },
        ] as const).map((item) => (
          <button key={item.name} type="button" className={section === item.name ? "active" : ""} onClick={() => setSection(item.name)}>
            <span>{item.icon}</span>{item.name}
          </button>
        ))}
      </nav>
    </div>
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [mobileSection, setMobileSection] = useState<"Home" | "Inbox" | "Reports" | "Connect" | "Assistant">("Home");
  const [mobileBusinessName, setMobileBusinessName] = useState("Your business");
  useEffect(() => {
    let alive = true;
    async function loadMobileBusinessName() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data } = await supabase.from("businesses").select("name").order("created_at", { ascending: true }).limit(1).maybeSingle();
        if (alive && data?.name) setMobileBusinessName(data.name);
      } catch {
        // Keep the neutral label if the workspace cannot be loaded.
      }
    }
    void loadMobileBusinessName();
    return () => { alive = false; };
  }, []);
  const choose = (label: string) => { setActive(label); setMobileOpen(false); if (label !== "Overview") setNotice(label + " workspace is being prepared. Connect your business data to activate it."); else setNotice(""); };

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
          <div className="mobile-brand"><span className="reference-brand-line"><strong>SEN <b>AI</b></strong><span aria-label="Senegal flag">🇸🇳</span></span><span className="reference-business-name">{mobileBusinessName}</span></div>
          <div className="crumb"><span>Workspace</span><span style={{padding:"0 8px"}}>/</span><b>{active}</b></div>
          <div className="top-actions">
            <img className="reference-profile-photo" src="data:image/webp;base64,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" alt="Profile"/>
            <div className="date-chip"><CalendarDays size={13} style={{display:"inline",marginRight:7,verticalAlign:"-2px"}}/>Your business workspace</div>
            <button className="icon-button" aria-label="Search" onClick={() => setNotice("Search will be available when your business data is connected.")}><Search size={17}/></button>
            <button className="icon-button" aria-label="Notifications" onClick={() => setNotice("You have no notifications yet.")}><Bell size={17}/><span className="notification-dot"/></button>
            <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen?<X size={18}/>:<Menu size={18}/>}</button>
          </div>
        </header>
        <ReferenceMobileApp section={mobileSection} setSection={setMobileSection} onNotice={setNotice} />

        {mobileOpen && <div className="panel" style={{marginBottom:18}}><div className="nav-list">{navItems.map(({label,icon:Icon})=><button key={label} onClick={()=>choose(label)} className="nav-item" style={{color:"#42516a"}}><Icon size={17}/>{label}</button>)}</div></div>}

        <section className="page-heading">
          <div><div className="eyebrow">YOUR BUSINESS AT A GLANCE</div><h1>Good day. Welcome back.</h1><div className="subheading">Here is your business workspace. Your data will appear as you connect your tools.</div></div>
          <button className="primary-button" onClick={() => choose("Settings")}><Plus size={15} style={{display:"inline",marginRight:6,verticalAlign:"-3px"}}/>Set up your business</button>
        </section>

        {notice && <div role="status" className="panel" style={{padding:"12px 15px",fontSize:12,color:"#53658a",background:"#f0f4ff",borderColor:"#dce5ff",marginBottom:17}}>{notice}<button onClick={()=>setNotice("")} style={{float:"right",border:0,background:"transparent",color:"#53658a"}} aria-label="Dismiss"><X size={14}/></button></div>}


        <WorkspacePanel />

        <BusinessProfilePanel />

        <BusinessKnowledgePanel />

        <section className="stats-grid">
          {stats.map(({label,value,note,icon:Icon,tint,color})=><div className="stat-card" key={label}><div className="stat-top"><span className="stat-label">{label}</span><span className="stat-icon" style={{background:tint,color}}><Icon size={16}/></span></div><div className="stat-value">{value}</div><div className="stat-foot">{note}</div></div>)}
        </section>

        <div className="content-grid">
          <div>
            <AssistantPanel />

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
