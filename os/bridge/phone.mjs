// Pyrex on your phone (both editions, Dec 7): Settings → Phone walks anyone through it and does the PC side itself.
// It uses Tailscale, so each person's phone reaches only their own PC: the owner's phone his Pyrex, his brother's
// phone his brother's, on separate Tailscale accounts. The bridge keeps listening on 127.0.0.1 only; Tailscale Serve
// forwards HTTPS from that person's own signed-in devices to it.
//   status()  → is Tailscale installed, signed in, serving Pyrex; this PC's tailnet name; the phone address
//   connect() → `tailscale serve --bg <port>`, then saves the name so the bridge accepts it (Settings → Window)
//   stop()    → turns Serve off and forgets the name
import fs from "node:fs";
import { spawn, spawnSync } from "node:child_process";

const CANDIDATES = process.platform === "win32" ? ["C:\\Program Files\\Tailscale\\tailscale.exe", "C:\\Program Files (x86)\\Tailscale\\tailscale.exe", "tailscale"]
  : process.platform === "darwin" ? ["/Applications/Tailscale.app/Contents/MacOS/Tailscale", "/usr/local/bin/tailscale", "/opt/homebrew/bin/tailscale", "tailscale"] : ["tailscale"];
let CLI = null;
function cli() {
  if (CLI && (CLI === "tailscale" || fs.existsSync(CLI))) return CLI;
  for (const c of CANDIDATES) { if (c !== "tailscale" && !fs.existsSync(c)) continue; const r = spawnSync(c, ["version"], { encoding: "utf8", windowsHide: true, timeout: 8000 }); if (r.status === 0) return (CLI = c); }
  return null;
}
const run = (args, timeout = 15000) => { const c = cli(); if (!c) return { status: -1, stdout: "", stderr: "Tailscale isn't installed." }; return spawnSync(c, args, { encoding: "utf8", windowsHide: true, timeout }); };
const NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/;

export function phoneStatus(cfg) {
  const out = { installed: !!cli(), running: false, signedIn: false, name: "", serving: false, accepted: false, url: "", account: "" };
  if (!out.installed) return out;
  const st = run(["status", "--json"]); let j = null; try { j = JSON.parse(st.stdout || "null"); } catch {}
  if (j) {
    out.running = j.BackendState === "Running"; out.signedIn = !!(j.Self && j.BackendState !== "NeedsLogin");
    out.name = String((j.Self && j.Self.DNSName) || "").replace(/\.$/, "").toLowerCase();
    const u = j.User && j.Self && j.User[j.Self.UserID]; out.account = u ? String(u.LoginName || "") : "";
    out.devices = Object.values(j.Peer || {}).map(p => ({ name: String(p.HostName || p.DNSName || "").slice(0, 60), os: String(p.OS || ""), online: !!p.Online })).slice(0, 20);
  }
  const sv = run(["serve", "status", "--json"]); let k = null; try { k = JSON.parse(sv.stdout || "null"); } catch {}
  out.serving = !!(k && JSON.stringify(k).includes(`127.0.0.1:${cfg.port}`));
  out.funnel = !!(k && k.AllowFunnel && Object.values(k.AllowFunnel).some(Boolean));   // public internet: Pyrex refuses it, but say so
  out.logins = cfg.phoneLogins || [];
  out.accepted = !!(out.name && (cfg.remoteHosts || []).includes(out.name));
  if (out.name && NAME.test(out.name)) out.url = `https://${out.name}/m`;
  return out;
}

// Start Serve. The first time on a tailnet, Tailscale asks its owner to switch Serve on in the browser and waits;
// we hand that link to the HUD at once and let the command finish in the background.
let pending = null;
export function phoneConnect(cfg, allowRemote, saveConfig) {
  const c = cli(); if (!c) return Promise.resolve({ ok: false, error: "Install Tailscale on this PC first, then sign in." });
  if (pending) return Promise.resolve({ ok: false, waiting: true, enableUrl: pending.url, error: "Waiting for you to switch on Serve in the Tailscale page." });
  const accept = () => { const s = phoneStatus(cfg); if (s.name && NAME.test(s.name)) { cfg.remoteHosts = [s.name]; cfg.phoneLogins = s.account ? [s.account.toLowerCase()] : []; saveConfig(cfg); allowRemote(s.name); } return s; };
  return new Promise((resolve) => {
    const p = spawn(c, ["serve", "--bg", String(cfg.port)], { windowsHide: true }); let out = "", done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const on = (d) => { out += d; const m = /https:\/\/login\.tailscale\.com\/[^\s]+/.exec(out); if (m && !pending) { pending = { url: m[0], proc: p }; finish({ ok: false, waiting: true, enableUrl: m[0] }); } };
    p.stdout.on("data", on); p.stderr.on("data", on);
    const t = setTimeout(() => { try { p.kill(); } catch {} pending = null; finish({ ok: false, error: "Tailscale didn't answer in time. Is it signed in?" }); }, 300000);
    p.on("close", (code) => { clearTimeout(t); pending = null; if (code === 0) { const s = accept(); finish({ ok: true, ...s }); } else finish({ ok: false, error: (out.trim().split("\n").pop() || "Tailscale Serve didn't start.").slice(0, 300) }); });
    p.on("error", (e) => { clearTimeout(t); pending = null; finish({ ok: false, error: e.message }); });
  });
}
export function phoneStop(cfg, saveConfig) {
  const r = run(["serve", "--https=443", "off"]); cfg.remoteHosts = []; cfg.phoneLogins = []; saveConfig(cfg);
  return { ok: true, note: r.status === 0 ? "Phone access is off." : "Pyrex no longer accepts the phone. Tailscale said: " + String(r.stderr || r.stdout || "").trim().slice(0, 200) };
}
