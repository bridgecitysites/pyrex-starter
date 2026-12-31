// Talking to a business's Claude Code session from somewhere other than the PC's own Forge window (Dec 11, owner): the phone.
// The same thing the Forge's message box does: find the business's running session (or start one), type the message, then Enter.
// It only ever runs because the owner pressed a button (the phone Forge page's Send, or Confirm on a card); Pyrex's model only proposes.
import * as terms from "./terms.mjs";
import { repoDir } from "./config.mjs";
import * as handoff from "./handoff.mjs";
import { savedWhere } from "./paths.mjs";

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const eng = (cfg) => (cfg && cfg.engine === "codex" ? "codex" : "claude");
const FRESH = (e) => `No earlier session is running here any more, so you are starting fresh in this folder. First read ${e === "codex" ? "AGENTS.md, then " : ""}STATUS.md (or the session log) and the latest notes to see where the last session stopped. `;
const DO = "Then do this: ";
// The same save-places and routes line for Claude Code and Codex (paths.mjs), once per business and engine per session (or per six hours),
// so what one makes the other finds. Used by the phone and cards (sendTo below) AND by the desktop Forge talk bar (POST /api/handoff/take),
// which types straight into the terminal and would otherwise skip it (found by Codex, Dec 17).
const introduced = new Map();
export function intro(repo, engine) {
  const line = savedWhere(repo); if (!line) return "";
  const k = repo + "|" + engine, at = introduced.get(k) || 0, tab = liveTab(repo, engine), tabAt = tab ? Date.parse(tab.started) || 0 : 0;
  if (at && Date.now() - at < 6 * 3600e3 && tabAt <= at) return "";
  introduced.set(k, Date.now());
  return `[Pyrex, for this session. ${line}] `;
}
// the session of the engine the owner has chosen (Claude Code or Codex); another engine's session is left alone
export const liveTab = (repo, engine) => terms.list().filter(t => t.repo === repo && !t.ended && (!engine || t.engine === engine)).pop() || null;

export async function sendTo(cfg, repo, text, onEvent) {
  text = String(text || "").replace(/\s*\r?\n\s*/g, " ").trim().slice(0, 4000);
  if (!text) return { ok: false, error: "There's nothing to send." };
  const e = eng(cfg); let tab = liveTab(repo, e), started = false;
  handoff.ask(repo, e, text);   // what the owner asked, in his words, for the other engine's brief (handoff.mjs)
  if (!tab) {
    const r = terms.open(cfg, { repo, dir: repoDir(cfg, repo), cols: 120, rows: 30 }, onEvent || (() => {}));
    if (!r.ok) return r;
    tab = r.tab; started = true;
    let last = Date.now(), len = 0; const t0 = Date.now();   // wait until Claude Code has drawn itself and gone quiet
    while (Date.now() - t0 < 20000) { await sleep(250); const n = (terms.buffer(tab.id) || "").length; if (n !== len) { len = n; last = Date.now(); } else if (len > 0 && Date.now() - last > 2200) break; }
    text = FRESH(e) + DO + text;
  }
  text = intro(repo, e) + handoff.take(repo, e) + text;   // the other engine's last screen goes along once, labelled as notes (handoff.mjs)
  if (!terms.input(tab.id, text)) return { ok: false, error: "The session closed before the message could go." };
  await sleep(400);   // typed first, then Enter on its own, so Claude Code takes it as a message and not a paste
  terms.input(tab.id, "\r");
  return { ok: true, started, id: tab.id, repo, engine: e };
}

// the last lines of what the session shows, as plain text (colour and cursor codes removed, repeated redraws collapsed)
export function live(repo, cfg) {
  const e = eng(cfg);
  const tab = liveTab(repo, e) || terms.list().filter(t => t.repo === repo && t.engine === e).pop() || liveTab(repo) || terms.list().filter(t => t.repo === repo).pop() || null;
  if (!tab) return { ok: true, tab: null, engine: e, text: "" };
  return { ok: true, engine: tab.engine, tab: { id: tab.id, started: tab.started, ended: tab.ended, engine: tab.engine }, text: handoff.tail(terms.buffer(tab.id) || "", 40), at: Date.now() };
}
