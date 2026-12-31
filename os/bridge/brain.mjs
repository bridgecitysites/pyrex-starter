// Amaterasu (owner, Dec 4): the map of everything Pyrex knows, like a memory graph. One node per business, folder,
// note, skill, agent and memory page across the repos, joined by what contains what, what links to what, and
// which business uses which skill. It shows the links only: no file is opened from here, and no file's text is sent,
// just its name. Job-finder is personal and left out. Names that could identify a person or a client are replaced
// with a plain label (a client folder becomes "client 1"), and secrets files are never listed.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { REPOS, repoDir, isStarter } from "./config.mjs";
import { profile, mdFiles } from "./profile.mjs";

const keys = () => [...REPOS.filter(r => r !== "job-finder"), "pyrex"];
const NAMES = { hq: "HQ", "skills-library": "Skills library", websites: "Web Forge", marketing: "Marketing agency", "e-commerce": "E-commerce", clipping: "Clipping", "r-d": "R&D", "3d-model-house-tour": "3D House Tours", pyrex: "Pyrex OS" };
const SKIP = /(^|\/)(\.git|node_modules|\.venv|__pycache__|dist|build|\.cache)(\/|$)|(^|\/)\.env|keys?\.json$|secret|credential|password|token|\.pem$|\.key$|(^|\/)vault\/(books|receipts)(\/|$)/i;
// folders whose children are named after real people or businesses: keep the shape, hide the names
const PRIVATE = /(^|\/)(sites|leads?|clients?|customers?|contacts?|prospects?|outreach|crm|calls?|inbox|applications?|people|creators)(\/|$)/i;
const MAX_NODES = 2600, MAX_PER_DIR = 60;
const git = (dir, args) => { const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", windowsHide: true, maxBuffer: 32 * 1024 * 1024 }); return r.status === 0 ? r.stdout : ""; };

let cache = null, cacheAt = 0;
export function brain(cfg, fresh = false) {
  if (!fresh && cache && Date.now() - cacheAt < 5 * 60000) return cache;
  const nodes = [], edges = [], byId = new Map(), alias = new Map();
  const add = (id, label, kind, group, extra = {}) => {
    if (byId.has(id)) return byId.get(id);
    if (nodes.length >= MAX_NODES) return null;
    const n = { id, label, kind, group, ...extra }; byId.set(id, n); nodes.push(n); return n;
  };
  const held = new Set();
  const link = (a, b, kind) => { if (a && b && a !== b && byId.has(a) && byId.has(b)) edges.push([a, b, kind]); };
  const clean = (s) => String(s).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "(email)").replace(/\+?\d[\d ().-]{7,}\d/g, "(number)");
  // a stable stand-in for a private name: "client 3", numbered in the order met
  const hidden = (repo, parentRel, name) => { const k = repo + "/" + parentRel; const m = alias.get(k) || new Map(); alias.set(k, m);
    if (!m.has(name)) m.set(name, m.size + 1); const base = /sites/i.test(parentRel) ? "site" : /leads?|prospects?|calls?/i.test(parentRel) ? "lead" : /creators?/i.test(parentRel) ? "creator" : "client"; return `${base} ${m.get(name)}`; };

  const core = add("core:", "PYREX", "core", "pyrex", { size: 10 });   // the centre (Pyrex's own repo is a business node, "pyrex:")
  const KEYS = keys(), names = { ...(isStarter() ? {} : NAMES), ...Object.fromEntries(profile().projects.map(x => [x.key, x.name])) };
  if (isStarter()) names.pyrex = "Pyrex";
  for (const key of KEYS) {
    const dir = repoDir(cfg, key); if (!dir || !fs.existsSync(dir)) continue;
    const root = add(key + ":", names[key] || key, "biz", key, { size: 8 }); if (!root) break;
    link(core.id, root.id, "runs");
    let files = git(dir, ["ls-files", "--cached", "--others", "--exclude-standard"]).split(/\r?\n/).filter(Boolean);
    if (!files.length && !fs.existsSync(path.join(dir, ".git"))) files = mdFiles(dir, 2500);   // a plain folder or an Obsidian vault
    if (!files.length) continue;
    files = files.filter(f => !SKIP.test(f) && (/\.md$/i.test(f) || /(^|\/)SKILL\.md$/.test(f)));
    if (key !== "pyrex") files = files.filter(f => !/^vault\//.test(f));
    const perDir = new Map();
    const mdIds = new Map();   // repo-relative path → node id, for links
    for (const f of files) {
      const parts = f.split("/"); const name = parts.pop(); const rel = parts.join("/");
      const isPriv = PRIVATE.test(rel + "/");
      // folders along the way
      let parent = root.id, acc = "";
      for (let i = 0; i < parts.length; i++) {
        const seg = parts[i], prev = acc; acc = acc ? acc + "/" + seg : seg;
        const privHere = PRIVATE.test(prev + "/") && i > 0;
        const label = privHere ? hidden(key, prev, seg) : clean(seg);
        const fid = key + ":" + acc + "/";
        const kind = /^\.claude\/skills\/[^/]+$/.test(acc) || /(^|\/)skills\/[^/]+$/.test(acc) ? "skill" : /(^|\/)agents$/.test(acc) ? "folder" : /^vault\//.test(acc) || acc === "vault" ? "memory" : "folder";
        if (!byId.has(fid) && !add(fid, label, kind, key)) break;
        if (!held.has(parent + ">" + fid)) { held.add(parent + ">" + fid); link(parent, fid, "holds"); }
        parent = fid;
      }
      if (!byId.has(parent)) continue;
      const n = (perDir.get(parent) || 0) + 1; perDir.set(parent, n);
      if (/^SKILL\.md$/.test(name)) { mdIds.set(f, parent); continue; }   // a skill is its folder
      if (n > MAX_PER_DIR) continue;
      const kind = /(^|\/)agents\//.test(f) ? "agent" : /^vault\//.test(f) ? "memory" : /^(README|CLAUDE|STATUS|MEMORY|SESSION_LOG|WATCHFIRE|CATALOG)\.md$/i.test(name) ? "key" : "note";
      const label = isPriv && !/^(README|index)\.md$/i.test(name) ? hidden(key, rel, name) : clean(name.replace(/\.md$/i, ""));
      const id = key + ":" + f;
      if (add(id, label, kind, key)) { link(parent, id, "holds"); mdIds.set(f, id); }
    }
    // links between notes: [text](relative.md) and [[wiki page]]
    const byBase = new Map(); for (const [f, id] of mdIds) byBase.set(path.posix.basename(f, ".md").toLowerCase(), id);
    let read = 0;
    for (const [f, id] of mdIds) {
      if (read++ > 900) break;
      let text = ""; try { const p = path.join(dir, f); if (fs.statSync(p).size > 400000) continue; text = fs.readFileSync(p, "utf8"); } catch { continue; }
      for (const m of text.matchAll(/\]\(([^)#\s]+\.md)(?:#[^)]*)?\)/gi)) {
        if (/^[a-z]+:/i.test(m[1])) continue;
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), decodeURIComponent(m[1])));
        const tid = mdIds.get(target); if (tid) link(id, tid, "links");
      }
      for (const m of text.matchAll(/\[\[([^\]|#]+)/g)) { const tid = byBase.get(m[1].trim().toLowerCase()); if (tid) link(id, tid, "links"); }
      // cross-repo links by GitHub URL: bridgecitysites/<repo>
      for (const m of text.matchAll(/github\.com\/bridgecitysites\/([\w.-]+)/gi)) {
        const k = m[1].toLowerCase().replace(/^jarvis$/, "pyrex"); if (KEYS.includes(k) && k !== key) link(id, k + ":", "points");
      }
    }
  }
  // de-duplicate edges
  const seen = new Set(), E = [];
  for (const e of edges) { const k = e[0] < e[1] ? e[0] + "|" + e[1] : e[1] + "|" + e[0]; if (seen.has(k)) continue; seen.add(k); E.push(e); }
  // degree, for size
  const deg = new Map(); for (const [a, b] of E) { deg.set(a, (deg.get(a) || 0) + 1); deg.set(b, (deg.get(b) || 0) + 1); }
  for (const n of nodes) n.deg = deg.get(n.id) || 0;
  const count = (k) => nodes.filter(n => n.kind === k).length;
  cache = { at: new Date().toISOString(), nodes, edges: E,
    counts: { businesses: count("biz"), folders: count("folder"), notes: count("note") + count("key"), skills: count("skill"), agents: count("agent"), memory: count("memory"), links: E.filter(e => e[2] === "links" || e[2] === "points").length },
    capped: nodes.length >= MAX_NODES };
  cacheAt = Date.now();
  return cache;
}
