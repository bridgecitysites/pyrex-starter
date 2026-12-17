// The Watchfire's data: one record per business, read from that business's own repo on this PC.
// Real figures only, each with its source; anything that can't be read says so. Privacy (CLAUDE.md):
// business names, niches, stages and dates only — never phone numbers, emails, people's names, street
// addresses or notes from a CRM, and nothing from job-finder at all.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { repoDir, isStarter } from "./config.mjs";

const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };
const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
const skDate = (ms = Date.now()) => isStarter() ? new Date(ms).toLocaleDateString("en-CA") : new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
const strip = (s) => String(s || "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*|`/g, "").trim();
const DAY = 864e5;

// ---------- small readers ----------
export function csv(text) {                       // RFC 4180: quotes, doubled quotes, newlines in quotes
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < (text || "").length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || "").trim()])));
}
function table(md, after) {                        // the first markdown table after a heading (or anywhere)
  const t = after ? (md || "").split(after)[1] || "" : md || "";
  const lines = t.split(/\r?\n/); const out = []; let started = false;
  for (const l of lines) {
    if (/^\s*\|/.test(l)) { started = true; if (/^\s*\|\s*-/.test(l)) continue; out.push(l.trim().replace(/^\||\|$/g, "").split("|").map(c => strip(c))); }
    else if (started) break;
  }
  const head = out.shift() || [];
  return out.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] || ""])));
}
const bullets = (md) => Object.fromEntries((md || "").split(/\r?\n/).map(l => /^\s*-\s+\*\*([^*:]+):?\*\*:?\s*(.*)/.exec(l)).filter(Boolean).map(m => [m[1].trim().toLowerCase(), strip(m[2])]));
const firstDate = (md) => (/Updated (\d{4}-\d{2}-\d{2})/.exec(md || "") || [])[1] || null;
const logLines = (md, n = 6) => ((md || "").split(/^## Log/m)[1] || "").split(/\r?\n/).map(l => /^\s*-\s+(\d{4}-\d{2}-\d{2})[:,]?\s*(.*)/.exec(l)).filter(Boolean).slice(0, n).map(m => ({ date: m[1], text: strip(m[2]).slice(0, 220) }));

function git(dir, args) { const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", windowsHide: true }); return r.status === 0 ? r.stdout : null; }
export function activity(dir) {
  if (!fs.existsSync(path.join(dir, ".git"))) return null;
  const since = new Date(Date.now() - 30 * DAY).toISOString();
  const log = git(dir, ["log", "--since=" + since, "--format=%cI\t%s"]) || "";
  const rows = log.split("\n").filter(Boolean).map(l => { const [d, ...s] = l.split("\t"); return { at: d, subject: s.join("\t") }; });
  const days = [...Array(30)].map((_, i) => skDate(Date.now() - (29 - i) * DAY));
  return { days, series: days.map(d => rows.filter(r => skDate(Date.parse(r.at)) === d).length), total30: rows.length,
    last: (git(dir, ["log", "-1", "--format=%cI"]) || "").trim() || null,
    recent: rows.slice(0, 8).map(r => ({ date: r.at.slice(0, 10), text: r.subject.slice(0, 160) })) };
}
export function skills(dir) {
  const s = readJSON(path.join(dir, ".claude", "settings.json")) || {};
  const plugins = Object.entries(s.enabledPlugins || {}).filter(([, on]) => on).map(([k]) => { const [name, from] = k.split("@"); return { name, from: from || "" }; });
  let local = []; try { local = fs.readdirSync(path.join(dir, ".claude", "skills")).filter(n => fs.existsSync(path.join(dir, ".claude", "skills", n, "SKILL.md"))); } catch {}
  let agents = []; try { agents = fs.readdirSync(path.join(dir, ".claude", "agents")).filter(n => n.endsWith(".md")).map(n => n.replace(/\.md$/, "")); } catch {}
  const mcp = Object.keys((readJSON(path.join(dir, ".mcp.json")) || {}).mcpServers || {});
  return { plugins, local, agents, mcp, source: ".claude/settings.json, .claude/skills, .claude/agents, .mcp.json" };
}
export function agentMap(dir) {
  const m = readJSON(path.join(dir, "docs", "agent-map.json")) || readJSON(path.join(dir, "shared", "agent-map.json")) || readJSON(path.join(dir, "agent-map.json"));
  if (!m) return null;
  return { title: m.title || "", summary: m.summary || "", basedOn: Array.isArray(m.basedOn) ? m.basedOn.join("; ") : (m.basedOn || ""),
    runsOn: m.runsOn || [], departments: (m.departments || []).map(d => ({ name: d.name, job: d.job || "", gate: d.gate || "",
      agents: (d.agents || []).map(a => ({ name: a.name, job: a.job || "", status: a.status || "planned" })) })) };
}
export function docsList(dir, folders) {
  const out = [];
  for (const f of folders) {
    let names = []; try { names = fs.readdirSync(path.join(dir, f)); } catch { continue; }
    for (const n of names) if (n.endsWith(".md") && n !== "README.md") {
      const rel = path.posix.join(f, n); const t = read(path.join(dir, rel)) || "";
      out.push({ path: rel, title: strip((/^#\s+(.*)/m.exec(t) || [])[1] || n.replace(/\.md$/, "").replace(/-/g, " ")) });
    }
  }
  return out.slice(0, 40);
}
const kpi = (label, value, source, extra = {}) => ({ label, value, source, ...extra });

// ---------- per business ----------
function webforge(dir) {
  const log = read(path.join(dir, "SESSION_LOG.md")) || "";
  const sb = Object.fromEntries(table(log, "## Scoreboard").map(r => [strip(r.Metric).toLowerCase(), { count: strip(r.Count), changed: r["Last changed"] }]));
  const leads = csv(read(path.join(dir, "data", "leads.csv")) || "");
  const clients = csv(read(path.join(dir, "data", "clients.csv")) || "");
  const expenses = csv(read(path.join(dir, "data", "expenses.csv")) || "");
  const today = skDate();
  // deal cards: business name, niche and pipeline facts only
  const card = (r) => {
    const contacted = !!r["Date Email Sent"] || !["", "not-called"].includes(r["Call Outcome"] || "");
    const col = r.Stage === "won" || r.Outcome === "won" ? "client" : r["Meeting Date"] ? "meeting" : contacted ? "contacted"
      : r.Stage === "approved" ? "approved" : r.Stage === "drafted" ? "drafted" : r["Qualifier Verdict"] === "promote" ? "call" : "flagged";
    const next = r["Next Action Date"] || "";
    return { name: r["Business Name"], niche: (r.Niche || "other").replace(/-/g, " "), temp: r.Temperature || "", area: r.Area || "", col,
      next, overdue: !!next && next < today, added: r["Date Added"] || "", attempts: Number(r["Call Attempts"] || 0), price: r["Price Quoted"] || "" };
  };
  const cards = leads.filter(r => r["Business Name"]).map(card);
  const COLS = [["flagged", "Flagged for review"], ["call", "Call list"], ["drafted", "Draft built"], ["approved", "Approved by you"], ["contacted", "Contacted"], ["meeting", "Meeting"], ["client", "Client"]];
  const count = (c) => cards.filter(x => x.col === c).length;
  const order = { hot: 0, warm: 1, cold: 2 };
  const board = COLS.map(([k, name]) => ({ key: k, name, count: count(k),
    cards: cards.filter(x => x.col === k).sort((a, b) => (order[a.temp] ?? 3) - (order[b.temp] ?? 3) || String(a.next).localeCompare(String(b.next))).slice(0, 40) }));
  const niches = Object.entries(cards.reduce((m, x) => (m[x.niche] = (m[x.niche] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]);
  const temps = ["hot", "warm", "cold"].map(t => [t, cards.filter(x => x.temp === t).length]);
  const due = cards.filter(x => x.next && x.next <= today && x.col !== "client").sort((a, b) => a.next.localeCompare(b.next)).slice(0, 12);
  const money = { builds: clients.reduce((n, c) => n + (Number(c["Build Price"]) || 0), 0), deposits: clients.reduce((n, c) => n + (Number(c["Deposit Amount"]) || 0), 0),
    mrr: clients.filter(c => /active/i.test(c["Care Status"] || "")).reduce((n, c) => n + (Number(c["Monthly Fee"]) || 0), 0),
    spent: expenses.reduce((n, e) => n + (Number(e["Amount (CAD)"]) || 0), 0), clients: clients.length, expenses: expenses.length,
    source: "data/clients.csv and data/expenses.csv" };
  const n = (k) => (sb[k] || {}).count ?? "—";
  return {
    kpis: [kpi("Researched", n("businesses researched"), "SESSION_LOG.md scoreboard"), kpi("In the CRM", cards.length, "data/leads.csv rows"),
      kpi("Call list", count("call"), "leads.csv: qualifier verdict promote"), kpi("Contacted", n("businesses contacted"), "SESSION_LOG.md scoreboard", { hot: true }),
      kpi("Replies", n("replies received"), "SESSION_LOG.md scoreboard"), kpi("Paying clients", n("paying clients"), "SESSION_LOG.md scoreboard")],
    pipeline: { kind: "count", source: "data/leads.csv and data/clients.csv",
      stages: [{ name: "Found", count: cards.length }, { name: "Call list", count: count("call") + count("drafted") + count("approved") + count("contacted") + count("meeting") + count("client") },
        { name: "Draft built", count: count("drafted") }, { name: "Approved", count: count("approved") }, { name: "Contacted", count: count("contacted") + count("meeting") + count("client") },
        { name: "Meeting", count: count("meeting") + count("client") }, { name: "Client", count: Math.max(count("client"), clients.length) }] },
    crm: { board, niches, temps, due, today, source: "data/leads.csv (business name, niche, stage, temperature and dates only)" },
    money,
    constraint: strip((/\*\*Current constraint[^*]*\*\*:?\s*(.*)/.exec(log) || [])[1] || ""),
    lastSession: strip(((log.split(/\n## /)[1] || "").split("\n")[0]) || ""),
    docs: docsList(dir, ["docs"]),
  };
}

function ecommerce(dir) {
  const st = read(path.join(dir, "STATUS.md")) || "";
  const shops = table(st).map(r => ({ name: strip(r.Shop), stage: r.Stage, sales: r.Sales, next: r["Next action"] }));
  const s1 = read(path.join(dir, "shops", "shop-1", "STATUS.md")) || "";
  const b = bullets(s1);
  const pk = readJSON(path.join(dir, "updates", "latest.json")) || {};
  const sc = pk.scoreboard || {};
  // the launch path, like Shopify's setup guide: the done/not-done steps read from Shop #1's status
  const research = /research done/i.test(b.stage || s1);
  const picked = !/waiting on the owner/i.test(b.stage || "");
  const hasStore = !/no store/i.test(b.stage || "");
  const steps = [
    { name: "Market and budget decided", done: !!b["locked decisions"], note: b["locked decisions"] || "" },
    { name: "Product research", done: research, note: "Q4 shortlist and supplier costs in shared/" },
    { name: "Pick the product", done: picked, note: b["next action"] || "", you: true },
    { name: "Domain, Shopify and supplier accounts", done: hasStore, note: "Each one costs money and needs your OK", you: true },
    { name: "Product pages, photos, policies, feed", done: false },
    { name: "Launch: free listings and organic video", done: false },
    { name: "First sale", done: Number(sc.sales) > 0 },
  ];
  const cur = steps.findIndex(x => !x.done);
  return {
    // Orders, sessions and conversion rate come back once a store is connected and something can measure them (owner, Dec 7: no tiles that measure nothing)
    kpis: [kpi("Total sales", sc.sales != null ? `$${sc.sales}` : "—", "updates/latest.json"),
      kpi("Spent", sc.spent != null ? `$${sc.spent}` : "—", "updates/latest.json"), kpi("Budget", sc.budget != null ? `$${sc.budget} ${sc.currency || ""}` : "—", "updates/latest.json")],
    pipeline: { kind: "milestone", source: "shops/shop-1/STATUS.md", stages: steps.map((x, i) => ({ name: x.name, done: x.done, current: i === cur, you: !!x.you })) },
    shops, setup: steps, shop1: { stage: b.stage || "", locked: b["locked decisions"] || "", undecided: b["not decided yet"] || "", proposal: (b["proposal waiting on the owner (nov 12–13)"] || "").slice(0, 400), name: b["proposed name"] || "", next: b["next action"] || "", money: b["money spent"] || "" },
    research: docsList(dir, ["shared/product-research", "shared/suppliers", "shared"]),
    docs: docsList(dir, ["shops/shop-1", "shared"]),
  };
}

function marketing(dir) {
  const st = read(path.join(dir, "STATUS.md")) || "";
  const b = bullets(st);
  const guide = read(path.join(dir, "docs", "first-client-step-by-step.md")) || "";
  const steps = (guide.match(/^#{2,3}\s+Step\s+\d+[^\n]*/gim) || []).map(h => strip(h.replace(/^#+\s+/, "")));
  const pk = readJSON(path.join(dir, "updates", "latest.json")) || {};
  const dec = String((pk.scoreboard || {}).decisionsConfirmed || "");
  const [done, of] = (/(\d+)\s*of\s*(\d+)/.exec(dec) || [0, 0, 9]).slice(1).map(Number);
  const phases = ["Decide", "Set up accounts and templates", "Find the first client", "Pilot", "Report", "Renew"];
  const ph = /phase 0/i.test(b.stage || "") ? 0 : 1;
  return {
    kpis: [kpi("Clients", (pk.scoreboard || {}).clients ?? "—", "updates/latest.json"), kpi("Decisions confirmed", dec || "—", "updates/latest.json", { hot: done < of }),
      kpi("Spent", strip(b["money spent"] || "—").replace(/\.$/, ""), "STATUS.md"), kpi("Playbook steps", steps.length || "—", "docs/first-client-step-by-step.md")],
    pipeline: { kind: "milestone", source: "CLAUDE.md stages and STATUS.md", stages: phases.map((p, i) => ({ name: p, done: i < ph, current: i === ph, note: i === 0 ? `${done} of ${of} decisions` : "" })) },
    decisions: { done, of, text: (/0 of 9 key decisions confirmed:\s*([^.]*)/.exec(b.stage || "") || [])[1] || "" },
    clients: [], playbook: steps, blocked: b["blocked on the owner"] || "", next: b["next action"] || "", rdQuestion: b["r&d's open question for this business"] || "",
    docs: docsList(dir, ["docs", "."]).filter(d => !/CLAUDE|STATUS/.test(d.path)),
  };
}

function clipping(dir) {
  const st = read(path.join(dir, "STATUS.md")) || "";
  const rows = Object.fromEntries(table(st).map(r => [strip(r.Item).toLowerCase(), r.State]));
  const decisions = ((st.split(/## Decisions for the owner/)[1] || "").split(/\n## /)[0].split(/\r?\n/).map(l => /^\d+\.\s+\*\*([^*]+)\*\*\s*(.*)/.exec(l)).filter(Boolean)).map(m => ({ q: strip(m[1]), detail: strip(m[2]).slice(0, 260) }));
  const pk = readJSON(path.join(dir, "updates", "latest.json")) || {};
  const sc = pk.scoreboard || {};
  const release = Date.parse("2026-11-19T00:00:00-06:00");
  return {
    kpis: [kpi("Clips made", sc.clipsMade ?? "—", "updates/latest.json"), kpi("Posted", sc.posted ?? "—", "updates/latest.json"), 
      kpi("Earned", sc.earned != null ? `$${sc.earned}` : "—", "updates/latest.json"), kpi("Days since GTA 6", Math.floor((Date.now() - release) / DAY), "released 2026-11-19 (STATUS.md)")],
    pipeline: { kind: "count", source: "updates/latest.json", stages: [{ name: "Research", count: 1 }, { name: "Accounts", count: 0 }, { name: "Clips made", count: Number(sc.clipsMade || 0) }, { name: "Posted", count: Number(sc.posted || 0) }, { name: "Earning", count: Number(sc.earned || 0) > 0 ? 1 : 0 }] },
    decisions, state: rows, campaigns: [],
    docs: docsList(dir, ["research", "docs"]),
  };
}

function tours(dir) {
  const st = read(path.join(dir, "STATUS.md")) || "";
  const rows = Object.fromEntries(table(st).map(r => [strip(r.Item).toLowerCase(), r.State]));
  const sc = rows.scoreboard || "";
  const num = (re) => { const m = re.exec(sc); return m ? Number(m[1].replace(/,/g, "")) : null; };
  const pk = readJSON(path.join(dir, "updates", "latest.json")) || {};
  const phase = Number((/Phase\s+(\d)/i.exec(rows.stage || "") || [])[1] ?? 0);
  const STAGES = ["Research and feasibility", "Pipeline build and self-test", "First paying client", "Repeatable delivery"];
  // owner's open items: the numbered list, skipping struck-through ones
  const items = ((st.split(/## Open items for the owner/)[1] || "").split(/\n## /)[0].split(/\r?\n/)
    .map(l => /^\d+\.\s+(.*)/.exec(l)).filter(Boolean).map(m => m[1])).filter(t => !/^~~/.test(t.trim()));
  const decisions = items.map(t => ({ q: strip(t).split(/[:.]\s/)[0].slice(0, 110), detail: strip(t).slice(0, 260) }));
  // the free toolkit (docs/free-toolkit.md): one row per route
  const tk = table(read(path.join(dir, "docs", "free-toolkit.md")) || "", "## The table").filter(r => r.Gap)
    .map(r => ({ gap: r.Gap, route: r["Free route"], cost: r.Cost, status: r.Status, evidence: r.Evidence }));
  const ready = tk.filter(r => /^ready/i.test(r.status)).length;
  const hold = tk.filter(r => /^(hold|needs)/i.test(r.status)).length;
  return {
    kpis: [kpi("Tours delivered", num(/(\d+)\s+tours? delivered/i), "STATUS.md"), kpi("Clients contacted", num(/(\d+)\s+clients? contacted/i), "STATUS.md"),
      kpi("Earned", num(/\$([\d,.]+)\s+earned/i) != null ? "$" + num(/\$([\d,.]+)\s+earned/i) : null, "STATUS.md"),
      kpi("Spent", num(/\$([\d,.]+)\s+spent/i) != null ? "$" + num(/\$([\d,.]+)\s+spent/i) : null, "STATUS.md"),
      kpi("Free routes ready to try", tk.length ? ready : null, "docs/free-toolkit.md"), kpi("Routes needing a test or your OK", tk.length ? hold : null, "docs/free-toolkit.md", { hot: hold > 0 }),
      kpi("Waiting on you", items.length || null, "STATUS.md open items", { hot: items.length > 0 })],
    pipeline: { kind: "milestone", source: "CLAUDE.md stages and STATUS.md", stages: STAGES.map((n, i) => ({ name: n, done: i < phase, current: i === phase, note: "" })) },
    decisions, state: rows, toolkit: tk, clients: [], campaigns: [],
    packet: pk.scoreboard || null,
    docs: [{ path: "3D Model House Tour.md", title: "3D Model House Tour (start here)" }, ...docsList(dir, ["docs", "pipeline"])].filter(d => fs.existsSync(path.join(dir, d.path))),
  };
}

function rnd(dir) {
  const ideas = table(read(path.join(dir, "ventures", "ideas.md")) || "").map(r => ({ id: r.ID, idea: (r.Idea || "").slice(0, 160), status: ((/^(\w+)/.exec(r.Status || "") || [])[1] || "New"), note: (r.Status || "").slice(0, 160), score: r.Score }));
  const watch = table(read(path.join(dir, "radar", "watchlist.md")) || "", "## Candidates").map(r => ({ id: r.ID, name: (r["Product or trend"] || "").slice(0, 140), score: r.Score, status: r.Status }));
  const decisions = table(read(path.join(dir, "results", "decisions.md")) || "");
  const pk = readJSON(path.join(dir, "updates", "latest.json")) || {};
  const backlog = Number((/(\d+)\s+r&d videos still backlog/i.exec((pk.scoreboard || {}).note || "") || [])[1] || 0);
  const by = (st) => ideas.filter(i => new RegExp("^(" + st + ")$", "i").test(i.status || "")).length;
  return {
    kpis: [kpi("Ideas", ideas.length, "ventures/ideas.md"), kpi("Watchlist", watch.length, "radar/watchlist.md"), kpi("Waiting on you", by("new|scored"), "ideas to mark Test, Later or Drop", { hot: by("new|scored") > 0 }),
      kpi("Testing", by("test"), "ideas marked Test"), kpi("Decisions logged", decisions.length, "results/decisions.md"), kpi("Intake backlog", backlog || "—", "updates/latest.json")],
    pipeline: { kind: "count", source: "ventures/ideas.md and updates/latest.json", stages: [{ name: "Intake backlog", count: backlog }, { name: "Ideas filed", count: ideas.length }, { name: "Waiting on you", count: by("new|scored") }, { name: "Testing", count: by("test") }, { name: "Kept", count: by("kept|keep") }] },
    statusCounts: ["New", "Test", "Later", "Dropped", "Kept"].map(st => [st, by(st === "New" ? "new|scored" : st === "Kept" ? "kept|keep" : st)]),
    ideas, watch, parts: docsList(dir, ["."]).length,
    docs: ["radar/watchlist.md", "ventures/ideas.md", "results/decisions.md", "results/log.md", "main-brain/README.md"].filter(p => fs.existsSync(path.join(dir, p))).map(p => ({ path: p, title: p })),
  };
}

function planned(hqDir, file) {
  const t = read(path.join(hqDir, "businesses", file)) || "";
  const depts = table(t).map(r => ({ name: r.Department, agents: String(r["Agents (one job each)"] || "").split(/;\s*/).filter(Boolean).map(a => ({ name: a.slice(0, 80), status: "planned" })), gate: r.Gate || "" }));
  return { summary: strip((t.split(/\n\n/)[1] || "").slice(0, 420)), agents: { title: strip((/^#\s+(.*)/m.exec(t) || [])[1] || ""), departments: depts },
    kpis: [kpi("Repo", "none yet", "hq/businesses/" + file), kpi("Agents planned", depts.reduce((n, d) => n + d.agents.length, 0), "hq/businesses/" + file)],
    pipeline: { kind: "milestone", source: "hq/businesses/" + file, stages: ["Map drawn", "Repo created", "First workflow", "First customer"].map((s, i) => ({ name: s, done: i === 0, current: i === 1 })) } };
}

// ---------- assembled ----------
const DEFS = [
  { key: "e-commerce", name: "E-commerce", sub: "Shop #1 · online store", model: "Shopify home", read: ecommerce },
  { key: "marketing", name: "Marketing agency", sub: "ads and content for local businesses", model: "AgencyAnalytics", read: marketing },
  { key: "websites", name: "Website creation", sub: "Web Forge · sites for Saskatoon businesses", model: "Pipedrive and Moxie", read: webforge },
  { key: "clipping", name: "Clipping", sub: "GTA 6 clips first", model: "YouTube Studio and Content Rewards", read: clipping },
  { key: "3d-model-house-tour", name: "3D House Tours", sub: "virtual tours for Saskatoon listings", model: "Matterport and Giraffe360", read: tours },
  { key: "r-d", name: "R&D", sub: "research for every business", model: "a research board", read: rnd },
  { key: "happy-paws", name: "Happy Paws", sub: "mobile dog gym", planned: "happy-paws-map.md" },
  { key: "ai-influencer", name: "AI influencer", sub: "an AI persona, labelled as AI", planned: "ai-influencer-map.md" },
];

let cache = null, at = 0;
export function businesses(cfg, fresh = false) {
  if (!fresh && cache && Date.now() - at < 30000) return cache;
  const hqDir = repoDir(cfg, "hq");
  const hq = read(path.join(hqDir, "STATUS.md")) || "";
  const rows = table(hq, "# Bridge City status");
  const out = [];
  for (const d of DEFS) {
    const row = rows.find(r => new RegExp(d.key === "websites" ? "web forge" : d.key === "r-d" ? "^r&d" : d.name.split(" ")[0], "i").test(r.Business || "")) || {};
    if (d.planned) {
      const p = planned(hqDir, d.planned);
      out.push({ key: d.key, name: d.name, sub: d.sub, started: false, repo: null, stage: "Planned: no repo yet", next: "Create its repo when you're ready", blocked: "", waits: [], skills: null, activity: null, packet: null, ...p });
      continue;
    }
    const dir = repoDir(cfg, d.key);
    if (!fs.existsSync(dir)) { out.push({ key: d.key, name: d.name, sub: d.sub, started: true, missing: true, stage: "Repo not on this PC", kpis: [], pipeline: null }); continue; }
    const pk = readJSON(path.join(dir, "updates", "latest.json"));
    let specific = {}; try { specific = d.read(dir); } catch (e) { specific = { error: "Couldn't read: " + e.message }; }
    if (Array.isArray(specific.kpis)) specific.kpis = specific.kpis.filter(k => k.value != null && k.value !== "" && k.value !== "—");
    out.push({ key: d.key, name: d.name, sub: d.sub, model: d.model, started: true, repo: d.key,
      stage: (pk && pk.stage) || strip(row.Stage), next: (pk && pk.next) || strip(row["Next action"]), blocked: (pk && pk.blocked) || strip(row["Blocked on"]),
      waits: (pk && pk.waitsForYou) || [], packet: pk ? { date: pk.date, moved: pk.moved || [], source: pk.source || "" } : null,
      statusLog: logLines(read(path.join(dir, "STATUS.md")) || read(path.join(dir, "SESSION_LOG.md")) || ""),
      agents: agentMap(dir), skills: skills(dir), activity: activity(dir), ...specific });
  }
  // Supplemental owner maps for Nexus only. Keep Watchfire's business list unchanged.
  const nexusMaps = [];
  if (!isStarter()) for (const [key, name] of [["hq", "Bridge City HQ"], ["cozy", "Cozy"]]) {
    try {
      const agents = agentMap(repoDir(cfg, key));
      if (agents) nexusMaps.push({ key, name, agents });
    } catch { /* A malformed optional map must not interrupt the business dashboard. */ }
  }
  cache = { at: new Date().toISOString(), businesses: out, nexusMaps }; at = Date.now();
  return cache;
}

// A business document, read-only, for the report modal: markdown files inside that repo only.
export function businessDoc(cfg, key, rel) {
  if (!DEFS.some(d => d.key === key && !d.planned)) return null;
  const dir = repoDir(cfg, key); const p = path.resolve(dir, String(rel || ""));
  if (!p.startsWith(path.resolve(dir) + path.sep) || !p.endsWith(".md") || /[\\/]\.(git|claude)[\\/]/.test(p)) return null;
  return read(p);
}

// Map pins (the old control centre's places, rebuilt here): the home base, the shop's markets, and Web Forge's
// leads where a published storefront address was found. Business name, niche and stage only.
export function places(cfg) {
  const geo = readJSON(path.join(repoDir(cfg, "skills-library"), "projects", "control-centre", "geo", "geocodes.json"));
  if (!geo) return [];
  const hq = geo.fixed.hq, known = geo.leads || {};
  const leads = csv(read(path.join(repoDir(cfg, "websites"), "data", "leads.csv")) || "");
  const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");   // the same as collect.py
  const key = (name, addr) => slug(name) + "--" + ((/(?:^|,\s*)(\d+)/.exec(addr || "") || [])[1] || "x");
  const rows = []; let service = 0, unmapped = 0;
  for (const r of leads) {
    const name = r["Business Name"]; if (!name) continue;
    const pos = known[key(name, r.Address)];
    if (!pos || pos.precision === "none") { unmapped++; continue; }
    if (pos.precision === "service-area") { service++; continue; }
    const contacted = !!r["Date Email Sent"] || !["", "not-called"].includes(r["Call Outcome"] || "");
    const status = contacted ? "contacted" : r.Stage === "drafted" ? "drafted" : r["Qualifier Verdict"] === "promote" ? "call" : "flagged";
    rows.push({ id: key(name, r.Address), kind: "lead", business: "Web Forge", name, niche: (r.Niche || "other").replace(/-/g, " ").replace(/^./, c => c.toUpperCase()),
      status, status_label: { contacted: "Contacted", drafted: "Draft built", call: "On the call list", flagged: "Flagged for your review" }[status],
      why_now: "", lat: pos.lat, lon: pos.lon, precision: pos.precision, count: 1, detail: "" });
  }
  rows.push({ id: "hq", kind: "hq", business: "Bridge City", name: "Bridge City · " + hq.name, niche: "", status: "base", status_label: "Home base", why_now: "",
    lat: hq.lat, lon: hq.lon, precision: "city", count: leads.length, detail: `Web Forge and the marketing agency work from here. ${leads.length} leads in Web Forge's file.` });
  if (service) rows.push({ id: "service-area", kind: "service_area", business: "Web Forge", name: "Service-area leads", niche: "Home services and landscaping", status: "call",
    status_label: "No storefront: not pinned", why_now: "", lat: hq.lat, lon: hq.lon, precision: "city", count: service, detail: "" });
  // Shop #1 sells to Canada and the US (E-Commerce CLAUDE.md): shaded as markets on the globe
  // clat/clon: each country's geographic centre, used only to aim the globe's tracking arcs (not a pin)
  for (const [iso, name, clat, clon] of [["124", "Canada", 62.4, -96.8], ["840", "United States", 39.83, -98.58]]) rows.push({ id: "market-" + iso, kind: "market", business: "Shop #1", name, niche: iso,
    status: "planned", status_label: "E-commerce market · store not live yet", why_now: "", lat: null, lon: null, clat, clon, precision: "country", count: 0, detail: "" });
  return rows;
}
