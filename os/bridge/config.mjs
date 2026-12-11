// Pyrex OS config: one JSON file next to this folder (os/config.json, never committed).
// Created on first start with safe defaults; the installer fills in the rest.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const OS_DIR = path.resolve(here, "..");
export const ROOT = path.resolve(OS_DIR, "..");            // this repo (the Desktop folder on the PC)
const FILE = path.join(OS_DIR, "config.json");

// Which Pyrex this is. The owner's own has no os/edition.json and follows the Bridge City repos below. The shareable
// starter build (tools/make_starter.py) writes {"edition":"starter"}: it starts empty and follows the projects its
// person links (vault/profile.json, see profile.mjs).
export const EDITION = (() => { try { return JSON.parse(fs.readFileSync(path.join(OS_DIR, "edition.json"), "utf8")).edition || "owner"; } catch { return "owner"; } })();
export const isStarter = () => EDITION === "starter";
const profileProjects = () => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "vault", "profile.json"), "utf8")).projects || []; } catch { return []; } };

// The repos Pyrex follows. The array is changed in place (refreshRepos), so every module that imported it sees the change.
// The owner's own Pyrex follows the Bridge City repos plus any new venture he builds with Pyrex (vault/profile.json, Dec 4).
const OWNER_REPOS = ["hq", "skills-library", "websites", "marketing", "e-commerce", "clipping", "r-d", "3d-model-house-tour", "job-finder"];
const reposNow = () => isStarter() ? profileProjects().map(p => p.key) : [...OWNER_REPOS, ...profileProjects().map(p => p.key).filter(k => !OWNER_REPOS.includes(k))];
export const REPOS = reposNow();
export const OWNER_KEYS = OWNER_REPOS;
export function refreshRepos() { REPOS.splice(0, REPOS.length, ...reposNow()); }

const DEFAULTS = {
  port: 7777,
  workspace: path.join(ROOT, "workspace"),   // the business repos, cloned by the installer
  engine: "claude",                          // "claude" or "codex": which agent runs terminals and skills
  quickModel: "haiku",                        // tier 2 (quick answers and routing)
  chatModel: "",                              // the Claude tab ("" = Claude Code's default model)
  hudScreen: "auto",                         // which monitor the window opens on: "auto" (largest non-main), "primary", or 1, 2, 3 left to right
  hotkey: "ctrl+alt+j",                      // talk to Pyrex from anywhere (Windows helper); "" turns it off
  termPython: "",                            // the Python that hosts terminal tabs (pywinpty); set by the installer
  tokenMeter: true,                          // count Claude Code tokens from its local logs (numbers only)
  pinned: [],                                // skills on the dashboard ("Customize dashboard"); empty = each skill's pyrex-pinned
  workModel: "",                              // tier 3; empty = Claude Code's own default
  mode: "guarded",                            // guarded: T2 skills wait for a button; trusted: they run
  voice: { stt: "auto", tts: "auto", engine: "auto", python: "", whisperModel: "base.en", kokoroVoice: "af_heart", geminiVoice: "Charon", geminiModel: "", elevenVoiceId: "", customVoice: "" },
  autoSyncVault: false,                       // push vault outputs to GitHub after each run
  jobTimeoutMin: 25,
  remoteHosts: [],                            // phone access: the PC's Tailscale name (…ts.net), set by Settings → Phone
  phoneLogins: [],                            // the Tailscale account(s) whose devices may open Pyrex (set by Settings → Phone)
  phoneFull: false,                           // the phone may also open terminals, change settings and keys (off: read, talk, confirm cards)
  backupAI: true                              // when Claude can't be reached, Groq then Gemini answer (text only), if their keys are saved
};

export function loadConfig() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { /* first start */ }
  const cfg = { ...DEFAULTS, ...saved, voice: { ...DEFAULTS.voice, ...(saved.voice || {}) } };
  if (!cfg.token) cfg.token = crypto.randomBytes(24).toString("hex");
  if (!saved.token) saveConfig(cfg);
  return cfg;
}

export function saveConfig(cfg) {
  fs.writeFileSync(FILE, JSON.stringify(cfg, null, 2) + "\n");
}

export function repoDir(cfg, key) {
  if (key === "pyrex") return ROOT;
  if (isStarter() || !OWNER_REPOS.includes(key)) { const p = profileProjects().find(x => x.key === key); if (p && p.source && p.source.path) return p.source.path; }
  if (key === "skills-library" && isStarter()) { try { const lib = JSON.parse(fs.readFileSync(path.join(ROOT, "vault", "profile.json"), "utf8")).library; if (lib && lib.path) return lib.path; } catch {} }
  return path.join(cfg.workspace, key);
}

export const VAULT = path.join(ROOT, "vault");
