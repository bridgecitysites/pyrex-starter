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
// Backup keys for the Forge (owner, Dec 30): kept apart from the chat keys, so saving one for chat never changes what the
// Forge runs on. Claude Code and Codex use the owner's own sign-ins; one of these is used only while its switch is on.
export const FORGE_KEYS = { claude: { slot: "forge:anthropic", from: "anthropic" }, codex: { slot: "forge:openai", from: "openai" } };
const NAMES = { ...Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, v.re])), "forge:anthropic": PROVIDERS.anthropic.re, "forge:openai": PROVIDERS.openai.re };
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
  out.forge = Object.fromEntries(Object.entries(FORGE_KEYS).map(([e, f]) => [e, all[f.slot] ? { set: true, tail: String(all[f.slot]).slice(-4) } : { set: false }]));
  for (const f of Object.values(FORGE_KEYS)) delete out[f.slot];
  const o = otherKey();
  out.forge.other = o ? { set: true, name: o.name, url: o.url, model: o.model, tool: o.tool, tail: o.key.slice(-4) } : { set: false };
  out.providers = Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, { label: v.label, use: v.use, hint: v.hint }]));
  return out;
}

// "Use the same key as chat": copied here on the PC, so the key never goes through the page
export function copyToForge(engine) {
  const f = Object.hasOwn(FORGE_KEYS, engine) ? FORGE_KEYS[engine] : null;
  if (!f) return "Unknown engine.";
  const k = getKey(f.from);
  return k ? setKey(f.slot, k) : `There's no ${PROVIDERS[f.from].label} key saved for chat yet.`;
}

