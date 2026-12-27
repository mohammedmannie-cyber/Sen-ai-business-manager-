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
      <p className="assistant-copy">Ask questions, plan work, or draft customer replies. SEN AI reads only the selected workspace profile for now. Products, customer records, inboxes and orders are not connected yet.</p>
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
  section: "Home" | "Inbox" | "Reports" | "Connect";
  setSection: (section: "Home" | "Inbox" | "Reports" | "Connect") => void;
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
            <div className="reference-robot-art"><img src="data:image/webp;base64,UklGRkwOAABXRUJQVlA4IEAOAADwWQCdASoEAdwAPtViqU8oJaymp/OLqZAaiU3XS0koyiYw/azhIEV2xPSRt8/Nj5qnp6/tu/Xb1i5kNq3gjMV5PNZg7SQvZi3uLaX06Av2bQ4WXqjo7kuHkgESTteKSS/bhgl+oo//YYxlBeLjn+4y0XWreN/Whb3oFUoha6N9zzn3DReONvPxaAnnE3P+MT2ms/MUM6w+Qo1ITjUDrOsALRRUNb0itYn68VHRIlRQZbsp6+SS7TWTVUH8ir0Wf9x3qSfgv7luSWCnk4o3/ZY+m41DP5i4HahJdmBgSlot6o+JGrvU6NXlGikPOsU3YZ+TKkD9F0TRgX2MM+kRTdGvtPJAi244yTBcCApAvdQc9yO86D8vvXGWeMNFIhaXlHwQ3ZJIN4RAXjYQ84tVNlX/6jMW0oYwdR7ivoalvythCvcORWVmwNeKZsa78ZcnWKBP5LBzwiD1nKnI1nUGmwdcSOD+G8P/NoyObiI98pZNVdPqocFllczN/IPLMgWznH3MsnTU+Tn0ij3h9KG//P7SkNFC9sJ6UAJsF/JK0XIk3bseKoGH2RR/Mq9cDZmXqPYWn0nWHYiE8gosTf/gCqbl7y8izmmzc1+1tZQtE6qf7yi7A6hX0LryPzDw0N4Lu0g3gUnX/Cv6abIz7J+vW5axs6DCxXqSrPEDlX0xXPwjtbDOEbWU2qs3elTnW7zkhbjbdqy3vuBjZLdf2arTn/8rV8WvCMLj3UV/YDJzOIhbofgKnfceipQ3onFJ9XQf51504/yHwILmfYPiScn8sw8PVsLEtQo/Fw/UR4UOvhcNbbTh6EO0rkAI+qX+Pm/zXpwyOval1Mva5OL+DADAb76/rCR0O9a7S2uiR6iULAIB7tMio72Rm/2A15jNa8fJtyAT0HAhWqHV+p4NqvNMd0jbiMH+h+MVxDkU2wmG7CobUOn650mnnyPCfIl7lDqSmfLU9pnd12VGAAD+8Yto7mX/sTuwk4xqptEaYGFKMz4d9UXpNZEfgGsmOtIHQkHwb1MkMC0dchRsNyQwY13migN8tCzowVCBgcp7jIH20qR43oF3Yz27DpD6gq3uUPihdCIPwNleVybldgbJIxYuFVKS4WJfv84Mn0rh7Dt3bZj6roFFHVoSgNla7x245/yV4AERkwGf+TTyki6KJZC8P/76u/sOLaVyv3I+TDeeubWyK8VqltcU76B9qJKS9zv+/DewDAXGBwYAXZP7UJ1eLJOaYgPkDsRBYOX2jdvsVOt/pHJklkfwyuoSqudUFb7x4mbGLKvS3FahVi+WUk4dVvbQ6yKCQMfs1QxZhcvqxWBYu4NpStWI0BYwlVlBK4O2um/kUL9a6UyenqMSmcdyDmMrrYMYnUQCT3am+4BACdtAAFM+mjD7UZ24MYLufEJYx1HbRj81jgqNpzCdbcgTj7YXNYkSXTa8zTH5OZ+zIhcZACaZj7xdapIb6m52hMZtFaeHydI4nDGyvpIIi/AxbX3JBM2+W3hOzDm5gx74I4nwwrSR4AZtzqNptHZQ+8vYX56q4gC8b6qX548CYrcm3FLWNMTIy0geTc9Ht2Bpvl5vafPw0uKhx/I4vgTDT9JopagMB7svCi1O1PVq49Qcl/Gn09HdRR4UYEklMHu1o/GMe5/QegiXKX6w8u30D4zTVJEgpSAyDHnRSTh0b/SvuYbH5jbnZXszDbA/LE4LptugP9joFaPWuJcLP++bJMn9LSpKl4SK0YEhsYEzjBY2iQWvKkxghcuEhRMZQg12STScHbSXR+RmwqGfTqmTkmRKhGpkLfpdMSzPv379RoBtOiIODNL0Y8W7aut0P1J4tB7rZw8eQFrh6Wlq0I6T/FbbKdvT5oDp6MbEBrYR00E3/d8AHVMxKApiy1WCSgvQnsGE6904k630+V+9FLNUsSrRV9MA7svlEobqnZetqI9yhenceM3wpOQyHgi5QjuhzZwjdtM32T3jRrahvoK2XglQC1PPOs4rOwt2L+LZyvqIjTRf/tYbOUBHfSi69vpuoWcKGjiOUe6SXAdvKRq8IxriZWjEZJZolO98PlI+WeDOCVYNe9Yz72FtO3/eve6LxwvLZULtPSCSt52p72aPLmXl1x3jjL6St30v/hjV7d/f4RGKKDmdZlfjMFMXVDfjSj4ZqSGd0cmILDxW8oYrAz3ZZOcCFf3zU2CKXpMMqTfFzTleno4vsDqBFMV099eBD7FGJMZ2lU5YjFiVk7CORMLlV3x3ip8+C7xu3IOT9q32uBIBYOnzU0R9OL2OsmNIn9F/XMG22XsqRzhvPecmNyfFgAA9D1ZlY/dqjBEro2suCkEK//lFBQiUda5vxC9flJd4d6EYKvsEsGaMDL9LgZS1JAmGynTTZzM+IcN7sKN8y42UNszZ2BOYsRxljtcpwaom+gpsy7C1oU7nJY+0+VjTP5NzhOKGmNO5thjm8IzqpSzSAbsrZpUU+ApVNpHKeKpzacVkTFrVFLLYsJq8vtEZxjiImtCump2I1GiLcYhnNe9WpVltVLSXQNlWruU+WwabgZoE8+tbWAyy191/1pOQB7/W3tUcMjARiRKj9sEk/2aw6C99Y8ZR9htHVIOSthYErOdJ6dCY7siYs6RziRcyAOc3D1FqxBTVSO0/23cV6bDs/BX0AuhvysztYKJIJYms4ikQVX9iLBWrj0fJRG8ymIu2L0vnyUP9xqfnD66usoVo8m4xOVxKiBaeTqoRiUbVD3TYBsroZYKjXgg+UTIbCDTUFlER++jm+MJiAfxx8EhQOWtCI2w7Tooj8eophqAWCbpGYOb8pV9KwDSjiXPfvawRpYap/JbNhVSI0SydyJa0p0YB8BbBj1KP9daZuYOhEGySFWSMfQOpcdi1M8q6ozyo3o0SKnPN0CLY039I3GQeVdJi7guqUoeLgjjYsl6DBiD+C8xv8ajruQzyis2NgXNIUAOXpVmZQBGJfQOJZXNLyjunWersm5p/+aDj5qBZ5TOAtMjp60iGwBAvBBC3GiJFTEwp4/+frFKTYWuHFVt1FCKJkTcjnjM8sW4wEQ44m/6FINyOHFlLKqdpex1+a0qMqrTspVOVsgJaisSNvYQNyrFelkhGU1SQ4bjgXTt3VTWU/zDWcmVKA/Jb5r+GvOfq4eHZUsVtERwba+z7WOeFp1W+4GWu8JsNkJ2za6IK7LwWCCLC6Fww/81RPSA5RI1EEMhhHbrn7Xqt+sbsmXpXemjg+g6PaXyDyih+N0xg5VJXIIXSvDk9jbE8nO4pccR7M3qxmk5BurzSP3KhV/97KmOlDEejyMJfIbfFzt+OAM7Nf5I6yW15kSH09/bYgdFfu9OYi0fxWGSU3M+TIzHpD0F7DTM0p5QmKwpvT9JeJXuB/Lr5cF/abOhSuerB1KDO4suIWJQKeAmYY866CQ+cSpikSxpVs2uLrx9KspFrwCpptp2caXpLrM2KECuGqdrszb3WXdmIBxCbOy/zeh3n68LexqgH3FGE5phXF4Lz+Dr9UCBWo67zeiaqVH29xcGT7crD8bLDQ/bhNIzshV3ypIR555oK/8bmcC41ONHg4YFkprWLNw6zfOMjFzwUuBAkAZRQfDxLvyjgQPK45MSBD2DMTr7rT94RA20XuoHu0PQ3DJjeKQlnW7BM9NPxmbYYSVcOlzhPR0Hoj0Y2Q4SFnPXF1xDzh1EiACumQcJZ5nghLAS/N4GMNqccCzj1XGqDrssrUa+r6GVsHUTmw8pVF80Vstncbk+8umfjvDe4sXdJjcE/VpbWxgCQbSSKKNG77sdI8sICvaenbWaJCHwqOSfDU3NnZmjPoy9j/vXMMgsyipuU2n7lNrrKfpN3VwXO/rtrHtX9b0j4AIfFOFla4nYHvbt5EDuPF8KIDnhkmSUkomGNbOELXEfU7p3q/UYwe6rLkO8ExwaI5yezPBkyX7x7DU0ZRQWh2M5xsF2rIme0IzuwPeYszPDftRnCpylwCkNFKjd4Mj8tPnfI/apZ5wzEQnCt84dXNp68DRabLIdZHLeWy4iodaiSvI1hYKLhmSp2s5VOc4Uo1rDmDfAMWZJ4r1X2Di+Q/zlgVg5iOED46ap+z04YOATfqKX7iOl1O1ddJlNiW3rOvOtGCzMDgNZ9+zwJY3RQqTGfySAtrZ6KFcJw8RKxnvMrVdVyxiJ0zmTMLhseuGloZIQBGo3vnNf+gxvY/JW1zJLsQBfMU6z6miw0NtU2ZwBU5zNVWEMHFbD9+ZXs/XSPPYgRhnsWC8pjW/AyAZfcUUNVRxOFRTE8CM+pfsR80jahUhJ6abHkWYpxVYnp2IGK8WmLtY4KzGqp87mvWP7uvuhvqGXxFgtNTxJVI/hj1roGbYtu01PAP2RfqI+afNUFV3dNfC8ERCyEvDFbuuUEiaoMvhOwoI+RDBe7DPt35UpWWpmDlyrfPzrO/+LJ+LLc+aVKKqU40iy9HTDpOsndlI3idbR3xnmVOYdwnonLhEZQxx1ZMyPoue0QZQfXS9SXY6mwNRIbMh9Uc5BBrGPfqJLG/W7IKl4HbY5xzndxfu+OG04Bu2OCLivG09SROW96CAyFqmylhafg+wM7FOHShsxRVFIAQqVJJw3AxfqJLRBDmrmBK1xjPK/GNbMNX9beg7/kLZQBkBSTaT2i6iNQFoSrnD47EaWFdXh4MdIxsiqMPUNBNDF7JCSMputo9r8VDofNyU79cXKxLaQ0N8biWZnqQg8CX7MSOW9soRC5nl/baXMc9cOx9GIAZRrcdepITXeVn4zpiCBU+UTQGVVXSBye0WGt/PUyxjHbsgfg5j9CY92+FLuoYg58f/aCTLCQxi9KAzLQSJtRHEZc2ljCm2HOK6R9M3E9U1odBg+FxRChpkiEAAA==" alt="SEN AI robot assistant"/></div>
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
            <button type="button" onClick={() => onNotice("Your AI Assistant is available in the business workspace.")}>🤖 AI Assistant <span>Open</span></button>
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
  const [mobileSection, setMobileSection] = useState<"Home" | "Inbox" | "Reports" | "Connect">("Home");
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
