const html = htm.bind(React.createElement), { useState, useEffect } = React;
let token = "";
async function api(url, body) {
  const form = body instanceof FormData;
  const r = await fetch("/api/" + url, { method: body === undefined ? "GET" : "POST",
    headers: { Authorization: "Bearer " + token, ...(body && !form && { "Content-Type": "application/json" }) },
    body: form ? body : body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(typeof j.detail === "string" ? j.detail : "Request failed");
  return j;
}
const STEPS = ["Pending review", "Verified", "Approved", "Paid"];
const Table = ({ head, rows }) => html`<div class="scroll"><table><thead><tr>${head.map(h => html`<th key=${h}>${h}</th>`)}</tr></thead>
  <tbody>${rows.map((r, i) => html`<tr key=${i}>${r.map((c, j) => html`<td key=${j}>${c}</td>`)}</tr>`)}</tbody></table></div>`;

const money = n => "₹" + Number(n).toLocaleString("en-IN");
const Bars = ({ title, items, fmt = String }) => { const max = Math.max(1, ...items.map(i => i[1]));
  return html`<section class="card"><h3>${title}</h3>${items.map(([k, v]) => html`<div class="bar" key=${k}><span>${k}</span><i><b style=${{ width: (v / max) * 100 + "%" }}></b></i><em>${fmt(v)}</em></div>`)}</section>`; };
function Dashboard({ d }) {
  const inv = d.invoice, count = s => inv.filter(i => i.status === s).length, flagged = inv.filter(i => i.flags.length).length;
  const vendors = {}; inv.forEach(i => vendors[i.vendor] = (vendors[i.vendor] || 0) + i.total);
  const share = inv.length ? Math.round((flagged / inv.length) * 100) : 0;
  return html`<div><div class="stats">${[["Total invoices", inv.length], ["Total value", money(inv.reduce((s, i) => s + i.total, 0))], ["Pending approval", count("Pending review") + count("Verified")], ["Approved or paid", count("Approved") + count("Paid")], ["Rejected", count("Rejected")]].map(([k, v]) => html`<div class="card" key=${k}><small>${k}</small><h2>${v}</h2></div>`)}</div>
    <div class="grid"><${Bars} title="Amount by vendor" fmt=${money} items=${Object.entries(vendors).sort((a, b) => b[1] - a[1]).slice(0, 6)} />
      <section class="card"><h3>Risk detection</h3><div class="donut" style=${{ background: `conic-gradient(#f59e0b ${share}%, #2563eb 0)` }}><span>${share}%</span></div><p>${flagged} flagged for review, ${inv.length - flagged} clean</p></section></div>
    <div class="grid"><${Bars} title="Invoices by status" items=${["Pending review", "Verified", "Approved", "Paid", "Rejected"].map(s => [s, count(s)])} />
      <section class="card"><h3>Recent activity</h3>${d.audit.slice(0, 6).map(a => html`<p key=${a.id}><b>${a.user}</b> ${a.action}</p>`)}</section></div></div>`;
}
function App() {
  const [me, setMe] = useState(null), [data, setData] = useState({ invoice: [], po: [], audit: [], user: [] }), [join, setJoin] = useState(false);
  const [page, setPage] = useState("Dashboard"), [sel, setSel] = useState(null), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const [reviewId, setReviewId] = useState(null), [documentUrl, setDocumentUrl] = useState(""), [documentError, setDocumentError] = useState("");
  const load = async () => setData(await api("data"));
  const run = async fn => { setMsg(""); setBusy(true); try { await fn(); } catch (e) { setMsg(e.message); } setBusy(false); };
  const values = e => Object.fromEntries(new FormData(e.target));
  const login = e => { e.preventDefault(); const v = values(e); run(async () => { const u = await api(join ? "register" : "login", v); token = u.token; setMe(u); await load(); }); };
  useEffect(() => {
    let cancelled = false, url = "";
    setDocumentUrl(""); setDocumentError("");
    if (!reviewId) return () => {};
    const item = data.invoice.find(i => i.id === reviewId);
    if (!item?.file) {
      setDocumentError("No original document is attached to this demo invoice.");
      return () => {};
    }
    fetch(`/api/invoices/${reviewId}/file`, { headers: { Authorization: "Bearer " + token } })
      .then(async r => {
        if (!r.ok) {
          const error = await r.json().catch(() => ({}));
          throw Error(error.detail || "Could not load the original document.");
        }
        return r.blob();
      })
      .then(blob => {
        url = URL.createObjectURL(blob);
        if (cancelled) URL.revokeObjectURL(url);
        else setDocumentUrl(url);
      })
      .catch(e => { if (!cancelled) setDocumentError(e.message); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [reviewId, data.invoice]);
  if (!me) return html`<form class="card login" onSubmit=${login}><h1>NEXORA AI</h1><p>${join ? "Create your account" : "Log in to manage invoices"}</p>
    <input name="username" placeholder="Username" required /><input name="password" type="password" placeholder="Password" required />
    <button>${join ? "Create account" : "Log in"}</button><button type="button" class="plain" onClick=${() => { setJoin(!join); setMsg(""); }}>${join ? "I already have an account" : "Register a new account"}</button><p class="error">${msg}</p></form>`;
  const upload = e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const fd = new FormData(); fd.append("file", f);
    run(async () => { await api("invoices", fd); await load(); setSel(null); }); };
  const act = a => run(async () => { await api(`invoices/${inv.id}/${a}`, null); await load(); });
  const addPO = e => { e.preventDefault(); const f = e.target; const v = values(e); run(async () => { await api("pos", v); f.reset(); await load(); }); };
  const inv = data.invoice.find(i => i.id === sel) || data.invoice[0];
  const review = data.invoice.find(i => i.id === reviewId);
  const next = inv && { "Pending review": ["verify", "Verify", "Finance"], Verified: ["approve", "Approve", "Approver"], Approved: ["pay", "Mark paid", "Finance"] }[inv.status];
  return html`<div class="shell">
    <nav><h2>NEXORA AI</h2><small class="nav-caption">Invoice workspace</small>${["Dashboard", "Invoices", "Purchase orders", "Audit log", ...(me.role === "Admin" ? ["Users"] : [])].map(p => html`<button key=${p} class=${p === page ? "on" : ""} onClick=${() => setPage(p)}>${p}</button>`)}
      <small>${me.name} (${me.role})</small><button onClick=${() => location.reload()}>Log out</button></nav>
    <main><header><h1>${page}</h1>${page === "Invoices" && html`<label class="btn">${busy ? "Reading…" : "Upload invoice"}<input type="file" accept=".pdf,.png,.jpg,.jpeg" hidden disabled=${busy} onChange=${upload} /></label>`}</header>
    ${msg && html`<p class="error" role="alert">${msg}</p>`}
    ${page === "Invoices" && (!inv ? html`<p class="card">No invoices yet. Add a purchase order, then upload an invoice.</p>` : html`
      <div class="grid"><section class="card"><h3>${inv.vendor || "Unknown vendor"}</h3><p>${inv.summary}</p>
        <dl>${[["Invoice no", inv.invoice_no], ["Date", inv.date], ["GST", inv.gst], ["Total", inv.total], ["PO", inv.po_number], ["Category", inv.category]].map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v ?? "-"}</dd></div>`)}</dl>
        ${inv.items?.length > 0 && html`<p><b>Items:</b> ${inv.items.join(", ")}</p>`}
        ${inv.flags.map(f => html`<p class="flag" key=${f}>${f}</p>`)}
        ${next && html`<button disabled=${busy || me.role !== next[2]} onClick=${() => act(next[0])}>${next[1]}</button> <button class="plain" disabled=${busy} onClick=${() => act("reject")}>Reject</button> <small>Next step: ${next[2]}</small>`}</section>
      <section class="card"><h3>Workflow</h3><ol>${STEPS.map((s, i) => html`<li key=${s} class=${i <= STEPS.indexOf(inv.status) ? "done" : ""}>${s}</li>`)}</ol>
        ${inv.status === "Rejected" && html`<p class="flag">Rejected</p>`}</section></div>
      <section class="card"><${Table} head=${["Vendor", "Invoice no", "Total", "Flags", "Status", ""]} rows=${data.invoice.map(i => [i.vendor, i.invoice_no, money(i.total), i.flags.length, i.status, html`<button class="plain" onClick=${() => { setSel(i.id); setReviewId(i.id); }}>Review</button>`])} /></section>`)}
    ${page === "Dashboard" && html`<${Dashboard} d=${data} />`}
    ${page === "Users" && html`<section class="card"><${Table} head=${["Account", "Role"]} rows=${data.user.map(u => [u.name, html`<select value=${u.role} disabled=${u.name === me.name} onChange=${e => { const role = e.target.value; run(async () => { await api(`users/${u.id}/role`, { role }); await load(); }); }}>${["Admin", "Finance", "Approver"].map(r => html`<option key=${r}>${r}</option>`)}</select>`])} /></section>`}
    ${page === "Purchase orders" && html`<form class="card row" onSubmit=${addPO}><input name="po_number" placeholder="PO number" required /><input name="vendor" placeholder="Vendor" required /><input name="amount" type="number" step="0.01" placeholder="Amount with GST" required /><button>Add order</button></form>
      <section class="card"><${Table} head=${["PO number", "Vendor", "Amount"]} rows=${data.po.map(p => [p.po_number, p.vendor, p.amount])} /></section>`}
    ${page === "Audit log" && html`<section class="card"><${Table} head=${["Time", "User", "Action"]} rows=${data.audit.map(a => [a.time, a.user, a.action])} /></section>`}
    ${review && html`<div class="modal-backdrop" onClick=${() => setReviewId(null)}>
      <section class="review-modal" role="dialog" aria-modal="true" aria-labelledby="review-title" onClick=${e => e.stopPropagation()}>
        <header class="review-header"><div><p class="eyebrow">INVOICE REVIEW</p><h2 id="review-title">${review.vendor || "Unknown vendor"}</h2><p>${review.invoice_no || "Invoice number not detected"} · <span class="status">${review.status}</span></p></div><button class="plain" onClick=${() => setReviewId(null)} aria-label="Close invoice review">Close</button></header>
        <div class="review-layout">
          <div class="review-main">
            <section class="review-section"><div class="section-heading"><h3>AI agent extraction</h3><span class="source-badge">${review.extraction_method || "Demo data"}</span></div>
              <dl class="detail-grid">${[["Vendor", review.vendor], ["Invoice number", review.invoice_no], ["Invoice date", review.date], ["Due date", review.due_date], ["Purchase order", review.po_number], ["Subtotal", review.subtotal == null ? null : money(review.subtotal)], ["GST / tax", review.gst == null ? null : money(review.gst)], ["Total amount", review.total == null ? null : money(review.total)], ["Currency", review.currency], ["Category", review.category]].map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v ?? "Not detected"}</dd></div>`)}</dl>
              <div class="detail-block"><h4>Line items</h4>${review.items?.length ? html`<ul>${review.items.map((item, index) => html`<li key=${index}>${item}</li>`)}</ul>` : html`<p class="muted">No line items were detected.</p>`}</div>
              <div class="detail-block"><h4>Extraction summary</h4><p>${review.summary || "No summary available."}</p></div>
            </section>
            <section class="review-section"><div class="section-heading"><h3>Original document</h3>${review.file && documentUrl && html`<a class="plain link-button" href=${documentUrl} target="_blank" rel="noopener">Open document</a>`}</div>
              ${documentUrl && review.file?.toLowerCase().endsWith(".pdf") ? html`<iframe class="document-preview" title="Original invoice PDF" src=${documentUrl}></iframe>`
                : documentUrl ? html`<img class="image-preview" src=${documentUrl} alt="Uploaded invoice" />`
                : html`<p class="muted">${documentError || "Loading document…"}</p>`}
            </section>
          </div>
          <aside class="review-aside">
            <section class="review-section"><h3>Policy validation</h3>${review.flags?.length ? review.flags.map(flag => html`<p class="flag" key=${flag}>${flag}</p>`) : html`<p class="success-note">No validation issues found.</p>`}</section>
            <section class="review-section"><h3>Workflow status</h3><ol class="workflow">${["Invoice received", "Data extraction", "Policy validation", "Approval routing", "Payment processing"].map((stage, index) => {
              const statusIndex = ["Pending review", "Verified", "Approved", "Paid"].indexOf(review.status);
              const completed = index < 2 || (index === 2 && !review.flags?.length) || (index === 3 && statusIndex >= 2) || (index === 4 && statusIndex >= 3);
              return html`<li key=${stage} class=${completed ? "done" : ""}><span class="step-number">${completed ? "✓" : index + 1}</span><span>${stage}<small>${index === 0 ? "Document uploaded" : index === 1 ? review.extraction_method || "Fields captured" : index === 2 ? review.flags?.length ? `${review.flags.length} item(s) need review` : "Validation complete" : index === 3 ? review.status === "Approved" || review.status === "Paid" ? review.status : "Waiting for approval" : review.status === "Paid" ? "Payment complete" : "Pending"}</small></span></li>`;
            })}</ol></section>
            ${next && html`<section class="review-section"><h3>Next action</h3><p class="muted">Assigned to ${next[2]}</p><button disabled=${busy || me.role !== next[2]} onClick=${() => act(next[0])}>${next[1]}</button> <button class="plain" disabled=${busy || me.role === "Admin"} onClick=${() => act("reject")}>Reject</button></section>`}
          </aside>
        </div>
      </section>
    </div>`}
    </main></div>`;
}
ReactDOM.createRoot(document.getElementById("root")).render(html`<${App} />`);
