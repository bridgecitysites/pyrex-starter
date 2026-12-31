// The Watchfire's site picker (Website creation → Websites, owner, Dec 23): every website we build, one job at a time,
// and every job's money side by side for the general view.
// - Facts come from each site's own folder on this PC (status, pages, what's left before launch, last change).
// - A job's details and money come from Web Forge's private repo (data/leads.csv, data/clients.csv), the record that
//   already exists, plus any money the owner records in the Watchfire's books (vault/books/websites.json, "For").
//   Owner's decision, Dec 23: the Watchfire may show a job's full details, contact details included, because they
//   stay in the private websites repo on this PC. They are shown only in the local HUD (127.0.0.1), never copied into
//   Pyrex's repo, the vault, the published page (app/) or a receipt.
// - Visits come only from a site's own read-only feed (/owner/api/feed), on its real https address, with a key the
//   owner saves in Settings → API keys as a custom key (e.g. "bcs-feed"). The key goes only to that address and
//   never reaches the page. A site's feed holds only its own traffic.
// - The Bridge City Studio app's own records on this PC say where each business stands and what it has paid, so work
//   done in Pyrex shows under the same name as in the app. Only names, stages and money are read from it, never
//   contact details or messages.
// Nothing here writes anything.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { getKey } from "./keys.mjs";
import { books } from "./ledger.mjs";
import { csv } from "./business.mjs";

const norm = (s) => String(s || "").toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");
const num = (v) => Number(String(v ?? "").replace(/[$,\s]/g, "")) || 0;
const round = (n) => Math.round(n * 100) / 100;
const safeBooks = () => { const b = books("websites"); return b && Array.isArray(b.crm) ? b : { crm: [], money: [] }; };
const repoCsv = (cfg, name) => { try { return csv(fs.readFileSync(path.join(cfg.workspace, "websites", "data", name), "utf8")); } catch { return []; } };

