// What the HUD shows, read fresh from the repos on this PC and from the vault. Real figures only:
// anything that can't be read is left out and named in `missing`.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, VAULT, REPOS, repoDir, isStarter } from "./config.mjs";
import { profile, template, publicProfile } from "./profile.mjs";
import { books } from "./ledger.mjs";
import { claudeTokens } from "./usage.mjs";
import { isClaudeTrouble } from "./engine.mjs";

const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };
const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
// dates: Saskatchewan time for the owner; the PC's own time zone in the starter edition
const skDate = (d = new Date()) => isStarter() ? d.toLocaleDateString("en-CA") : new Date(d.getTime() - 6 * 3600e3).toISOString().slice(0, 10);

function git(dir, args) {
  const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", windowsHide: true });
  return r.status === 0 ? r.stdout : null;
}

function tableRows(md, heading) {
  const i = md.indexOf(heading); if (i < 0) return [];
  const rows = [];
  for (const line of md.slice(i + heading.length).split(/\r?\n/)) {
    if (line.startsWith("## ")) break;
    if (!line.startsWith("|")) { if (rows.length && line.trim()) break; continue; }
    const cells = line.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
    if (cells.join("").replace(/[-: ]/g, "") === "") continue;
    rows.push(cells);
  }
  return rows;
}
const strip = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*|`/g, "").trim();

// "Web Forge (websites)" -> "websites"; "R&D (R-D)" -> "r-d"; "Skills Library" -> "skills-library".
function businessKey(name) {
  const m = /\(([^;)]+)/.exec(name);
  const k = (m ? m[1] : name).trim().toLowerCase().replace(/\s+/g, "-").replace(/^repo-/, "");
  return REPOS.includes(k) || k === "pyrex" ? k : null;
}

export function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text || ""); const out = {};
  if (m) for (const line of m[1].split(/\r?\n/)) { const k = line.indexOf(":"); if (k > 0 && !line.startsWith(" ")) out[line.slice(0, k).trim()] = line.slice(k + 1).trim().replace(/^"|"$/g, ""); }
  return out;
}

export function listSkills(cfg = null) {
  const dir = path.join(ROOT, ".claude", "skills"); const out = [];
  let names = []; try { names = fs.readdirSync(dir); } catch { return out; }
  for (const n of names) {
    const fm = frontmatter(read(path.join(dir, n, "SKILL.md")));
    if (!fm.name) continue;
    // Pyrex runs only its own kind of skill: a plain name (it becomes a folder and a scheduled task's name), a risk
    // tier, and no allowed-tools grant (that key would let a skill use tools without asking). Helper skills (caveman,
    // humanizer and the like) have no pyrex-risk: Claude uses them, but they aren't runs on the dashboard.
    if (!/^[a-z0-9-]{1,40}$/.test(fm.name) || !(fm["pyrex-risk"] || fm["jarvis-risk"]) || fm["allowed-tools"] || fm["allowed_tools"]) continue;
    out.push({ name: fm.name, description: fm.description || "", risk: fm["pyrex-risk"] || fm["jarvis-risk"] || "T1", scope: ({ jarvis: "pyrex" })[fm["pyrex-scope"] || fm["jarvis-scope"]] || fm["pyrex-scope"] || fm["jarvis-scope"] || "pyrex",
      panel: fm["pyrex-panel"] || fm["jarvis-panel"] || "", label: fm["pyrex-label"] || fm["jarvis-label"] || fm.name, pinned: (fm["pyrex-pinned"] || fm["jarvis-pinned"]) === "true" });
  }
  // "Customize dashboard" (cfg.pinned, up to 10, in the owner's order) wins over each skill's pyrex-pinned
  const chosen = cfg && Array.isArray(cfg.pinned) && cfg.pinned.length ? cfg.pinned.slice(0, 10) : null;
  if (chosen) for (const s of out) { s.pinned = chosen.includes(s.name); s.order = chosen.indexOf(s.name); }
  return out.sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.order ?? 0) - (b.order ?? 0) || a.label.localeCompare(b.label));
}

export function latestOutput(skill) {
  const dir = path.join(VAULT, "outputs", skill);
  let files = []; try { files = fs.readdirSync(dir).filter(f => f.endsWith(".md")).sort(); } catch { return null; }
  // the newest real report: a file that only holds Claude Code's refusal (a usage limit, billing, sign-in) isn't one
  for (let i = files.length - 1; i >= 0; i--) {
    const text = read(path.join(dir, files[i])) || "";
    if (isClaudeTrouble(text.replace(/^---[\s\S]*?---\s*/, "").trim())) continue;
    return { skill, file: path.posix.join("outputs", skill, files[i]), date: files[i].slice(0, 10), text };
  }
  return null;
}

export function jobHistory() {
  const t = read(path.join(VAULT, "receipts", "jobs.jsonl")) || "";
  return t.split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

let cache = null, cacheAt = 0;
export function snapshot(cfg, force = false) {
  if (!force && cache && Date.now() - cacheAt < 20000) return cache;
  const missing = [];
  const today = skDate(), weekAgo = new Date(Date.now() - 7 * 864e5).toISOString(), fortnightAgo = new Date(Date.now() - 14 * 864e5).toISOString();
  const days7 = [...Array(7)].map((_, i) => skDate(new Date(Date.now() - (6 - i) * 864e5)));
  const repos = [], starter0 = isStarter();
  const projectHasFolder = (k) => { const x = profile().projects.find(p => p.key === k); return !!(x && x.source && x.source.path); };
  for (const key of [...REPOS, "pyrex"]) {
    const dir = repoDir(cfg, key);
    if (key !== "pyrex" && profile().projects.some(p => p.key === key) && !projectHasFolder(key)) { repos.push({ key, present: false, chat: true }); continue; }   // known from conversation only
    if (!fs.existsSync(path.join(dir, ".git"))) {
      if (isStarter() && fs.existsSync(dir)) { repos.push({ key, present: true, last: null, commits7: null, map: null, update: null, folder: true }); continue; }   // a vault or plain folder: no git history
      missing.push(key + ": not cloned on this PC"); repos.push({ key, present: false }); continue; }
    const last = (git(dir, ["log", "-1", "--format=%cI"]) || "").trim() || null;
    const twoWeeks = git(dir, ["log", "--since=" + fortnightAgo, "--format=%cI"]);
    const stamps = twoWeeks == null ? null : twoWeeks.split("\n").filter(Boolean).map(x => Date.parse(x));
    const week = stamps == null ? null : stamps.filter(x => x >= Date.parse(weekAgo)).map(String).join("\n");
    const map = readJSON(path.join(dir, "docs", "agent-map.json")) || readJSON(path.join(dir, "shared", "agent-map.json")) || readJSON(path.join(dir, "agent-map.json"));
    const update = readJSON(path.join(dir, "updates", "latest.json"));
    repos.push({ key, present: true, last, commits7: week == null ? null : week.split("\n").filter(Boolean).length, stamps,
      map: map ? { title: map.title, basedOn: Array.isArray(map.basedOn) ? map.basedOn.join("; ") : map.basedOn,
        departments: (map.departments || []).map(d => ({ name: d.name, agents: (d.agents || []).length,
          live: (d.agents || []).filter(a => a.status === "live").length, ready: (d.agents || []).filter(a => a.status === "ready").length })) } : null,
      update });
  }
  const starter = isStarter();
  const hq = starter ? "" : read(path.join(repoDir(cfg, "hq"), "STATUS.md")) || "";
  if (!hq && !starter) missing.push("hq/STATUS.md");
  let businesses = tableRows(hq, "# Bridge City status").slice(1).filter(c => c.length >= 5)
    .map(c => ({ name: strip(c[0]), key: businessKey(strip(c[0])), stage: strip(c[1]), scoreboard: strip(c[2]), blocked: strip(c[3]), next: strip(c[4]) }));
  const openPart = hq.split("## Open items for the owner")[1] || "";
  let openItems = openPart.split(/\n## /)[0].split(/\r?\n/).map(l => /^\d+\.\s+(.*)/.exec(l.trim())).filter(Boolean).map(m => strip(m[1]));
  const wfLog = read(path.join(repoDir(cfg, "websites"), "SESSION_LOG.md")) || "";
  const scoreboard = tableRows(wfLog, "## Scoreboard").slice(1).map(c => ({ metric: strip(c[0]), count: strip(c[1] || "") }));
  const cat = read(path.join(repoDir(cfg, "skills-library"), "CATALOG.md")) || "";
  const library = { approved: Math.max(tableRows(cat, "## Approved").length - 1, 0), inbox: Math.max(tableRows(cat, "## Inbox").length - 1, 0) };
  // the starter edition: projects and what waits come from the person's own profile and boards
  let extra = null, pub = null;
  if (!starter) {   // the owner's new ventures, built with Pyrex, sit beside the Bridge City businesses
    const p = profile(); for (const x of p.projects) businesses.push({ name: x.name, key: x.key, stage: x.stage || "", scoreboard: "", blocked: x.blocked || "", next: x.next || "" });
    openItems = [...openItems, ...p.projects.flatMap(x => (x.waits || []).map(w => `${x.name}: ${w}`))];
  }
  if (starter) {
    const p = profile(); pub = publicProfile(p);
    businesses = p.projects.map(x => ({ name: x.name, key: x.key, stage: x.stage || "", scoreboard: "", blocked: x.blocked || "", next: x.next || "" }));
    openItems = p.projects.flatMap(x => (x.waits || []).map(w => `${x.name}: ${w}`));
    let open = 0, overdue = 0; const td = skDate();
    for (const x of p.projects) { const T = template(x.template || p.role), last = T.board.stages.slice(-2); for (const c of (books(x.key).crm || [])) if (!last.includes(c.stage)) { open++; if (c.nextDate && c.nextDate < td) overdue++; } }
    extra = [{ label: pub.nouns.replace(/^./, c => c.toUpperCase()) + " linked", value: p.projects.length, source: "your profile (Settings → You)" },
      { label: "Open on your boards", value: open, source: "every project's board", note: overdue ? overdue + " overdue" : "" }];
  }
  const jobs = jobHistory();
  const commits7 = repos.filter(r => r.present && r.key !== "job-finder").reduce((n, r) => n + (r.commits7 || 0), 0);
  // seven-day series for the sparklines, and last week's total for the change
  const biz = repos.filter(r => r.present && r.key !== "job-finder" && r.stamps);
  const commitSeries = days7.map(d => biz.reduce((n, r) => n + r.stamps.filter(x => skDate(new Date(x)) === d).length, 0));
  const commitsPrev = biz.reduce((n, r) => n + r.stamps.filter(x => x < Date.parse(weekAgo)).length, 0);
  for (const r of repos) delete r.stamps;
  const runSeries = days7.map(d => jobs.filter(j => j.at && !j.fix && skDate(new Date(j.at)) === d).length);
  const skills = listSkills(cfg);
  const panels = {};
  for (const s of skills) if (s.panel) { const o = latestOutput(s.name); if (o) panels[s.panel] = o; }
  const receiptsToday = (read(path.join(VAULT, "receipts", today + ".jsonl")) || "").split("\n").filter(Boolean).length;
  cache = {
    at: new Date().toISOString(), today, missing,
    edition: starter ? "starter" : "owner", profile: pub,
    vitals: { extra, commits7, waiting: openItems.length, contacted: (scoreboard.find(s => /contacted/i.test(s.metric)) || {}).count ?? null,
      researched: (scoreboard.find(s => /researched/i.test(s.metric)) || {}).count ?? null, libraryApproved: library.approved, libraryInbox: library.inbox,
      runsToday: jobs.filter(j => j.at && skDate(new Date(j.at)) === today && !j.fix).length, requestsToday: receiptsToday },
    series: { days: days7, commits: commitSeries, commitsPrev, runs: runSeries },
    tokens: claudeTokens(cfg.tokenMeter !== false),
    directives: directives(panels.directives, today),
    intel: panels.intel ? listItems(panels.intel.text, 8) : [],
    repos, businesses, openItems, library, skills, panels,
    training: training(jobs, skills)
  };
  cacheAt = Date.now();
  return cache;
}

// The week grid from his video: each skill, each day, ran or needed a fix. A skill earns a
// schedule after three clean runs by hand (our "train before scheduling" rule).
function training(jobs, skills) {
  const days = [...Array(7)].map((_, i) => skDate(new Date(Date.now() - (6 - i) * 864e5)));
  return skills.map(s => {
    const mine = jobs.filter(j => j.skill === s.name);
    const fixed = new Set(mine.filter(j => j.fix).map(j => j.id));
    const grid = days.map(d => { const js = mine.filter(j => j.at && skDate(new Date(j.at)) === d); return js.length ? (js.some(j => !j.ok || j.fix || fixed.has(j.id)) ? "fix" : "ran") : ""; });
    const clean = mine.filter(j => j.ok && !j.fix && !fixed.has(j.id)).length;
    return { skill: s.name, label: s.label, days, grid, clean, ready: clean >= 3 };
  });
}

// The first list items of a report, as plain text (for the directives checkboxes and the intel wire).
export function listItems(text, n) {
  return String(text || "").replace(/^---[\s\S]*?\n---\n/, "").split(/\r?\n/)
    .map(l => /^\s*(?:\d+[.)]|[-*])\s+(.*)/.exec(l)).filter(Boolean).map(m => strip(m[1])).filter(Boolean).slice(0, n);
}
// Today's top three from plan-today, with the ticks the owner made on the HUD (vault/daily/<date>-directives.json).
export function directivesFile(date) { return path.join(VAULT, "daily", `${date}-directives.json`); }
function directives(plan, today) {
  if (!plan) return null;
  const done = (readJSON(directivesFile(today)) || {}).done || [];
  return { date: plan.date, file: plan.file, stale: plan.date !== today, items: listItems(plan.text, 3).map((t, i) => ({ text: t, done: done.includes(i) })) };
}

export function invalidate() { cache = null; }
