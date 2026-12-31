// The Forge: where the owner works on a business (owner, Dec 4). The work itself happens in real Claude Code
// sessions (terminal tabs, terms.mjs) inside that business's repo, under that repo's own CLAUDE.md and Claude
// Code's own permission prompts. This file only reads what changed (git status and diffs, read-only) and keeps
// the owner's work orders in the vault. Job-finder is personal and never opens here.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { REPOS, repoDir, VAULT } from "./config.mjs";

import { cozyClient } from "./studio.mjs";

const FORGE_REPOS = { includes: (k) => [...REPOS.filter(r => r !== "job-finder"), "pyrex"].includes(k) };   // live: the starter edition's list changes as projects are linked
const ordersFile = () => path.join(VAULT, "forge", "orders.json");
const git = (dir, args) => { const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", windowsHide: true, maxBuffer: 8 * 1024 * 1024 }); return r.status === 0 ? r.stdout : ""; };

export function forgeDir(cfg, key) {
  if (!FORGE_REPOS.includes(key) && !(key === "cozy" && cozyClient(cfg))) return null;
  const d = repoDir(cfg, key); return d && fs.existsSync(path.join(d, ".git")) ? d : null;
}

// what changed in a repo: branch, ahead/behind, each changed file, and the last commits
export function changes(cfg, key) {
  const dir = forgeDir(cfg, key); if (!dir) return { missing: true };
  const st = git(dir, ["status", "--porcelain=v1", "-b", "-uall"]).split(/\r?\n/).filter(Boolean);
  const head = (st[0] || "").replace(/^## /, "");
  const m = /^(\S+?)(?:\.\.\.(\S+))?(?: \[(?:ahead (\d+))?(?:, )?(?:behind (\d+))?\])?$/.exec(head) || [];
  const files = st.slice(1).slice(0, 300).map(l => ({ code: l.slice(0, 2), path: l.slice(3).replace(/^"|"$/g, "").replace(/^.* -> /, "") }))
    .map(f => ({ ...f, kind: f.code === "??" ? "new" : f.code.includes("D") ? "deleted" : f.code.includes("A") ? "added" : f.code.includes("R") ? "renamed" : "changed", staged: f.code[0] !== " " && f.code[0] !== "?" }));
  const stat = git(dir, ["diff", "--shortstat", "HEAD"]).trim();
  const log = git(dir, ["log", "-8", "--format=%h%x09%cI%x09%s"]).split(/\r?\n/).filter(Boolean).map(l => { const [hash, at, ...s] = l.split("\t"); return { hash, at: at.slice(0, 16).replace("T", " "), text: s.join("\t").slice(0, 160) }; });
  return { repo: key, branch: m[1] || head, upstream: m[2] || "", ahead: Number(m[3] || 0), behind: Number(m[4] || 0), files, stat, log, total: st.length - 1 };
}

// one file's diff; only for a file git lists as changed (so no path outside the repo can be read)
export function diff(cfg, key, rel) {
  const dir = forgeDir(cfg, key); if (!dir) return { error: "No such repo." };
  const c = changes(cfg, key); const f = c.files.find(x => x.path === rel);
  if (!f) return { error: "That file has no changes." };
  let text;
  if (f.kind === "new") {
    const full = path.resolve(dir, rel);
    if (!full.startsWith(path.resolve(dir) + path.sep)) return { error: "Outside the repo." };
    try { const st = fs.statSync(full); text = st.size > 200000 ? "(a new file, too big to show here)" : "(new file)\n" + fs.readFileSync(full, "utf8").split(/\r?\n/).map(l => "+" + l).join("\n"); }
    catch { text = "(can't read it)"; }
  } else text = git(dir, ["diff", "HEAD", "--", rel]) || "(no difference against the last commit)";
  return { path: rel, kind: f.kind, text: text.slice(0, 150000) };
}

// the owner's work orders: added, ticked and removed only from the Forge's buttons
export function orders() { try { return JSON.parse(fs.readFileSync(ordersFile(), "utf8")); } catch { return []; } }
export function orderAction(b) {
  const list = orders(); const act = String(b.action || "");
  if (act === "add") {
    const text = String(b.text || "").trim().slice(0, 400), biz = String(b.biz || "");
    if (!text || !FORGE_REPOS.includes(biz)) return { ok: false, error: "Pick a business and say what to do." };
    list.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), biz, text, done: false, at: new Date().toISOString() });
  } else if (act === "done" || act === "undo") { const o = list.find(x => x.id === b.id); if (!o) return { ok: false, error: "No such order." }; o.done = act === "done"; o.doneAt = o.done ? new Date().toISOString() : null; }
  else if (act === "remove") { const i = list.findIndex(x => x.id === b.id); if (i < 0) return { ok: false, error: "No such order." }; list.splice(i, 1); }
  else return { ok: false, error: "Unknown action." };
  fs.mkdirSync(path.dirname(ordersFile()), { recursive: true });
  fs.writeFileSync(ordersFile(), JSON.stringify(list.slice(0, 300), null, 2));
  return { ok: true, orders: list };
}