// The Studio app's records, wherever this PC keeps the app (data/paths.json, then the older nested layout).
const APPS = ["bridge-city-studio-app", "bridge-city-studio/studio-app"];
const folderKey = (f) => String(f || "").replace(/\\/g, "/").replace(/\/(index\.html)?$/, "").replace(/^.*?(sites\/)/, "$1");
const slug = (v) => String(v || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "business";
const DONE = ["Launched", "Handed over", "Cancelled"];
function appRows(cfg) {
  let db = null;
  for (const d of APPS) { db = readJSON(path.join(cfg.workspace, d, "data", "studio.json")); if (db && Array.isArray(db.clients)) break; db = null; }
  if (!db) return [];
  const live = (l) => (Array.isArray(l) ? l : []).filter(x => !x.void), today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Regina" }).format(new Date());
  return db.clients.map(c => {
    const projects = live(db.projects).filter(p => p.clientId === c.id), open = projects.filter(p => !DONE.includes(p.stage));
    const invoices = new Set(live(db.invoices).filter(i => i.clientId === c.id).map(i => i.id));
    const lines = live(db.payments).filter(p => invoices.has(p.invoiceId)).map(p => ({ date: p.date || "", dir: "in", amount: num(p.amount), category: "Payment", note: "", from: "Studio app" }));
    const booked = round(live(db.quotes).filter(q => q.clientId === c.id && q.status === "accepted").reduce((t, q) => t + (q.items || []).reduce((u, l) => u + num(l.qty) * num(l.rate), 0), 0));
    const monthly = round(live(db.care).filter(x => x.clientId === c.id && (!x.end || x.end >= today)).reduce((t, x) => t + num(x.amount), 0));
    const stage = c.status && c.status !== "Active" ? c.status : open[0]?.stage || (projects.some(p => p.stage === "Launched") ? "Launched" : projects.some(p => p.stage === "Handed over") ? "Handed over" : "New inquiry");
    const site = open.find(p => p.service === "Website");
    return { id: c.id, name: String(c.name || ""), key: norm(c.name), folders: projects.map(p => folderKey(p.folder)).filter(Boolean), stage, wants: c.status === "Active" && !!site, lines, booked, monthly };
  });
}

// One job: its lead row (found by its draft folder, else its name), its client row, and its money from both records.
function job(cfg, name, folder, apps = appRows(cfg)) {
  const k = norm(name), f = folder ? folder.replace(/\\/g, "/").replace(/\/$/, "") : "";
  const lead = repoCsv(cfg, "leads.csv").find(r => (f && String(r["Draft Folder Path"] || "").replace(/\\/g, "/").replace(/\/(index\.html)?$/, "").endsWith(f)) || norm(r["Business Name"]) === k) || null;
  const app = apps.find(a => (f && a.folders.includes(folderKey(f))) || (a.key && (a.key === k || (lead && a.key === norm(lead["Business Name"]))))) || null;
  const bizName = app ? app.name : lead ? lead["Business Name"] : name, kk = norm(bizName);
  const client = repoCsv(cfg, "clients.csv").find(r => norm(r["Business Name"]) === kk || norm(r.Client) === kk) || null;
  const lines = [];
  if (app && app.lines.length) lines.push(...app.lines);   // the app's payments win, so nothing is counted twice
  else if (client) {   // what the client record says was received: a deposit or balance counts once it has a date
    if (num(client["Deposit Amount"]) && client["Deposit Date"]) lines.push({ date: client["Deposit Date"], dir: "in", amount: num(client["Deposit Amount"]), category: "Build deposit", note: "", from: "clients.csv" });
    if (num(client["Balance Amount"]) && client["Balance Date"]) lines.push({ date: client["Balance Date"], dir: "in", amount: num(client["Balance Amount"]), category: "Build balance", note: "", from: "clients.csv" });
  }
  const b = safeBooks(), card = b.crm.find(x => norm(x.name) === kk || norm(x.name) === k) || null;
  for (const x of b.money) if (norm(x.who) === kk || norm(x.who) === k) lines.push({ date: x.date, dir: x.dir === "in" ? "in" : "out", amount: num(x.amount), category: x.category || "", note: x.note || "", recurring: !!x.recurring, from: "Watchfire books" });
  const sum = (d) => round(lines.filter(x => x.dir === d).reduce((s, x) => s + x.amount, 0));
  const keep = (r, skip = []) => r && Object.fromEntries(Object.entries(r).filter(([c, v]) => v && !skip.includes(c)));
  return { name: bizName, lead: keep(lead), client: keep(client),
    project: card && { stage: card.stage || "", package: card.package || "", value: num(card.value), care: num(card.care), next: card.next || "", nextDate: card.nextDate || "" },
    stage: app ? app.stage : "", booked: app && app.booked ? app.booked : client ? num(client["Build Price"]) : card ? num(card.value) : 0, monthly: app && app.monthly ? app.monthly : client ? num(client["Monthly Fee"]) : card ? num(card.care) : 0,
    lines: lines.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 200), in: sum("in"), out: sum("out"), net: round(sum("in") - sum("out")),
    sources: [...(app ? ["the Studio app's records (stage and money only)"] : []), "websites/data/leads.csv", "websites/data/clients.csv", "vault/books/websites.json"] };
}
// Every job's money side by side for the general view: client records plus the Watchfire's books, grouped by business.
export function byJob(cfg) {
  const g = {}, add = (who, dir, amount, from) => { const r = g[norm(who) || "none"] ||= { job: String(who || "").trim() || "Not tied to a job", in: 0, out: 0, booked: 0, monthly: 0, from: new Set() }; r[dir] += amount; r.from.add(from); return r; };
  const paid = appRows(cfg).filter(a => a.lines.length || a.booked || a.monthly), inApp = new Set(paid.map(a => a.key));
  for (const a of paid) { const r = add(a.name, "in", a.lines.reduce((t, l) => t + l.amount, 0), "Studio app"); r.booked += a.booked; r.monthly += a.monthly; }
  for (const c of repoCsv(cfg, "clients.csv")) { const who = c["Business Name"] || c.Client; if (!who || inApp.has(norm(who))) continue;
    const r = add(who, "in", (c["Deposit Date"] ? num(c["Deposit Amount"]) : 0) + (c["Balance Date"] ? num(c["Balance Amount"]) : 0), "clients.csv"); r.booked += num(c["Build Price"]); r.monthly += /active/i.test(c["Care Status"] || "") ? num(c["Monthly Fee"]) : 0; }
  for (const x of safeBooks().money) add(x.who, x.dir === "in" ? "in" : "out", num(x.amount), "Watchfire books");
  const rows = Object.values(g).map(r => ({ job: r.job, in: round(r.in), out: round(r.out), net: round(r.in - r.out), booked: round(r.booked), monthly: round(r.monthly), from: [...r.from].join(" + ") })).sort((a, b) => b.in - a.in);
  const total = rows.reduce((t, r) => ({ in: round(t.in + r.in), out: round(t.out + r.out), net: round(t.net + r.net), monthly: round(t.monthly + r.monthly) }), { in: 0, out: 0, net: 0, monthly: 0 });
  return { rows, total };
}

