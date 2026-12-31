// Terminals inside the Pyrex window: each tab is Claude Code (or Codex) running in a real terminal
// on this PC, through os/term/pty_host.py, shown in the HUD with xterm.js (os/hud/vendor/xterm/).
// It's the same program "+ New terminal" opens in Windows Terminal, with the same permissions; only
// the window it shows in is different. Off until both parts are installed (Install Pyrex, the
// "terminals" step): pywinpty in Pyrex's Python, and the xterm.js files.
// Keystrokes go in through the token-checked API; output goes out on the token-checked event stream.
// Nothing typed is written to receipts; only that a tab opened or closed.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { OS_DIR, codexModelArgs } from "./config.mjs";
import { which } from "./engine.mjs";
import { forgeLaunch } from "./keys.mjs";

const WIN = process.platform === "win32";
const HOST = path.join(OS_DIR, "term", "pty_host.py");
const XTERM = path.join(OS_DIR, "hud", "vendor", "xterm");
const MAX_TABS = 6, KEEP = 200 * 1024;          // up to six tabs; the last 200 KB of each is kept for reloads
const tabs = new Map();
let checked = null;

function python(cfg) {
  for (const p of [cfg.termPython, cfg.voice && cfg.voice.python]) if (p && fs.existsSync(p)) return p;
  return which(WIN ? "python" : "python3");
}

// Can terminals run here? Asked once per bridge start (and again after the installer, via /api/refresh).
export function available(cfg, fresh = false) {
  if (checked && !fresh) return checked;
  const files = ["xterm.mjs", "xterm.css", "addon-fit.mjs"].every(f => fs.existsSync(path.join(XTERM, f)));
  const py = python(cfg);
  let pty = false, why = "";
  if (py) {
    const r = spawnSync(py, [HOST, "--check"], { encoding: "utf8", timeout: 15000, windowsHide: true });
    pty = r.status === 0 && /^ok/.test((r.stdout || "").trim());
    if (!pty) why = WIN ? "pywinpty isn't installed in Pyrex's Python" : "Python's pty module isn't available";
  } else why = "no Python found";
  if (!files) why = (why ? why + "; " : "") + "the xterm.js files aren't in os/hud/vendor/xterm";
  checked = { ok: files && pty, why: files && pty ? "" : why + ". Run Install Pyrex and say yes to the terminals step." };
  return checked;
}

export function list() { return [...tabs.values()].map(pub); }
const pub = (t) => ({ id: t.id, repo: t.repo, engine: t.engine, title: t.title, started: t.started, ended: t.ended, code: t.code });
export function buffer(id) { const t = tabs.get(id); return t ? t.buf : null; }

const id0 = () => crypto.randomBytes(6).toString("hex");
export function open(cfg, { repo, dir, cols = 120, rows = 30 }, onEvent) {
  const a = available(cfg);
  if (!a.ok) return { ok: false, error: a.why };
  if ([...tabs.values()].filter(t => !t.ended).length >= MAX_TABS) return { ok: false, error: `Six terminals are open already. Close one first.` };
  if (!fs.existsSync(dir)) return { ok: false, error: "That folder isn't on this PC yet. Run the installer to clone the repos." };
  const engine = cfg.engine === "codex" ? "codex" : "claude";
  const exe = which(engine);
  if (!exe) return { ok: false, error: `${engine === "codex" ? "Codex" : "Claude Code"} isn't installed on this PC.` };
  // the same command the external terminal runs: the engine, interactive, in the repo, nothing added
  const cmd = WIN && /\.(cmd|bat)$/i.test(exe) ? ["cmd.exe", "/d", "/c", exe] : [exe];
  const backup = forgeLaunch(cfg, engine, dir);   // only when the owner switched it on in Settings -> API keys
  if (backup && backup.error) return { ok: false, error: backup.error };
  if (engine === "codex" && !backup?.ownModel) cmd.push(...codexModelArgs(cfg));   // the Codex model is a setting like the Claude ones; empty = Codex's own default
  if (engine === "codex" && !fs.existsSync(path.join(dir, "AGENTS.md")) && fs.existsSync(path.join(dir, "CLAUDE.md"))) cmd.push("-c", "project_doc_fallback_filenames=['CLAUDE.md']");
  if (backup) cmd.push(...backup.args);
  const env = { ...(engine === "codex" ? { PYREX_TERMINAL: id0(), PYREX_BUSINESS: repo, PYREX_ENGINE: engine } : {}), ...(backup ? backup.env : {}) };
  const id = env.PYREX_TERMINAL || id0();
  const base = { ...process.env };
  if (backup?.drop) for (const k of Object.keys(base)) if (backup.drop.test(k)) delete base[k];
  const child = spawn(python(cfg), [HOST, "--cols", String(clamp(cols, 20, 400)), "--rows", String(clamp(rows, 5, 200)), "--cwd", dir, "--", ...cmd],
    { cwd: dir, ...(Object.keys(env).length ? { env: { ...base, ...env } } : {}), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  const t = { id, repo, engine, title: `${repo} · ${engine === "codex" ? "Codex" : "Claude Code"}${backup ? " · " + backup.bill : ""}`, started: new Date().toISOString(), ended: null, code: null, buf: "", child, rest: "" };
  tabs.set(id, t);
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    t.rest += chunk; let i;
    while ((i = t.rest.indexOf("\n")) >= 0) {
      const line = t.rest.slice(0, i); t.rest = t.rest.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.t === "out") { t.buf = (t.buf + m.d).slice(-KEEP); onEvent({ id, d: m.d }); }
      else if (m.t === "exit") finish(t, m.code, onEvent);
    }
  });
  child.stderr.on("data", (d) => { const s = String(d); t.buf = (t.buf + s).slice(-KEEP); onEvent({ id, d: s.replace(/\n/g, "\r\n") }); });
  child.on("exit", (code) => finish(t, code, onEvent));
  child.on("error", (e) => { onEvent({ id, d: `\r\nCouldn't start the terminal: ${e.message}\r\n` }); finish(t, -1, onEvent); });
  return { ok: true, tab: pub(t) };
}

const endHooks = [];
export const onEnd = (fn) => { endHooks.push(fn); };   // handoff.mjs keeps the last screen of a session that ends
function finish(t, code, onEvent) {
  if (t.ended) return;
  t.ended = new Date().toISOString(); t.code = code;
  for (const fn of endHooks) { try { fn({ repo: t.repo, engine: t.engine, buf: t.buf }); } catch {} }
  onEvent({ id: t.id, exit: code ?? 0 });
}
const clamp = (n, a, b) => Math.max(a, Math.min(b, Math.round(Number(n) || a)));
const send = (t, m) => { if (t && !t.ended && t.child.stdin.writable) t.child.stdin.write(JSON.stringify(m) + "\n"); };

export function input(id, d) { const t = tabs.get(id); if (!t || t.ended) return false; send(t, { t: "in", d: String(d).slice(0, 65536) }); return true; }
export function resize(id, cols, rows) { const t = tabs.get(id); if (!t || t.ended) return false; send(t, { t: "resize", cols: clamp(cols, 20, 400), rows: clamp(rows, 5, 200) }); return true; }
export function close(id) {
  const t = tabs.get(id); if (!t) return false;
  if (!t.ended) { send(t, { t: "close" }); setTimeout(() => { try { t.child.kill(); } catch {} }, 1500); }
  tabs.delete(id); return true;
}
export function closeAll() { for (const id of [...tabs.keys()]) close(id); }
