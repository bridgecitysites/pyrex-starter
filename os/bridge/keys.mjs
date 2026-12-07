// The owner's API keys for cloud voice (Groq for listening, Gemini for speaking).
// Kept on the PC only, outside every repo: %LOCALAPPDATA%\Pyrex\keys.json (or ~/.config/pyrex/keys.json),
// readable by the owner's account only. The owner types them into the HUD's Voice settings; the bridge
// never sends a key back to the page (only "set" and its last four characters), never logs one, and
// never writes one into the vault, a receipt or git.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Every kind of key Pyrex knows (Settings → API keys, owner, Dec 4): what it's for, and what a real one looks like.
// "custom:<name>" holds any other key the person wants Pyrex to keep (for their own skills); it is never sent anywhere
// by Pyrex itself. Order matters for the backup brains (backup.mjs).
export const PROVIDERS = {
  groq: { label: "Groq", use: "listening (Whisper) and a backup brain", re: /^gsk_[A-Za-z0-9]{20,}$/, hint: "starts with gsk_" },
  gemini: { label: "Google Gemini", use: "Pyrex's voice and a backup brain", re: /^[A-Za-z0-9_.\-]{30,}$/, hint: "from Google AI Studio" },
  openai: { label: "OpenAI", use: "a backup brain", re: /^sk-[A-Za-z0-9_\-]{20,}$/, hint: "starts with sk-" },
  anthropic: { label: "Anthropic API", use: "a backup brain when Claude Code can't be reached", re: /^sk-ant-[A-Za-z0-9_\-]{20,}$/, hint: "starts with sk-ant-" },
  openrouter: { label: "OpenRouter", use: "a backup brain (many models)", re: /^sk-or-[A-Za-z0-9_\-]{20,}$/, hint: "starts with sk-or-" },
  elevenlabs: { label: "ElevenLabs", use: "Pyrex's voice: your own or cloned voice (Settings → Voice)", re: /^[A-Za-z0-9_]{20,}$/, hint: "from ElevenLabs settings" },
  github: { label: "GitHub token", use: "kept for your own skills (Pyrex itself uses your GitHub sign-in)", re: /^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/, hint: "starts with ghp_ or github_pat_" },
};
const NAMES = Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, v.re]));
const CUSTOM = /^custom:[A-Za-z0-9][A-Za-z0-9 _.-]{1,31}$/;

export function keysFile() {
  const base = process.platform === "win32"
    ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Pyrex")
    : path.join(os.homedir(), ".config", "pyrex");
  return path.join(base, "keys.json");
}

function readAll() {
  try { return JSON.parse(fs.readFileSync(keysFile(), "utf8")) || {}; } catch { return {}; }
}

// A key saved in Pyrex wins; otherwise the usual environment variable (set in Windows for other tools) is used.
const ENV = { groq: ["GROQ_API_KEY"], gemini: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"], openai: ["OPENAI_API_KEY"], anthropic: ["PYREX_ANTHROPIC_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"], elevenlabs: ["ELEVENLABS_API_KEY", "XI_API_KEY"], github: [] };   // ANTHROPIC_API_KEY is left alone: Claude Code itself reads it
const fromEnv = (name) => { for (const v of ENV[name] || []) { const k = String(process.env[v] || "").trim(); if (k && NAMES[name].test(k)) return k; } return ""; };
export function getKey(name) { const k = readAll()[name]; return typeof k === "string" && k ? k : fromEnv(name); }

// what the page may see: whether each key is set, and its last four characters
export function keysStatus() {
  const all = readAll();
  const out = Object.fromEntries(Object.keys(NAMES).map(n => [n, all[n] ? { set: true, tail: String(all[n]).slice(-4) } : fromEnv(n) ? { set: true, tail: fromEnv(n).slice(-4), env: true } : { set: false }]));
  out.custom = Object.keys(all).filter(k => CUSTOM.test(k)).map(k => ({ name: k.slice(7), tail: String(all[k]).slice(-4) }));
  out.providers = Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, { label: v.label, use: v.use, hint: v.hint }]));
  return out;
}

// set or clear one key; returns an error message for a value that can't be that kind of key
export function setKey(name, value) {
  const custom = CUSTOM.test(name);
  if (!NAMES[name] && !custom) return "Unknown key. A custom key's name uses letters, digits, spaces, dots, dashes or underscores (2 to 32).";
  const v = String(value || "").trim();
  if (v && /[\s"'<>]/.test(v)) return "A key has no spaces or quotes.";
  if (v && custom && v.length < 8) return "That's too short to be a key.";
  if (v && !custom && !NAMES[name].test(v)) return `That doesn't look like a ${PROVIDERS[name].label} key (${PROVIDERS[name].hint}).`;
  const all = readAll();
  if (v) all[name] = v; else delete all[name];
  const f = keysFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(all, null, 2), { mode: 0o600 });
  try { fs.chmodSync(f, 0o600); } catch { /* Windows: the folder is already the owner's own */ }
  return "";
}