const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
const lastChange = (dir) => { const r = spawnSync("git", ["-C", dir, "log", "-1", "--format=%cI", "--", "."], { encoding: "utf8", windowsHide: true }); return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null; };
const htmlCount = (dir) => { let n = 0; const walk = (d, depth) => { let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of list) { if (e.name.startsWith(".") || ["node_modules", "server", "owner", "deploy", "errors", "host"].includes(e.name)) continue; if (e.isDirectory() && depth < 2) walk(path.join(d, e.name), depth + 1); else if (e.isFile() && e.name.endsWith(".html") && !/^(404|index-v\d+)/.test(e.name)) n++; } }; walk(dir, 0); return n; };

// The sites with their own back end. Their feed address comes from the site's own settings, never from here.
const OWN = [
  { id: "bridge-city-studio", name: "Bridge City Studio", kind: "Our own studio website", repo: "bridge-city-studio", dir: "website/bridge-city-studio", keyName: "bcs-feed",
    read: (dir) => { const c = readJSON(path.join(dir, "content.json")) || {}; return { live: !!c.live, url: c.live && /^https:\/\/[a-z0-9.-]+$/i.test(c.siteUrl || "") ? c.siteUrl : "", pending: Array.isArray(c.pending) ? c.pending.map(String).slice(0, 12) : [], languages: "English and French", backend: "Visit counter and owner area (/owner)", pages: Object.keys(c.slugs || {}).length * 2 || null }; } },
  { id: "cozy-party", name: "The Cozy Party", kind: "Event website", repo: "cozy", dir: "site-v3.5", keyName: "cozy-feed",
    read: () => ({ live: false, url: "", pending: [], languages: "English", backend: "Owner area: editor, events, visitors, ticket sales, money and people (/owner). No Watchfire feed yet" }) },
];

