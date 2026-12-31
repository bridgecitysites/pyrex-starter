// The doctor: checks every part Pyrex depends on and names the fix for anything that's off.
// Used by the HUD's Doctor button (/api/doctor) and by `pyrex doctor` (which also works when the
// bridge is down). It only reads, apart from writing and removing one empty test file in the vault.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { ROOT, OS_DIR, VAULT, REPOS, repoDir } from "./config.mjs";
import { ensureCore } from "./core.mjs";
import { keysFile } from "./keys.mjs";
import { phoneStatus } from "./phone.mjs";
import { which } from "./engine.mjs";
import { lockFile } from "./selfupdate.mjs";
import { voiceStatus } from "./voice.mjs";
import { claudeLogsDir } from "./usage.mjs";
import { available as termsAvailable } from "./terms.mjs";

const WIN = process.platform === "win32";
function version(exe) {
  if (!exe) return null;
  const r = WIN && /\.(cmd|bat)$/i.test(exe)
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", `""${exe}" --version"`], { encoding: "utf8", timeout: 15000, windowsHide: true, windowsVerbatimArguments: true })
    : spawnSync(exe, ["--version"], { encoding: "utf8", timeout: 15000, windowsHide: true });
  return r.status === 0 ? (r.stdout || "").trim().split(/\r?\n/)[0] : null;
}

