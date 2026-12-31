// OUR ENDEAVOURS (owner, Dec 26): what the Lantern knows about our work, so it can guide a search instead of only matching words.
// data/endeavours.json is read from the repos by tools/endeavours.py: each business's stage, blocker and next action (HQ), its agent map
// (the `planned` agents are its gaps), the plugins it really has on, what its Lessons department has learned, and what we did lately.
//
// It GUIDES and never filters (the owner's rule for this): a skill that fits nothing we do is still shown, tagged "outside our current work".
//   fit:    which businesses a skill could serve, and why (words, never a model: text inside a description can't steer it);
//   needs:  which open gap or next action it answers (a `planned` agent, or the business's next action);
//   notes:  which of our rules it will meet (data/floor.json), as a heads-up for the owner, never as an approval or a block;
//   boost:  a small push in the shelf's order for what fits, applied after the matching, so what matches never changes.
// Starter editions have no data/ and get an empty view. Nothing here reads outside data/ and nothing is written.
import fs from "node:fs";
import path from "node:path";
import { ROOT, isStarter } from "./config.mjs";
import { PROFILE } from "./skillprofile.mjs";

const FILE = () => path.join(ROOT, "data", "endeavours.json");
const FLOOR = () => path.join(ROOT, "data", "floor.json");
const readJSON = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

const STOP = new Set(("a an and are as at be by can do does for from get go good has have how i in into is it its me my need of on or our out per please some that the their them this to up us use want way we what when which will with you your " +
  "skill skills find best better make agent agents each one check checks write writes plan plans draft drafts owner owners business businesses work works workflow new item items thing things day week month year before after every never always only also than then there these those about over under more most any all").split(" "));
