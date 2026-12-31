// The skill shelf (Dec 7), both editions: every skill set from the skills library is here and can be turned on or
// off from Browse all skills, plus Add skill (a GitHub link, or a skill described in words).
//   Where the library comes from: the owner's Pyrex reads his clone of the skills library (workspace/skills-library);
//   a starter carries a snapshot in os/library/ (tools/make_starter.py copies it in, minus the owner's internal sets),
//   which updates bring up to date.
//   Turning a set on: its files are read by Pyrex's quick check (skillscan.mjs) first. A "hold" result needs a second,
//   explicit press. Then each of its skills is copied into .claude/skills/<skill> (and its agents into .claude/agents),
//   where Claude Code finds them in Pyrex's terminals and chats. Hooks and MCP servers are never turned on here.
//   Pyrex's own headless runs never use these skills (they only run skills marked pyrex-risk), so a library skill
//   can't run with tools on its own. Turning it off removes exactly the folders Pyrex put there.
//   What's on is kept in vault/skill-shelf.json. Sets from outside the library (Add skill) are cloned into Pyrex's
//   AppData folder, checked, and only copied in after the person reads the check and presses Add.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { ROOT, OS_DIR, VAULT, REPOS, isStarter, repoDir } from "./config.mjs";
import { keysFile } from "./keys.mjs";
import { scanSkill } from "./skillscan.mjs";
import { categorize, catLabel, CATS } from "./skillcat.mjs";
import { profileWithDefaults } from "./skilldefault.mjs";

