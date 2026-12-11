// The whole skills library, linked into Pyrex (owner, Dec 3, 23:23): every section of the library's CATALOG.md,
// the unreviewed index, and which business uses which skill (each repo's .claude/settings.json, its own
// .claude/skills, and the catalog's "In use by projects" table). Read-only; installing stays the owner's call.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { repoDir, ROOT } from "./config.mjs";
import { skills } from "./business.mjs";

const SECTIONS = { "Approved": "approved", "In use by projects": "inuse", "Inbox": "inbox", "Tools and services": "tools", "Software we own": "software", "Skipped": "skipped" };
const USERS = [["pyrex", "Pyrex"], ["websites", "Website creation"], ["marketing", "Marketing agency"], ["e-commerce", "E-commerce"], ["clipping", "Clipping"], ["r-d", "R&D"], ["3d-model-house-tour", "3D House Tours"], ["hq", "HQ"]];
const strip = (s) => String(s || "").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1").replace(/`/g, "").replace(/\*\*/g, "").trim();
const link = (s) => { const m = /\]\((https?:[^)\s]+)\)/.exec(String(s || "")); return m ? m[1] : ""; };
const key = (s) => strip(s).toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").replace(/@.*$/, "").trim().replace(/\s+/g, "-");

function tables(md) {
  const out = {}; let sec = null, head = null;
  for (const line of md.split(/\r?\n/)) {
    const h = /^##\s+(.*)/.exec(line);
    if (h) { sec = SECTIONS[h[1].trim()] || null; head = null; if (sec) out[sec] = []; continue; }
    if (!sec || !/^\|/.test(line)) { if (!/^\|/.test(line)) head = head && line.trim() ? head : head; continue; }
    const cells = line.replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map(c => c.trim());
    if (!head) { head = cells.map(c => c.toLowerCase()); continue; }
    if (cells.every(c => /^:?-+:?$/.test(c))) continue;
    const row = {}; head.forEach((h2, i) => { row[h2] = cells[i] || ""; });
    out[sec].push(row);
  }
  return out;
}

let cache = { at: 0, data: null };
export function library(cfg, fresh) {
  if (!fresh && cache.data && Date.now() - cache.at < 60000) return cache.data;
  const dir = repoDir(cfg, "skills-library");
  let md = ""; try { md = fs.readFileSync(path.join(dir, "CATALOG.md"), "utf8"); } catch { return { missing: true, dir }; }
  const t = tables(md);
  // who uses what
  const usage = {};   // skill key -> Set of user keys
  const add = (k, u) => { if (!k) return; (usage[k] ||= new Set()).add(u); };
  const perUser = {};
  for (const [u, name] of USERS) {
    const d = u === "pyrex" ? ROOT : repoDir(cfg, u);
    if (!d || !fs.existsSync(d)) continue;
    const s = skills(d); perUser[u] = { name, plugins: s.plugins.map(p => p.name), local: s.local, agents: s.agents, mcp: s.mcp };
    for (const p of s.plugins) add(key(p.name), u);
    for (const l of s.local) add(key(l), u);
  }
  for (const r of t.inuse || []) for (const p of String(r.project || "").split(/[,;]\s*/)) add(key(r.skill), ({ jarvis: "pyrex" })[p.trim()] || p.trim());
  const rows = (sec, nameCol) => (t[sec] || []).map(r => {
    const name = strip(r[nameCol] || r.name || r.skill || "");
    return { name, key: key(name), what: strip(r["what it does"] || r.why || ""), projects: strip(r.projects || r.project || ""), cost: strip(r.cost || ""),
      verdict: strip(r.verdict || r["verdict so far"] || ""), install: strip(r.install || ""), kind: strip(r.kind || ""), reviewed: strip(r.reviewed || r.found || ""),
      link: link(r.source || r.link || r["what it does"] || ""), usedBy: [...(usage[key(name)] || [])] };
  });
  // the unreviewed index: one file per source, with its count
  let index = [];
  try { const ir = fs.readFileSync(path.join(dir, "index", "README.md"), "utf8");
    index = tables("## Approved\n" + ir.split(/\n(?=\|)/).slice(1).join("\n")).approved.map(r => ({ file: strip(r.file), source: strip(r.source), link: link(r.source), count: Number(strip(r.skills)) || 0 })); } catch {}
  const g = spawnSync("git", ["-C", dir, "log", "-1", "--format=%cI"], { encoding: "utf8", windowsHide: true });
  const data = { dir: "skills-library", updated: (g.stdout || "").trim().slice(0, 10), users: USERS.filter(([u]) => perUser[u]).map(([u, n]) => ({ key: u, name: n })), perUser,
    approved: rows("approved", "skill"), inuse: rows("inuse", "skill"), inbox: rows("inbox", "name"), tools: rows("tools", "name"), software: rows("software", "name"), skipped: rows("skipped", "name"),
    index, indexTotal: index.reduce((n, i) => n + i.count, 0), source: "skills-library/CATALOG.md, index/README.md, and each repo's .claude/settings.json and .claude/skills" };
  cache = { at: Date.now(), data };
  return data;
}
