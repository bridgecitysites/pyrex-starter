// Where each business saves what it creates (owner, Dec 17, 2026): ONE map (data/paths.json) that Claude Code, Codex and ChatGPT all follow.
// Reads that file only. savedWhere(repo) is the short line Pyrex puts at the start of a NEW session, so both engines start with the same paths.
import fs from "node:fs"; import path from "node:path";
import { ROOT } from "./config.mjs";

const FILE = path.join(ROOT, "data", "paths.json");
export const load = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return null; } };

// Pyrex's own folder is the key "pyrex" everywhere now (the map used the old repo name "jarvis" until the Dec 17 rename; found by Codex); the old key still reads
const ALIAS = { jarvis: "pyrex" };

// one plain sentence for the business, or "" when the map has nothing for it (a new venture, or the starter edition)
export function savedWhere(repo) {
  const m = load(), r = m && m.repos && (m.repos[repo] || m.repos[ALIAS[repo]]);
  if (!r) return "";
  const list = (r.saves || []).map(([what, where]) => `${what}: ${where}`).join("; ");
  return `Before building, find the route already used (adapt first; if you cannot use it, stop and say so): ${path.join(ROOT, "docs", "claude-routes.md")}. Where to save here (one map for every engine, docs/where-things-go.md): ${list}. Its record, where session notes go first: ${r.record}. ${m.all} `;
}

// the same map as a markdown table (docs/where-things-go.md) and as a compact list ChatGPT can hold in its instructions
export function table() {
  const m = load(); if (!m) return "";
  const rows = Object.values(m.repos).map(r => `| ${r.name} | \`${r.record}\` | ${r.saves.map(([a, b]) => `${a}: ${b}`).join("<br>")} |`);
  return ["| Business | Its record | What it saves, and where |", "|---|---|---|", ...rows].join("\n");
}
export function compact() {
  const m = load(); if (!m) return "";
  return Object.values(m.repos).map(r => `${r.name}: ${r.saves.map(([a, b]) => `${a} → ${b}`).join("; ")}.`).join("\n");
}