export async function doctor(cfg, { bridgeUp = true } = {}) {
  const checks = [];
  const add = (name, level, result, fix = "") => checks.push({ name, level, result, fix });

  const major = Number(process.versions.node.split(".")[0]);
  add("Node.js", major >= 20 ? "ok" : "bad", "version " + process.versions.node, major >= 20 ? "" : "Install Node.js 22 LTS from nodejs.org, then run Install Pyrex again.");

  const claude = which("claude");
  const cv = version(claude);
  add("Claude Code", claude && cv ? "ok" : "bad", claude ? (cv ? cv + " at " + claude : "found at " + claude + " but it didn't answer --version") : "not found on PATH",
    claude && cv ? "" : "Install Claude Code (claude.ai/download or npm), open it once and sign in, then restart Pyrex.");
  const codex = which("codex");
  add("Codex", codex ? "ok" : "warn", codex ? "found" : "not installed (optional)", codex ? "" : "Only needed for the Codex tab.");
  const git = which("git");
  add("Git", git ? "ok" : "bad", git ? (version(git) || "found") : "not found", git ? "" : "Install Git for Windows, then restart Pyrex.");
  // a leftover lock file (Dec 10) stops every update, sync and commit in this folder with only "File exists"
  { const lk = lockFile(ROOT); let age = 0; try { if (lk) age = Math.round((Date.now() - fs.statSync(lk).mtimeMs) / 60000); } catch {}
    add("Git lock file in Pyrex's folder", !lk ? "ok" : age >= 2 ? "bad" : "warn", !lk ? "none" : `${path.basename(lk)} is there (${age} min old)`,
      !lk ? "" : "Updates and syncs are blocked while it exists. If no git window or Claude Code is working in this folder, delete " + lk + " and try again."); }

  add("Bridge", bridgeUp ? "ok" : "bad", bridgeUp ? `answering on 127.0.0.1:${cfg.port}` : `not answering on 127.0.0.1:${cfg.port}`,
    bridgeUp ? "" : "Double-click Start Pyrex. If it still fails, read os\\logs\\bridge.log and os\\logs\\start.log.");
  add("Settings", cfg.token && cfg.token.length >= 32 ? "ok" : "bad", cfg.token ? "os/config.json has its access token" : "os/config.json has no token",
    cfg.token ? "" : "Run Install Pyrex again; it writes a new token.");

  const ws = cfg.workspace;
  const present = REPOS.filter(k => fs.existsSync(path.join(repoDir(cfg, k), ".git")));
  const absent = REPOS.filter(k => !present.includes(k));
  add("Business repos", !fs.existsSync(ws) ? "bad" : absent.length ? "warn" : "ok",
    !fs.existsSync(ws) ? `workspace folder missing (${ws})` : `${present.length} of ${REPOS.length} cloned` + (absent.length ? `; missing: ${absent.join(", ")}` : ""),
    !fs.existsSync(ws) || absent.length ? "Run Install Pyrex and say yes to cloning the repos (or: pyrex config workspace=<folder holding them>)." : "");

  // every business repo checks the shared skills library (owner rule, Nov 16): the session-start hook file and the CLAUDE.md section
  const libFor = present.filter(k => k !== "skills-library");   // the library itself has nothing to check
  const noLib = libFor.filter(k => { const d = repoDir(cfg, k); let md = ""; try { md = fs.readFileSync(path.join(d, "CLAUDE.md"), "utf8"); } catch {}
    return !fs.existsSync(path.join(d, ".claude", "library-check.md")) || !/skills[- ]library/i.test(md); });
  if (libFor.length) add("Skills library in each business", noLib.length ? "warn" : "ok",
    noLib.length ? `not connected to the skills library: ${noLib.join(", ")}` : `all ${libFor.length} cloned repos check it at session start`,
    noLib.length ? "Copy .claude/library-check.md and the Skills library section of CLAUDE.md from the library's templates/new-project/ into that repo (or ask Claude to connect it)." : "");

  // hooks written for a Mac/Linux shell fail on Windows (Dec 10: "cat \"$CLAUDE_PROJECT_DIR/...\"" ran in PowerShell, where $CLAUDE_PROJECT_DIR is empty, so
  // it looked for C:\.claude\library-check.md and no session ever printed the library reminder). A hook with args runs without any shell, so it works everywhere.
  { const bad = [];
    for (const k of present) { let d; try { d = JSON.parse(fs.readFileSync(path.join(repoDir(cfg, k), ".claude", "settings.json"), "utf8")); } catch { continue; }
      for (const groups of Object.values(d.hooks || {})) for (const g of groups || []) for (const h of g.hooks || [])
        if (h.type === "command" && !h.args && /\$CLAUDE_PROJECT_DIR|%CLAUDE_PROJECT_DIR%/.test(String(h.command || "")) && !/^\s*(powershell|pwsh)/i.test(String(h.command))) bad.push(k); }
    const uniq = [...new Set(bad)];
    add("Start-up hooks work on Windows", uniq.length && process.platform === "win32" ? "warn" : "ok",
      uniq.length ? `${uniq.length} repo(s) use a shell-only hook${process.platform === "win32" ? "" : " (fine here, fails on Windows)"}: ${uniq.join(", ")}` : "no shell-only hooks",
      uniq.length ? "Pull repos to get the fix (their .claude/settings.json hook now uses node with args, which needs no shell), or ask Claude to apply the library template's settings.json hook." : ""); }

  let skills = 0; try { skills = fs.readdirSync(path.join(ROOT, ".claude", "skills")).filter(n => fs.existsSync(path.join(ROOT, ".claude", "skills", n, "SKILL.md"))).length; } catch {}
  add("Skills", skills ? "ok" : "bad", `${skills} in .claude/skills`, skills ? "" : "The skills folder didn't arrive. In the Pyrex folder run: git pull (or re-run Install Pyrex and connect the folder to GitHub).");

  { const c = ensureCore(); const missing = c.plugins.filter(p => !p.declared).map(p => p.name);   // the skills every Pyrex must have
    add("Core skills", c.errors.length ? "bad" : missing.length ? "warn" : "ok", `${c.skills.length} always installed (${c.skills.join(", ")})${c.restored.length ? "; put back: " + c.restored.join(", ") : ""}${missing.length ? "; not declared: " + missing.join(", ") : ""}`,
      c.errors.length ? c.errors.join("; ") : missing.length ? "Add claude-security from Anthropic's plugin directory: in a Claude Code terminal, /plugin, then install claude-security." : ""); }
  // security (Dec 7): who can reach Pyrex from a phone, and whether updates are signed
  { const hosts = cfg.remoteHosts || [];
    add("Phone access", hosts.length ? (cfg.phoneFull ? "warn" : "ok") : "ok", hosts.length ? `On through Tailscale (${hosts.join(", ")}); the phone ${cfg.phoneFull ? "may do everything, terminals and settings included" : "may read, talk and confirm cards only"}` : "Off: only this PC reaches Pyrex",
      hosts.length && cfg.phoneFull ? "Settings → Phone: switch off \"What the phone may do\" unless you need terminals from the phone." : "");
    if (hosts.length) { const ps = phoneStatus(cfg), who = cfg.phoneLogins || [];
      add("Phone: who gets in", ps.funnel ? "warn" : who.length ? "ok" : "warn", ps.funnel ? "Tailscale Funnel (the public internet) is on for this PC. Pyrex refuses those requests, but Funnel shouldn't be on" : who.length ? "Only devices signed in to Tailscale as " + who.join(", ") : "Any device on this PC's Tailscale network (its account wasn't read yet)",
        ps.funnel ? "In a terminal on this PC: tailscale funnel reset" : who.length ? "" : "Settings → Phone → Check again, with Tailscale signed in."); } }
  { let ed = {}; try { ed = JSON.parse(fs.readFileSync(path.join(OS_DIR, "edition.json"), "utf8")); } catch {}
    if (ed.edition === "starter") add("Updates", ed.updates ? (ed.updateKey ? "ok" : "warn") : "ok", ed.updates ? (ed.updateKey ? "From " + ed.updates + ", signed releases only" : "From " + ed.updates + ", not yet signed (the next update brings the key)") : "This copy doesn't take updates",
      ed.updates && !ed.updateKey ? "Ask whoever shared Pyrex to publish an update; from then on only signed releases install." : "");
    else { let rel = {}; try { rel = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "starter-release.json"), "utf8")); } catch {}
      const key = path.join(path.dirname(keysFile()), "release-signing.pem");
      if (rel.repo) add("Starter releases", fs.existsSync(key) ? "ok" : "warn", fs.existsSync(key) ? "Signed with this PC's release key" : "No release key yet (made at the next Publish)", fs.existsSync(key) ? "Back up release-signing.pem from Pyrex's AppData folder: without it, shared copies need a fresh zip once." : ""); } }
  try { const f = path.join(VAULT, ".doctor-" + process.pid); fs.writeFileSync(f, ""); fs.unlinkSync(f); add("Vault", "ok", "writable at " + VAULT); }
  catch (e) { add("Vault", "bad", "can't write to " + VAULT + " (" + (e.code || e.message) + ")", "Check the folder isn't read-only or synced by OneDrive with files on demand."); }

  const v = await voiceStatus(cfg).catch(() => ({ stt: false, tts: false }));
  const VN = { groq: "Groq Whisper", whisper: "local Whisper", browser: "browser speech", gemini: "Gemini voice", kokoro: "Kokoro", windows: "Windows voice" };
  add("Voice", v.stt && v.tts ? "ok" : "warn", `${VN[v.sttVia] || "browser speech"} in, ${VN[v.ttsVia] || "Windows voice"} out`,
    v.stt && v.tts ? "" : "Optional: add a Groq and a Gemini key in Voice settings (gear by the mic), or run Install Pyrex and say yes to local voice.");

  const tm = termsAvailable(cfg, true);
  add("Terminals in the window", tm.ok ? "ok" : "warn", tm.ok ? "ready (xterm.js + pywinpty)" : "off: " + tm.why.replace(/ Run Install.*$/, ""), tm.ok ? "" : "Optional: run Install Pyrex and say yes to the terminals step. Until then, + New terminal opens Windows Terminal.");

  const logs = claudeLogsDir();
  add("Token meter", fs.existsSync(logs) ? "ok" : "warn", fs.existsSync(logs) ? "reads " + logs : "no Claude Code logs yet", fs.existsSync(logs) ? "" : "Use Claude Code once; the meter fills in after that.");

  if (WIN) {
    const local = process.env.LOCALAPPDATA || "", pf = process.env.ProgramFiles || "", pf86 = process.env["ProgramFiles(x86)"] || "";
    const browser = [path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"), path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"), path.join(local, "Google", "Chrome", "Application", "chrome.exe")].find(p => p && fs.existsSync(p));
    add("Window", browser ? "ok" : "warn", browser ? "app window via " + path.basename(browser) : "no Edge or Chrome found; Pyrex opens in your default browser", "");
  }

  const logFile = path.join(OS_DIR, "logs", "bridge.log");
  let errs = [];
  try { errs = fs.readFileSync(logFile, "utf8").split(/\r?\n/).slice(-200).filter(l => /error|exception|EADDRINUSE|ENOENT|failed/i.test(l)).slice(-3); } catch {}
  add("Recent errors", errs.length ? "warn" : "ok", errs.length ? errs.join(" | ").slice(0, 400) : "none in the last 200 log lines", errs.length ? "If these repeat, send them to Claude in a Pyrex session." : "");

  return { at: new Date().toISOString(), host: os.hostname(), bad: checks.filter(c => c.level === "bad").length, warn: checks.filter(c => c.level === "warn").length, checks };
}
