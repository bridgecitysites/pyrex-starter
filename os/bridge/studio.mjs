// The Studio (owner, Dec 7): watch the work on a business happen. Each business in the Watchfire gets a Studio tab:
// a live square showing what's being built (a website draft rendered as a page, or the file being written), refreshed
// as files change, beside a real Claude Code session in that business's folder that the owner talks to.
//
// This module only reads. It lists what can be previewed, says which files changed since a moment, reads a text file
// to show, and resolves a preview path. It never writes, and never reads outside the business's own folder,
// inside .git or other dot-folders, or anything that looks like a secret.
//
// Previews are served at /preview/<pk>/<key>/<path> (server.mjs). <pk> is derived from the bridge's token, so only
// Pyrex's own page knows the address; the response is sandboxed by its own CSP (a unique origin, so a draft page's
// scripts can't reach Pyrex, its token or its API), and only Pyrex's own page may frame it.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { repoDir, REPOS, isStarter } from "./config.mjs";

const SKIP = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", ".next", ".cache", ".obsidian", ".claude", ".github"]);
const SECRET = /(^|[\\/])(\.env[^\\/]*|.*secret.*|.*credential.*|.*token.*\.json|keys?\.json|.*\.pem|.*\.key|id_rsa.*|config\.json)$/i;
const TEXT = /\.(md|markdown|txt|html?|css|js|mjs|json|csv|ya?ml|xml|svg)$/i;
const MEDIA = /\.(png|jpe?g|gif|webp|svg|ico|mp4|webm|mp3|wav|woff2?|ttf|otf)$/i;
const MAX_FILES = 5000;

export const previewKey = (cfg) => crypto.createHmac("sha256", String(cfg.token)).update("pyrex-preview").digest("hex").slice(0, 24);

function walk(root) {
  const out = []; const stack = [""];
  while (stack.length && out.length < MAX_FILES) {
    const rel = stack.pop(); let list = [];
    try { list = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of list) {
      if (e.name.startsWith(".") && e.name !== ".well-known") { if (e.isDirectory() || SKIP.has(e.name)) continue; }
      if (SKIP.has(e.name) || e.isSymbolicLink()) continue;
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) stack.push(r);
      else if (e.isFile() && !SECRET.test(r)) { let m = 0, z = 0; try { const st = fs.statSync(path.join(root, r)); m = st.mtimeMs; z = st.size; } catch {} out.push({ path: r, mtime: m, size: z }); }
    }
  }
  return out;
}

// a path inside the business's folder, or null
export function inside(cfg, key, rel) {
  const root = path.resolve(repoDir(cfg, key)); const clean = String(rel || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.split("/").some(s => s === ".." || (s.startsWith(".") && s !== ".well-known") || SKIP.has(s)) || SECRET.test(clean)) return null;
  const p = path.resolve(root, clean);
  if (!p.startsWith(root + path.sep)) return null;
  // a symlink inside a repo must not lead out of it (a committed link to a key or system file would otherwise be served)
  try { if (fs.existsSync(p)) { const real = fs.realpathSync(p), rroot = fs.realpathSync(root); if (!(real === rroot || real.startsWith(rroot + path.sep))) return null; } } catch { return null; }
  return p;
}

// Website drafts in a list of files: folders with an index.html under sites/ or drafts/ (or the like). `strict` keeps only the
// obvious site folders, for the lists of other businesses' sites.
const SITE_DIR = /^(sites|drafts|site|public|web|www|store|pages)[-_.a-z0-9]*(\/|$)/i;   // also site-v2, site-v3 (a new version saved as a sibling folder)
function findSites(files, strict) {
  const sites = new Map();
  for (const f of files) {
    if (!/(^|\/)index\.html?$/i.test(f.path)) continue;
    const dir = f.path.replace(/\/?index\.html?$/i, "");
    if (/(^|\/)_versions(\/|$)/.test(dir)) continue;   // kept earlier versions belong to their draft, they are not drafts of their own
    if (!SITE_DIR.test(dir) && (strict || dir.split("/").length > 3)) continue;
    sites.set(dir, { dir, index: f.path, mtime: 0, title: dir.split("/").filter(Boolean).slice(-1)[0] || "site" });
  }
  for (const f of files) for (const s of sites.values()) if (!s.dir || f.path.startsWith(s.dir + "/")) s.mtime = Math.max(s.mtime, f.mtime);
  // every page of each draft (index first): the canvas shows them side by side, like a whole store on one board
  for (const st of sites.values()) st.pages = files.filter(f => /\.html?$/i.test(f.path) && (st.dir ? f.path.startsWith(st.dir + "/") && !f.path.slice(st.dir.length + 1).includes("/") : !f.path.includes("/")))
    .sort((a, b) => (a.path === st.index ? -1 : b.path === st.index ? 1 : a.path.localeCompare(b.path))).slice(0, 8).map(f => f.path);
  return [...sites.values()];
}

