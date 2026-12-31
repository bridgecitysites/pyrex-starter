// Books: each business's CRM and money, in the Watchfire (owner, Dec 4).
// Built from what each kind of business tracks:
//   marketing agency: clients and pipeline (lead → discovery → proposal → won → active), MRR, win rate, retention
//   website creation: projects from inquiry to launch and care plan (the HoneyBook / Moxie flow), care-plan MRR
//   e-commerce: products and suppliers (sample → approved → live), sales against product cost, ad spend, ROAS/POAS
//   clipping: campaigns (found → accepted → posting → paid), estimated earnings from rate × views
//   3D House Tours: tour jobs (inquiry → quoted → capture booked → captured → building → in review → delivered → paid)
//   R&D: experiments (idea → testing → result → adopted)
// Everything is what the owner records here (vault/books/<business>.json). No invented numbers: empty says so.
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TOKEN = document.querySelector('meta[name="pyrex-token"]').content;
const jget = (p) => fetch(p, { headers: { "x-pyrex-token": TOKEN } }).then(r => r.json());
const jpost = (p, b = {}) => fetch(p, { method: "POST", headers: { "x-pyrex-token": TOKEN, "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
const money = (n) => (n < 0 ? "−$" : "$") + Math.abs(Math.round(n || 0)).toLocaleString("en-CA");
const today = () => new Date().toISOString().slice(0, 10);
const num = (v) => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : 0; };

export const CONF = {
  marketing: {
    crm: { title: "Clients and pipeline", noun: "client", like: "HubSpot or Pipedrive's deal board, with an agency's retainer view",
      stages: ["Lead", "Discovery call", "Proposal sent", "Won", "Active", "Paused", "Lost"],
      fields: [["name", "Company", "text"], ["service", "Service", "text"], ["value", "Retainer $/mo", "num"], ["setup", "Setup fee $", "num"], ["source", "Came from", "text"], ["next", "Next step", "text"], ["nextDate", "Next date", "date"]],
      kpis: (L) => { const by = (st) => L.filter(x => st.includes(x.stage)); const active = by(["Won", "Active"]), decided = by(["Won", "Active", "Paused", "Lost"]);
        return [["MRR", money(active.reduce((s, x) => s + num(x.value), 0)), "retainers of won and active clients"], ["Active clients", active.length, ""],
          ["Pipeline", money(by(["Lead", "Discovery call", "Proposal sent"]).reduce((s, x) => s + num(x.value), 0)) + "/mo", "retainers still in play"],
          ["Win rate", decided.length ? Math.round(100 * by(["Won", "Active", "Paused"]).length / decided.length) + "%" : "—", "won of decided"],
          ["Avg retainer", active.length ? money(active.reduce((s, x) => s + num(x.value), 0) / active.length) : "—", ""]]; } },
    money: { in: ["Retainer", "Setup fee", "Ad management", "One-off project", "Other"], out: ["Software", "Contractors", "Our own ads", "Fees", "Other"] },
  },
  websites: {
    crm: { title: "Projects", noun: "project", like: "HoneyBook / Moxie: inquiry to launch, then the care plan",
      stages: ["Discovery", "Proposal", "Deposit paid", "Building", "Review", "Launched", "Care plan"],
      fields: [["name", "Business", "text"], ["package", "Package", "text"], ["value", "Build price $", "num"], ["care", "Care plan $/mo", "num"], ["next", "Next step", "text"], ["nextDate", "Next date", "date"]],
      kpis: (L) => { const by = (st) => L.filter(x => st.includes(x.stage));
        return [["Open project value", money(by(["Proposal", "Deposit paid", "Building", "Review"]).reduce((s, x) => s + num(x.value), 0)), "proposal to review"],
          ["Care-plan MRR", money(by(["Launched", "Care plan"]).reduce((s, x) => s + num(x.care), 0)), ""], ["Launched", by(["Launched", "Care plan"]).length, ""], ["In build", by(["Deposit paid", "Building", "Review"]).length, ""]]; } },
    money: { in: ["Build deposit", "Build balance", "Care plan", "Hosting", "Add-on", "Other"], out: ["Hosting", "Domains", "Software", "Ads", "Contractors", "Other"] },
  },
  "e-commerce": {
    crm: { title: "Products and suppliers", noun: "product", like: "a product research board: sample, approve, list",
      stages: ["Idea", "Sample ordered", "Sample received", "Approved", "Live", "Dropped"],
      fields: [["name", "Product", "text"], ["store", "Store", "store"], ["supplier", "Supplier", "text"], ["cost", "Landed cost $", "num"], ["price", "Sell price $", "num"], ["next", "Next step", "text"], ["nextDate", "Next date", "date"]],
      kpis: (L) => { const live = L.filter(x => ["Approved", "Live"].includes(x.stage) && num(x.price) > 0);
        return [["Live products", L.filter(x => x.stage === "Live").length, ""], ["Avg margin", live.length ? Math.round(100 * live.reduce((s, x) => s + (num(x.price) - num(x.cost)) / num(x.price), 0) / live.length) + "%" : "—", "approved and live, before ads"],
          ["Testing", L.filter(x => ["Sample ordered", "Sample received"].includes(x.stage)).length, "samples"]]; } },
    money: { in: ["Sales"], out: ["Product cost", "Ad spend", "Payment fees", "Shipping", "Refunds", "Apps and tools", "Other"], ecom: true },
  },
  clipping: {
    crm: { title: "Campaigns", noun: "campaign", like: "a clipping campaign board: rate per 1,000 views, views, payout",
      stages: ["Found", "Applied", "Accepted", "Posting", "Paid out", "Ended"],
      fields: [["name", "Campaign", "text"], ["platform", "Platform", "text"], ["rate", "$ per 1k views", "num"], ["views", "Views", "num"], ["next", "Next step", "text"], ["nextDate", "Next date", "date"]],
      kpis: (L) => [["Running", L.filter(x => ["Accepted", "Posting"].includes(x.stage)).length, ""], ["Est. earned", money(L.reduce((s, x) => s + num(x.rate) * num(x.views) / 1000, 0)), "rate × views, before caps"],
        ["Views logged", L.reduce((s, x) => s + num(x.views), 0).toLocaleString("en-CA"), ""]] },
    money: { in: ["Campaign payout", "Ad revenue", "Other"], out: ["Tools", "Other"] },
  },
  "3d-model-house-tour": {
    crm: { title: "Tour jobs", noun: "job", like: "a real-estate media job board: inquiry to delivered tour",
      stages: ["Inquiry", "Quoted", "Capture booked", "Captured", "Building", "In review", "Delivered", "Paid"],
      fields: [["name", "Listing label (no street address)", "text"], ["tier", "Tier (guided capture or photos only)", "text"], ["value", "Tour fee $", "num"], ["addons", "Add-ons", "text"], ["next", "Next step", "text"], ["nextDate", "Next date", "date"]],
      kpis: (L) => { const by = (st) => L.filter(x => st.includes(x.stage));
        return [["Open job value", money(by(["Inquiry", "Quoted", "Capture booked", "Captured", "Building", "In review"]).reduce((s, x) => s + num(x.value), 0)), "inquiry to review"], ["Delivered", by(["Delivered", "Paid"]).length, ""],
          ["Avg tour fee", by(["Delivered", "Paid"]).length ? money(by(["Delivered", "Paid"]).reduce((s, x) => s + num(x.value), 0) / by(["Delivered", "Paid"]).length) : "—", "delivered and paid jobs"], ["In production", by(["Captured", "Building", "In review"]).length, ""]]; } },
    money: { in: ["Tour fee", "Add-on", "Rush fee", "Other"], out: ["Capture app", "Compute", "Hosting", "Tools", "Other"] },
  },
  "r-d": {
    crm: { title: "Experiments", noun: "experiment", like: "a test board: hypothesis to result",
      stages: ["Idea", "Testing", "Result in", "Adopted", "Dropped"],
      fields: [["name", "Experiment", "text"], ["business", "For", "text"], ["next", "Next step", "text"], ["nextDate", "Next date", "date"]],
      kpis: (L) => [["Testing", L.filter(x => x.stage === "Testing").length, ""], ["Adopted", L.filter(x => x.stage === "Adopted").length, ""], ["Dropped", L.filter(x => x.stage === "Dropped").length, ""]] },
    money: null,
  },
};

const cache = {};
// a placeholder the Watchfire drops into a page; mount() fills it
export const slot = (biz, kind) => `<div class="wbooks" data-books="${esc(biz)}" data-kind="${kind}"><p class="wmuted">Opening the books…</p></div>`;
// The starter edition: each project's books follow its role template (bridge/templates.mjs), read fresh each time
let SC = null;
// the starter's projects and the owner's new ventures (both from the profile) follow their templates; the owner's businesses keep CONF
const cf = (biz) => (SC && SC[biz]) || (STARTER ? null : CONF[biz]);
let STARTER = false;
async function starterConf() {
  const r = await jget("/api/profile").catch(() => null);
  if (!r || !r.profile) { SC = null; return; }
  STARTER = r.edition === "starter"; SC = {};
  for (const x of r.profile.projects) {
    const T = r.templates[x.template || r.profile.role] || r.templates.general, B = T.board;
    SC[x.key] = { crm: { title: B.title, noun: B.noun, like: B.like, stages: B.stages, fields: B.fields.map(([k, n, t]) => [k, n, t]), kpis: (L) => B.kpis.map(k => [k.label, kpiOf(k, L, B), ""]) }, money: T.money };
  }
}
function kpiOf(k, L, B) {
  const first = B.stages[0], st = (c) => c.stage || first, inSt = (c) => !k.stages || k.stages.includes(st(c));
  let v;
  if (k.count) v = L.filter(c => k.count.includes(st(c)) && (!k.min || num(c[k.min[0]]) >= k.min[1])).length;
  else if (k.sum) v = L.filter(inSt).reduce((a, c) => a + num(c[k.sum]), 0);
  else if (k.sumProduct) v = L.filter(inSt).reduce((a, c) => a + num(c[k.sumProduct[0]]) * num(c[k.sumProduct[1]]) / (k.div || 1), 0);
  else if (k.avgMargin) { const live = L.filter(inSt).filter(c => num(c[k.avgMargin[1]]) > 0); return live.length ? Math.round(100 * live.reduce((a, c) => a + (num(c[k.avgMargin[1]]) - num(c[k.avgMargin[0]])) / num(c[k.avgMargin[1]]), 0) / live.length) + "%" : "—"; }
  else if (k.overdue) v = L.filter(c => c.nextDate && c.nextDate < today() && st(c) !== B.stages[B.stages.length - 1]).length;
  return k.money ? money(v) : (v ?? "—");
}
export async function mountAll(root = document) {
  await starterConf();
  for (const el of root.querySelectorAll(".wbooks[data-books]")) {
    const biz = el.dataset.books; if (!cf(biz)) { el.innerHTML = ""; continue; }
    if (!cache[biz]) cache[biz] = await jget(`/api/books/${biz}`).catch(() => ({ error: "The bridge didn't answer." }));
    draw(el);
  }
}
function draw(el) {
  const biz = el.dataset.books, kind = el.dataset.kind, d = cache[biz];
  if (!d || d.error) { el.innerHTML = `<p class="empty">${esc((d && d.error) || "No books yet.")} ${d && d.error && /bridge/.test(d.error) ? "" : ""}</p>`; return; }
  // several stores (e-commerce): one filter for every tab; an item with no store belongs to the first one
  if (biz === "e-commerce" && !STARTER) {
    const stores = storesOf(d), cur = curStore(stores), only = (L) => cur ? L.filter(x => (x.store || stores[0]) === cur) : L;
    const bar = `<div class="bstores" role="group" aria-label="Store"><span>Store</span>${["", ...stores].map(s => `<button type="button" class="mini" data-bstore="${esc(s)}" aria-pressed="${s === cur}">${s ? esc(s) : "All stores"}</button>`).join("")}
      <button type="button" class="mini" data-baddstore title="Add a store's name; its folder in the E-commerce repo (shops/) adds it too">+ Store</button></div><datalist id="bstorelist">${stores.map(s => `<option value="${esc(s)}">`).join("")}</datalist>`;
    const dd = { ...d, crm: only(d.crm), money: only(d.money) };
    if (kind === "summary" && !d.crm.length && !d.money.length) { el.innerHTML = ""; return; }
    el.innerHTML = bar + (kind === "crm" ? crmHTML(biz, dd.crm, cur || stores[0]) : kind === "money" ? moneyHTML(biz, dd.money, cur || stores[0], cur ? null : { all: d.money, stores }) : summaryHTML(biz, dd));
    return;
  }
  el.innerHTML = kind === "crm" ? crmHTML(biz, d.crm) : kind === "money" ? moneyHTML(biz, d.money) : summaryHTML(biz, d);
}
const storesOf = (d) => (d.stores && d.stores.length ? d.stores : ["Shop 1"]).concat(extraStores.filter(s => !(d.stores || []).includes(s)));
const extraStores = (() => { try { return JSON.parse(localStorage.getItem("pyrex.books.stores") || "[]"); } catch { return []; } })();
const curStore = (stores) => { const v = localStorage.getItem("pyrex.books.store") || ""; return stores.includes(v) ? v : ""; };

function crmHTML(biz, L, store) {
  const C = cf(biz).crm, edit = el => "";
  const overdue = (x) => x.nextDate && x.nextDate < today() && !["Lost", "Dropped", "Ended", "Paid out", "Adopted"].includes(x.stage);
  const show = (x) => C.fields.filter(([k, , t]) => t === "num" && x[k]).map(([k, n]) => `${esc(n.replace(/ \$.*| \$/, ""))}: ${k === "views" ? Number(x[k]).toLocaleString("en-CA") : money(x[k])}`).join(" · ");
  return `<div class="wcard"><h3>${esc(C.title)} <span class="wmuted">${L.length} · like ${esc(C.like)}</span></h3>
    <div class="wkpis">${C.kpis(L).map(([l, v, s]) => `<div class="wkpi"><span>${esc(l)}</span><b>${esc(String(v))}</b>${s ? `<small>${esc(s)}</small>` : ""}</div>`).join("")}</div>
    <form class="bform" data-bform="${esc(biz)}" data-kind="crm" autocomplete="off">
      ${C.fields.map(([k, n, t]) => `<label><span>${esc(n)}</span><input name="${k}" type="${t === "date" ? "date" : t === "num" ? "number" : "text"}" ${t === "num" ? 'step="any" min="0"' : ""} ${t === "store" ? `list="bstorelist" value="${esc(store || "")}"` : ""} ${k === "name" ? "required" : ""}></label>`).join("")}
      <label><span>Stage</span><select name="stage">${C.stages.map(s => `<option>${esc(s)}</option>`).join("")}</select></label>
      <input type="hidden" name="id"><button type="submit" class="btn yes">Add ${esc(C.noun)}</button><button type="button" class="btn" data-bcancel hidden>Cancel edit</button></form>
    <p class="wsrc">Business names only: Pyrex keeps no emails or phone numbers (those stay in the business's own CRM). Saved in <code>vault/books/${esc(biz)}.json</code>.</p>
    <div class="wboard">${C.stages.map((st, i) => { const items = L.filter(x => (x.stage || C.stages[0]) === st);
      return `<section class="wcol"><header><b>${esc(st)}</b><em>${items.length}</em></header><div class="wcards">${items.map(x => `<div class="wdeal${overdue(x) ? " rot" : ""}">
        <b>${esc(x.name)}</b>${show(x) ? `<span>${show(x)}</span>` : ""}${x.next ? `<small>${esc(x.next)}${x.nextDate ? " · " + esc(x.nextDate.slice(5)) : ""}</small>` : x.nextDate ? `<small>${esc(x.nextDate)}</small>` : ""}
        <span class="bacts">${i > 0 ? `<button type="button" class="mini" data-bmove="${esc(x.id)}" data-to="${esc(C.stages[i - 1])}" aria-label="Move back">◀</button>` : ""}${i < C.stages.length - 1 ? `<button type="button" class="mini" data-bmove="${esc(x.id)}" data-to="${esc(C.stages[i + 1])}" aria-label="Move on">▶</button>` : ""}
        <button type="button" class="mini" data-bedit="${esc(x.id)}" aria-label="Edit">✎</button><button type="button" class="mini" data-bdel="${esc(x.id)}" data-kind="crm" aria-label="Remove">✕</button></span></div>`).join("") || '<p class="empty">—</p>'}</div></section>`; }).join("")}</div></div>`;
}

function moneyHTML(biz, M, store, multi) {
  const C = cf(biz).money; if (!C) return "";
  const month = (d) => (d || "").slice(0, 7), now = today().slice(0, 7);
  const months = []; { const dt = new Date(); dt.setDate(1); for (let i = 5; i >= 0; i--) { const x = new Date(dt.getFullYear(), dt.getMonth() - i, 1); months.push(x.toISOString().slice(0, 7)); } }
  const sum = (f) => M.filter(f).reduce((s, x) => s + num(x.amount), 0);
  const inM = (m) => sum(x => x.dir === "in" && month(x.date) === m), outM = (m) => sum(x => x.dir !== "in" && month(x.date) === m);
  const prev = months[4], thisIn = inM(now), thisOut = outM(now);
  const recurring = sum(x => x.dir === "in" && x.recurring && (Date.now() - Date.parse(x.date)) / 864e5 <= 31);
  let extra = "";
  if (C.ecom) {   // the store's own ratios, all-time from what's recorded
    const s = sum(x => x.dir === "in" && x.category === "Sales"), ad = sum(x => x.category === "Ad spend"), cogs = sum(x => x.category === "Product cost"),
      fees = sum(x => ["Payment fees", "Shipping", "Refunds"].includes(x.category));
    extra = `<div class="wkpi"><span>ROAS</span><b>${ad ? (s / ad).toFixed(2) + "×" : "—"}</b><small>sales ÷ ad spend</small></div><div class="wkpi"><span>POAS</span><b>${ad ? ((s - cogs - fees) / ad).toFixed(2) + "×" : "—"}</b><small>(sales − product cost − fees, shipping, refunds) ÷ ad spend</small></div>`;
  }
  const max = Math.max(1, ...months.map(m => Math.max(inM(m), outM(m))));
  const chart = `<svg class="bchart" viewBox="0 0 ${months.length * 60} 120" preserveAspectRatio="none" aria-label="Money in and out, last six months">${months.map((m, i) => {
    const hi = 100 * inM(m) / max, ho = 100 * outM(m) / max, x = i * 60 + 10;
    return `<rect class="in" x="${x}" y="${104 - hi}" width="18" height="${hi}"/><rect class="out" x="${x + 21}" y="${104 - ho}" width="18" height="${ho}"/><text x="${x + 20}" y="117">${m.slice(5)}</text>`; }).join("")}</svg>`;
  const cats = {}; for (const x of M.filter(x => x.date && x.date.slice(0, 4) === now.slice(0, 4))) cats[(x.dir === "in" ? "+ " : "− ") + (x.category || "Other")] = (cats[(x.dir === "in" ? "+ " : "− ") + (x.category || "Other")] || 0) + num(x.amount);
  const cmax = Math.max(1, ...Object.values(cats));
  return `<div class="wgrid">
    <div class="wcard span2"><h3>Money <span class="wmuted">a small P&amp;L from what you record · CAD</span></h3>
      <div class="wkpis"><div class="wkpi"><span>In this month</span><b>${money(thisIn)}</b></div><div class="wkpi"><span>Out this month</span><b>${money(thisOut)}</b></div>
        <div class="wkpi"><span>Profit this month</span><b class="${thisIn - thisOut < 0 ? "neg" : ""}">${money(thisIn - thisOut)}</b></div><div class="wkpi"><span>Profit last month</span><b>${money(inM(prev) - outM(prev))}</b></div>
        <div class="wkpi"><span>Recurring in</span><b>${money(recurring)}</b><small>monthly items in the last 31 days</small></div>${extra}</div></div>
    ${multi && multi.stores.length > 1 ? storeTable(multi) : ""}
    ${M.length ? `<div class="wcard"><h3>Six months <span class="wmuted"><i class="lg in"></i>in <i class="lg out"></i>out</span></h3>${chart}</div>` : ""}
    ${Object.keys(cats).length ? `<div class="wcard"><h3>This year by category</h3><ul class="wbars">${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<li><span>${esc(k)}</span><i style="width:${(100 * v / cmax).toFixed(1)}%"></i><b>${money(v)}</b></li>`).join("")}</ul></div>` : ""}
    <div class="wcard span2"><h3>Record money</h3>
      <form class="bform" data-bform="${esc(biz)}" data-kind="money" autocomplete="off">
        <label><span>Date</span><input name="date" type="date" value="${today()}"></label>
        <label><span>In or out</span><select name="dir"><option value="in">Money in</option><option value="out">Money out</option></select></label>
        <label><span>Amount $</span><input name="amount" type="number" step="0.01" min="0" required></label>
        <label><span>Category</span><select name="category">${[...C.in.map(c => ["in", c]), ...C.out.map(c => ["out", c])].map(([d, c]) => `<option data-dir="${d}"${d === "out" ? " hidden" : ""}>${esc(c)}</option>`).join("")}</select></label>
        ${C.ecom ? `<label><span>Store</span><input name="store" type="text" list="bstorelist" value="${esc(store || "")}"></label>` : ""}
        <label><span>For (business name)</span><input name="who" type="text"></label>
        <label class="chk"><input name="recurring" type="checkbox"><span>Monthly</span></label>
        <label class="wide"><span>Note</span><input name="note" type="text"></label>
        <input type="hidden" name="id"><button type="submit" class="btn yes">Record</button></form>
      <table class="wtable"><tr><th>Date</th><th>In / out</th><th>Category</th><th>For</th><th>Amount</th><th></th></tr>
        ${M.slice(0, 120).map(x => `<tr><td>${esc(x.date)}</td><td>${x.dir === "in" ? "in" : "out"}${x.recurring ? " · monthly" : ""}</td><td>${esc(x.category || "")}</td><td>${esc(x.who || "")}${x.note ? ` <small class="wmuted">${esc(x.note)}</small>` : ""}</td><td class="${x.dir === "in" ? "pos" : "neg"}">${x.dir === "in" ? "+" : "−"}${money(x.amount).replace("−", "")}</td><td><button type="button" class="mini" data-bdel="${esc(x.id)}" data-kind="money" aria-label="Remove">✕</button></td></tr>`).join("") || '<tr><td colspan="6" class="empty">Nothing recorded yet.</td></tr>'}</table>
      <p class="wsrc">Saved in <code>vault/books/${esc(biz)}.json</code>. Money you record here is yours to keep up to date; Pyrex adds nothing on its own.</p></div></div>`;
}

// every store side by side (All stores view): this month's sales, spend and profit, and all-time ROAS and POAS
function storeTable({ all, stores }) {
  const now = today().slice(0, 7), of = (s) => all.filter(x => (x.store || stores[0]) === s), sum = (L, f) => L.filter(f).reduce((a, x) => a + num(x.amount), 0);
  const rows = stores.map(s => { const L = of(s), sales = sum(L, x => x.dir === "in" && x.category === "Sales"), ad = sum(L, x => x.category === "Ad spend"),
    cogs = sum(L, x => x.category === "Product cost"), fees = sum(L, x => ["Payment fees", "Shipping", "Refunds"].includes(x.category));
    const inM = sum(L, x => x.dir === "in" && (x.date || "").startsWith(now)), outM = sum(L, x => x.dir !== "in" && (x.date || "").startsWith(now));
    return `<tr><td><button type="button" class="link" data-bstore="${esc(s)}">${esc(s)}</button></td><td>${money(inM)}</td><td>${money(outM)}</td><td class="${inM - outM < 0 ? "neg" : "pos"}">${money(inM - outM)}</td><td>${ad ? (sales / ad).toFixed(2) + "×" : "—"}</td><td>${ad ? ((sales - cogs - fees) / ad).toFixed(2) + "×" : "—"}</td></tr>`; }).join("");
  return `<div class="wcard span2"><h3>By store <span class="wmuted">each shop's numbers stay separate</span></h3><table class="wtable"><tr><th>Store</th><th>In this month</th><th>Out this month</th><th>Profit this month</th><th>ROAS</th><th>POAS</th></tr>${rows}</table></div>`;
}

// a small card for each business's first page: the headline numbers from its books
function summaryHTML(biz, d) {
  if (!d.crm.length && !d.money.length) return "";   // nothing recorded: no card of zeros (owner, Dec 7); the tabs are where to add the first one
  const C = cf(biz); const k = C.crm.kpis(d.crm).slice(0, 3);
  const now = today().slice(0, 7), inM = d.money.filter(x => x.dir === "in" && (x.date || "").startsWith(now)).reduce((s, x) => s + num(x.amount), 0), outM = d.money.filter(x => x.dir !== "in" && (x.date || "").startsWith(now)).reduce((s, x) => s + num(x.amount), 0);
  return `<div class="wcard span2"><h3>Books <span class="wmuted">${esc(C.crm.title)}${C.money ? " and money" : ""}</span></h3><div class="wkpis">${k.map(([l, v]) => `<div class="wkpi"><span>${esc(l)}</span><b>${esc(String(v))}</b></div>`).join("")}${C.money ? `<div class="wkpi"><span>Profit this month</span><b>${money(inM - outM)}</b></div>` : ""}</div>
    ${!d.crm.length && !d.money.length ? `<p class="wmuted">Nothing recorded yet. Open the ${esc(C.crm.title)}${C.money ? " or Money" : ""} tab to add the first one.</p>` : ""}</div>`;
}

// ---------- events ----------
document.addEventListener("submit", async (e) => {
  const f = e.target.closest(".bform"); if (!f) return; e.preventDefault();
  const biz = f.getAttribute("data-bform"), kind = f.getAttribute("data-kind"), item = {};   // (not f.dataset: a field named "dataset" would hide it)
  for (const el of f.elements) { if (!el.name || el.name === "id") continue; item[el.name] = el.type === "checkbox" ? el.checked : el.type === "number" ? (el.value === "" ? undefined : Number(el.value)) : el.value; }
  for (const k of Object.keys(item)) if (item[k] === undefined || item[k] === "") delete item[k];
  const id = f.elements.id && f.elements.id.value;
  const r = await jpost(`/api/books/${biz}`, { kind, action: id ? "update" : "add", id, item }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
  if (!r.ok) { alertIn(f, r.error); return; }
  cache[biz] = { crm: r.crm, money: r.money, stores: r.stores }; for (const el of document.querySelectorAll(`.wbooks[data-books="${biz}"]`)) draw(el);
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b || !b.closest(".wbooks")) return;
  const box = b.closest(".wbooks"), biz = box.dataset.books;
  if (b.dataset.bmove) { const r = await jpost(`/api/books/${biz}`, { kind: "crm", action: "update", id: b.dataset.bmove, item: { stage: b.dataset.to } }); if (r.ok) { cache[biz] = { crm: r.crm, money: r.money, stores: r.stores }; draw(box); } return; }
  if (b.dataset.bdel) { if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Sure?"; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = "✕"; } }, 2500); return; }
    const r = await jpost(`/api/books/${biz}`, { kind: b.dataset.kind, action: "remove", id: b.dataset.bdel }); if (r.ok) { cache[biz] = { crm: r.crm, money: r.money, stores: r.stores }; draw(box); } return; }
  if (b.dataset.bedit) { const x = cache[biz].crm.find(i => i.id === b.dataset.bedit), f = box.querySelector('.bform[data-kind="crm"]'); if (!x || !f) return;
    for (const el of f.elements) if (el.name) el.value = el.name === "id" ? x.id : (x[el.name] ?? "");
    f.querySelector('button[type="submit"]').textContent = "Save changes"; f.querySelector("[data-bcancel]").hidden = false; f.scrollIntoView({ block: "nearest" }); return; }
  if (b.dataset.bcancel !== undefined) { draw(box); return; }
  if (b.dataset.bstore !== undefined) { localStorage.setItem("pyrex.books.store", b.dataset.bstore); for (const el of document.querySelectorAll(`.wbooks[data-books="${biz}"]`)) draw(el); return; }
  if (b.dataset.baddstore !== undefined) {
    const bar = b.closest(".bstores"); if (bar.querySelector("input")) return;
    const i = document.createElement("input"); i.type = "text"; i.placeholder = "Store name, e.g. Shop 2"; i.maxLength = 40; bar.append(i); i.focus();
    i.onkeydown = (ev) => { if (ev.key === "Escape") i.remove(); if (ev.key !== "Enter") return; const v = i.value.trim().replace(/\s+/g, " "); if (!v) return i.remove();
      if (!extraStores.includes(v)) { extraStores.push(v); localStorage.setItem("pyrex.books.stores", JSON.stringify(extraStores)); } localStorage.setItem("pyrex.books.store", v); for (const el of document.querySelectorAll(`.wbooks[data-books="${biz}"]`)) draw(el); };
    return; }
});
document.addEventListener("change", (e) => {   // keep the category list to the matching direction
  const f = e.target.closest('.bform[data-kind="money"]'); if (!f || e.target.name !== "dir") return;
  const dir = e.target.value, sel = f.elements.category; let first = null;
  for (const o of sel.options) { o.hidden = o.dataset.dir !== dir; if (!o.hidden && !first) first = o; }
  if (sel.selectedOptions[0] && sel.selectedOptions[0].hidden && first) sel.value = first.value;
});
function alertIn(f, msg) { let p = f.querySelector(".berr"); if (!p) { p = document.createElement("p"); p.className = "berr fix"; f.append(p); } p.textContent = msg; }