const STATE = path.join(VAULT, "skill-shelf.json");
// Where a scope's skills go (Dec 8): "pyrex" is this repo (the main scope); a business key is its folder in the workspace.
// Claude Code loads .claude/skills from the folder it starts in, so a skill is on only where the person opened a terminal or
// chat for that business. The Claude tab runs in its own empty folder and loads none of them.
const scopeRoot = (cfg, scope) => scope === "pyrex" ? ROOT : repoDir(cfg, scope);
const dirsFor = (cfg, scope) => ({ skills: path.join(scopeRoot(cfg, scope), ".claude", "skills"), agents: path.join(scopeRoot(cfg, scope), ".claude", "agents") });
const okScope = (scope) => scope === "pyrex" || REPOS.includes(scope);
const PROFILES = path.join(ROOT, "data", "skill-profiles.json");
const profiles = () => readJSON(PROFILES, { scopes: {} }).scopes || {};
// every business has a profile: its hand-written list in data/skill-profiles.json, plus the library's standing rules (skilldefault.mjs)
const profileFor = (scope, names) => profileWithDefaults(scope, profiles()[scope], names);
// the legacy buckets (st.on, st.added) are the main scope; every other scope has its own in st.scopes[scope]
const bucket = (st, scope) => { if (scope === "pyrex") { st.on = st.on || {}; st.added = st.added || {}; return { on: st.on, added: st.added }; } st.scopes = st.scopes || {}; const b = st.scopes[scope] = st.scopes[scope] || {}; b.on = b.on || {}; b.added = b.added || {}; return b; };
// sets a business repo already turns on in its own settings (Claude Code loads them there; Pyrex doesn't copy them again)
// Claude Code reads .claude/settings.local.json beside the committed settings.json, and a false there wins. So a set a business
// repo turns on can be switched off on this PC without editing the repo (owner, Dec 9). Pyrex only writes enabledPlugins false/removes it.
const localFile = (cfg, scope) => path.join(scopeRoot(cfg, scope), ".claude", "settings.local.json");
const repoPlugins = (cfg, scope) => scope === "pyrex" ? {} : (readJSON(path.join(scopeRoot(cfg, scope), ".claude", "settings.json"), {}).enabledPlugins || {});
const repoKey = (cfg, scope, name) => Object.keys(repoPlugins(cfg, scope)).find(k => k.split("@")[0] === name && repoPlugins(cfg, scope)[k]);
const localOff = (cfg, scope) => new Set(Object.entries(readJSON(localFile(cfg, scope), {}).enabledPlugins || {}).filter(([, v]) => v === false).map(([k]) => k.split("@")[0]));
const viaRepo = (cfg, scope) => { const off = localOff(cfg, scope); return Object.entries(repoPlugins(cfg, scope)).filter(([, v]) => v).map(([k]) => k.split("@")[0]).filter(n => !off.has(n)); };
function setLocalOff(cfg, scope, key, off) {
  const f = localFile(cfg, scope), j = readJSON(f, {}); j.enabledPlugins = j.enabledPlugins || {};
  if (off) j.enabledPlugins[key] = false; else delete j.enabledPlugins[key];
  if (!Object.keys(j.enabledPlugins).length) delete j.enabledPlugins;
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
  try { const g = path.join(scopeRoot(cfg, scope), ".git", "info", "exclude"); if (fs.existsSync(path.dirname(g))) { const have = fs.existsSync(g) ? fs.readFileSync(g, "utf8") : ""; if (!have.includes("settings.local.json")) fs.appendFileSync(g, (have && !have.endsWith("\n") ? "\n" : "") + "/.claude/settings.local.json\n"); } } catch { /* best effort */ }
}
// keep copied skills out of the business repo's git status (this PC only, never committed)
function hideFromGit(root, names) { try { const f = path.join(root, ".git", "info", "exclude"); if (!fs.existsSync(path.join(root, ".git"))) return; fs.mkdirSync(path.dirname(f), { recursive: true }); const have = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : ""; const add = names.map(n => `/.claude/skills/${n}/`).filter(l => !have.includes(l)); if (add.length) fs.appendFileSync(f, (have && !have.endsWith("\n") ? "\n" : "") + add.join("\n") + "\n"); } catch { /* best effort */ } }
const CACHE = () => path.join(path.dirname(keysFile()), "skill-cache");
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const save = (s) => { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n"); };
const state = () => readJSON(STATE, { on: {}, added: {}, scopes: {} });
const NAME = /^[a-z0-9][a-z0-9-]{0,48}$/;
// Cloning someone else's repo (Dec 7 security pass): symlinks arrive as plain files and submodules are never fetched,
// the two ingredients of git's clone-time code-execution bugs (e.g. CVE-2024-32002); no hooks ever come with a clone.
const git = (args, cwd) => spawnSync("git", ["-c", "core.autocrlf=false", "-c", "core.symlinks=false", "-c", "submodule.recurse=false", "-c", "protocol.ext.allow=never", ...args], { cwd, encoding: "utf8", timeout: 180000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
const GH = /^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(\.git)?(\/tree\/([A-Za-z0-9_.\/-]+))?\/?$/;

const coreNames = () => { try { return fs.readdirSync(path.join(OS_DIR, "core-skills"), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return []; } };
export function libraryDir(cfg) { return isStarter() ? path.join(OS_DIR, "library") : repoDir(cfg, "skills-library"); }
function marketplace(cfg) { return readJSON(path.join(libraryDir(cfg), ".claude-plugin", "marketplace.json"), { plugins: [] }); }
function notes(cfg) { return readJSON(path.join(libraryDir(cfg), "catalog.json"), {}); }   // the starter's catalog verdicts

// PAID.md in the library: every find that costs money, with the cost as recorded. A set listed there carries "Paid: <cost>".
let paidCache = { at: 0, dir: "", map: new Map() };
function paidMap(cfg) {
  const dir = libraryDir(cfg);
  if (paidCache.dir === dir && Date.now() - paidCache.at < 60000) return paidCache.map;
  const map = new Map();
  try {
    for (const line of fs.readFileSync(path.join(dir, "PAID.md"), "utf8").split(/\r?\n/)) {
      if (!line.startsWith("|")) continue;
      const c = line.slice(1).split("|").map(x => x.trim());
      if (c.length < 3 || /^-+$/.test(c[0]) || c[0] === "Name") continue;
      const key = c[0].toLowerCase().replace(/\s*\(.*$/, "").trim();
      if (key) map.set(key, c[1].replace(/\s+/g, " ").slice(0, 220));
    }
  } catch {}
  paidCache = { at: Date.now(), dir, map };
  return map;
}
function paidFor(map, name) {
  const n = String(name).toLowerCase();
  if (map.has(n)) return map.get(n);
  for (const [k, v] of map) if (k.startsWith(n + " ") || n.startsWith(k + " ")) return v;
  return "";
}

// every set in the library, with whether it's on
export function shelf(cfg, scope = "pyrex") {
  if (!okScope(scope)) scope = "pyrex";
  const m = marketplace(cfg), st = state(), N = notes(cfg), PAIDM = paidMap(cfg), B = bucket(st, scope), via = new Set(viaRepo(cfg, scope)), off = localOff(cfg, scope);
  const where = (name) => ["pyrex", ...REPOS].filter(k => bucket(st, k).on[name]);
  const core = new Set(coreNames()), CORE_ALIAS = { skillspector: "skill-inspector" };
  const sets = (m.plugins || []).filter(p => NAME.test(p.name || "")).map(p => ({ core: core.has(CORE_ALIAS[p.name] || p.name),
    name: p.name, paid: paidFor(PAIDM, p.name), description: String(p.description || (N[p.name] || {}).what || "").replace(/\s+/g, " ").slice(0, 400),
    local: typeof p.source === "string", verdict: (N[p.name] || {}).verdict || "", cost: (N[p.name] || {}).cost || "",
    cat: (() => { const c = categorize(p.name, p.description || (N[p.name] || {}).what); return { ...c, label: catLabel(c.home) }; })(), offLocal: off.has(p.name), on: !!B.on[p.name], viaRepo: via.has(p.name), usedIn: where(p.name), skills: B.on[p.name] ? B.on[p.name].skills : [], scan: B.on[p.name] ? B.on[p.name].scan : null }));
  const added = Object.entries(B.added || {}).map(([name, a]) => { const c = categorize(name, (a.skills || []).join(" ")); return { name, source: a.source, skills: a.skills, scan: a.scan, on: true, added: true, cat: { ...c, label: catLabel(c.home) } }; });
  const P = profiles(), labels = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, v.label]));
  const names = new Set(sets.map(x => x.name));
  // a set whose skills are all in the business's .claude/skills already (its own, or put there by hand) counts as on: turning it on would change nothing
  const hereIn = (k, name) => { const pl = (m.plugins || []).find(x => x.name === name); if (!pl || typeof pl.source !== "string") return false; const f = fetchSet(cfg, pl); if (!f.ok) return false; const sk = skillsIn(f.dir); return sk.length > 0 && sk.every(x => fs.existsSync(path.join(dirsFor(cfg, k).skills, x.name))); };
  // what Set up would still do in each business, so the picker can show which ones need it
  const todoIn = (k) => { const b = bucket(st, k), vr = new Set(viaRepo(cfg, k)), pr = profileFor(k, names), has = (n) => !!b.on[n] || vr.has(n) || core.has(CORE_ALIAS[n] || n) || hereIn(k, n);
    return pr.add.filter(a => !has(a.set)).length + pr.off.filter(a => !!b.on[a.set] || vr.has(a.set)).length; };
  const scopes = ["pyrex", ...REPOS].map(k => ({ key: k, label: labels[k] || (k === "pyrex" ? "Main (Pyrex)" : k), count: Object.keys(bucket(st, k).on).length + Object.keys(bucket(st, k).added).length, viaRepo: viaRepo(cfg, k).length, todo: todoIn(k) }));
  const prof = profileFor(scope, names), have = new Set(sets.filter(x => x.on || x.viaRepo || x.core).map(x => x.name));
  const onNow = new Set(sets.filter(x => x.on || x.viaRepo).map(x => x.name));
  const profile = { note: prof.note || "", add: (prof.add || []).map(a => ({ ...a, state: have.has(a.set) || hereIn(scope, a.set) ? "have" : sets.some(x => x.name === a.set) ? "todo" : "missing" })),
    off: (prof.off || []).map(a => ({ ...a, state: onNow.has(a.set) ? "todo" : "done" })) };
  return { source: isStarter() ? "bundled" : "your skills library", count: sets.length, sets, added, dir: libraryDir(cfg), scope, scopes, profile, categories: CATS.map(([key, label]) => ({ key, label })) };
}

// where a set's files are: the library folder for its own sets, a pinned clone in AppData for the ones it links to
function fetchSet(cfg, p) {
  if (typeof p.source === "string") { const d = path.resolve(libraryDir(cfg), p.source); return d.startsWith(path.resolve(libraryDir(cfg)) + path.sep) && fs.existsSync(d) ? { ok: true, dir: d } : { ok: false, error: "That set's files aren't here." }; }
  const s = p.source || {}, url = s.source === "github" ? `https://github.com/${s.repo}.git` : s.url && !/^https?:/.test(s.url) ? `https://github.com/${s.url}.git` : s.url;
  if (!url || !/^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\//.test(url)) return { ok: false, error: "That set lives somewhere Pyrex doesn't fetch from." };
  const dir = path.join(CACHE(), p.name);
  if (!fs.existsSync(path.join(dir, ".git"))) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(CACHE(), { recursive: true }); const r = git(["clone", "--filter=blob:none", url, dir]); if (r.status !== 0) return { ok: false, error: "Couldn't download it: " + String(r.stderr || "").trim().split("\n").pop() }; }
  const ref = s.sha || s.ref; if (ref) { git(["fetch", "--depth", "1", "origin", ref], dir); const r = git(["checkout", "-q", "--force", ref], dir); if (r.status !== 0) return { ok: false, error: "Couldn't get the reviewed version (" + String(ref).slice(0, 10) + ")." }; }
  const sub = s.path ? path.resolve(dir, s.path) : dir; if (!sub.startsWith(dir)) return { ok: false, error: "Bad path in the library entry." };
  return fs.existsSync(sub) ? { ok: true, dir: sub } : { ok: false, error: "That set's folder isn't in its repo any more." };
}
// the skills in a folder: skills/<name>/SKILL.md, or a SKILL.md at the top
function skillsIn(dir) {
  const out = []; const sk = path.join(dir, "skills");
  if (fs.existsSync(sk)) for (const e of fs.readdirSync(sk, { withFileTypes: true })) if (e.isDirectory() && fs.existsSync(path.join(sk, e.name, "SKILL.md"))) out.push({ name: e.name.toLowerCase(), dir: path.join(sk, e.name) });
  if (!out.length && fs.existsSync(path.join(dir, "SKILL.md"))) { const m = /^name:\s*["']?([a-z0-9-]+)/m.exec(fs.readFileSync(path.join(dir, "SKILL.md"), "utf8")); out.push({ name: (m ? m[1] : path.basename(dir)).toLowerCase(), dir }); }
  return out.filter(s => NAME.test(s.name));
}
const agentsIn = (dir) => { const a = path.join(dir, "agents"); try { return fs.readdirSync(a).filter(f => /^[a-z0-9-]+\.md$/i.test(f)).map(f => path.join(a, f)); } catch { return []; } };
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) { if (e.name === ".git" || e.isSymbolicLink()) continue; const a = path.join(src, e.name), b = path.join(dst, e.name); e.isDirectory() ? copyDir(a, b) : e.isFile() && fs.copyFileSync(a, b); }
}

// turn a set on (after its check) or off
export function setOn(cfg, name, on, override, scope = "pyrex") {
  if (!okScope(scope)) return { ok: false, error: "That isn't one of your businesses." };
  const st = state(), B = bucket(st, scope), D = dirsFor(cfg, scope);
  if (!fs.existsSync(scopeRoot(cfg, scope))) return { ok: false, error: "That business's folder isn't on this PC yet. Run the installer to clone the repos." };
  if (!on) {
    const rec = B.on[name];
    if (!rec) {   // not copied by Pyrex: if the business's repo turns it on, switch it off here with a local override
      const key = repoKey(cfg, scope, name);
      if (key && !localOff(cfg, scope).has(name)) { if (scope === "pyrex") return { ok: true, note: "It was already off." }; setLocalOff(cfg, scope, key, true); return { ok: true, note: `${name} is off for ${scope} on this PC. Its repo still lists it; the library is unchanged. Turn it back on any time.` }; }
      return { ok: true, note: "It was already off." };
    }
    for (const s of rec.skills || []) fs.rmSync(path.join(D.skills, s), { recursive: true, force: true });
    for (const a of rec.agents || []) fs.rmSync(path.join(D.agents, a), { force: true });
    delete B.on[name]; save(st); return { ok: true, note: `${name} is off${scope === "pyrex" ? "" : " for " + scope}. Its skills are still in the library.` };
  }
  if (localOff(cfg, scope).has(name)) { const key = Object.keys(readJSON(localFile(cfg, scope), {}).enabledPlugins || {}).find(k => k.split("@")[0] === name); setLocalOff(cfg, scope, key, false); return { ok: true, note: `${name} is back on for ${scope}: its repo turns it on.` }; }
  if (viaRepo(cfg, scope).includes(name)) return { ok: true, note: `${name} is already on for ${scope}: its repo turns it on in .claude/settings.json.` };
  const p = (marketplace(cfg).plugins || []).find(x => x.name === name); if (!p) return { ok: false, error: "That isn't in the library." };
  if (coreNames().includes(name === "skillspector" ? "skill-inspector" : name)) return { ok: false, error: `${name} is a core skill: it's always installed. Switch it in Core skills above.` };
  const f = fetchSet(cfg, p); if (!f.ok) return f;
  const scan = scanSkill(f.dir);
  if (scan.verdict === "hold" && !override) return { ok: false, needsOverride: true, scan, error: scan.summary };
  return install(cfg, st, scope, "on", name, f.dir, scan, { library: true });
}
// what turning a set on would do, without doing it (the talk bar's pick, skillpick.mjs): its check and its skills
export function previewSet(cfg, name) {
  const p = (marketplace(cfg).plugins || []).find(x => x.name === name); if (!p) return { ok: false, error: "That isn't in the library." };
  const f = fetchSet(cfg, p); if (!f.ok) return f;
  return { ok: true, scan: scanSkill(f.dir), skills: skillsIn(f.dir).map(s => s.name) };
}
function install(cfg, st, scope, where, name, dir, scan, extra) {
  const sks = skillsIn(dir); if (!sks.length) return { ok: false, error: "No skills found in it (Pyrex looks for SKILL.md files)." };
  const B = bucket(st, scope), D = dirsFor(cfg, scope), SKILLS = D.skills, AGENTS = D.agents;
  const mine = new Set(Object.values(B.on).concat(Object.values(B.added)).flatMap(r => r.skills || []));
  const put = [], skipped = [];
  for (const s of sks) { const d = path.join(SKILLS, s.name); if (fs.existsSync(d) && !mine.has(s.name)) { skipped.push(s.name); continue; } fs.rmSync(d, { recursive: true, force: true }); copyDir(s.dir, d); put.push(s.name); }
  const ags = []; for (const a of agentsIn(dir)) { const b = path.join(AGENTS, path.basename(a)); if (fs.existsSync(b)) continue; fs.mkdirSync(AGENTS, { recursive: true }); fs.copyFileSync(a, b); ags.push(path.basename(a)); }
  if (!put.length && !ags.length) return { ok: false, error: `Its skills are already here (${skipped.join(", ")}), as core skills or your own.` };
  if (scope !== "pyrex") hideFromGit(scopeRoot(cfg, scope), put);
  B[where][name] = { skills: put, agents: ags, at: new Date().toISOString(), scan: { verdict: scan.verdict, summary: scan.summary, high: scan.high.length, medium: scan.medium.length }, ...extra };
  save(st);
  return { ok: true, skills: put, skipped, agents: ags, scan, note: `${name} is on: ${put.length} skill${put.length === 1 ? "" : "s"}${ags.length ? ` and ${ags.length} agent${ags.length === 1 ? "" : "s"}` : ""}${skipped.length ? `; kept your own ${skipped.join(", ")}` : ""}${scan.hooks || scan.mcp ? ". Its hooks and MCP servers stay off" : ""}.` };
}

// Add skill from a link: fetch and check now; copy in only on the person's Add
export function addFromLink(url) {
  const m = GH.exec(String(url || "").trim()); if (!m) return { ok: false, error: "Paste a GitHub, GitLab or Codeberg link to a repo (or to a folder in one)." };
  const repo = `https://${m[1]}/${m[2]}/${m[3]}.git`, sub = m[6] ? m[6].split("/").slice(1).join("/") : "", ref = m[6] ? m[6].split("/")[0] : "";
  const id = (m[3] + (sub ? "-" + path.basename(sub) : "")).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "skill";
  const dir = path.join(CACHE(), "added-" + id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(CACHE(), { recursive: true });
  let r = git(["clone", "--depth", "1", ...(ref ? ["--branch", ref] : []), repo, dir]); if (r.status !== 0 && ref) r = git(["clone", "--depth", "1", repo, dir]);
  if (r.status !== 0) return { ok: false, error: "Couldn't download it: " + String(r.stderr || "").trim().split("\n").pop() };
  const base = sub ? path.resolve(dir, sub) : dir; if (!base.startsWith(dir) || !fs.existsSync(base)) return { ok: false, error: "That folder isn't in the repo." };
  const sha = String(git(["rev-parse", "HEAD"], dir).stdout || "").trim().slice(0, 12);
  const sets = fs.existsSync(path.join(base, "SKILL.md")) || fs.existsSync(path.join(base, "skills")) ? [base] : fs.readdirSync(base, { withFileTypes: true }).filter(e => e.isDirectory() && fs.existsSync(path.join(base, e.name, "SKILL.md"))).map(e => path.join(base, e.name));
  const found = sets.flatMap(s => skillsIn(s)); if (!found.length) return { ok: false, error: "No skills in there (Pyrex looks for SKILL.md files)." };
  const scan = scanSkill(base), token = crypto.randomBytes(8).toString("hex");
  pendingAdds.set(token, { id, base, source: `${m[1]}/${m[2]}/${m[3]}${sub ? "/" + sub : ""}@${sha}`, at: Date.now() });
  return { ok: true, token, id, source: `${m[2]}/${m[3]}${sub ? "/" + sub : ""}`, sha, skills: found.map(s => s.name), scan };
}
const pendingAdds = new Map();
export function confirmAdd(cfg, token, override, scope = "pyrex") {
  if (!okScope(scope)) return { ok: false, error: "That isn't one of your businesses." };
  const p = pendingAdds.get(String(token || "")); if (!p || Date.now() - p.at > 30 * 60e3) return { ok: false, error: "Check the link again first." };
  const scan = scanSkill(p.base); if (scan.verdict === "hold" && !override) return { ok: false, needsOverride: true, scan, error: scan.summary };
  pendingAdds.delete(token);
  const dir = fs.existsSync(path.join(p.base, "SKILL.md")) || fs.existsSync(path.join(p.base, "skills")) ? p.base : p.base;
  // a repo of several skill folders: install each
  const st = state(); const subs = skillsIn(dir).length ? [dir] : fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && fs.existsSync(path.join(dir, e.name, "SKILL.md"))).map(e => path.join(dir, e.name));
  let last = null; const all = [];
  for (const d of subs) { last = install(cfg, st, scope, "added", subs.length > 1 ? path.basename(d).toLowerCase() : p.id, d, scan, { source: p.source }); if (last.ok) all.push(...last.skills); }
  return last && last.ok ? { ok: true, skills: all, note: `Added ${all.join(", ")}. Find ${all.length > 1 ? "them" : "it"} under Browse all skills.` } : last || { ok: false, error: "Nothing was added." };
}
export function removeAdded(cfg, name, scope = "pyrex") { if (!okScope(scope)) return { ok: false, error: "Not found." }; const st = state(), B = bucket(st, scope), D = dirsFor(cfg, scope); const rec = B.added[name]; if (!rec) return { ok: false, error: "Not found." }; for (const s of rec.skills || []) fs.rmSync(path.join(D.skills, s), { recursive: true, force: true }); for (const a of rec.agents || []) fs.rmSync(path.join(D.agents, a), { force: true }); delete B.added[name]; save(st); return { ok: true }; }

// Set up a business: turn on what its profile lists and its repo doesn't already (data/skill-profiles.json). Each set is
// checked first like any other; a "hold" is skipped and reported, never forced.
export function applyProfile(cfg, scope) {
  if (!okScope(scope)) return { ok: false, error: "That isn't one of your businesses." };
  const P = profileFor(scope, new Set((marketplace(cfg).plugins || []).map(p => p.name).filter(n => NAME.test(n || ""))));
  if (!((P.add || []).length || (P.off || []).length)) return { ok: true, done: [], held: [], missing: [], note: "Nothing to add: the library holds none of what this business's rules list." };
  const done = [], held = [], missing = [], had = [];
  const inPlace = new Set(shelf(cfg, scope).profile.add.filter(a => a.state === "have").map(a => a.set));
  for (const a of P.add || []) {
    if (inPlace.has(a.set)) { had.push(a.set); continue; }   // already on (a core skill, this business's own settings, or turned on here before)
    const r = setOn(cfg, a.set, true, false, scope);
    if (r.ok && /already on/.test(r.note || "")) had.push(a.set);
    else if (r.ok) done.push(a.set);
    else if (r.needsOverride) held.push({ set: a.set, why: r.error });
    else missing.push({ set: a.set, why: r.error });
  }
  const turnedOff = []; for (const a of P.off || []) { const r = setOn(cfg, a.set, false, false, scope); if (r.ok && !/already off/.test(r.note || "")) turnedOff.push(a.set); }
  return { ok: true, done, had, held, missing, turnedOff, note: `${done.length} turned on${turnedOff.length ? `, ${turnedOff.length} turned off` : ""}${held.length ? `, ${held.length} held by the check` : ""}${missing.length ? `, ${missing.length} couldn't be turned on` : ""}.` };
}
