import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Check, Download, LoaderCircle, MessageSquareText, Plus, Search, ShieldCheck, Trash2, Users, X } from "lucide-react";
import "./styles.css";

type Customer = { customer_id: number; full_name: string; email: string; phone: string | null; city: string | null; created_at: string; response_count: number; last_collected: string | null; latest_response: string | null };
type FormFields = { full_name: string; email: string; phone: string; city: string; response_type: "survey" | "feedback" | "inquiry"; response_text: string; collected_by: string; consent_given: boolean };
type Stats = { customers: number; responses: number; consented: number };
const emptyForm: FormFields = { full_name: "", email: "", phone: "", city: "", response_type: "survey", response_text: "", collected_by: "", consent_given: false };

function formatDate(value: string | null) {
  if (!value) return "—";
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const date = new Date(normalized);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}
function initials(value: string) { return value.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?"; }

function App() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [stats, setStats] = useState<Stats>({ customers: 0, responses: 0, consented: 0 });
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function load(query = search) {
    setLoading(true);
    try {
      const [listResponse, statsResponse, healthResponse] = await Promise.all([
        fetch(`/api/customers?search=${encodeURIComponent(query)}`), fetch("/api/stats"), fetch("/api/health")
      ]);
      const [list, totals, health] = await Promise.all([listResponse.json(), statsResponse.json(), healthResponse.json()]);
      if (!listResponse.ok) throw new Error(list.error ?? "Could not load customer records.");
      if (!statsResponse.ok) throw new Error(totals.error ?? "Could not load project totals.");
      setCustomers(list.customers); setStats(totals); setConnected(Boolean(health.databaseConnected)); setError("");
    } catch (cause) { setConnected(false); setError(cause instanceof Error ? cause.message : "Could not connect to MySQL."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(""); }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(search), 250); return () => window.clearTimeout(timer); }, [search]);
  const consentPercent = useMemo(() => stats.customers ? Math.round(stats.consented / stats.customers * 100) : 0, [stats]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/customers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save customer data.");
      setNotice("Customer response saved to MySQL."); setForm(emptyForm); setFormOpen(false); await load(search);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save customer data."); }
    finally { setSaving(false); }
  }
  async function remove(customer: Customer) {
    if (!window.confirm(`Delete ${customer.full_name} and their collected responses?`)) return;
    const response = await fetch(`/api/customers/${customer.customer_id}`, { method: "DELETE" }); const result = await response.json();
    if (!response.ok) { setError(result.error ?? "Could not delete this customer."); return; }
    setNotice("Customer and related responses deleted."); await load(search);
  }
  function exportCsv() {
    const rows = [["Customer", "Email", "Phone", "City", "Responses", "Last collected"], ...customers.map((c) => [c.full_name, c.email, c.phone ?? "", c.city ?? "", String(c.response_count), c.last_collected ?? ""])];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "customer-records.csv"; link.click(); URL.revokeObjectURL(url);
  }

  return <div className="appShell">
    <aside className="sidebar"><a className="brand" href="#"><span className="brandMark">f</span><span>fieldnotes</span></a>
      <div className="workspace"><div className="workspaceIcon">S</div><div><strong>Student workspace</strong><small>Customer research</small></div></div>
      <div className="navLabel">WORKSPACE</div><nav><a className="navItem active" href="#overview"><Users size={17}/> Overview</a><a className="navItem" href="#customer-list"><MessageSquareText size={17}/> Customer records</a></nav>
      <div className="sidebarNote"><ShieldCheck size={17}/><strong>Collect with care</strong><p>Ask permission and keep only information your project needs.</p></div>
      <div className="sidebarFooter"><div className="studentAvatar">ST</div><div><strong>Student researcher</strong><small>Project workspace</small></div></div>
    </aside>
    <main className="mainArea" id="overview"><header className="topbar"><div className="crumb">Workspace <span>/</span> <b>Customer overview</b></div><div className={`dbStatus ${connected ? "online" : connected === false ? "offline" : ""}`}><i/> MySQL {connected === null ? "checking" : connected ? "connected" : "not connected"}</div></header>
      <div className="content"><section className="hero"><div><div className="eyebrow">STUDENT RESEARCH PROJECT</div><h1>Customer overview</h1><p>Collect and organize customer feedback for your project.</p></div><button className="primaryButton" onClick={() => setFormOpen(!formOpen)}><Plus size={17}/> Add customer data</button></section>
        {error && <div className="alert errorAlert">{error}<button onClick={() => void load()} aria-label="Retry">Retry</button></div>}
        {notice && <div className="alert successAlert"><Check size={16}/>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={16}/></button></div>}
        <section className="stats"><article className="statCard"><span>Total customers</span><div><Users size={18}/><strong>{stats.customers}</strong></div><small>Customer profiles in your project</small></article><article className="statCard"><span>Responses collected</span><div><MessageSquareText size={18}/><strong>{stats.responses}</strong></div><small>Surveys, feedback, and inquiries</small></article><article className="statCard"><span>Consent recorded</span><div><ShieldCheck size={18}/><strong>{consentPercent}%</strong></div><div className="meter"><i style={{ width: `${consentPercent}%` }}/></div><small>{stats.consented} of {stats.customers} customers</small></article></section>
        {formOpen && <section className="panel formPanel"><div className="panelHeading"><div><div className="eyebrow">NEW ENTRY</div><h2>Collect customer data</h2><p>Fields marked * are required.</p></div><button className="iconButton" onClick={() => setFormOpen(false)} aria-label="Close form"><X size={18}/></button></div>
          <form className="customerForm" onSubmit={submit}><div className="sectionTitle">CUSTOMER DETAILS</div>
            <label>Full name <em>*</em><input required maxLength={120} autoComplete="name" placeholder="Customer name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })}/></label>
            <label>Email address <em>*</em><input required type="email" maxLength={254} autoComplete="email" placeholder="customer@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}/></label>
            <label>Phone <small>Optional</small><input maxLength={30} autoComplete="tel" placeholder="Phone number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}/></label>
            <label>City <small>Optional</small><input maxLength={100} placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })}/></label>
            <div className="sectionTitle sectionGap">RESEARCH RESPONSE</div>
            <label>Entry type <em>*</em><select value={form.response_type} onChange={(e) => setForm({ ...form, response_type: e.target.value as FormFields["response_type"] })}><option value="survey">Survey</option><option value="feedback">Feedback</option><option value="inquiry">Inquiry</option></select></label>
            <label>Collected by <em>*</em><input required maxLength={120} placeholder="Your name" value={form.collected_by} onChange={(e) => setForm({ ...form, collected_by: e.target.value })}/></label>
            <label className="wide">Customer response <em>*</em><textarea required maxLength={4000} rows={4} placeholder="Write the response or a short summary…" value={form.response_text} onChange={(e) => setForm({ ...form, response_text: e.target.value })}/></label>
            <label className="consent wide"><input type="checkbox" required checked={form.consent_given} onChange={(e) => setForm({ ...form, consent_given: e.target.checked })}/> I have permission to record this information for my student project.</label>
            <div className="formActions wide"><button type="button" className="secondaryButton" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="primaryButton" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16}/> : <Check size={16}/>} Save customer data</button></div>
          </form></section>}
        <section className="panel tablePanel" id="customer-list"><div className="tableHeading"><div><div className="eyebrow">YOUR DATA</div><h2>Customer records <span>{stats.customers}</span></h2><p>Customer details and their most recent response.</p></div><button className="secondaryButton" onClick={exportCsv} disabled={!customers.length}><Download size={16}/> Export CSV</button></div>
          <div className="tableTools"><div className="searchBox"><Search size={16}/><input aria-label="Search customers" placeholder="Search name, email, or city…" value={search} onChange={(e) => setSearch(e.target.value)}/></div></div>
          <div className="tableScroll"><table><thead><tr><th>CUSTOMER</th><th>LOCATION</th><th>RESPONSES</th><th>LATEST RESPONSE</th><th>LAST COLLECTED</th><th/></tr></thead><tbody>
            {loading ? <tr><td colSpan={6} className="empty"><LoaderCircle className="spin"/> Loading customer records…</td></tr> : customers.length === 0 ? <tr><td colSpan={6} className="empty"><Users size={24}/><strong>No customer records yet</strong><span>{search ? "Try another search." : "Add your first customer to start collecting project data."}</span></td></tr> : customers.map((c, i) => <tr key={c.customer_id}><td><div className="customerCell"><div className={`avatar tone${i % 4}`}>{initials(c.full_name)}</div><div><strong>{c.full_name}</strong><small>{c.email}</small></div></div></td><td>{c.city || "—"}</td><td><span className="pill">{c.response_count} {c.response_count === 1 ? "entry" : "entries"}</span></td><td className="responseText">{c.latest_response || "—"}</td><td>{formatDate(c.last_collected)}</td><td><button className="deleteButton" title="Delete customer" onClick={() => void remove(c)}><Trash2 size={15}/></button></td></tr>)}
          </tbody></table></div><footer className="tableFooter">Showing <strong>{customers.length}</strong> of <strong>{stats.customers}</strong> customers <span><ShieldCheck size={14}/> Respect customer privacy</span></footer></section>
        <div className="pageFooter">Student project workspace <span>•</span> MySQL customer data collection</div>
      </div>
    </main>
  </div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
