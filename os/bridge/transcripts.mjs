// Reads the other engine's own session transcript, so a hand-off can say what the owner typed straight into that session and what the engine last said.
// (Dec 17, owner: "make it possible to read each other's transcripts".)
// Read-only: it opens files under the owner's own ~/.codex/sessions and ~/.claude/projects, keeps only plain message text (never tool output, which can
// hold web pages and other people's words), and returns a few short lines. Nothing is written here; handoff.mjs files the result under vault/handoff/
// (gitignored, this PC only). It never reads job-finder (handoff.mjs does not ask for it) and only a session whose folder is exactly the business's folder.
//   Codex:       ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl   first line session_meta.payload.cwd; response_item payload.type "message", role user|assistant
//   Claude Code: ~/.claude/projects/<folder>/<id>.jsonl         lines {type:"user"|"assistant", cwd, timestamp, isMeta, isSidechain, message:{content: string | [{type:"text",text}]}}
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const WINDOW_MS = 24 * 3600 * 1000, MAX_FILES = 25, TAIL = 8 * 1024 * 1024, HEAD = 64 * 1024;
const roots = () => ({
  codex: process.env.PYREX_CODEX_SESSIONS || path.join(os.homedir(), ".codex", "sessions"),
  claude: process.env.PYREX_CLAUDE_PROJECTS || path.join(os.homedir(), ".claude", "projects"),
});
export const END_MARK = "[end of hand-off]";   // handoff.mjs closes its own message with this, so it can be cut off again here
const norm = (p) => String(p || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

// every .jsonl up to `depth` folders down, newest first, only those touched in the last day
function recentFiles(root, depth) {
  const out = [];
  const walk = (dir, d) => {
    let names; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of names) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (d < depth) walk(p, d + 1); }
      else if (e.isFile() && e.name.endsWith(".jsonl")) { try { const m = fs.statSync(p).mtimeMs; if (Date.now() - m < WINDOW_MS) out.push({ p, m }); } catch {} }
    }
  };
  walk(root, 0);
  return out.sort((a, b) => b.m - a.m).slice(0, MAX_FILES);
}
function chunk(p, from, len) {
  let fd; try { fd = fs.openSync(p, "r"); const size = fs.fstatSync(fd).size; const start = Math.max(0, from < 0 ? size + from : from); const n = Math.min(len, size - start); const buf = Buffer.alloc(n); fs.readSync(fd, buf, 0, n, start); return { text: buf.toString("utf8"), start }; } catch { return { text: "", start: 0 }; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}
const parse = (line) => { try { const o = JSON.parse(line); return o && typeof o === "object" ? o : null; } catch { return null; } };
// the folder a session ran in
function cwdOf(engine, p) {
  if (engine === "codex") { const first = chunk(p, 0, HEAD).text.split("\n")[0]; const o = parse(first); return o && o.payload && o.payload.cwd || ""; }
  for (const l of chunk(p, -HEAD, HEAD).text.split("\n").reverse()) { const o = parse(l); if (o && typeof o.cwd === "string") return o.cwd; }
  return "";
}
const NOT_ASKS = /^(# AGENTS\.md instructions|<environment_context>|<user_instructions>|<system-reminder>|<command-|<local-command|<ide_|Caveat:)/;
// a message as the owner typed it: Pyrex's context block and its own hand-off line are cut off the front
export function plain(text) {
  let t = String(text || "");
  // a terminal can swallow the first characters of a long paste, so the blocks are cut by their ends, wherever the message starts (seen in a real Codex session)
  const PYREX_END = "Preserve all approval gates.] ";
  const i = t.lastIndexOf(PYREX_END); if (i >= 0) t = t.slice(i + PYREX_END.length);
  const j = t.lastIndexOf(END_MARK); if (j >= 0) t = t.slice(j + END_MARK.length);
  t = t.trim();
  if (!t || t.startsWith("[Pyrex OS") || t.startsWith("[Handoff from") || /UI data only:|Forge talk bar,/.test(t.slice(0, 300)) || NOT_ASKS.test(t)) return "";
  return t;
}
function messages(engine, text) {
  const out = [];
  for (const l of text.split("\n")) {
    const o = parse(l); if (!o) continue;
    const at = o.timestamp || "";
    if (engine === "codex") {
      const p = o.payload;
      if (o.type !== "response_item" || !p || p.type !== "message" || !Array.isArray(p.content)) continue;
      if (p.role !== "user" && p.role !== "assistant") continue;
      const parts = p.content.filter(c => c && (c.type === "input_text" || c.type === "output_text") && typeof c.text === "string").map(c => c.text);
      if (p.role === "user") for (const t of parts) { const q = plain(t); if (q) out.push({ role: "user", at, text: q }); }
      else { const t = parts.join("\n").trim(); if (t) out.push({ role: "assistant", at, text: t }); }
    } else {
      if ((o.type !== "user" && o.type !== "assistant") || o.isMeta || o.isSidechain || !o.message) continue;
      const c = o.message.content;
      const parts = typeof c === "string" ? [c] : Array.isArray(c) ? c.filter(x => x && x.type === "text" && typeof x.text === "string").map(x => x.text) : [];
      if (o.type === "user") for (const t of parts) { const q = plain(t); if (q) out.push({ role: "user", at, text: q }); }
      else { const t = parts.join("\n").trim(); if (t) out.push({ role: "assistant", at, text: t }); }
    }
  }
  return out;
}
const one = (x, n, clean) => clean(String(x).replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\s+/g, " ").trim()).slice(0, n);

// The newest session of `engine` that ran in exactly `dir`: what the owner asked it (last 6, within a day) and what it last said (last 2).
// `clean` is handoff.mjs's secret remover. Anything unreadable gives an empty result, never an error.
export function recent(engine, dir, clean = (s) => s, opts = {}) {
  const none = { asks: [], said: [], file: null };
  try {
    if (!dir || !["claude", "codex"].includes(engine)) return none;
    const want = norm(dir);
    const files = recentFiles(roots()[engine], engine === "codex" ? 4 : 1);
    const hit = files.find(f => norm(cwdOf(engine, f.p)) === want);
    if (!hit) return none;
    const tl = chunk(hit.p, -TAIL, TAIL);
    const msgs = messages(engine, tl.start > 0 ? tl.text.split("\n").slice(1).join("\n") : tl.text);   // a cut-off first line is dropped
    const fresh = (m) => !m.at || Date.now() - Date.parse(m.at) < WINDOW_MS || Number.isNaN(Date.parse(m.at));
    const asks = msgs.filter(m => m.role === "user" && fresh(m)).slice(-(opts.asks || 6)).map(m => ({ at: m.at, text: one(m.text, opts.askChars || 280, clean) })).filter(m => m.text.length >= 3);
    const said = msgs.filter(m => m.role === "assistant").slice(-(opts.said || 2)).map(m => ({ at: m.at, text: one(m.text, opts.saidChars || 400, clean) })).filter(m => m.text);
    return { asks, said, file: path.basename(hit.p) };
  } catch { return none; }
}
