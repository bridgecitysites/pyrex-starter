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
import { ROOT, OS_DIR, VAULT, isStarter, repoDir } from "./config.mjs";
import { keysFile } from "./keys.mjs";
import { scanSkill } from "./skillscan.mjs";

const STATE = path.join(VAULT, "skill-shelf.json");
const SKILLS = path.join(ROOT, ".claude", "skills"), AGENTS = path.join(ROOT, ".claude", "agents");
const CACHE = () => path.join(path.dirname(keysFile()), "skill-cache");
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const save = (s) => { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n"); };
const state = () => readJSON(STATE, { on: {}, added: {} });
const NAME = /^[a-z0-9][a-z0-9-]{0,48}$/;
// Cloning someone else's repo (Dec 7 security pass): symlinks arrive as plain files and submodules are never fetched,
// the two ingredients of git's clone-time code-execution bugs (e.g. CVE-2024-32002); no hooks ever come with a clone.
const git = (args, cwd) => spawnSync("git", ["-c", "core.autocrlf=false", "-c", "core.symlinks=false", "-c", "submodule.recurse=false", "-c", "protocol.ext.allow=never", ...args], { cwd, encoding: "utf8", timeout: 180000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
const GH = /^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(\.git)?(\/tree\/([A-Za-z0-9_.\/-]+))?\/?$/;

const coreNames = () => { try { return fs.readdirSync(path.join(OS_DIR, "core-skills"), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return []; } };
export function libraryDir(cfg) { return isStarter() ? path.join(OS_DIR, "library") : repoDir(cfg, "skills-library"); }
function marketplace(cfg) { return readJSON(path.join(libraryDir(cfg), ".claude-plugin", "marketplace.json"), { plugins: [] }); }
function notes(cfg) { return readJSON(path.join(libraryDir(cfg), "catalog.json"), {}); }   // the starter's catalog verdicts

// every set in the library, with whether it's on
export function shelf(cfg) {
  const m = marketplace(cfg), st = state(), N = notes(cfg);
  const core = new Set(coreNames()), CORE_ALIAS = { skillspector: "skill-inspector" };
  const sets = (m.plugins || []).filter(p => NAME.test(p.name || "")).map(p => ({ core: core.has(CORE_ALIAS[p.name] || p.name),
    name: p.name, description: String(p.description || (N[p.name] || {}).what || "").replace(/\s+/g, " ").slice(0, 400),
    local: typeof p.source === "string", verdict: (N[p.name] || {}).verdict || "", cost: (N[p.name] || {}).cost || "",
    on: !!st.on[p.name], skills: st.on[p.name] ? st.on[p.name].skills : [], scan: st.on[p.name] ? st.on[p.name].scan : null }));
  const added = Object.entries(st.added || {}).map(([name, a]) => ({ name, source: a.source, skills: a.skills, scan: a.scan, on: true, added: true }));
  return { source: isStarter() ? "bundled" : "your skills library", count: sets.length, sets, added, dir: libraryDir(cfg) };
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
export function setOn(cfg, name, on, override) {
  const st = state(); st.on = st.on || {};
  if (!on) {
    const rec = st.on[name]; if (!rec) return { ok: true, note: "It was already off." };
    for (const s of rec.skills || []) fs.rmSync(path.join(SKILLS, s), { recursive: true, force: true });
    for (const a of rec.agents || []) fs.rmSync(path.join(AGENTS, a), { force: true });
    delete st.on[name]; save(st); return { ok: true, note: `${name} is off. Its skills are still in the library.` };
  }
  const p = (marketplace(cfg).plugins || []).find(x => x.name === name); if (!p) return { ok: false, error: "That isn't in the library." };
  if (coreNames().includes(name === "skillspector" ? "skill-inspector" : name)) return { ok: false, error: `${name} is a core skill: it's always installed. Switch it in Core skills above.` };
  const f = fetchSet(cfg, p); if (!f.ok) return f;
  const scan = scanSkill(f.dir);
  if (scan.verdict === "hold" && !override) return { ok: false, needsOverride: true, scan, error: scan.summary };
  return install(st, "on", name, f.dir, scan, { library: true });
}
function install(st, where, name, dir, scan, extra) {
  const sks = skillsIn(dir); if (!sks.length) return { ok: false, error: "No skills found in it (Pyrex looks for SKILL.md files)." };
  const mine = new Set(Object.values(st.on || {}).concat(Object.values(st.added || {})).flatMap(r => r.skills || []));
  const put = [], skipped = [];
  for (const s of sks) { const d = path.join(SKILLS, s.name); if (fs.existsSync(d) && !mine.has(s.name)) { skipped.push(s.name); continue; } fs.rmSync(d, { recursive: true, force: true }); copyDir(s.dir, d); put.push(s.name); }
  const ags = []; for (const a of agentsIn(dir)) { const b = path.join(AGENTS, path.basename(a)); if (fs.existsSync(b)) continue; fs.mkdirSync(AGENTS, { recursive: true }); fs.copyFileSync(a, b); ags.push(path.basename(a)); }
  if (!put.length && !ags.length) return { ok: false, error: `Its skills are already here (${skipped.join(", ")}), as core skills or your own.` };
  st[where] = st[where] || {}; st[where][name] = { skills: put, agents: ags, at: new Date().toISOString(), scan: { verdict: scan.verdict, summary: scan.summary, high: scan.high.length, medium: scan.medium.length }, ...extra };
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
export function confirmAdd(token, override) {
  const p = pendingAdds.get(String(token || "")); if (!p || Date.now() - p.at > 30 * 60e3) return { ok: false, error: "Check the link again first." };
  const scan = scanSkill(p.base); if (scan.verdict === "hold" && !override) return { ok: false, needsOverride: true, scan, error: scan.summary };
  pendingAdds.delete(token);
  const dir = fs.existsSync(path.join(p.base, "SKILL.md")) || fs.existsSync(path.join(p.base, "skills")) ? p.base : p.base;
  // a repo of several skill folders: install each
  const st = state(); const subs = skillsIn(dir).length ? [dir] : fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && fs.existsSync(path.join(dir, e.name, "SKILL.md"))).map(e => path.join(dir, e.name));
  let last = null; const all = [];
  for (const d of subs) { last = install(st, "added", subs.length > 1 ? path.basename(d).toLowerCase() : p.id, d, scan, { source: p.source }); if (last.ok) all.push(...last.skills); }
  return last && last.ok ? { ok: true, skills: all, note: `Added ${all.join(", ")}. Find ${all.length > 1 ? "them" : "it"} under Browse all skills.` } : last || { ok: false, error: "Nothing was added." };
}
export function removeAdded(name) { const st = state(); const rec = (st.added || {})[name]; if (!rec) return { ok: false, error: "Not found." }; for (const s of rec.skills || []) fs.rmSync(path.join(SKILLS, s), { recursive: true, force: true }); for (const a of rec.agents || []) fs.rmSync(path.join(AGENTS, a), { force: true }); delete st.added[name]; save(st); return { ok: true }; }
