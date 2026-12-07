// Backup brains (owner, Dec 4): when Claude can't be reached, Pyrex's quick answers and the Claude tab
// fall back to Groq, then Gemini, with the owner's own keys (keys.mjs). Text in, text out: no tools,
// no files, nothing that acts. Skill runs never fall back (they need Claude Code's guarded tools).
// The answer is always labelled with who gave it.
import { getKey } from "./keys.mjs";
import { isStarter } from "./config.mjs";
import { quick } from "./engine.mjs";

const GROQ_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];      // llama-3.3-70b was shut down in Aug 2026
const GEMINI_MODELS = ["gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash"];

async function groq(key, system, prompt) {
  let last = "";
  for (const model of GROQ_MODELS) {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST", signal: AbortSignal.timeout(45000),
      headers: { Authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: prompt }], max_tokens: 1200 }) });
    if (r.status === 404 || r.status === 400) { last = `${model} unavailable`; continue; }
    if (!r.ok) return { ok: false, error: `Groq answered ${r.status}` };
    const j = await r.json(); const text = (((j.choices || [])[0] || {}).message || {}).content || "";
    if (text.trim()) return { ok: true, text: text.trim(), via: "Groq", model };
    last = "empty answer";
  }
  return { ok: false, error: "Groq: " + last };
}

async function gemini(key, system, prompt) {
  let last = "";
  for (const model of GEMINI_MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", signal: AbortSignal.timeout(45000),
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }] }) });
    if (r.status === 404) { last = `${model} not found`; continue; }
    if (!r.ok) return { ok: false, error: `Gemini answered ${r.status}` };
    const j = await r.json(); const parts = ((((j.candidates || [])[0] || {}).content || {}).parts || []);
    const text = parts.map(p => p.text || "").join("").trim();
    if (text) return { ok: true, text, via: "Gemini", model };
    last = "empty answer";
  }
  return { ok: false, error: "Gemini: " + last };
}

// OpenAI-style chat (OpenAI, OpenRouter) and Anthropic's Messages API: more backup brains, if their keys are saved
const COMPAT = {
  openai: { url: "https://api.openai.com/v1/chat/completions", models: ["gpt-5-mini", "gpt-4.1-mini"], label: "OpenAI" },
  openrouter: { url: "https://openrouter.ai/api/v1/chat/completions", models: ["openrouter/auto"], label: "OpenRouter" },
};
async function compat(n, key, system, prompt) {
  const c = COMPAT[n]; let last = "";
  for (const model of c.models) {
    const r = await fetch(c.url, { method: "POST", signal: AbortSignal.timeout(45000), headers: { Authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: prompt }], max_tokens: 1200 }) });
    if (r.status === 404 || r.status === 400) { last = `${model} unavailable`; continue; }
    if (!r.ok) return { ok: false, error: `${c.label} answered ${r.status}` };
    const j = await r.json(); const text = (((j.choices || [])[0] || {}).message || {}).content || "";
    if (String(text).trim()) return { ok: true, text: String(text).trim(), via: c.label, model };
    last = "empty answer";
  }
  return { ok: false, error: c.label + ": " + last };
}
async function anthropic(key, system, prompt) {
  let last = "";
  for (const model of ["claude-haiku-5-5", "claude-sonnet-5-5"]) {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(45000),
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 1200, system, messages: [{ role: "user", content: prompt }] }) });
    if (r.status === 404 || r.status === 400) { last = `${model} unavailable`; continue; }
    if (!r.ok) return { ok: false, error: `Anthropic answered ${r.status}` };
    const j = await r.json(); const text = (j.content || []).map(c => c.text || "").join("").trim();
    if (text) return { ok: true, text, via: "Anthropic API", model };
    last = "empty answer";
  }
  return { ok: false, error: "Anthropic: " + last };
}

// which backups are ready (a key is saved and the owner hasn't turned the backup off)
export function backupsReady(cfg) {
  if (cfg.backupAI === false) return [];
  return ["groq", "gemini", "anthropic", "openai", "openrouter"].filter(n => getKey(n));
}

export async function backupAnswer(cfg, prompt, system) {
  const sys = system || (isStarter() ? "You are Pyrex, this person's personal assistant OS, standing in because Claude can't be reached right now. Answer briefly and plainly. You cannot run anything, read files or approve anything; say so if asked to act." : null) || "You are Pyrex, the owner's Pyrex OS (he runs the Bridge City businesses), standing in because Claude can't be reached right now. Answer briefly and plainly. You cannot run anything, read files or approve anything; say so if asked to act.";
  const errors = [];
  for (const n of backupsReady(cfg)) {
    const fn = n === "groq" ? groq : n === "gemini" ? gemini : n === "anthropic" ? anthropic : (k, s2, p2) => compat(n, k, s2, p2);
    const r = await fn(getKey(n), sys, String(prompt).slice(0, 12000)).catch(e => ({ ok: false, error: `${n}: ${e.message}` }));
    if (r.ok) return r;
    errors.push(r.error);
  }
  return { ok: false, error: errors.join("; ") || "No backup key saved." };
}

// Thinking with a fallback (Dec 4): the quick model first; if Claude Code can't answer (down, signed out, payment past
// due, plan limit), the first backup brain with a key answers the same prompt. Used by the builder, the adapt
// suggestions and learned-skill drafts, so they keep working on a backup key. Text only: no tools either way.
export async function think(cfg, prompt, cwd) {
  const r = await quick(cfg, prompt, cwd);
  if (r.ok) return r;
  const b = await backupAnswer(cfg, prompt, "You are Pyrex's planner, standing in for Claude. Follow the instructions exactly and reply only in the format they ask for.");
  return b.ok ? { ok: true, text: b.text, via: b.via, trouble: r.trouble } : { ...r, backupError: b.error };
}
