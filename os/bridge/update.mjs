// Updates for a shared Pyrex (owner, Dec 7): the owner publishes a new version of the starter edition to a GitHub
// repo (tools/make_starter.py --publish, or Settings → Starter edition on his Pyrex). A starter whose
// os/edition.json names that repo checks it once a day and on request, shows what's new, and updates when its
// person presses Update. Only Pyrex's own code and settings change: the vault (profile, boards, money, notes),
// os/config.json, the keys in AppData, logs and anything the person or Pyrex added are never touched. A file the
// person changed by hand is copied to os/backups/<time>/ before it's replaced. Nothing from the update is run.
// Security (Dec 7): a release must be signed (os/manifest.sig, Ed25519) by the key this copy was built with
// (os/edition.json → updateKey), must be newer than what's installed (no downgrades), and may only hold plain files.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { ROOT, OS_DIR } from "./config.mjs";
import { keysFile } from "./keys.mjs";
import { verify } from "./sign.mjs";

const readJSON = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const edition = () => readJSON(path.join(OS_DIR, "edition.json"), {});
const cacheDir = () => path.join(path.dirname(keysFile()), "update");
const hash = (f) => { try { return crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"); } catch { return null; } };
const git = (args, cwd) => spawnSync("git", ["-c", "core.autocrlf=false", "-c", "core.safecrlf=false", "-c", "core.symlinks=false", "-c", "submodule.recurse=false", "-c", "protocol.ext.allow=never", ...args], { cwd, encoding: "utf8", timeout: 120000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
// the only places an update may write: Pyrex's own code, its skills, its docs; never the vault, config, logs or backups
const NEVER = /^(vault\/|workspace\/|os\/config\.json$|os\/logs\/|os\/backups\/|os\/voice\/\.venv\/|os\/term\/\.venv\/|os\/hud\/vendor\/|\.git\/|\.claude\/settings\.local\.json$)/;
const SAFE = (p) => typeof p === "string" && /^[A-Za-z0-9 ._()\/-]{1,200}$/.test(p) && !p.split("/").some(s => s === ".." || s === "") && !NEVER.test(p);
const OK_HOST = /^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?(\.git)?\/?$/;

let last = null;   // the last check, kept for the HUD
export function updateStatus() {
  const url = edition().updates || "", mine = readJSON(path.join(OS_DIR, "version.json"), {});
  return { source: url, current: mine, available: last && last.newer ? last.remote : null, checkedAt: last ? last.at : null, error: last ? last.error : null };
}

export function checkUpdate() {
  const url = String(edition().updates || "");
  if (!url) return (last = { at: new Date().toISOString(), error: "This Pyrex wasn't set up to get updates." }), updateStatus();
  if (!OK_HOST.test(url) && !(process.env.PYREX_UPDATE_ALLOW_LOCAL === "1" && url.startsWith("/"))) return (last = { at: new Date().toISOString(), error: "The update address isn't a GitHub, GitLab or Codeberg repo." }), updateStatus();
  const dir = cacheDir();
  let r;
  if (!fs.existsSync(path.join(dir, ".git"))) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.dirname(dir), { recursive: true }); r = git(["clone", "--depth", "1", "--branch", "main", url, dir]); }   // releases go to main (make_starter.py --publish)
  else { r = git(["fetch", "--depth", "1", "origin", "main"], dir); if (r.status === 0) r = git(["reset", "--hard", "FETCH_HEAD"], dir); }
  if (r.status !== 0) return (last = { at: new Date().toISOString(), error: "Couldn't reach the update repo: " + String(r.stderr || r.error || "").trim().split("\n").pop().slice(0, 200) }), updateStatus();
  const remote = readJSON(path.join(dir, "os", "version.json"), null), mine = readJSON(path.join(OS_DIR, "version.json"), {});
  const sig = signed(dir); if (!sig.ok) return (last = { at: new Date().toISOString(), error: sig.error }), updateStatus();
  if (!remote || !remote.published) return (last = { at: new Date().toISOString(), error: "The update repo has no published version yet." }), updateStatus();
  last = { at: new Date().toISOString(), remote: { version: remote.version, published: remote.published, notes: (remote.notes || []).slice(0, 30).map(n => String(n).slice(0, 300)) },
    newer: !mine.published || remote.published > mine.published };
  return updateStatus();
}

// put the new version in place; returns what changed so the HUD can say so, then the HUD restarts Pyrex
export function applyUpdate() {
  const st = last && last.newer ? last : null; if (!st) return { ok: false, error: "Check for updates first." };
  const sig = signed(cacheDir()); if (!sig.ok) return { ok: false, error: sig.error };
  const dir = cacheDir(), next = readJSON(path.join(dir, "os", "manifest.json"), null), prev = readJSON(path.join(OS_DIR, "manifest.json"), {}) || {};
  if (!next || !next.files) return { ok: false, error: "The update has no file list, so it wasn't installed." };
  const paths = Object.keys(next.files);
  const bad = paths.filter(p => !SAFE(p)); if (bad.length) return { ok: false, error: "The update tried to change files it mustn't (" + bad.slice(0, 3).join(", ") + "), so nothing was installed." };
  for (const p of paths) { let l; try { l = fs.lstatSync(path.join(dir, p)); } catch { l = null; } if (!l || !l.isFile()) return { ok: false, error: `The update holds something that isn't a plain file (${p}), so nothing was installed.` }; }
  const vNew = readJSON(path.join(dir, "os", "version.json"), {}), vMine = readJSON(path.join(OS_DIR, "version.json"), {});
  if (vMine.published && !(String(vNew.published || "") > vMine.published)) return { ok: false, error: "That isn't newer than what's installed, so it wasn't installed." };
  for (const p of paths) if (hash(path.join(dir, p)) !== next.files[p]) return { ok: false, error: `The download looks incomplete (${p}). Check again.` };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19), backups = [], changed = [], removed = [];
  for (const p of paths) {
    const dst = path.join(ROOT, p), now = hash(dst);
    if (now === next.files[p]) continue;
    if (p === ".claude/settings.json" && now) {   // merge: keep the person's plugins and permissions, add ours
      const a = readJSON(dst, {}), b = readJSON(path.join(dir, p), {});
      const m = { ...b, ...a, enabledPlugins: { ...(b.enabledPlugins || {}), ...(a.enabledPlugins || {}) },
        permissions: { ...(b.permissions || {}), ...(a.permissions || {}), deny: [...new Set([...((b.permissions || {}).deny || []), ...((a.permissions || {}).deny || [])])] } };
      fs.writeFileSync(dst, JSON.stringify(m, null, 2) + "\n"); changed.push(p); continue;
    }
    if (now && prev.files && prev.files[p] && now !== prev.files[p]) {   // changed by hand since the last version: keep a copy
      const bk = path.join(OS_DIR, "backups", stamp, p); fs.mkdirSync(path.dirname(bk), { recursive: true }); fs.copyFileSync(dst, bk); backups.push(p);
    }
    fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(path.join(dir, p), dst); changed.push(p);
  }
  fixModes(paths);
  // files the last version had and this one doesn't: removed only if nobody changed them
  for (const p of Object.keys(prev.files || {})) {
    if (next.files[p] || !SAFE(p)) continue; const dst = path.join(ROOT, p);
    if (hash(dst) === prev.files[p]) { try { fs.unlinkSync(dst); removed.push(p); } catch {} }
  }
  fs.copyFileSync(path.join(dir, "os", "manifest.json"), path.join(OS_DIR, "manifest.json"));   // so the next update knows what this one put in place
  last = { ...last, newer: false };
  return { ok: true, version: st.remote.version, changed: changed.length, removed: removed.length, backups, backupDir: backups.length ? path.join("os", "backups", stamp) : null };
}

// The Mac launchers must stay runnable. A copy made by node (or by git on a drive that doesn't keep modes) drops the executable
// bit, so put it back on exactly these files, from the signed list. Windows has no such bit, so there it does nothing.
const LAUNCHER = /^(Install Pyrex\.command|os\/setup\/mac\/[A-Za-z0-9._-]+\.(sh|command)|[A-Za-z0-9 ._-]+\.app\/Contents\/MacOS\/[A-Za-z0-9._-]+)$/;
export function fixModes(paths) { if (process.platform === "win32") return; for (const p of paths) if (LAUNCHER.test(p)) { try { fs.chmodSync(path.join(ROOT, p), 0o755); } catch {} } }

// the release's file list must carry a valid signature from the key this copy was built with
function signed(dir) {
  const key = edition().updateKey;
  if (!key) return { ok: true, legacy: true };   // copies from before signing (Dec 7) trust the first signed update, which brings the key
  let man, sig; try { man = fs.readFileSync(path.join(dir, "os", "manifest.json")); sig = fs.readFileSync(path.join(dir, "os", "manifest.sig"), "utf8"); } catch { return { ok: false, error: "That update isn't signed, so it wasn't installed. Ask whoever shared Pyrex to publish it again." }; }
  return verify(key, man, sig) ? { ok: true } : { ok: false, error: "That update's signature doesn't match, so it wasn't installed. It may not be from whoever shared Pyrex." };
}
