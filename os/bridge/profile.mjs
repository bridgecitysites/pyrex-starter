// The starter edition's memory of its person (vault/profile.json): who they are, what they do, and the
// projects Pyrex follows. In the owner's own Pyrex only its projects (new ventures he built with Pyrex) and custom
// templates are used; the rest applies when os/edition.json says "starter" (the build made by tools/make_starter.py).
//
// A project can be linked to a git repo (cloned from a GitHub URL, or one already on this PC), a plain folder,
// an Obsidian vault, or nothing at all (Pyrex knows it only from conversation). Pyrex reads linked folders;
// it never writes into them. Every change to the profile comes from the person: a form, or Confirm on a card
// Pyrex proposes after a conversation.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { TEMPLATES, tabsFor, cleanTemplate } from "./templates.mjs";
import { cleanMap } from "./blueprints.mjs";
import { isStarter, OWNER_KEYS } from "./config.mjs";
import { activity as gitActivity, agentMap, skills as repoSkills } from "./business.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FILE = path.join(ROOT, "vault", "profile.json");
const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };
const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
const strip = (s) => String(s || "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*|`/g, "").trim();
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
export const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "project";

const EMPTY = { name: "", role: "general", job: "", about: "", location: null, projects: [], notes: [], customTemplates: {}, library: null, setupDone: false, created: null };
export function profile() { const p = readJSON(FILE); return { ...EMPTY, ...(p || {}), projects: (p && p.projects) || [], notes: (p && p.notes) || [], customTemplates: (p && p.customTemplates) || {} }; }
const AGENTS = path.join(ROOT, "vault", "agents");
// a project's agent map: its own repo's docs/agent-map.json first, else the one Pyrex suggested and the person confirmed
export function agentsFor(key, dir) { return (dir && agentMap(dir)) || readJSON(path.join(AGENTS, key + ".json")); }
function save(p) { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(p, null, 2)); return p; }
export const template = (k, p = null) => ((p || profile()).customTemplates || {})[k] || TEMPLATES[k] || TEMPLATES.general;
export const allTemplates = (p = profile()) => ({ ...TEMPLATES, ...(p.customTemplates || {}) });

// The repo-like keys Pyrex follows (the starter's version of the owner's fixed repo list)
export const projectKeys = () => profile().projects.map(x => x.key);
export function projectDir(key) {
  const x = profile().projects.find(p => p.key === key);
  return x && x.source && x.source.path ? x.source.path : null;
}

