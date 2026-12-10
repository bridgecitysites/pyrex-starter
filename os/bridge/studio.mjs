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
import { repoDir } from "./config.mjs";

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
      else if (e.isFile() && !SECRET.test(r)) { let m = 0; try { m = fs.statSync(path.join(root, r)).mtimeMs; } catch {} out.push({ path: r, mtime: m }); }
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

// What the Studio can show for a business: website drafts (folders with an index.html under sites/ or drafts/),
// any other HTML pages, and the files changed most recently.
export function studio(cfg, key) {
  const root = repoDir(cfg, key);
  if (!fs.existsSync(root)) return { ok: false, error: "That business's folder isn't on this PC yet." };
  const files = walk(root);
  const sites = new Map();
  for (const f of files) {
    if (!/(^|\/)index\.html?$/i.test(f.path)) continue;
    const dir = f.path.replace(/\/?index\.html?$/i, "");
    if (!/^(sites|drafts|site|public|web|www|store|pages)(\/|$)/i.test(dir) && dir.split("/").length > 3) continue;
    sites.set(dir, { dir, index: f.path, mtime: 0, title: dir.split("/").filter(Boolean).slice(-1)[0] || "site" });
  }
  for (const f of files) for (const s of sites.values()) if (!s.dir || f.path.startsWith(s.dir + "/")) s.mtime = Math.max(s.mtime, f.mtime);
  const recent = files.filter(f => TEXT.test(f.path) || MEDIA.test(f.path)).sort((a, b) => b.mtime - a.mtime).slice(0, 40);
  // every page of each draft (index first): the canvas shows them side by side, like a whole store on one board
  for (const st of sites.values()) st.pages = files.filter(f => /\.html?$/i.test(f.path) && (st.dir ? f.path.startsWith(st.dir + "/") && !f.path.slice(st.dir.length + 1).includes("/") : !f.path.includes("/")))
    .sort((a, b) => (a.path === st.index ? -1 : b.path === st.index ? 1 : a.path.localeCompare(b.path))).slice(0, 8).map(f => f.path);
  return { ok: true, key, pk: previewKey(cfg), now: Date.now(), kind: sites.size ? "site" : "files",
    sites: [...sites.values()].sort((a, b) => b.mtime - a.mtime).slice(0, 60), recent, board: board(root, files) };
}

// files changed after `since` (ms), newest first
export function changes(cfg, key, since) {
  const root = repoDir(cfg, key); if (!fs.existsSync(root)) return { ok: false, error: "Not on this PC." };
  const t = Number(since) || 0;
  return { ok: true, now: Date.now(), changes: walk(root).filter(f => f.mtime > t).sort((a, b) => b.mtime - a.mtime).slice(0, 50) };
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

