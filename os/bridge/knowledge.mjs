// The library's knowledge shelf, from inside Pyrex (owner, Dec 9): tips, rules of thumb and ways of working the library
// has collected from videos and posts (skills-library/knowledge/*.md). Those are not skills, so the skill picker never saw
// them. This reads the topic files (read-only), pulls out each "### title" entry with its Essence, Keywords, Fits and
// Source lines, and searches them for a business and the owner's words. Nothing here is an instruction: entries are
// shown as reference, and "Use in session" only puts a brief in the talk bar for the owner to send.
import fs from "node:fs";
import path from "node:path";
import { libraryDir } from "./shelf.mjs";

// which "Fits" tags in the library's entries belong to which business here
const FITS = { websites: ["web"], "e-commerce": ["ecom"], marketing: ["agency"], clipping: ["clipping"], "3d-model-house-tour": ["web", "clipping"], "r-d": ["ops"], pyrex: ["ops"], hq: ["ops"] };
const SKIP = new Set(["README.md", "creators.md"]);
const STOP = new Set("a an and any are as at be by can do does for from get have how i in is it its know of on or our please that the this to we what with you tips tricks tip knowledge about library skills".split(" "));
const words = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9&\- ]+/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
const field = (lines, name) => { const i = lines.findIndex(l => l.startsWith(`- **${name}:**`)); return i < 0 ? "" : lines[i].replace(`- **${name}:**`, "").trim(); };

let cache = { dir: "", at: 0, entries: [] };
function load(cfg) {
  const dir = path.join(libraryDir(cfg), "knowledge");
  if (cache.dir === dir && Date.now() - cache.at < 60e3) return cache.entries;
  const entries = []; let files = [];
  try { files = fs.readdirSync(dir).filter(f => f.endsWith(".md") && !SKIP.has(f)); } catch { /* no knowledge shelf here (a starter without it) */ }
  for (const f of files) {
    let text = ""; try { text = fs.readFileSync(path.join(dir, f), "utf8"); } catch { continue; }
    const topic = (/^#\s+(.+)$/m.exec(text) || [, f])[1].split(":")[0].trim();
    for (const block of text.split(/^### /m).slice(1)) {
      const lines = block.split(/\r?\n/), title = lines[0].trim(); if (!title) continue;
      const fits = field(lines, "Fits").toLowerCase().replace(/\([^)]*\)/g, " ").split(/[.;]/)[0].split(/[,\s]+/).filter(Boolean);
      const src = field(lines, "Source"), mark = (/[🟢🟡🔴]/u.exec(src) || [""])[0];
      entries.push({ file: f, topic, title, essence: field(lines, "Essence").slice(0, 320), keywords: field(lines, "Keywords").slice(0, 300), fits, source: src.slice(0, 160), check: field(lines, "Check before use").slice(0, 240), mark });
    }
  }
  cache = { dir, at: Date.now(), entries }; return entries;
}

export function searchKnowledge(cfg, biz, q, limit = 8) {
  const all = load(cfg); if (!all.length) return { ok: true, count: 0, total: 0, results: [], note: "This library has no knowledge shelf here." };
  const mine = FITS[biz] || [], qw = [...new Set(words(q))];
  const rows = [];
  for (const e of all) {
    const own = e.fits.some(x => mine.includes(x)), every = e.fits.includes("all");
    const title = e.title.toLowerCase(), hay = (e.essence + " " + e.keywords).toLowerCase(), topic = e.topic.toLowerCase();
    let hit = 0; for (const w of qw) hit += title.includes(w) ? 3 : topic.includes(w) ? 2 : hay.includes(w) ? 2 : 0;
    if (qw.length && !hit) continue;                       // a question needs a real match
    const score = hit + (own ? 3 + Math.max(0, 4 - e.fits.length) : every ? 1 : 0);   // a note made for this business ranks above one for everybody
    if (!qw.length && !own && !every) continue;             // browsing a business: its own tags (and "all")
    rows.push({ e, score });
  }
  rows.sort((a, b) => b.score - a.score);
  return { ok: true, total: all.length, count: rows.length, results: rows.slice(0, limit).map(r => r.e) };
}