// ---------- changes (only from the person's own form or Confirm) ----------
const clean = (v, n = 300) => { const s = String(v ?? "").trim().slice(0, n); if (EMAIL.test(s)) throw new Error("Pyrex keeps no email addresses here."); return s; };
export function update(b) {
  const p = profile(); if (!p.created) p.created = new Date().toISOString();
  try {
    if (b.action === "set") {
      const f = b.fields || {};
      for (const k of ["name", "job", "about"]) if (f[k] != null) p[k] = clean(f[k], k === "about" ? 1200 : 120);
      if (f.role != null) { if (!TEMPLATES[f.role] && !p.customTemplates[f.role]) return { ok: false, error: "Unknown role template." }; p.role = f.role; }
      if (f.location != null) p.location = f.location && f.location.city ? { city: clean(f.location.city, 80), lat: Number(f.location.lat) || null, lon: Number(f.location.lon) || null } : null;
      if (f.setupDone != null) p.setupDone = !!f.setupDone;
    } else if (b.action === "addProject" || b.action === "updateProject") {
      const it = b.project || {}; const name = clean(it.name, 80); if (!name && b.action === "addProject") return { ok: false, error: "Give the project a name." };
      let x = b.action === "updateProject" ? p.projects.find(q => q.key === b.key) : null;
      if (b.action === "updateProject" && !x) return { ok: false, error: "No such project." };
      const reserved = ["pyrex", "core", "overview", "library", "skills-library", ...(isStarter() ? [] : [...OWNER_KEYS, "happy-paws", "ai-influencer"])];
      if (!x) { let key = slug(name); while (p.projects.some(q => q.key === key) || reserved.includes(key)) key += "-2"; x = { key, created: new Date().toISOString() }; p.projects.push(x); }
      if (name) x.name = name;
      for (const k of ["sub", "stage", "next", "blocked"]) if (it[k] != null) x[k] = clean(it[k], 240);
      if (it.template != null) { if (!TEMPLATES[it.template] && !p.customTemplates[it.template]) return { ok: false, error: "Unknown template." }; x.template = it.template; }
      if (it.about != null) x.about = clean(it.about, 600);
      if (it.goals != null) x.goals = clean(it.goals, 400);
      if (Array.isArray(it.waits)) x.waits = it.waits.slice(0, 12).map(w => clean(w, 200)).filter(Boolean);
      if (it.source) { const s = checkSource(it.source); if (s.error) return { ok: false, error: s.error }; x.source = s.source; }
      if (it.milestone != null) x.milestone = Math.max(0, Math.min(9, Number(it.milestone) || 0));
    } else if (b.action === "removeProject") {
      const i = p.projects.findIndex(q => q.key === b.key); if (i < 0) return { ok: false, error: "No such project." }; p.projects.splice(i, 1);   // the folder itself is never touched
    } else if (b.action === "addTemplate") {   // a role template Pyrex drafted for work no preset fits
      const t = cleanTemplate(b.template); if (!t) return { ok: false, error: "That template is missing its board stages." };
      let key = "c-" + slug(b.key || t.label).slice(0, 30); p.customTemplates[key] = t;
      if (b.forProject) { const x = p.projects.find(q => q.key === b.forProject); if (x) x.template = key; }
      if (b.asRole) p.role = key;
      save(p); cache = null; return { ok: true, profile: p, key };
    } else if (b.action === "removeTemplate") {
      if (!p.customTemplates[b.key]) return { ok: false, error: "No such template." };
      delete p.customTemplates[b.key]; for (const x of p.projects) if (x.template === b.key) delete x.template; if (p.role === b.key) p.role = "general";
    } else if (b.action === "setAgents") {     // an agent map for a project (or a new venture), from a blueprint or drafted
      const x = p.projects.find(q => q.key === b.key); if (!x) return { ok: false, error: "No such project." };
      const m = cleanMap(b.map, x.name); if (!m) return { ok: false, error: "That agent map has no departments." };
      fs.mkdirSync(AGENTS, { recursive: true }); fs.writeFileSync(path.join(AGENTS, x.key + ".json"), JSON.stringify(m, null, 2));
    } else if (b.action === "setLibrary") {    // the person's own skills library repo (starter edition)
      if (!b.path) p.library = null; else { const s = checkSource({ type: "git", path: b.path }); if (s.error) return { ok: false, error: s.error }; p.library = { path: s.source.path }; }
    } else if (b.action === "note") {
      const t = clean(b.text, 600); if (t) p.notes.unshift({ at: new Date().toISOString(), text: t }); p.notes = p.notes.slice(0, 200);
    } else return { ok: false, error: "Unknown action." };
  } catch (e) { return { ok: false, error: e.message }; }
  save(p); cache = null;
  return { ok: true, profile: p };
}