export function sitesList(cfg) {
  const out = [];
  for (const s of OWN) {
    const dir = path.join(cfg.workspace, s.repo, s.dir);
    if (!fs.existsSync(dir)) continue;
    const f = s.read(dir);
    out.push({ id: s.id, name: s.name, kind: s.kind, group: "ours", status: f.live ? "Live" : "Draft, not live", live: f.live, url: f.url, pages: f.pages || htmlCount(dir), languages: f.languages,
      backend: f.backend, pending: f.pending, changed: lastChange(dir), keyName: s.keyName, keySet: !!getKey("custom:" + s.keyName), source: `${s.repo}/${s.dir}` });
  }
  // client drafts built by Web Forge: sites/<niche>/<business>/ in the websites repo (business name and niche only)
  const base = path.join(cfg.workspace, "websites", "sites");
  let niches = []; try { niches = fs.readdirSync(base, { withFileTypes: true }).filter(d => d.isDirectory()); } catch {}
  for (const n of niches) {
    let biz = []; try { biz = fs.readdirSync(path.join(base, n.name), { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(path.join(base, n.name, d.name, "index.html"))); } catch {}
    for (const b of biz) {
      const dir = path.join(base, n.name, b.name), name = b.name.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
      out.push({ id: "draft-" + n.name + "-" + b.name, name, kind: "Client draft · " + n.name.replace(/-/g, " "), group: "drafts", status: "Private draft, not live", live: false, url: "",
        pages: htmlCount(dir), languages: "", backend: "", pending: [], changed: lastChange(dir), keyName: "", keySet: false, source: `websites/sites/${n.name}/${b.name}`, preview: `sites/${n.name}/${b.name}/index.html` });
    }
  }
  const apps = appRows(cfg);
  for (const s of out) { const j = job(cfg, s.name, s.group === "drafts" ? s.source.replace(/^websites\//, "") : "", apps); s.name = j.name; s.earned = j.in; s.net = j.net; s.stage = j.stage || (j.project ? j.project.stage : j.lead ? j.lead.Stage || "" : ""); }
  // People the app says are waiting for a website that has no folder yet: the next thing to build, and where to save it.
  const have = new Set(out.map(s => norm(s.name)));
  for (const a of apps.filter(x => x.wants && !have.has(x.key))) out.push({ id: "app-" + a.id, name: a.name, kind: "Asked for a website · nothing built yet", group: "drafts", status: "Waiting for a draft", live: false, url: "", pages: 0, languages: "", backend: "", pending: [], changed: null,
    keyName: "", keySet: false, source: `websites/${a.folders[0] || "sites/inbound/" + slug(a.name)}`, preview: "", earned: a.lines.reduce((t, l) => t + l.amount, 0), net: a.lines.reduce((t, l) => t + l.amount, 0), stage: a.stage });
  return { sites: out, byJob: byJob(cfg), source: "each site's own folder; stages and money from the Studio app, websites/data/clients.csv and the Watchfire's books" };
}

// One site, with its visits when it can be read. Every gap is said plainly.
export async function siteDetail(cfg, id, days, fetcher = fetch) {
  const s = sitesList(cfg).sites.find(x => x.id === id);
  if (!s) return null;
  const d = [7, 30, 90, 365].includes(days) ? days : 30;
  let visits = null, why = "";
  if (s.group !== "ours") why = "A client draft has no visit counter. It gets one when it is built for real and goes live.";
  else if (s.id === "cozy-party") why = "Cozy's owner area counts visits, but it has no read-only feed for the Watchfire yet.";
  else if (!s.live || !s.url) why = "Not live yet, so there are no real visits to show. Visits appear here once the site is online.";
  else if (!s.keySet) why = `Live, but Pyrex has no key for its feed. Save it in Settings → API keys as the custom key "${s.keyName}".`;
  else {
    try {
      const r = await fetcher(`${s.url}/owner/api/feed?days=${d}`, { headers: { Authorization: "Bearer " + getKey("custom:" + s.keyName), Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(8000) });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.funnel) visits = { days: d, from: j.from, to: j.to, first: j.first, funnel: j.funnel, byDay: (j.days || []).slice(-366), pages: j.pages || [], sources: j.sources || [], needs: j.needs || [], lang: j.lang || [], device: j.device || [], city: j.city || [], keepDays: j.keepDays, read: new Date().toISOString() };
      else why = r.status === 401 ? "The site refused the key. Check that the key in Pyrex matches the site's FEED_KEY." : `The site answered ${r.status}.`;
    } catch (e) { why = "Couldn't reach the site: " + String(e.message || e).slice(0, 120); }
  }
  return { ...s, visits, why, job: job(cfg, s.name, s.group === "drafts" ? s.source.replace(/^websites\//, "") : "") };
}