// "Other service" (owner, Dec 30): another company's coding API, run through Claude Code (Anthropic-style endpoint) or
// Codex (OpenAI Responses endpoint). The key and the one address it may go to are saved together, so neither changes alone.
const OTHER = "forge:other";
function otherKey() { const o = readAll()[OTHER]; return o && typeof o === "object" && o.key && o.url ? o : null; }
export function setOther({ name, url, model, tool, key, copyFrom } = {}) {
  name = String(name || "").trim(); url = String(url || "").trim(); model = String(model || "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]{1,31}$/.test(name)) return "Give the service a name (2 to 32 letters, digits, spaces, dots or dashes).";
  let u = null; try { u = new URL(url); } catch {}
  if (!u || u.protocol !== "https:" || u.username || u.password || u.search || u.hash || /[\s"'<>\\]/.test(url)) return "The address must be a plain https:// address from the service's own instructions.";
  if (model && !/^[A-Za-z0-9][A-Za-z0-9._:\/@-]{0,99}$/.test(model)) return "That model name has characters a model name doesn't use.";
  if (tool !== "claude" && tool !== "codex") return "Pick Claude Code or Codex.";
  if (tool === "codex" && !model) return "Codex needs the service's model name.";
  const all = readAll();
  const k = String(copyFrom ? all["custom:" + copyFrom] || "" : key || "").trim();
  if (!k) return copyFrom ? "That saved key wasn't found." : "Paste the service's key.";
  if (k.length < 8 || /[\s"'<>]/.test(k)) return "That doesn't look like a key.";
  const mine = ["anthropic", "openai", "forge:anthropic", "forge:openai"].map(getKey);
  if (/^sk-(ant|proj|svcacct|admin)-/.test(k) || mine.includes(k)) return "That is an Anthropic or OpenAI key. It is never sent to another service: paste the key this service gave you.";
  all[OTHER] = { name, url: url.replace(/\/+$/, ""), model, tool, key: k };
  writeAll(all);
  return "";
}
export function clearOther() { const all = readAll(); delete all[OTHER]; writeAll(all); }

// Claude Code's own settings files win over a session's environment, so one that sets a sign-in or an address of its own
// could send another key to the service. Such a session is not started.
function claudeSettingsClash(dir) {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  for (const f of [path.join(home, "settings.json"), path.join(dir, ".claude", "settings.json"), path.join(dir, ".claude", "settings.local.json")]) {
    let j = null; try { j = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; }
    if (j && (j.apiKeyHelper || Object.keys(j.env || {}).some(k => /^(ANTHROPIC_|CLAUDE_CODE_(USE_|OAUTH|API_KEY))/i.test(k)))) return f;
  }
  return "";
}
// every Anthropic or OpenAI key, token or address a session could inherit from Windows
const DROP = /^(ANTHROPIC_|OPENAI_|CODEX_API|CLAUDE_CODE_(OAUTH|USE_|API_KEY)|PYREX_(ANTHROPIC|CODEX|OTHER))/i;

// What a Forge session is started with when a backup switch is on: extra arguments and environment for that one
// session only. Nothing is written to Windows, to Claude Code's or Codex's own files, or to the sign-in.
export function forgeLaunch(cfg, engine, dir = "") {
  const on = cfg.forgeKey || {}, o = on.other === true ? otherKey() : null;
  if (o && o.tool === engine) {
    const bill = "billed: " + o.name;
    if (engine === "claude") {
      const f = claudeSettingsClash(dir);
      if (f) return { error: `${f} sets its own sign-in or address for Claude Code, so Pyrex won't start a session on ${o.name}: that key or address could get mixed up with yours.` };
      const env = { ANTHROPIC_BASE_URL: o.url, ANTHROPIC_AUTH_TOKEN: o.key };
      if (o.model) for (const v of ["ANTHROPIC_MODEL", "ANTHROPIC_DEFAULT_OPUS_MODEL", "ANTHROPIC_DEFAULT_SONNET_MODEL", "ANTHROPIC_DEFAULT_HAIKU_MODEL"]) env[v] = o.model;
      return { args: o.model ? ["--model", o.model] : [], env, drop: DROP, bill };
    }
    return { args: ["--model", o.model, ...provider("pyrexother", "PyrexOther", o.url, "PYREX_OTHER_KEY")], env: { PYREX_OTHER_KEY: o.key }, drop: DROP, bill, ownModel: true };
  }
  const f = FORGE_KEYS[engine], key = f && on[engine] === true ? getKey(f.slot) : "";
  if (!key) return null;
  if (engine === "claude") return { args: [], env: { ANTHROPIC_API_KEY: key }, bill: "billed key" };   // Claude Code asks once before it uses it
  return { args: provider("pyrexbackup", "PyrexBackup", "https://api.openai.com/v1", "PYREX_CODEX_KEY"), env: { PYREX_CODEX_KEY: key }, bill: "billed key" };
}
// interactive Codex ignores key variables, so it gets a one-session provider that reads one
function provider(id, name, url, envKey) {
  const p = `model_providers.${id}.`;
  return ["-c", `model_provider='${id}'`, "-c", p + `name='${name}'`, "-c", p + `base_url='${url}'`, "-c", p + `env_key='${envKey}'`, "-c", p + "wire_api='responses'"];
}

// set or clear one key; returns an error message for a value that can't be that kind of key
export function setKey(name, value) {
  const custom = CUSTOM.test(name);
  if (!NAMES[name] && !custom) return "Unknown key. A custom key's name uses letters, digits, spaces, dots, dashes or underscores (2 to 32).";
  const v = String(value || "").trim();
  if (v && /[\s"'<>]/.test(v)) return "A key has no spaces or quotes.";
  if (v && custom && v.length < 8) return "That's too short to be a key.";
  if (v && !custom && !NAMES[name].test(v)) return `That doesn't look like a ${PROVIDERS[name.replace("forge:", "")].label} key (${PROVIDERS[name.replace("forge:", "")].hint}).`;
  const all = readAll();
  if (v) all[name] = v; else delete all[name];
  writeAll(all);
  return "";
}
function writeAll(all) {
  const f = keysFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(all, null, 2), { mode: 0o600 });
  try { fs.chmodSync(f, 0o600); } catch { /* Windows: the folder is already the owner's own */ }
}