// A source must be a folder that exists (a repo, a vault, any folder) or a git URL to clone.
function checkSource(s) {
  const type = ["git", "folder", "obsidian", "none"].includes(s.type) ? s.type : "folder";
  if (type === "none") return { source: { type } };
  const p = path.resolve(String(s.path || "").replace(/^~(?=$|[\\/])/, os.homedir()));
  if (!s.path || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) return { error: "That folder doesn't exist on this PC." };
  // (Dec 4 audit) never a whole drive, the home folder itself, or a folder that holds keys and sign-ins
  const low = p.toLowerCase().replace(/\\/g, "/"), home = os.homedir().toLowerCase().replace(/\\/g, "/");
  if (low === home || /^[a-z]:\/?$|^\/$/.test(low) || /\/(\.ssh|\.aws|\.gnupg|\.azure|\.kube|\.docker|appdata|application data|library\/keychains|windows|program files[^/]*|system32)(\/|$)/.test(low) || low.startsWith(ROOT.toLowerCase().replace(/\\/g, "/") + "/os"))
    return { error: "Pyrex won't link that folder: pick the project's own folder (not a whole drive, your home folder, or a folder with keys or system files)." };
  const kind = fs.existsSync(path.join(p, ".obsidian")) ? "obsidian" : fs.existsSync(path.join(p, ".git")) ? "git" : type;
  return { source: { type: kind, path: p, url: s.url ? String(s.url).slice(0, 300) : undefined } };
}
// Clone a repo the person pasted (https only) into the workspace, then link it as a project.
export function cloneRepo(workspace, url) {
  const u = String(url || "").trim();
  if (!/^https:\/\/(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|git\.sr\.ht)\/[\w.~-]+\/[\w.-]+?(\.git)?\/?$/.test(u)) return { ok: false, error: "Paste the repo's https address from GitHub, GitLab, Bitbucket, Codeberg or SourceHut, like https://github.com/name/project." };
  const name = u.replace(/\/$/, "").split("/").pop().replace(/\.git$/, "");
  fs.mkdirSync(workspace, { recursive: true });
  let dest = path.join(workspace, slug(name)); let n = 2; while (fs.existsSync(dest)) { if (fs.existsSync(path.join(dest, ".git"))) return { ok: true, path: dest, name, existed: true }; dest = path.join(workspace, slug(name) + "-" + n++); }
  const r = spawnSync("git", ["clone", "-q", "--filter=blob:none", u, dest], { encoding: "utf8", windowsHide: true, timeout: 180000 });
  if (r.status !== 0) return { ok: false, error: "Git couldn't clone it: " + String(r.stderr || "").trim().slice(0, 240) + " (a private repo needs you signed in to GitHub on this PC: run gh auth login once)." };
  return { ok: true, path: dest, name };
}
// Folders on this PC that look like projects (git repos and Obsidian vaults), in the usual places, two levels deep.
export function findCandidates(workspace) {
  const home = os.homedir(), roots = [workspace, ...["Documents", "Desktop", "source/repos", "repos", "projects", "Projects", "code", "dev", "src", "GitHub", "Documents/GitHub", "Obsidian", "Documents/Obsidian", "OneDrive/Documents"].map(d => path.join(home, d))];
  const out = [], seen = new Set();
  const look = (dir, depth) => {
    let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (!e.isDirectory() || e.name.startsWith(".") || /node_modules|AppData|\$RECYCLE/.test(e.name)) continue;
      const p = path.join(dir, e.name); if (seen.has(p)) continue;
      const kind = fs.existsSync(path.join(p, ".obsidian")) ? "obsidian" : fs.existsSync(path.join(p, ".git")) ? "git" : null;
      if (kind) { seen.add(p); out.push({ name: e.name, path: p, type: kind }); }
      else if (depth < 2) look(p, depth + 1);
      if (out.length >= 60) return;
    }
  };
  for (const r of roots) if (fs.existsSync(r)) look(r, 0);
  const linked = new Set(profile().projects.map(x => x.source && x.source.path));
  return out.filter(x => !linked.has(x.path));
}