const stem = (w) => w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
export const toks = (t) => [...new Set((String(t || "").toLowerCase().match(/[a-z0-9][a-z0-9+#.-]*/g) || []).map(w => stem(w.replace(/[.-]+$/, ""))).filter(w => w.length >= 3 && !STOP.has(w)))];
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// the word itself or with a short ending (photo → photos, clip → clipping), never a longer word ("product" ≠ "productivity")
const startsWord = (hay, w) => new RegExp(`(^|[^a-z0-9])${esc(w)}[a-z]{0,4}([^a-z]|$)`).test(hay);
const hasTerm = (hay, t) => t.length <= 3 ? hay.includes(" " + t + " ") : hay.includes(t);

// which hand-kept keyword list (skillprofile.mjs) belongs to which block; Bridge City Studio is websites, Meta ads, email and automation
const PROFILE_OF = { websites: ["websites"], "e-commerce": ["e-commerce"], marketing: ["marketing"], clipping: ["clipping"], "r-d": ["r-d"], "3d-model-house-tour": ["3d-model-house-tour"], pyrex: ["pyrex"], "bridge-city-studio": ["websites", "marketing"] };
// words for the businesses skillprofile.mjs has no list for (written from HQ's rows and hq/businesses on 2026-12-26; the businesses with an agent map also get words from it)
const EXTRA = {
  cozy: ["event", "events", "ticket", "tickets", "eventbrite", "sponsor", "sponsorship", "promoter", "venue", "nightlife", "party", "partner", "poster", "flyer", "instagram", "social", "community", "prospect"],
  "bridge-city-studio": ["automation", "email", "meta ads", "small business", "pricing", "invoice", "bookkeeping", "crm", "booking", "google business", "instagram", "highlights", "stories"],
  "3d-model-house-tour": ["tour", "virtual tour", "listing", "capture", "reconstruction", "splat"],
  "ai-influencer": ["influencer", "persona", "ai video", "avatar", "lip sync", "character", "tiktok", "reels", "shorts", "brand deal", "voice"],
  "happy-paws": ["dog", "pet", "booking", "route", "dispatch", "van", "gym", "member", "scheduling", "reminder", "text message"],
  "skills-library": ["library", "catalog", "scan", "review", "skill", "plugin"],
};
const TOOLING = new Set(["pyrex", "skills-library"]);
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

let cache = { mt: -1, model: null };
function build(j) {
  const biz = (j.businesses || []).map(b => ({ ...b }));
  // derived vocabulary: the words each business's own agent map uses (its name, what it is, its departments and agents), weighted by how few
  // other businesses use them. HQ's stage and next-action text isn't used here: it carries names, dates and chatter, not what the business does.
  const WORD = /^[a-z][a-z-]{3,}$/, NOISE = new Set("claude forge gen operation side base eleven middle leave built tested researched first phase done name decide approval drafted sent local worth option options quality owner stop end run runs ready live planned each every then.".split(" "));
  const tf = biz.map(b => {
    const m = new Map(), add = (text, w) => { for (const t of toks(text)) if (WORD.test(t) && !NOISE.has(t)) m.set(t, (m.get(t) || 0) + w); };
    add(b.name, 3); add(b.what, 1);
    for (const d of b.departments || []) { add(d.name, 2); for (const a of d.agents || []) { add(a.name, 1); add(a.job, .5); } }
    return m;
  });
  const df = new Map(); for (const m of tf) for (const t of m.keys()) df.set(t, (df.get(t) || 0) + 1);
  const N = Math.max(1, tf.filter(m => m.size).length);
  biz.forEach((b, i) => {
    const own = [];
    for (const [t, f] of tf[i]) { const d = df.get(t) || 1; if (d > Math.max(2, N * .4)) continue; own.push([t, Math.max(.3, Math.min(1, Math.log((N + 1) / d) * .45 * Math.min(1.5, .5 + .25 * f)))]); }
    own.sort((a, c) => c[1] - a[1]);
    b.vocab = new Map(own.slice(0, 70));
    b.profile = [...new Set([...(PROFILE_OF[b.key] || []).flatMap(k => PROFILE[k] || []), ...(EXTRA[b.key] || [])])];
  });
  // needs: each `planned` agent is a gap, and each business's next action is what it needs most right now
  const needs = [];
  for (const b of biz) {
    for (const d of b.departments || []) for (const a of d.agents || []) if (a.status === "planned") {
      const w = toks(`${a.name} ${a.job}`); if (w.length >= 2) needs.push({ id: `${b.key}:${slug(d.name)}:${slug(a.name)}`, biz: b.key, bizName: b.name, kind: "gap", dept: d.name, name: a.name, job: a.job, words: w });
    }
    const na = b.hq && b.hq.next_action, w = toks(na); if (w.length >= 2) needs.push({ id: `${b.key}:next`, biz: b.key, bizName: b.name, kind: "next", dept: "Next action", name: "Next action", job: clean(na, 200), words: w });
  }
  const ndf = new Map(); for (const n of needs) for (const w of n.words) ndf.set(w, (ndf.get(w) || 0) + 1);
  for (const n of needs) n.words = n.words.filter(w => (ndf.get(w) || 1) <= 4);   // a word in many gaps ("client", "report") doesn't tell them apart
  return { biz, needs: needs.filter(n => n.words.length >= 2), built_at: j.built_at, warnings: j.warnings || [] };
}
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

export function model() {
  if (isStarter()) return null;
  let mt = -1; try { mt = fs.statSync(FILE()).mtimeMs; } catch { cache = { mt: -1, model: null }; return null; }
  if (cache.mt === mt) return cache.model;
  const j = readJSON(FILE()); const m = j && Array.isArray(j.businesses) ? build(j) : null;
  cache = { mt, model: m, raw: j }; return m;
}

// ---------- heads-up from our rules (data/floor.json is where each rule's source is kept) ----------
const WATCH = [
  { id: "posting", re: /\b(auto-?post\w*|post(s|ing)? (to|on|for) |publish(es|ing|er)?\b|schedul\w+ (posts?|content|videos?)|content calendar publish|social (poster|scheduler))/i, say: "It can post for us. Our rule: nothing public goes out without your OK." },
  { id: "outreach", re: /\b(cold (email|outreach|call|dm)s?|outreach|send(s|ing)? (emails?|messages?|dms?|texts?|sms)|email sequence|dm automation|auto-?reply|mass (email|dm))/i, say: "It can contact people. Our rule: nothing goes to a real business until you say send (and email follows CASL)." },
  { id: "ads", re: /\b(ad accounts?|meta ads|facebook ads|google ads|ads manager|campaign (launch|manager)|media buy\w*|budget (changes?|optimi[sz]\w*))/i, say: "It touches ad accounts. Our rule: read-only first, one budget change a day, and you approve every launch." },
  { id: "accounts", re: /\b(log ?in|passwords?|credentials?|cookies?|api keys?|oauth|sign[- ]?up for)\b/i, say: "It needs logins or keys. Our rule: Claude never types a password or connects an account; you do that." },
  { id: "ai-label", re: /\b(ai (avatars?|influencers?|personas?|actors?|presenters?|voices?|models?)|deepfake|synthetic (voice|person|customer)s?|virtual (influencer|presenter|try-?on)|ugc)\b/i, say: "It makes AI people or voices. Our rule: label realistic AI as AI, and never show AI customers as real buyers." },
  { id: "honest", re: /\b(fake (reviews?|testimonials?)|countdown timers?|fake urgency|social proof (popups?|notifications?)|review generator)/i, say: "Honest claims only: no invented reviews, sales counts or countdown timers." },
  { id: "views", re: /\b(buy(ing)? views|view[- ]?bots?|follower (bots?|growth hack)|multi-?account|account farms?)/i, say: "View-buying, bots and account farms are out for us (Clipping's rule)." },
];
const LICENCE = /non-?commercial|personal use only|no licen[cs]e named/i;
const PAID = /\bpaid\b|\bsubscription\b|\bcredits?\b|\bper (month|use|seat)\b|\$\s?\d/i;

export function notesFor({ name, what, cost, signals, kind, verdict }) {
  const text = ` ${name} ${what} `, F = readJSON(FLOOR()) || { rules: [] }, rule = (id) => (F.rules || []).find(r => r.id === id);
  const out = [];
  for (const w of WATCH) if (w.re.test(text)) { const r = rule(w.id); out.push({ id: w.id, text: w.say, file: r ? r.file : "" }); }
  if (PAID.test(String(cost || "")) && !/^free\b/i.test(String(cost))) out.push({ id: "paid", text: "Paid: say so first, then wait for your OK before any sign-up, key, credits or install.", file: "skills-library/CLAUDE.md" });
  if (LICENCE.test(`${signals || ""} ${what || ""}`)) out.push({ id: "licence", text: "Read its licence before any paid client work: a non-commercial or missing licence ruled tools out in Clipping, 3D House Tours and Web Forge.", file: "r-d/lessons/cross-business.md (pattern 2)" });
  return out.slice(0, 3);
}

// ---------- fit ----------
export function fitFor(item, { limit = 3 } = {}) {
  const m = model(); if (!m) return null;
  const name = ` ${String(item.name || "").split("/").pop().replace(/-/g, " ").toLowerCase()} `, what = ` ${String(item.what || "").toLowerCase()} `;
  const nameFull = String(item.name || "").toLowerCase().replace(/-/g, " "), whatFull = String(item.what || "").toLowerCase();
  const fits = [];
  for (const b of m.biz) {
    if (TOOLING.has(b.key)) continue;   // Pyrex and the library are made of skills, so every skill would "fit" them: they are listed as ours, not as a fit
    let s = 0, nameHit = false; const why = [];
    for (const t of b.profile) { const inN = hasTerm(name, t), inW = hasTerm(what, t); if (inN || inW) { const w = inN ? 2 : 1; s += w; nameHit = nameHit || inN; why.push([t.trim(), w]); } }
    for (const [t, wt] of b.vocab) { const inN = startsWord(nameFull, t), inW = startsWord(whatFull, t); if (inN || inW) { const w = (inN ? 2 : 1) * wt; s += w; nameHit = nameHit || inN; why.push([t, w]); } }
    const roots = new Set(why.map(x => stem(x[0].split(" ")[0])));
    if (s >= 3 && (roots.size >= 2 || (nameHit && s >= 3))) fits.push({ key: b.key, name: b.name, group: b.group, score: Math.round(s * 10) / 10, why: [...new Map(why.sort((a, c) => c[1] - a[1]).map(x => [stem(x[0].split(" ")[0]), x[0]])).values()].slice(0, 3) });
  }
  // a skill already switched on in a business's own settings fits it for certain (and one switched on in most of them is general: it fits everything, so it is never "outside")
  const slugOf = String(item.name || "").split("/").pop().toLowerCase().replace(/\s*\(.*$/, "").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  const on = slugOf ? m.biz.filter(b => !TOOLING.has(b.key) && (b.enabled || []).includes(slugOf)) : [];
  const general = on.length >= 5;
  if (!general) for (const b of on) { const f = fits.find(x => x.key === b.key); if (f) { f.score = Math.max(f.score, 99); f.on = true; } else fits.push({ key: b.key, name: b.name, group: b.group, score: 99, why: ["already on there"], on: true }); }
  fits.sort((a, c) => c.score - a.score);
  const base = Math.max(0, ...fits.filter(x => !x.on).map(x => x.score));
  for (let i = fits.length - 1; i >= 0; i--) if (!fits[i].on && fits[i].score < base * .5) fits.splice(i, 1);   // only the businesses that fit about as well as the best one
  const hay = `${nameFull} ${whatFull}`, answers = [];
  for (const n of m.needs) {
    const hit = n.words.filter(w => startsWord(hay, w)); const need = Math.max(2, Math.ceil(n.words.length * .5));
    if (hit.length >= need) answers.push({ id: n.id, biz: n.biz, bizName: n.bizName, kind: n.kind, dept: n.dept, name: n.name, job: n.job, hit: hit.slice(0, 4), cover: hit.length / n.words.length });
  }
  answers.sort((a, c) => c.cover - a.cover);
  const top = fits.slice(0, limit), ans = answers.slice(0, 2);
  return { fits: top, answers: ans, notes: notesFor(item), general, outside: !general && !top.length && !ans.length };
}
// the shelf's order gets a small push for what fits and what fills a gap; matching and counts are untouched
export function boost(f) { return f ? Math.min(1.5, (f.fits[0] ? Math.min(.9, f.fits[0].score / 12) : 0) + (f.answers.length ? .6 : 0)) : 0; }

// ---------- small helpers for lantern.mjs ----------
export const stamp = () => { const m = model(); return m ? String(cache.mt) : ""; };
export const keys = () => { const m = model(); return m ? m.biz.map(b => b.key) : []; };
export function glance() {
  const m = model(); if (!m) return { ok: false };
  return { ok: true, built_at: m.built_at || "", businesses: m.biz.filter(b => !TOOLING.has(b.key)).length, gaps: m.needs.filter(n => n.kind === "gap").length, warnings: m.warnings.length };
}

// ---------- the page's view ----------
export function overview() {
  const m = model(); if (!m) return { ok: false, note: isStarter() ? "This edition has no view of the owner's businesses." : "data/endeavours.json isn't here yet. Run: python3 -I tools/endeavours.py --root <repos folder>" };
  const raw = cache.raw || {};
  return {
    ok: true, built_at: raw.built_at, built_from: raw.built_from || [], about: raw.about || "", warnings: raw.warnings || [],
    businesses: m.biz.map(b => ({ key: b.key, name: b.name, group: b.group, lib: b.lib, read: b.read, carried_from: b.carried_from || "", what: b.what || "", hq: b.hq || null, agents: b.agents || null, agent_map: b.agent_map || null,
      enabled: b.enabled || [], skills_named: b.skills_named || [], not_taken: b.not_taken || [], lessons: b.lessons || null,
      gaps: m.needs.filter(n => n.biz === b.key).map(n => ({ id: n.id, kind: n.kind, dept: n.dept, name: n.name, job: n.job, ask: n.words.slice(0, 5).join(" ") })) })),
    patterns: raw.patterns || { items: [] }, recent: raw.recent || { items: [] },
    rules: ((readJSON(FLOOR()) || {}).rules || []).map(r => ({ id: r.id, rule: r.rule, file: r.file })),
  };
}
