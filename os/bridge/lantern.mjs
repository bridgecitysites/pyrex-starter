// THE LANTERN (owner, Dec 8): Pyrex's page for finding, keeping and making skills.
//   Seek:   one search across our shelf (the skills library's every section, its index, Pyrex's own skills) and,
//           in seconds, four places with open search (Anthropic's plugin directory, skills.sh, the official MCP
//           Registry, GitHub). A deep hunt (the skill-hunt run, T1) goes further: X, Reddit, Hacker News, YouTube
//           and the skill directories with no open search, and files its leads in vault/finder/hunts/.
//   Rounds: the scheduled jobs that keep finding skills. Claude's scheduled tasks (data/rounds.json, refreshed by a
//           Claude session) are shown with their next run; rounds on this PC are Windows scheduled tasks Pyrex
//           creates, pauses, runs and removes on the owner's button press.
//   Make:   a Pyrex skill (the existing describe flow), a library skill or a mod (a brief for a Claude Code session in the Forge).
// Nothing here installs or approves anything. The owner's choices (send to the library inbox, not for us, wake a parked
// skill) are signed with the bridge's token, so a skill run that writes into the vault can't forge one.
import { categorize, catLabel } from "./skillcat.mjs";
import * as EV from "./endeavours.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { ROOT, VAULT, OS_DIR, repoDir, isStarter } from "./config.mjs";
import { library } from "./library.mjs";
import { listSkills, snapshot } from "./state.mjs";
import { startSkill, receipt, jobs, findSkill } from "./jobs.mjs";
import { ensureDir } from "./engine.mjs";

const FINDER = () => path.join(VAULT, "finder");
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const httpUrl = (u) => { const s = String(u || "").trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s.slice(0, 400) : ""; };
const norm = (s) => String(s || "").toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").replace(/[`*]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const normUrl = (u) => String(u || "").toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\.git$/, "").replace(/\/+$/, "");
const strip = (s) => String(s || "").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1").replace(/`/g, "").replace(/\*\*/g, "").trim();
const mdLink = (s) => { const m = /\]\((https?:[^)\s]+)\)/.exec(String(s || "")); return m ? m[1] : ""; };
const skNow = () => new Date(Date.now() - 6 * 3600e3);   // Saskatchewan time (UTC-6, no daylight saving)
const slug = (s, n = 40) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, n).replace(/-+$/, "") || "search";

// ---------- the shelf: everything we already have ----------
const STATUS_ORDER = ["approved", "in use", "pyrex", "owned", "tool", "parked", "inbox", "index", "skipped"];
let shelfCache = { key: "", data: null };

function parkedMap(md) {
  // "## Later (parked)": one "### <Business> (`key`) (N)" table per business: Stage | Name | Wake when | Cost | Listed in | Decided
  const out = new Map(); const sec = /^## Later \(parked\)\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(md); if (!sec) return out;
  let biz = "", head = null;
  for (const line of sec[1].split(/\r?\n/)) {
    const h = /^###\s+(.*?)\s*\(`([a-z0-9-]+)`\)/.exec(line); if (h) { biz = h[2]; head = null; continue; }
    if (!/^\|/.test(line)) { head = null; continue; }
    const cells = line.replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map(c => c.trim());
    if (!head) { head = cells.map(c => c.toLowerCase()); continue; }
    if (cells.every(c => /^:?-+:?$/.test(c))) continue;
    const r = {}; head.forEach((k, i) => { r[k] = strip(cells[i] || ""); });
    if (r.name) out.set(norm(r.name), { biz, stage: r.stage || "", wake: r["wake when"] || "", decided: r.decided || "" });
  }
  return out;
}