// Folders in the workspace that Pyrex doesn't list as a business but that are git repos (a new venture the owner started from the Forge,
// outside the registered repos). The Studio can show their sites, read-only, next to the business's own. Nothing else treats them as businesses.
let XC = { at: 0, ws: "", keys: [] };
export function extraKeys(cfg) {
  if (isStarter()) return [];
  const ws = cfg.workspace; if (XC.ws === ws && Date.now() - XC.at < 15000) return XC.keys;
  const keys = [];
  try { for (const e of fs.readdirSync(ws, { withFileTypes: true })) { const k = e.name;
    if (!e.isDirectory() || e.isSymbolicLink() || !/^[a-z0-9-]{1,40}$/.test(k) || k === "job-finder" || k === "pyrex" || REPOS.includes(k)) continue;
    if (fs.existsSync(path.join(ws, k, ".git"))) keys.push(k); } } catch { /* no workspace yet */ }
  XC = { at: Date.now(), ws, keys }; return keys;
}
// the ↻ button: look again right now instead of waiting for the 20 s caches
export function bust() { XC.at = 0; OC.at = 0; }
const NAMES = { hq: "HQ", websites: "Web Forge", marketing: "Marketing agency", "e-commerce": "E-commerce", clipping: "Clipping", "r-d": "R&D", "3d-model-house-tour": "3D House Tours" };
function niceName(cfg, k) {
  if (NAMES[k]) return NAMES[k];
  for (const f of ["CLAUDE.md", "README.md"]) { try { const m = /^#\s+(.+)$/m.exec(fs.readFileSync(path.join(repoDir(cfg, k), f), "utf8")); if (m) { const n = m[1].split(/[:\u2014\u2013(]/)[0].trim(); if (n && n.length <= 40) return n; } } catch {} }
  return k;
}
// Only this existing client draft can open a working session outside Web Forge.
export function cozyClient(cfg) {
  if (isStarter() || !extraKeys(cfg).includes("cozy")) return false;
  const root = path.join(cfg.workspace, "cozy");
  const file = inside(cfg, "cozy", "site-v4/index.html");
  return path.resolve(repoDir(cfg, "cozy")) === path.resolve(root) && file && fs.existsSync(file)
    && !fs.lstatSync(root).isSymbolicLink() && !fs.lstatSync(path.join(root, "site-v4")).isSymbolicLink();
}
// Sites that live in the other businesses' folders (the Web Forge Studio lists them too, so a site started from the Forge shows up wherever it was saved)
let OC = { at: 0, ws: "", list: [] };
function otherSites(cfg, key) {
  if (key !== "websites") return [];
  if (OC.ws === cfg.workspace && Date.now() - OC.at < 20000) return OC.list;
  const out = [];
  for (const k of [...REPOS, ...extraKeys(cfg)]) {
    if (k === key || k === "job-finder" || k === "skills-library" || k === "pyrex") continue;
    const root = repoDir(cfg, k); if (!fs.existsSync(root)) continue;
    const files = walk(root), bizName = niceName(cfg, k);
    for (const st of findSites(files, true)) { st.biz = k; st.bizName = bizName; st._root = root; st._files = files; out.push(st); }
  }
  out.sort((a, b) => b.mtime - a.mtime);
  // Client sites must remain selectable even when other repos have newer previews.
  const client = cozyClient(cfg) && out.find(st => st.biz === "cozy" && st.dir === "site-v4");
  if (client) { client.client = true; client.bizName = "Cozy Party"; }
  const list = client ? [client, ...out.filter(st => st.biz === "cozy" && /^(site|site-v2|site-v3|site-v3\.5|site-v5)$/.test(st.dir)),
    ...out.filter(st => st.biz !== "cozy").slice(0, 12)] : out.slice(0, 12);
  for (const st of list.slice(0, 3)) st.versions = versionsFor(st._root, st, st._files);
  for (const st of list) { delete st._root; delete st._files; }
  OC = { at: Date.now(), ws: cfg.workspace, list }; return list;
}

// What the Studio can show for a business: website drafts (folders with an index.html under sites/ or drafts/),
// any other HTML pages, and the files changed most recently.
export function studio(cfg, key) {
  const root = repoDir(cfg, key);
  if (!fs.existsSync(root)) return { ok: false, error: "That business's folder isn't on this PC yet." };
  const files = walk(root); track(cfg, key, root, files);
  const all = findSites(files, false);
  const recent = files.filter(f => TEXT.test(f.path) || MEDIA.test(f.path)).sort((a, b) => b.mtime - a.mtime).slice(0, 40);
  const list = all.sort((a, b) => b.mtime - a.mtime).slice(0, 60);
  for (const st of list.slice(0, 8)) st.versions = versionsFor(root, st, files);   // earlier versions of the most recent drafts (kept folders, then git history)
  return { ok: true, key, pk: previewKey(cfg), now: Date.now(), kind: all.length ? "site" : "files",
    sites: list, others: otherSites(cfg, key), recent, board: board(root, files) };
}

// ---------- earlier versions of a draft (owner, Dec 10: "organize the iterations, so I can pick them from the dropdown") ----------
// Two kinds, both read-only here: (1) versions the owner told Claude to keep, as folders <draft>/_versions/<date>-<label>/ holding the page(s); (2) the draft's own git history,
// every commit that changed its pages. History is shown straight from git (git show), so nothing is copied or written.
const SHA = /^[0-9a-f]{7,40}$/;
const gitOut = (root, args) => { try { return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", timeout: 8000, maxBuffer: 4e6, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" }, stdio: ["ignore", "pipe", "ignore"], windowsHide: true }); } catch { return null; } };
const vcache = new Map();
function versionsFor(root, st, files) {
  const out = [], pre = st.dir ? st.dir + "/" : "";
  // (1) kept folders
  const kept = new Map();
  for (const f of files) { const m = new RegExp("^" + pre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "_versions/([^/]+)/([^/]+\\.html?)$", "i").exec(f.path); if (m) { const k = kept.get(m[1]) || { name: m[1], pages: [], mtime: 0 }; k.pages.push(f.path); k.mtime = Math.max(k.mtime, f.mtime); kept.set(m[1], k); } }
  for (const k of [...kept.values()].sort((a, b) => b.name.localeCompare(a.name)).slice(0, 20)) {
    k.pages.sort((a, b) => (/\/index\.html?$/i.test(a) ? -1 : /\/index\.html?$/i.test(b) ? 1 : a.localeCompare(b)));
    out.push({ type: "kept", id: "kept:" + k.name, label: (() => { const m = /^(\d{4}-\d{2}-\d{2})[-_ ]?(.*)$/.exec(k.name); return m ? (m[1] + (m[2] ? " · " + m[2].replace(/[-_]/g, " ") : "")) : k.name.replace(/[-_]/g, " "); })(), index: k.pages[0], pages: k.pages, when: k.mtime });
  }
  // (2) git history of the draft's pages
  const head = gitOut(root, ["rev-parse", "--short", "HEAD"]); if (head == null) return out;
  const dirty = gitOut(root, ["status", "--porcelain", "--untracked-files=no", "--", st.dir || "."]) || "";
  const ck = `${root}|${st.dir}|${head.trim()}|${dirty.trim().length ? 1 : 0}`; let hist = vcache.get(ck);
  if (!hist) {
    hist = [];
    const log = gitOut(root, ["log", "-n", "10", "--format=%h%x09%ct%x09%s", "--", pre + "*.html", pre + "*.htm"]) || "";
    const rows = log.split("\n").filter(Boolean).map(l => l.split("\t"));
    if (rows.length && !dirty.trim()) rows.shift();   // the newest commit is what's on disk now: that is "current", not an earlier version
    for (const [sha, ct, ...sub] of rows.slice(0, 8)) {
      const ls = gitOut(root, ["ls-tree", "--name-only", sha, "--", pre || "."]) || "";
      const pages = ls.split("\n").filter(x => /\.html?$/i.test(x) && (st.dir ? x.startsWith(pre) && !x.slice(pre.length).includes("/") : !x.includes("/")))
        .sort((a, b) => (a === st.index ? -1 : b === st.index ? 1 : a.localeCompare(b)));
      if (!pages.length) continue;
      hist.push({ type: "git", id: "git:" + sha, sha, label: sub.join("\t").replace(/^[a-z-]+: /i, "").slice(0, 70), index: pages.includes(st.index) ? st.index : pages[0], pages, when: Number(ct) * 1000 });
    }
    if (vcache.size > 60) vcache.clear(); vcache.set(ck, hist);
  }
  return out.concat(hist);
}
// the page-name rules of inside() without needing the file to exist (it may only exist in an old commit)
export function cleanRel(rel) {
  const clean = String(rel || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.split("/").some(s => s === ".." || (s.startsWith(".") && s !== ".well-known") || SKIP.has(s)) || SECRET.test(clean)) return null;
  return clean;
}
// a file as it was in an old commit (null if it wasn't there)
export function gitFile(cfg, key, sha, rel) {
  const clean = cleanRel(rel); if (!clean || !SHA.test(String(sha))) return null;
  try { return execFileSync("git", ["-C", repoDir(cfg, key), "show", `${sha}:${clean}`], { maxBuffer: 30e6, timeout: 8000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" } }); } catch { return null; }
}
export const shaOk = (sha) => SHA.test(String(sha));
export function versionPages(cfg, key, sha, rel) {
  if (!SHA.test(String(sha)) || !cleanRel(rel)) return [rel];
  const dir = path.posix.dirname(cleanRel(rel)), pre = dir === "." ? "" : dir + "/";
  const ls = gitOut(repoDir(cfg, key), ["ls-tree", "--name-only", sha, "--", pre || "."]) || "";
  const p = ls.split("\n").filter(x => /\.html?$/i.test(x) && !x.slice(pre.length).includes("/"));
  return p.includes(rel) ? p.sort((a, b) => (a === rel ? -1 : b === rel ? 1 : a.localeCompare(b))) : [rel];
}

// The activity log (owner, Dec 10: "I want to see live progress in the workstation: things being added, things removed"). Each poll is compared with the last
// look at the folder, and every difference becomes an event: added, changed or removed, with a line count for text files. The log lives in memory (it is a live
// view, not a record); the first look only sets the baseline, so nothing old shows up as new.
const LINES_MAX = 200 * 1024, LOG = new Map();   // key -> { snap: Map(path -> {mtime,size,lines}), events: [], seq }
const lineCount = (root, rel, size) => { if (!TEXT.test(rel) || size > LINES_MAX) return null; try { const b = fs.readFileSync(path.join(root, rel)); let n = 0; for (const c of b) if (c === 10) n++; if (b.length && b[b.length - 1] !== 10) n++; return n; } catch { return null; } };
function track(cfg, key, root, files) {
  const id = path.resolve(root); let L = LOG.get(id);
  const now = Date.now(), cur = new Map(files.map(f => [f.path, f]));
  if (!L) {   // baseline: line counts for the text files (a capped number), so the first change can say how much it grew or shrank
    L = { snap: new Map(), events: [], seq: 0 }; LOG.set(id, L); let budget = 1500;
    for (const f of files) { const lines = budget > 0 && TEXT.test(f.path) ? (budget--, lineCount(root, f.path, f.size)) : null; L.snap.set(f.path, { mtime: f.mtime, size: f.size, lines }); }
    return L;
  }
  const ev = (kind, p, o) => L.events.push({ seq: ++L.seq, t: now, kind, path: p, ...o });
  for (const f of files) {
    const old = L.snap.get(f.path);
    if (!old) { const lines = lineCount(root, f.path, f.size); L.snap.set(f.path, { mtime: f.mtime, size: f.size, lines }); ev("added", f.path, { size: f.size, lines }); }
    else if (old.mtime !== f.mtime || old.size !== f.size) { const lines = lineCount(root, f.path, f.size); ev("changed", f.path, { size: f.size, dsize: f.size - old.size, lines, dlines: lines != null && old.lines != null ? lines - old.lines : null }); L.snap.set(f.path, { mtime: f.mtime, size: f.size, lines }); }
  }
  for (const [p, old] of L.snap) if (!cur.has(p)) { L.snap.delete(p); ev("removed", p, { size: old.size, lines: old.lines }); }
  if (L.events.length > 300) L.events.splice(0, L.events.length - 300);
  return L;
}

// files changed after `since` (ms), newest first; `ev` is the last event number the page has seen
export function changes(cfg, key, since, ev) {
  const root = repoDir(cfg, key); if (!fs.existsSync(root)) return { ok: false, error: "Not on this PC." };
  const t = Number(since) || 0, files = walk(root), L = track(cfg, key, root, files), seen = Number(ev);
  const events = Number.isFinite(seen) && seen >= 0 && seen <= L.seq ? L.events.filter(e => e.seq > seen).slice(-80) : L.events.slice(-30);   // a page that is ahead of a restarted bridge starts again
  return { ok: true, now: Date.now(), changes: files.filter(f => f.mtime > t).sort((a, b) => b.mtime - a.mtime).slice(0, 50), events, seq: L.seq };
}

// a text file to show in the live square (up to 400 KB)
export function file(cfg, key, rel) {
  const p = inside(cfg, key, rel); if (!p || !TEXT.test(p)) return { ok: false, error: "Pyrex only shows text files from inside the business's folder." };
  try { const st = fs.statSync(p); if (!st.isFile()) return { ok: false, error: "Not a file." };
    const buf = fs.readFileSync(p); return { ok: true, path: String(rel), mtime: st.mtimeMs, size: st.size, cut: buf.length > 4e5, text: buf.subarray(0, 4e5).toString("utf8") }; }
  catch { return { ok: false, error: "Couldn't read it." }; }
}

// the newest change inside a draft's folder (its index, styles, images): pictures are retaken when this moves
export function stamp(cfg, key, index) {
  const root = repoDir(cfg, key), dir = path.posix.dirname(String(index || "").replace(/\\/g, "/"));
  if (!inside(cfg, key, index)) return null;
  const files = walk(root).filter(f => dir === "." ? !f.path.includes("/") || f.path === index : f.path.startsWith(dir + "/"));
  return files.reduce((m, f) => Math.max(m, f.mtime), 0);
}

// The board (owner, Dec 7: "make the other businesses' workstations work too"): everything a business makes, as cards
// on one canvas, grouped by folder. Notes and plans (markdown, text), pictures (ad creatives, product photos), videos
// (clips) and pages. Each note carries its title, its opening and the notes it links to, so the canvas can draw the
// links (like Obsidian Canvas or Heptabase). A picture or video takes its caption from a note with the same name.
const DOC = /\.(md|markdown|txt)$/i, IMG = /\.(png|jpe?g|gif|webp|svg)$/i, VID = /\.(mp4|webm|mov|m4v)$/i, PAGE = /\.html?$/i;
function board(root, files) {
  const items = [], byBase = new Map();
  const mediaBases = new Set(files.filter(f => IMG.test(f.path) || VID.test(f.path)).map(f => f.path.replace(/\.[^.]+$/, "")));   // a note beside a picture or clip is its caption, not a card
  const docs = files.filter(f => DOC.test(f.path) && !/(^|\/)(CLAUDE|README)\.md$/i.test(f.path) && !mediaBases.has(f.path.replace(/\.[^.]+$/, ""))).sort((a, b) => b.mtime - a.mtime).slice(0, 140);
  for (const f of files) byBase.set(path.posix.basename(f.path).replace(/\.[^.]+$/, "").toLowerCase(), f.path);
  const read = (rel, n) => { try { const fd = fs.openSync(path.join(root, rel), "r"); const b = Buffer.alloc(n); const k = fs.readSync(fd, b, 0, n, 0); fs.closeSync(fd); return b.subarray(0, k).toString("utf8"); } catch { return ""; } };
  for (const f of docs) {
    const text = read(f.path, 2400), title = ((/^#\s+(.+)$/m.exec(text) || [])[1] || path.posix.basename(f.path)).trim().slice(0, 120);
    const links = new Set();
    for (const m of text.matchAll(/\]\(([^)#\s]+\.md)\)/g)) { const t = path.posix.normalize(path.posix.join(path.posix.dirname(f.path), decodeURIComponent(m[1]))); if (!t.startsWith("..")) links.add(t); }
    for (const m of text.matchAll(/\[\[([^\]|#]+)/g)) { const t = byBase.get(m[1].trim().toLowerCase()); if (t) links.add(t); }
    items.push({ kind: "doc", path: f.path, mtime: f.mtime, title, text: text.slice(0, 1800), links: [...links].slice(0, 20) });
  }
  const caption = (rel) => { const base = rel.replace(/\.[^.]+$/, ""); for (const ext of [".md", ".txt"]) if (files.some(f => f.path === base + ext)) return read(base + ext, 1200); return ""; };
  for (const f of files.filter(f => IMG.test(f.path) || VID.test(f.path)).sort((a, b) => b.mtime - a.mtime).slice(0, 80))
    items.push({ kind: VID.test(f.path) ? "video" : "image", path: f.path, mtime: f.mtime, title: path.posix.basename(f.path), caption: caption(f.path) });
  for (const f of files.filter(f => PAGE.test(f.path)).sort((a, b) => b.mtime - a.mtime).slice(0, 12))
    items.push({ kind: "page", path: f.path, mtime: f.mtime, title: path.posix.basename(f.path) });
  return items;
}