// ---------- reading a linked folder ----------
// Activity for folders without git: notes changed per day over 30 days (from file times).
function fileActivity(dir) {
  const DAY = 864e5, files = mdFiles(dir, 4000), since = Date.now() - 30 * DAY;
  const days = [...Array(30)].map((_, i) => new Date(Date.now() - (29 - i) * DAY).toISOString().slice(0, 10));
  const recent = files.map(f => ({ f, t: (() => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } })() })).filter(x => x.t >= since).sort((a, b) => b.t - a.t);
  return { days, series: days.map(d => recent.filter(x => new Date(x.t).toISOString().slice(0, 10) === d).length), total30: recent.length,
    last: recent[0] ? new Date(recent[0].t).toISOString() : null, recent: recent.slice(0, 8).map(x => ({ date: new Date(x.t).toISOString().slice(0, 10), text: "edited " + x.f.replace(/\.md$/, "") })), unit: "notes edited" };
}
export function mdFiles(dir, cap = 3000) {
  const out = [];
  const walk = (d, rel, depth) => {
    if (out.length >= cap || depth > 6) return;
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith(".") || /^(node_modules|dist|build|__pycache__|venv|\.venv)$/.test(e.name)) continue;
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r, depth + 1); else if (/\.md$/i.test(e.name)) out.push(r);
      if (out.length >= cap) return;
    }
  };
  walk(dir, "", 0); return out;
}
// what the folder says about itself: STATUS.md, a README's first lines, a TODO list
function selfReport(dir) {
  const st = read(path.join(dir, "STATUS.md")) || "";
  const b = Object.fromEntries(st.split(/\r?\n/).map(l => /^\s*[-|]\s*\*?\*?(Stage|Next action|Next|Blocked on|Blocked)\*?\*?\s*[:|]\s*(.*?)\s*\|?\s*$/i.exec(l)).filter(Boolean).map(m => [m[1].toLowerCase(), strip(m[2])]));
  const readme = read(path.join(dir, "README.md")) || "";
  const summary = strip((readme.replace(/^#.*$/m, "").split(/\r?\n\s*\r?\n/).find(x => x.trim() && !/^\s*[#!<[]/.test(x)) || "").slice(0, 280));
  const todo = (read(path.join(dir, "TODO.md")) || "").split(/\r?\n/).map(l => /^\s*[-*]\s+\[ \]\s+(.*)/.exec(l)).filter(Boolean).map(m => strip(m[1])).slice(0, 8);
  const log = (st.split(/^## Log/m)[1] || "").split(/\r?\n/).map(l => /^\s*-\s+\*?\*?(\d{4}-\d{2}-\d{2})[^a-z0-9]*\s*(.*)/i.exec(l)).filter(Boolean).slice(0, 6).map(m => ({ date: m[1], text: strip(m[2]).slice(0, 200) }));
  return { stage: b.stage || "", next: b["next action"] || b.next || "", blocked: b["blocked on"] || b.blocked || "", summary, todo, log };
}
function docsOf(dir) {
  return mdFiles(dir, 400).filter(f => !/(^|\/)(node_modules|vendor)\//.test(f)).slice(0, 60).map(f => {
    const t = (read(path.join(dir, f)) || "").slice(0, 4000);
    return { path: f, title: strip((/^#\s+(.*)/m.exec(t) || [])[1] || path.posix.basename(f, ".md").replace(/[-_]/g, " ")) };
  });
}

// What a big repo is made of, so Pyrex can fit itself to it (languages, size, tests, CI, open TODOs, who works on it)
const LANG = { ".ts": "TypeScript", ".tsx": "TypeScript", ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript", ".py": "Python", ".go": "Go", ".rs": "Rust", ".java": "Java", ".kt": "Kotlin",
  ".cs": "C#", ".cpp": "C++", ".cc": "C++", ".c": "C", ".h": "C", ".rb": "Ruby", ".php": "PHP", ".swift": "Swift", ".scala": "Scala", ".sql": "SQL", ".ipynb": "Notebooks", ".r": "R", ".dart": "Dart",
  ".vue": "Vue", ".svelte": "Svelte", ".html": "HTML", ".css": "CSS", ".scss": "CSS", ".md": "Docs", ".tf": "Terraform", ".sh": "Shell", ".ps1": "PowerShell", ".lua": "Lua", ".ex": "Elixir", ".hs": "Haskell" };
const cbCache = new Map();
export function codebase(dir) {
  const hit = cbCache.get(dir); if (hit && Date.now() - hit.at < 10 * 60000) return hit.v;
  const git = (args) => { const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024 }); return r.status === 0 ? r.stdout : ""; };
  const files = git(["ls-files"]).split(/\r?\n/).filter(Boolean);
  const langs = {}; let bytes = 0;
  for (const f of files.slice(0, 60000)) { const l = LANG[path.extname(f).toLowerCase()]; let sz = 0; try { sz = fs.statSync(path.join(dir, f)).size; } catch {} bytes += sz; if (l) langs[l] = (langs[l] || 0) + sz; }
  const total = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
  const top = Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l, b]) => ({ lang: l, pct: Math.round(100 * b / total) }));
  const dirs = {}; for (const f of files) { const d = f.includes("/") ? f.split("/")[0] : null; if (d) dirs[d] = (dirs[d] || 0) + 1; }
  const has = (re) => files.some(f => re.test(f));
  const todo = git(["grep", "-I", "-c", "-E", "TODO|FIXME|HACK", "--", "."]).split(/\r?\n/).filter(Boolean).reduce((n, l) => n + (Number(l.split(":").pop()) || 0), 0);
  const people = git(["shortlog", "-sn", "--since=90 days ago", "HEAD"]).split(/\r?\n/).filter(Boolean).length;
  const branches = git(["branch", "-a"]).split(/\r?\n/).filter(Boolean).length;
  const v = { files: files.length, mb: Math.round(bytes / 1e5) / 10, languages: top, folders: Object.entries(dirs).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([d, n]) => ({ name: d, files: n })),
    tests: has(/(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py)$/i), ci: has(/^\.github\/workflows\/|^\.gitlab-ci\.yml$|^\.circleci\//), docker: has(/(^|\/)Dockerfile$|docker-compose/i),
    monorepo: has(/^(packages|apps|services)\/[^/]+\/(package\.json|pyproject\.toml|go\.mod)$/), manifests: ["package.json", "pyproject.toml", "requirements.txt", "go.mod", "Cargo.toml", "pom.xml", "build.gradle", "Gemfile", "composer.json"].filter(m => files.includes(m)),
    todo, people90: people, branches };
  cbCache.set(dir, { at: Date.now(), v }); return v;
}
export const codebaseLine = (c) => c ? `${c.files} files (${c.mb} MB), ${c.languages.map(l => l.lang + " " + l.pct + "%").join(", ")}; top folders ${c.folders.map(f => f.name).join(", ")}; ${c.tests ? "has tests" : "no tests found"}; ${c.ci ? "has CI" : "no CI"}${c.monorepo ? "; monorepo" : ""}; ${c.todo} TODO/FIXME; ${c.people90} people committed in 90 days` : "";

// ---------- the Watchfire's records, in the same shape as the owner's businesses ----------
let cache = null, cacheAt = 0;
export function projects(books, fresh = false) {
  if (!fresh && cache && Date.now() - cacheAt < 20000) return cache;
  const p = profile();
  const out = p.projects.map(x => {
    const t = x.template || p.role, T = template(t, p), dir = x.source && x.source.path, has = dir && fs.existsSync(dir);
    const rep = has ? selfReport(dir) : { todo: [], log: [] };
    const act = has ? (x.source.type === "git" ? gitActivity(dir) : fileActivity(dir)) : null;
    const bk = books ? books(x.key) : { crm: [], money: [] };
    const L = bk.crm || [], inStage = (s) => L.filter(c => (c.stage || T.board.stages[0]) === s).length;
    const ms = T.milestones, mi = Math.max(0, Math.min(ms.length - 1, Number(x.milestone) || 0));
    return {
      key: x.key, name: x.name, sub: x.sub || `${T.label}${x.source && x.source.type !== "none" ? " · " + ({ git: "git repo", obsidian: "Obsidian vault", folder: "folder" })[x.source.type] : " · from conversation"}`,
      template: t, templateLabel: T.label, tabs: tabsFor(t, p.customTemplates), books: true, venture: !isStarter(), updateSkill: "project-update", started: true, missing: !!(dir && !has),
      repo: x.source && x.source.type === "git" ? x.key : null, source: x.source || { type: "none" },
      stage: x.stage || rep.stage || ms[mi], next: x.next || rep.next || (rep.todo[0] ? "Next on the TODO list: " + rep.todo[0] : ""), blocked: x.blocked || rep.blocked || "",
      waits: x.waits || [], summary: rep.summary || "",
      kpis: [{ label: T.board.title, value: L.length, source: "your board in Pyrex" }, ...T.board.kpis.slice(0, 3).map(k => ({ label: k.label, value: kpiValue(k, L, T), source: "your board in Pyrex" })),
        ...(act ? [{ label: act.unit === "notes edited" ? "Notes edited, 30 days" : "Commits, 30 days", value: act.total30, source: dir }] : [])],
      pipeline: L.length ? { kind: "count", source: "your board in Pyrex", stages: T.board.stages.map(s => ({ name: s, count: inStage(s) })) }
        : { kind: "milestone", source: "the project's stage (say “move it on” or set it in Settings)", stages: ms.map((n, i) => ({ name: n, done: i < mi, current: i === mi })) },
      statusLog: rep.log, todo: rep.todo, activity: act, agents: agentsFor(x.key, has ? dir : null), skills: has ? repoSkills(dir) : null,
      codebase: has && x.source.type === "git" ? codebase(dir) : null, about: x.about || "", goals: x.goals || "",
      docs: has ? docsOf(dir) : [],
    };
  });
  cache = { at: new Date().toISOString(), businesses: out, starter: true, profile: publicProfile(p) }; cacheAt = Date.now();
  return cache;
}
export function kpiValue(k, L, T) {
  const today = new Date().toISOString().slice(0, 10), inSt = (c) => !k.stages || k.stages.includes(c.stage || T.board.stages[0]);
  const n = (v) => Number(v) || 0, money = (v) => "$" + Math.round(v).toLocaleString("en-CA");
  let v;
  if (k.count) v = L.filter(c => k.count.includes(c.stage || T.board.stages[0]) && (!k.min || n(c[k.min[0]]) >= k.min[1])).length;
  else if (k.sum) v = L.filter(inSt).reduce((s, c) => s + n(c[k.sum]), 0);
  else if (k.sumProduct) v = L.filter(inSt).reduce((s, c) => s + n(c[k.sumProduct[0]]) * n(c[k.sumProduct[1]]) / (k.div || 1), 0);
  else if (k.avgMargin) { const live = L.filter(inSt).filter(c => n(c[k.avgMargin[1]]) > 0); return live.length ? Math.round(100 * live.reduce((s, c) => s + (n(c[k.avgMargin[1]]) - n(c[k.avgMargin[0]])) / n(c[k.avgMargin[1]]), 0) / live.length) + "%" : "—"; }
  else if (k.overdue) v = L.filter(c => c.nextDate && c.nextDate < today && !/done|closed|shipped|delivered|graded|published|paid|lost|dropped/i.test(c.stage || "")).length;
  return k.money ? money(v || 0) : v ?? "—";
}
// what the page needs to dress itself: names, words and the board rules (never the notes)
export function publicProfile(p = profile()) {
  const T = template(p.role, p);
  return { name: p.name, role: p.role, roleLabel: T.label, job: p.job, about: p.about, location: p.location, setupDone: p.setupDone,
    noun: T.noun, nouns: T.nouns, place: T.place, projects: p.projects.map(x => ({ key: x.key, name: x.name, template: x.template || p.role, source: x.source || { type: "none" } })),
    customTemplates: Object.fromEntries(Object.entries(p.customTemplates || {}).map(([k, t]) => [k, t.label])), library: !!(p.library && p.library.path),
    notes: p.notes.length };
}
// For the quick model: who this is and what they work on, in a few lines.
export function brief() {
  const p = profile(), T = template(p.role, p);
  return [`Person: ${p.name || "(name not given yet)"}. Role: ${T.label}${p.job ? ` (${p.job})` : ""}.`, p.about ? `About: ${p.about}` : "",
    p.projects.length ? `${isStarter() ? "Projects Pyrex follows" : "New ventures built with Pyrex"}: ${p.projects.map(x => `${x.name} [${x.key}; ${template(x.template || p.role, p).label}; ${x.source ? x.source.type : "none"}${x.stage ? "; stage " + x.stage : ""}${fs.existsSync(path.join(AGENTS, x.key + ".json")) ? "; has an agent map" : ""}${x.about ? "; " + x.about.slice(0, 120) : ""}]`).join("; ")}.` : (isStarter() ? "No projects linked yet." : ""),
    Object.keys(p.customTemplates || {}).length ? `Custom templates: ${Object.entries(p.customTemplates).map(([k, t]) => `${k} (${t.label})`).join(", ")}.` : "",
    p.notes.length ? `What they've told Pyrex: ${p.notes.slice(0, 12).map(n => n.text).join(" | ")}` : ""].filter(Boolean).join("\n");
}