function indexEntries(dir) {
  // index/*.md: big lists of skills nobody has reviewed, as tables whose first column is the skill
  const out = []; let files = [];
  try { files = fs.readdirSync(path.join(dir, "index")).filter(f => f.endsWith(".md") && f.toLowerCase() !== "readme.md"); } catch { return out; }
  for (const f of files) {
    let md = ""; try { md = fs.readFileSync(path.join(dir, "index", f), "utf8"); } catch { continue; }
    const title = (/^#\s+(?:Index:\s*)?(.+)$/m.exec(md) || [])[1] || f; const repo = mdLink(md.split("\n").slice(0, 6).join(" "));
    let head = null, group = "";
    for (const line of md.split(/\r?\n/)) {
      const g = /^##\s+(.*)/.exec(line); if (g) { group = strip(g[1]); head = null; continue; }
      if (!/^\|/.test(line)) { head = null; continue; }
      const cells = line.replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map(c => c.trim());
      if (!head) { head = cells.map(c => c.toLowerCase()); continue; }
      if (cells.every(c => /^:?-+:?$/.test(c))) continue;
      const wi = head.findIndex(h => h.includes("what")); const name = strip(cells[0]);
      if (name) out.push({ status: "index", name, key: norm(name), what: strip(cells[wi >= 0 ? wi : cells.length - 1]), kind: "skill", projects: "", cost: "", verdict: `In ${strip(title)}${group ? " · " + group : ""}: nobody has reviewed it`, link: repo, usedBy: [] });
    }
  }
  return out;
}

export function shelfData(cfg) {
  const L = library(cfg);
  const dir = repoDir(cfg, "skills-library"), cat = path.join(dir || "", "CATALOG.md");
  let mt = 0; try { mt = fs.statSync(cat).mtimeMs; } catch {}
  const skillsNow = listSkills();
  const key = `${mt}|${skillsNow.map(s => s.name).join(",")}`;
  if (shelfCache.key === key && shelfCache.data) return shelfCache.data;
  const entries = [];
  for (const s of skillsNow) entries.push({ status: "pyrex", name: s.label, key: s.name, what: s.description, kind: "Pyrex skill", projects: "pyrex", cost: "", verdict: `${s.risk} · runs from Pyrex`, link: "", usedBy: ["pyrex"] });
  if (!L.missing) {
    let md = ""; try { md = fs.readFileSync(cat, "utf8"); } catch {}
    const parked = parkedMap(md);
    const add = (status, r, kind) => {
      const later = /^later \(owner/i.test(r.verdict || "");
      const p = later ? (parked.get(norm(r.name)) || {}) : null;
      entries.push({ status: later ? "parked" : status, name: r.name, key: r.key || norm(r.name), what: r.what, kind: r.kind || kind || "", projects: r.projects, cost: r.cost,
        verdict: r.verdict, link: r.link, usedBy: r.usedBy || [], ...(p ? { biz: p.biz || "", stage: p.stage || "", wake: p.wake || "", decided: p.decided || "" } : {}) });
    };
    for (const r of L.approved || []) add("approved", r);
    for (const r of L.inuse || []) add("in use", r);
    for (const r of L.inbox || []) add("inbox", r);
    for (const r of L.tools || []) add("tool", r, "tool or service");
    for (const r of L.software || []) add("owned", r, "software we own");
    for (const r of L.skipped || []) add("skipped", r);
    entries.push(...indexEntries(dir));
  }
  const counts = {}; for (const e of entries) counts[e.status] = (counts[e.status] || 0) + 1;
  const parkedByBiz = {};
  for (const e of entries.filter(x => x.status === "parked")) { const b = e.biz || "other"; (parkedByBiz[b] ||= {})[e.stage || "any"] = ((parkedByBiz[b] || {})[e.stage || "any"] || 0) + 1; }
  const data = { missing: !!L.missing, updated: L.updated || "", entries, counts, parkedByBiz,
    source: L.missing ? "No skills library on this PC" : "skills-library/CATALOG.md (every section), index/, and Pyrex's .claude/skills" };
  shelfCache = { key, data };
  return data;
}

// ---------- matching words ----------
const STOP = new Set("a an and are as at be by can do does for from get go good help how i in is it its me my need of on or our out please some something that the their them this to tool tools us use want way we what which with you your skill skills find best better make".split(" "));
const SYN = {
  photo: ["image", "picture", "product shot"], photos: ["image", "picture"], image: ["photo", "picture", "visual"], images: ["photo", "picture"],
  video: ["reel", "short", "clip", "film"], videos: ["reel", "clip"], ad: ["ads", "advert", "campaign", "creative"], ads: ["ad", "advert", "campaign", "creative"],
  email: ["newsletter", "klaviyo", "inbox"], seo: ["search", "ranking", "keyword"], store: ["shop", "shopify", "ecommerce"], shop: ["store", "shopify", "ecommerce"],
  website: ["site", "landing", "web"], site: ["website", "web"], scrape: ["crawl", "scraper", "extract"], voice: ["tts", "speech", "audio"],
  caption: ["subtitle", "captions"], captions: ["subtitle", "caption"], social: ["instagram", "tiktok", "post"], research: ["competitor", "analysis", "trend"],
  invoice: ["billing", "accounting", "bookkeeping"], security: ["scan", "audit", "vulnerability"], copy: ["copywriting", "writing"], write: ["writer", "copywriting"],
  design: ["ui", "layout", "figma"], report: ["reporting", "dashboard"], reports: ["reporting", "dashboard"], client: ["customer", "crm"], clients: ["customer", "crm"],
  clip: ["clipping", "highlight", "short"], clips: ["clipping", "highlight", "short"], price: ["pricing", "margin"], pricing: ["price", "margin"], supplier: ["sourcing", "wholesale"],
};
const stem = (w) => w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
export function words(q) { return [...new Set((String(q || "").toLowerCase().match(/[a-z0-9][a-z0-9+#.-]*/g) || []).map(w => stem(w.replace(/[.-]+$/, ""))).filter(w => w.length >= 2 && !STOP.has(w)))].slice(0, 8); }
// each word the owner typed, with the other ways people say it; a match must start a word ("store" doesn't match "firestore")
function terms(q) { const w = words(q); return { w, groups: w.map(x => ({ w: x, syn: (SYN[x] || []).filter(s => !w.includes(s)) })) }; }
// the word itself, or with a short ending (photo → photos, clip → clipping), never a longer word ("product" ≠ "productivity")
const startsWord = (hay, w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[a-z]{0,4}([^a-z]|$)`).test(hay);
function scoreText(T, name, what, extra, minCover) {
  const n = String(name || "").toLowerCase(), d = String(what || "").toLowerCase(), x = String(extra || "").toLowerCase();
  const one = (w) => (startsWord(n, w) ? 3.2 : 0) + (startsWord(d, w) ? 1.2 : 0);   // name and description decide; tags and notes only add
  const tag = (w) => startsWord(x, w) ? .4 : 0;
  let s = 0, covered = 0;
  for (const g of T.groups) {
    const best = Math.max(one(g.w), ...g.syn.map(y => one(y) * .55), 0);
    if (best > 0) { s += best + tag(g.w); covered++; }
  }
  const G = T.groups.length, need = minCover ?? (G <= 2 ? G : G - 1);   // all of a short ask, all but one word of a longer one
  if (covered < need) return 0;
  if (T.groups.length > 1 && covered === T.groups.length) s *= 1.5;
  return s;
}
// rank by score: what covers the ask first; when that's thin, add strong matches on one word, ranked lower
function rank(T, list, fields) {
  const strict = list.map(e => ({ e, score: scoreText(T, ...fields(e)) })).filter(x => x.score > 0);
  let out = strict;
  if (strict.length < 6 && T.groups.length > 1) {
    const have = new Set(strict.map(x => x.e));
    out = strict.concat(list.filter(e => !have.has(e)).map(e => ({ e, score: scoreText(T, ...fields(e), 1) * .5 })).filter(x => x.score > 0));
  }
  const top = Math.max(0, ...(strict.length ? strict : out).map(x => x.score));
  return out.filter(x => x.score >= top * .45);   // drop the long tail of weak matches
}

export function searchShelf(cfg, q, { status = "", biz = "", stage = "", limit = 60 } = {}) {
  const S = shelfData(cfg); let list = S.entries;
  if (status) list = list.filter(e => e.status === status);
  if (biz) list = list.filter(e => (e.biz || "") === biz || String(e.projects || "").split(/[,;\s]+/).includes(biz));
  if (stage) list = list.filter(e => (e.stage || "") === stage);
  const T = terms(q);
  let out;
  if (!T.w.length) out = list.map(e => ({ ...e, score: 0 }));
  else out = rank(T, list, e => [e.name, e.what, `${e.kind} ${e.projects} ${e.verdict} ${e.biz || ""} ${e.stage || ""} ${e.wake || ""}`]).map(x => ({ ...x.e, score: x.score + EV.boost(oursOf(x.e)) }));   // a small push for what fits our work, after the match: what matches and the count never change
  out.sort((a, b) => b.score - a.score || STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.name.localeCompare(b.name));
  return { q: clean(q, 160), words: T.w, total: out.length, items: out.slice(0, limit).map(tag), counts: S.counts, parkedByBiz: S.parkedByBiz, missing: S.missing, updated: S.updated, source: S.source };
}

// ---------- out there, in seconds: four places with open search ----------
export const SOURCES = [
  { key: "anthropic", name: "Anthropic's plugin directory", trust: "reviewed", how: "Anthropic scans each listing and a person reviews new ones", home: "https://github.com/anthropics/claude-plugins-official" },
  { key: "skillssh", name: "skills.sh", trust: "audited", how: "each skill's page shows its Snyk, Socket and Gen audits", home: "https://skills.sh" },
  { key: "mcp", name: "Official MCP Registry", trust: "listed", how: "only the publisher's name is verified; search is by server name", home: "https://registry.modelcontextprotocol.io" },
  { key: "github", name: "GitHub", trust: "unchecked", how: "anyone can publish; stars and dates are all it shows", home: "https://github.com" },
];
// where the deep hunt (skill-hunt) also looks: no open search, so a Claude run reads them
export const DEEP = [
  ["X", "searched through the web (X needs a sign-in)"], ["Reddit", "r/ClaudeAI, r/ClaudeCode, r/mcp"], ["Hacker News", "launches and discussion"], ["YouTube", "walkthroughs"],
  ["Tessl, Claude Marketplaces, NVIDIA's verified skills", "curated directories"], ["Awesome lists", "ComposioHQ, VoltAgent, travisvn"], ["SkillsMP, ClawHub", "discovery only, nothing checked"],
];
// every skill gets a home by its words (skillcat.mjs): General, Security or a business, so lists are never one long heap
// `ours` is the Lantern's view of our work (endeavours.mjs): which businesses it could serve, which open gap it answers, which of our rules it will meet.
// It only labels. Nothing is hidden for fitting nothing: that shows as "outside our current work".
const oursMemo = new Map(); let oursStamp = "";
const oursOf = (x) => {
  const stamp = EV.stamp(); if (stamp !== oursStamp) { oursMemo.clear(); oursStamp = stamp; }
  if (!stamp) return null;
  const k = `${x.name}\u0001${x.what || ""}\u0001${x.cost || ""}\u0001${x.signals || ""}`;
  if (!oursMemo.has(k)) { if (oursMemo.size > 3000) oursMemo.clear(); oursMemo.set(k, EV.fitFor(x)); }
  return oursMemo.get(k);
};
const tag = (x) => {
  const c = categorize(String(x.name || "").split("/").pop().toLowerCase().replace(/[^a-z0-9-]+/g, "-"), `${x.what || ""} ${x.kind || ""}`);
  const o = oursOf(x), out = { ...x, cat: { home: c.home, label: catLabel(c.home), also: c.also } };
  if (o) out.ours = o;
  return out;
};
const UA = "Pyrex-Lantern/1 (local skill search)";
async function getJSON(url, ms = 8000) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? "busy (rate limit), try again in a minute" : "HTTP " + r.status);
  return r.json();
}
let anthropicDir = { at: 0, list: null };
async function anthropicPlugins() {
  if (anthropicDir.list && Date.now() - anthropicDir.at < 24 * 3600e3) return anthropicDir.list;
  const file = path.join(os.tmpdir(), "pyrex-lantern-anthropic.json");
  try { const c = JSON.parse(fs.readFileSync(file, "utf8")); if (Date.now() - c.at < 24 * 3600e3 && Array.isArray(c.list)) { anthropicDir = c; return c.list; } } catch {}
  const j = await getJSON("https://raw.githubusercontent.com/anthropics/claude-plugins-official/main/.claude-plugin/marketplace.json");
  const base = "https://github.com/anthropics/claude-plugins-official";
  const list = (j.plugins || []).map(p => {
    const src = p.source; let url = httpUrl(p.homepage);
    if (!url && typeof src === "string" && src.startsWith("./")) url = `${base}/tree/main/${src.slice(2)}`;
    if (!url && src && typeof src === "object") url = httpUrl(String(src.url || "").replace(/\.git$/, "")) || (src.repo ? `https://github.com/${String(src.repo).replace(/[^\w./-]/g, "")}` : "");
    return { name: clean(p.displayName || p.name, 80), id: clean(p.name, 80), what: clean(p.description, 400), extra: clean([p.category, ...(p.tags || [])].join(" "), 200), url: url || base };
  });
  anthropicDir = { at: Date.now(), list };
  try { fs.writeFileSync(file, JSON.stringify(anthropicDir)); } catch {}
  return list;
}
const FETCHERS = {
  async anthropic(q, T) {
    const list = await anthropicPlugins();
    return rank(T, list, p => [p.name + " " + p.id, p.what, p.extra]).sort((a, b) => b.score - a.score).slice(0, 8).map(x => x.e)
      .map(p => ({ name: p.name, url: p.url, what: p.what, kind: "plugin", signals: p.extra ? `Tags: ${p.extra}` : "" }));
  },
  async skillssh(q, T) {
    const j = await getJSON(`https://skills.sh/api/search?q=${encodeURIComponent(T.w.slice(0, 5).join(" "))}`);
    const list = Array.isArray(j.skills) ? j.skills : Array.isArray(j.data) ? j.data : [];
    return list.slice(0, 10).map(s => ({ name: clean(s.name, 80), url: `https://skills.sh/${String(s.id || s.slug || "").replace(/[^\w./@:-]/g, "")}`, what: s.description ? clean(s.description, 300) : `From ${clean(s.source, 80)}`,
      kind: "skill", signals: Number.isFinite(Number(s.installs)) ? `${Number(s.installs).toLocaleString("en-CA")} installs` : "" }));
  },
  async mcp(q, T) {
    // the registry searches names only, one word at a time: ask for the two most telling words and rank what comes back
    const ws = [...T.w].sort((a, b) => b.length - a.length).slice(0, 2); const seen = new Map();
    for (const w of ws) {
      const j = await getJSON(`https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(w)}&version=latest&limit=30`);
      for (const e of j.servers || []) { const s = e.server || e; if (s && s.name && !seen.has(s.name)) seen.set(s.name, { s, meta: (e._meta || {})["io.modelcontextprotocol.registry/official"] || {} }); }
    }
    return rank(T, [...seen.values()], ({ s }) => [`${s.title || ""} ${s.name}`, s.description, ""]).sort((a, b) => b.score - a.score).slice(0, 8).map(x => x.e)
      .map(({ s, meta }) => ({ name: clean(s.title || s.name, 80), url: httpUrl(s.repository && s.repository.url) || httpUrl(s.websiteUrl) || `https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(String(s.name).split("/").pop())}`,
        what: clean(s.description, 300), kind: "mcp", signals: [s.version ? "v" + clean(s.version, 20) : "", meta.updatedAt ? "updated " + String(meta.updatedAt).slice(0, 10) : ""].filter(Boolean).join(" · ") }));
  },
  async github(q, T) {
    // Claude-related repos whose name, description or topics carry the words, best match first; fewer words if that finds nothing
    const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), seen = new Map();
    const tries = [T.w.slice(0, 4), T.w.slice(0, 2), T.w.slice(0, 1)].filter((w, i, a) => w.length && (i === 0 || w.length < a[i - 1].length));
    for (const ws of tries) {
      const j = await getJSON(`https://api.github.com/search/repositories?q=${encodeURIComponent(`${ws.join(" ")} claude in:name,description,topics pushed:>${since}`)}&per_page=15`);
      for (const r of j.items || []) if (!r.archived && !r.fork && !seen.has(r.full_name)) seen.set(r.full_name, r);
      if (seen.size >= 5) break;
    }
    return rank(T, [...seen.values()], r => [r.full_name.replace("/", " "), r.description || "", (r.topics || []).join(" ")]).sort((a, b) => b.score - a.score || b.e.stargazers_count - a.e.stargazers_count).slice(0, 8).map(x => x.e).map(r => ({ name: clean(r.full_name, 100), url: httpUrl(r.html_url), what: clean(r.description, 300), kind: "repo",
      signals: [`★ ${Number(r.stargazers_count || 0).toLocaleString("en-CA")}`, r.pushed_at ? "pushed " + String(r.pushed_at).slice(0, 10) : "", r.license && r.license.spdx_id && r.license.spdx_id !== "NOASSERTION" ? r.license.spdx_id : "no licence named"].filter(Boolean).join(" · ") }));
  },
};
const webCache = new Map();
export async function searchWeb(cfg, q) {
  const T = terms(q); if (!T.w.length) return { ok: false, error: "Say what the skill should do." };
  const ck = T.w.join(" "); const c = webCache.get(ck);
  if (c && Date.now() - c.t < 10 * 60e3) return c.data;
  const S = shelfData(cfg); const byKey = new Map(), byUrl = new Map();
  for (const e of S.entries) { if (e.key && e.status !== "index") byKey.set(e.key, e.status); if (e.link && e.status !== "index") byUrl.set(normUrl(e.link), e.status); }   // the index shares names with other things: no match by it
  const settled = await Promise.allSettled(SOURCES.map(s => FETCHERS[s.key](q, T)));
  const sources = SOURCES.map((s, i) => {
    const r = settled[i];
    if (r.status !== "fulfilled") return { ...s, ok: false, error: `Couldn't reach ${s.name}: ${clean(r.reason && r.reason.message, 120) || "no answer"}`, items: [] };
    return { ...s, ok: true, items: r.value.filter(x => x.url).map(x => ({ ...tag(x), inLibrary: byUrl.get(normUrl(x.url)) || byKey.get(norm(x.name.split("/").pop())) || "" })) };
  });
  const data = { ok: true, q: clean(q, 160), words: T.w, at: new Date().toISOString(), sources };
  webCache.set(ck, { t: Date.now(), data }); if (webCache.size > 60) webCache.delete(webCache.keys().next().value);
  return data;
}

// ---------- deep hunts (the skill-hunt run) ----------
// The hunt's skill ships in os/lantern/ and the bridge puts it in .claude/skills/ when it's missing (a fresh copy, a shared
// Pyrex, or a PC updated by copying files: remote tools can't write .claude/). An edited copy there is left alone.
const HUNT_SRC = path.join(OS_DIR, "lantern", "skill-hunt", "SKILL.md"), HUNT_DST = path.join(ROOT, ".claude", "skills", "skill-hunt", "SKILL.md");
export function ensureHuntSkill() {
  try { if (!fs.existsSync(HUNT_DST) && fs.existsSync(HUNT_SRC)) { fs.mkdirSync(path.dirname(HUNT_DST), { recursive: true }); fs.copyFileSync(HUNT_SRC, HUNT_DST); return true; } } catch {}
  return false;
}
ensureHuntSkill();
const pending = new Map();   // hunt id -> { id, q, job, at } until its leads file appears
export function startHunt(cfg, q, via = "lantern button") {
  const text = clean(q, 160); if (words(text).length < 1 || text.length < 3) return { ok: false, error: "Say what the skill should do." };
  const t = skNow().toISOString(); const id = `${t.slice(0, 10).replace(/-/g, "")}-${t.slice(11, 16).replace(":", "")}-${slug(text, 32)}`;
  ensureHuntSkill();
  const r = startSkill(cfg, "skill-hunt", { args: `${text}\nHunt id: ${id}`, via });
  if (!r.ok) return r;
  pending.set(id, { id, q: text, job: r.job.id, at: new Date().toISOString() });
  receipt({ kind: "lantern-hunt", id, q: text, via });
  return { ok: true, id, job: r.job };
}
// what the hunt run wrote about how a lead meets our work (the skill-hunt skill reads data/endeavours.json). Text only, capped; business keys must be ones we know.
function huntOurs(l) {
  const keys = new Set(EV.keys()), o = {};
  const f = (Array.isArray(l.fits) ? l.fits : []).map(x => clean(x, 40)).filter(k => keys.has(k)).slice(0, 4); if (f.length) o.huntFits = f;
  if (l.answers) o.huntAnswers = clean(l.answers, 240);
  if (l.lessons) o.huntLessons = clean(l.lessons, 300);
  if (l.outside === true) o.huntOutside = true;
  return o;
}
const TRUST = new Set(["reviewed", "audited", "listed", "unchecked"]);
function readHunt(file) {
  let j = null; try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
  if (!j || typeof j !== "object") return null;
  const leads = (Array.isArray(j.leads) ? j.leads : []).slice(0, 20).map(l => tag({
    name: clean(l.name, 100), url: httpUrl(l.url), kind: clean(l.kind, 20), source: clean(l.source, 60), what: clean(l.what, 300), fit: clean(l.fit, 300),
    signals: clean(l.signals, 200), trust: TRUST.has(String(l.trust)) ? String(l.trust) : "unchecked", inLibrary: clean(l.in_library, 20) === "no" ? "" : clean(l.in_library, 20),
    cost: clean(l.cost, 60), flags: clean(l.flags, 300),
    ...huntOurs(l) })).filter(l => l.name);
  const st = fs.statSync(file);
  return { id: clean(j.id || path.basename(file, ".json"), 80), q: clean(j.query, 160), need: clean(j.need, 200), at: clean(j.at, 40) || st.mtime.toISOString(),
    summary: clean(j.summary, 500), checked: (Array.isArray(j.checked) ? j.checked : []).slice(0, 20).map(c => ({ source: clean(c.source, 60), how: clean(c.how, 160), found: Number(c.found) || 0 })), leads };
}
export function hunts(cfg) {
  const dir = path.join(FINDER(), "hunts"); let files = [];
  try { files = fs.readdirSync(dir).filter(f => /^[\w.-]+\.json$/.test(f)); } catch {}
  const done = files.map(f => readHunt(path.join(dir, f))).filter(Boolean);
  const have = new Set(done.map(h => h.id));
  const running = [...pending.values()].filter(p => !have.has(p.id)).map(p => {
    const j = jobs.get(p.job); const status = j ? j.status : "unknown";
    return { id: p.id, q: p.q, at: p.at, status: status === "done" ? "done-no-file" : status, job: p.job, leads: [] };
  });
  for (const id of have) pending.delete(id);
  // which leads are new: not in an earlier hunt for the same words
  done.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const seen = new Map();
  for (const h of done) { const k = words(h.q).sort().join(" "); const s = seen.get(k) || new Set(); for (const l of h.leads) { l.fresh = !s.has(normUrl(l.url || l.name)); s.add(normUrl(l.url || l.name)); } h.fresh = h.leads.filter(l => l.fresh).length; h.repeat = s.size > h.leads.length; seen.set(k, s); }
  const list = [...running, ...done.reverse()].slice(0, 40);
  return { hunts: list, source: "vault/finder/hunts/ (written by the skill-hunt run)" };
}

// ---------- the owner's choices ----------
const CHOICES = new Set(["inbox", "dismiss", "wake", "filed", "undo"]);
const sign = (cfg, o) => crypto.createHmac("sha256", String(cfg.token)).update(JSON.stringify(o)).digest("hex").slice(0, 32);
export function decide(cfg, b) {
  const choice = String(b.choice || ""); if (!CHOICES.has(choice)) return { ok: false, error: "Unknown choice." };
  const rec = { at: new Date().toISOString(), choice, name: clean(b.name, 120), url: httpUrl(b.url), source: clean(b.source, 60), q: clean(b.q, 160), what: clean(b.what, 300), via: "lantern button" };
  if (!rec.name) return { ok: false, error: "Which one?" };
  rec.sig = sign(cfg, rec);
  fs.appendFileSync(path.join(ensureDir(FINDER()), "decisions.jsonl"), JSON.stringify(rec) + "\n");
  receipt({ kind: "lantern-decision", choice, name: rec.name, via: "lantern button" });
  return { ok: true, decision: { ...rec, sig: undefined } };
}
export function decisions(cfg) {
  let lines = []; try { lines = fs.readFileSync(path.join(FINDER(), "decisions.jsonl"), "utf8").split(/\r?\n/).filter(Boolean); } catch {}
  const latest = new Map(); let dropped = 0;
  for (const l of lines) {
    let o = null; try { o = JSON.parse(l); } catch { dropped++; continue; }
    const { sig, ...rest } = o || {}; if (!sig || sig !== sign(cfg, rest)) { dropped++; continue; }   // not written by the bridge on a button press
    const k = normUrl(rest.url) || norm(rest.name);
    if (rest.choice === "undo") latest.delete(k); else latest.set(k, rest);
  }
  const items = [...latest.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { items, waiting: items.filter(d => d.choice === "inbox" || d.choice === "wake"), dropped, source: "vault/finder/decisions.jsonl (signed by the bridge on your button press)" };
}

// ---------- rounds: the scheduled jobs that keep finding skills ----------
function field(f, min, max) {
  const set = new Set();
  for (const part of String(f).split(",")) {
    const [range, step] = part.split("/"); let a, b;
    if (range === "*") { a = min; b = max; } else { [a, b] = range.split("-").map(Number); if (b === undefined) b = step ? max : a; }
    for (let v = a; v <= b; v += Number(step) || 1) set.add(v);
  }
  return set;
}
function tzOffsetMin(tz, d) {
  if (!tz || tz === "UTC") return 0;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map(x => [x.type, x.value]));
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - d.getTime()) / 60000);
  } catch { return 0; }
}
export function nextRun(expr, from = new Date()) {
  let tz = "UTC", e = String(expr || "").trim(); const m = /^CRON_TZ=(\S+)\s+(.*)$/.exec(e); if (m) { tz = m[1]; e = m[2]; }
  const f = e.split(/\s+/); if (f.length !== 5) return null;
  const [MI, H, D, MO, W] = [field(f[0], 0, 59), field(f[1], 0, 23), field(f[2], 1, 31), field(f[3], 1, 12), field(f[4], 0, 7)];
  if (W.has(7)) W.add(0);
  const domAny = f[2] === "*", dowAny = f[4] === "*";
  let t = Math.floor(from.getTime() / 60000 + 1) * 60000, off = tzOffsetMin(tz, new Date(t)), lastHour = -1;
  for (let i = 0; i < 8 * 1440; i++, t += 60000) {
    const hr = Math.floor(t / 3600000); if (hr !== lastHour) { off = tzOffsetMin(tz, new Date(t)); lastHour = hr; }
    const L = new Date(t + off * 60000);
    if (!MI.has(L.getUTCMinutes()) || !H.has(L.getUTCHours()) || !MO.has(L.getUTCMonth() + 1)) continue;
    const dm = D.has(L.getUTCDate()), dw = W.has(L.getUTCDay());
    if (domAny && dowAny ? true : domAny ? dw : dowAny ? dm : dm || dw) return new Date(t);
  }
  return null;
}
const DAYNAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function skClock(d) { const s = new Date(d.getTime() - 6 * 3600e3); let h = s.getUTCHours(); const mi = String(s.getUTCMinutes()).padStart(2, "0"); const ap = h < 12 ? "am" : "pm"; h = h % 12 || 12; return `${h}:${mi} ${ap}`; }
function when(expr) {
  const e = String(expr || "").replace(/^CRON_TZ=\S+\s+/, "").trim().split(/\s+/); const nx = nextRun(expr);
  if (!nx || e.length !== 5) return expr;
  if (e[2] === "*" && e[3] === "*" && /^\d+$/.test(e[0]) && /^\d+$/.test(e[1])) {
    if (e[4] === "*") return `Every day at ${skClock(nx)}`;
    if (e[4] === "1-5") return `Weekdays at ${skClock(nx)}`;
    const days = [...field(e[4], 0, 7)].map(d => DAYNAMES[d % 7]); return `${[...new Set(days)].join(", ")} at ${skClock(nx)}`;
  }
  return `Cron ${e.join(" ")}`;
}
function lastCommit(cfg, repo, grep) {
  if (!repo || !grep) return null; const d = repoDir(cfg, repo); if (!d || !fs.existsSync(path.join(d, ".git"))) return null;
  const r = spawnSync("git", ["-C", d, "log", "-1", "--all", "-E", `--grep=${grep}`, "--format=%cI|%s"], { encoding: "utf8", windowsHide: true, timeout: 8000 });
  const [at, ...s] = String(r.stdout || "").trim().split("|"); return at ? { at, subject: clean(s.join("|"), 120), repo } : null;
}
function cloudRounds(cfg) {
  if (isStarter()) return { rounds: [], note: "" };
  let j = null; try { j = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "rounds.json"), "utf8")); } catch { return { rounds: [], error: "data/rounds.json isn't on this PC yet. Pull the Pyrex repo." }; }
  const rounds = (j.rounds || []).map(r => {
    const nx = r.enabled ? nextRun(r.cron) : null;
    return { id: clean(r.id, 60), name: clean(r.name, 80), what: clean(r.what, 400), needs: clean(r.needs, 200), cron: clean(r.cron, 80), enabled: !!r.enabled, finder: !!r.finder,
      when: r.enabled ? when(r.cron) : "Paused", next: nx ? nx.toISOString() : "", last: r.last || null, wakes: !!r.wakes, evidence: lastCommit(cfg, r.evidence && r.evidence.repo, r.evidence && r.evidence.grep) };
  });
  return { rounds, updated: clean(j.updated, 40), source: clean(j.source, 300) };
}
const PS_LIST = `$ErrorActionPreference='SilentlyContinue'; $o=@(); foreach ($x in @(Get-ScheduledTask -TaskPath '\\Pyrex\\')) { $i = $x | Get-ScheduledTaskInfo; $a = $x.Actions | Select-Object -First 1;
 $o += [pscustomobject]@{ name=$x.TaskName; state=[string]$x.State; next=$(if ($i.NextRunTime) { $i.NextRunTime.ToUniversalTime().ToString('o') } else { '' }); last=$(if ($i.LastRunTime -and $i.LastRunTime.Year -gt 2000) { $i.LastRunTime.ToUniversalTime().ToString('o') } else { '' });
 result=$i.LastTaskResult; args=[string]$a.Arguments; trig=@($x.Triggers | ForEach-Object { [pscustomobject]@{ start=[string]$_.StartBoundary; days=[int]$_.DaysOfWeek; kind=[string]$_.CimClass.CimClassName } }) } };
 ConvertTo-Json -InputObject $o -Depth 4 -Compress`;
