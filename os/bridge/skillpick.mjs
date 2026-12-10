// "Go through the skills library and turn on what helps this business" (owner, Dec 9). Said in the Forge talk bar.
// No model is involved in the choosing: Pyrex scores every set in the library against what this business does and the
// owner's own words, so nothing written inside a skill's description can steer the pick. Then, under the owner's Nov 18
// rule (a skill in the library was already reviewed by him; it needs a passing scan):
//   - a library set that matches AND scans clean is turned on now;
//   - a set that scans "caution" (it has scripts or reaches the internet), is a clone from GitHub, or scans "hold"
//     is listed with a button instead: the owner presses it, as on Browse all skills;
//   - nothing from outside the library, and no hooks or MCP servers, ever (shelf.mjs still enforces both).
// Every turn-on is a receipt, and each can be undone from the card.
import { shelf, setOn, previewSet } from "./shelf.mjs";
// Skills are on per business (shelf.mjs scopes): they are copied into that business's own .claude/skills, so Claude Code
// loads them only in a session opened there, and a set the business repo already turns on counts as on.

import { PROFILE } from "./skillprofile.mjs";
const STOP = new Set("a an and any are as at be by can could do for from get go have help i in is it its let me my of on or our please so some that the them these this those through to up us we what when which with would you your skill skills library enable enabled turn install add apply use using anything everything things stuff has have ones one all every each business businesses work works help helps helpful useful could should might also just then only like want need make sure find look can".split(" "));
const words = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9&\- ]+/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
const has = (hay, term) => hay.includes(term.length <= 3 ? " " + term + " " : term);

const firstClause = (d) => String(d || "").replace(/\s+/g, " ").split(/(?<=[.;])\s/)[0].slice(0, 140);

// the owner's message counts as this request (not "add a skills section to the site")
export function isSkillRequest(text) {
  const t = String(text || "").toLowerCase();
  if (!/\bskills?\b|\bplugins?\b|\blibrary\b/.test(t)) return false;
  if (/\bskills?\s+(section|page|list|bar|chart|area|tab|block|row|grid|badge|icons?)\b/.test(t)) return false;
  return /\b(enable|turn on|switch on|install|activate|set up|pick|choose|select|find|go through|look through|browse|search|check|apply|use|add|bring in|load|grab)\b/.test(t) && /\b(library|skills?|plugins?)\b/.test(t);
}

export function pick(cfg, biz, text, { apply = true, max = 6 } = {}) {
  const L = shelf(cfg, biz), mine = PROFILE[biz] || PROFILE.pyrex, extra = words(text).filter(w => !mine.includes(w));
  const rows = [];
  for (const s of L.sets) {
    if (s.core || s.on || s.viaRepo) continue;
    const name = " " + s.name.replace(/-/g, " ") + " ", hay = " " + (s.name.replace(/-/g, " ") + " " + s.description).toLowerCase() + " ";
    let score = 0; const hits = [];
    for (const term of mine) if (has(hay, term)) { const w = has(name, term) ? 2 : 1; score += w; hits.push(term.trim()); }
    for (const w of extra) if (has(hay, w)) { score += 2; hits.push(w); }
    if (score >= 3) rows.push({ s, score, hits: [...new Set(hits)].slice(0, 4) });
  }
  rows.sort((a, b) => b.score - a.score);
  const enabled = [], proposed = [], skippedLow = Math.max(0, rows.length - 14);
  for (const { s, hits } of rows.slice(0, 14)) {
    const why = firstClause(s.description) || "In the library.", base = { name: s.name, why, matched: hits };
    if (s.paid) { proposed.push({ ...base, paid: s.paid, reason: "Paid: " + s.paid + ". Pyrex never turns on a paid set by itself: press On if you want it." }); continue; }
    if (!s.local) { proposed.push({ ...base, reason: "Comes from GitHub: Pyrex downloads and checks it when you press On." }); continue; }
    const pre = previewSet(cfg, s.name);
    if (!pre.ok) { proposed.push({ ...base, reason: pre.error }); continue; }
    if (pre.scan.verdict !== "clean" || enabled.length >= max) { proposed.push({ ...base, reason: pre.scan.verdict === "clean" ? "Held back so the list stays short." : pre.scan.summary }); continue; }
    if (!apply) { enabled.push({ ...base, skills: pre.skills }); continue; }
    const r = setOn(cfg, s.name, true, false, biz);
    if (r.ok) enabled.push({ ...base, skills: r.skills }); else proposed.push({ ...base, reason: r.error || "Couldn't turn it on." });
  }
  const already = L.sets.filter(s => s.on || s.viaRepo).map(s => s.name);
  return { ok: true, biz, enabled, proposed, already, looked: L.sets.length, matches: rows.length, skippedLow };
}