let pcCache = { at: 0, data: null };
function pcRounds(fresh) {
  if (process.platform !== "win32") return { supported: false, tasks: [], note: "Rounds on this PC use Windows Task Scheduler, so they work on the Windows PC only." };
  if (!fresh && pcCache.data && Date.now() - pcCache.at < 20000) return pcCache.data;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_LIST], { encoding: "utf8", windowsHide: true, timeout: 20000 });
  let list = []; try { const out = String(r.stdout || "").trim(); list = out ? [].concat(JSON.parse(out)) : []; } catch { return { supported: true, tasks: [], error: "Couldn't read Windows Task Scheduler." }; }
  const tasks = list.map(t => {
    const m = /\brun\s+([a-z0-9-]{1,40})(?:\s+--args\s+"([^"]{0,200})")?/.exec(String(t.args || ""));
    const tr = (t.trig || [])[0] || {}; const days = Number(tr.days) || 0;
    const at = /T(\d{2}):(\d{2})/.exec(String(tr.start || "")); let clock = "";
    if (at) { let h = +at[1]; const ap = h < 12 ? "am" : "pm"; h = h % 12 || 12; clock = `${h}:${at[2]} ${ap}`; }
    const dayList = DAYNAMES.filter((_, i) => days & (1 << i));
    return { name: clean(t.name, 80), state: clean(t.state, 20), next: clean(t.next, 40), last: clean(t.last, 40), result: Number(t.result), skill: m ? m[1] : "", query: m && m[2] ? clean(m[2], 160) : "",
      when: /Weekly/i.test(tr.kind) && dayList.length ? `${dayList.length === 5 && !(days & 1) && !(days & 64) ? "Weekdays" : dayList.join(", ")} at ${clock}` : clock ? `Every day at ${clock}` : "On its own schedule" };
  });
  pcCache = { at: Date.now(), data: { supported: true, tasks } };
  return pcCache.data;
}
export function rounds(cfg, fresh) {
  const tr = (snapshot(cfg).training || []).find(t => t.skill === "skill-hunt") || { clean: 0, ready: false };
  const runnable = listSkills().filter(s => s.risk === "T0" || s.risk === "T1").map(s => ({ name: s.name, label: s.label }));
  return { cloud: cloudRounds(cfg), pc: pcRounds(fresh), hunt: { clean: tr.clean, ready: !!tr.ready }, skills: runnable, training: (snapshot(cfg).training || []).map(t => ({ skill: t.skill, clean: t.clean, ready: t.ready })) };
}
const DAY = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const safeQuery = (q) => clean(q, 80).replace(/[^A-Za-z0-9 ,.+/'-]/g, " ").replace(/\s+/g, " ").trim();
export function roundAction(cfg, b) {
  const action = String(b.action || "");
  if (action === "create") {
    const s = findSkill(b.skill); if (!s) return { ok: false, error: "No such skill." };
    if (s.risk !== "T0" && s.risk !== "T1") return { ok: false, error: `${s.label} is ${s.risk}: Pyrex only schedules skills that read and write notes in the vault.` };
    const t = (snapshot(cfg).training || []).find(x => x.skill === s.name);
    if (!t || !t.ready) return { ok: false, error: `${s.label} needs three clean runs by hand first (it has ${t ? t.clean : 0}). Train before scheduling.` };
    const q = safeQuery(b.query); if (s.name === "skill-hunt" && q.length < 3) return { ok: false, error: "A watch needs the words to search for." };
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.time || "")) ? b.time : "07:15";
    const days = Array.isArray(b.days) ? DAY.filter(d => b.days.includes(d)) : [];
    const name = `lantern-${s.name}${q ? "-" + slug(q, 30) : ""}`.slice(0, 60);
    const node = process.execPath, cli = path.join(OS_DIR, "cli", "pyrex.mjs");
    const tr = `"${node}" "${cli}" run ${s.name}${q ? ` --args "${q}"` : ""}`;
    if (process.platform !== "win32") {
      const [hh, mm] = time.split(":"); return { ok: false, manual: `${+mm} ${+hh} * * ${days.length ? days.map(d => DAY.indexOf(d)).join(",") : "*"} ${tr}`, error: "Rounds on this PC need Windows. On this system, add this line to crontab instead." };
    }
    const r = spawnSync("schtasks", ["/Create", "/TN", `Pyrex\\${name}`, "/TR", tr, "/ST", time, "/F", ...(days.length && days.length < 7 ? ["/SC", "WEEKLY", "/D", days.join(",")] : ["/SC", "DAILY"])], { encoding: "utf8", windowsHide: true });
    receipt({ kind: "lantern-round", action, name, skill: s.name, query: q, time, days, ok: r.status === 0, via: "lantern button" });
    pcCache.at = 0;
    return r.status === 0 ? { ok: true, name } : { ok: false, error: clean(r.stderr || r.stdout, 300) || "Windows didn't take it." };
  }
  const list = pcRounds(true); const task = (list.tasks || []).find(t => t.name === String(b.name || ""));
  if (!task) return { ok: false, error: "That round isn't on this PC." };
  if (action === "run") {
    if (!task.skill) return { ok: false, error: "Pyrex can't tell which skill that round runs." };
    const r = task.skill === "skill-hunt" ? startHunt(cfg, task.query, "lantern button (round)") : startSkill(cfg, task.skill, { args: task.query, via: "lantern button (round)" });
    receipt({ kind: "lantern-round", action, name: task.name, ok: !!r.ok, via: "lantern button" });
    return r;
  }
  const flag = { pause: "/DISABLE", resume: "/ENABLE" }[action];
  if (!flag && action !== "remove") return { ok: false, error: "Unknown action." };
  const args = action === "remove" ? ["/Delete", "/TN", `Pyrex\\${task.name}`, "/F"] : ["/Change", "/TN", `Pyrex\\${task.name}`, flag];
  const r = spawnSync("schtasks", args, { encoding: "utf8", windowsHide: true });
  receipt({ kind: "lantern-round", action, name: task.name, ok: r.status === 0, via: "lantern button" });
  pcCache.at = 0;
  return r.status === 0 ? { ok: true } : { ok: false, error: clean(r.stderr || r.stdout, 300) || "Windows didn't take it." };
}

// ---------- the page's first look: counts in one call ----------
export function overview(cfg) {
  const S = shelfData(cfg), D = decisions(cfg), H = hunts(cfg);
  return { counts: S.counts, parkedByBiz: S.parkedByBiz, missing: S.missing, updated: S.updated, waiting: D.waiting.length, hunts: H.hunts.length,
    running: H.hunts.filter(h => h.status === "queued" || h.status === "running").length, sources: SOURCES, deep: DEEP, starter: isStarter(), ours: EV.glance() };
}

// ---------- our work: what the Lantern knows about every business, its lessons and its gaps ----------
export const endeavours = () => EV.overview();
