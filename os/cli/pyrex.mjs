#!/usr/bin/env node
// The second front door: Pyrex from any terminal (and from Windows Task Scheduler).
//   pyrex ask "what's waiting on me?"     pyrex run morning-page     pyrex run business-update --repo websites
//   pyrex status                          pyrex open websites
// It talks to the running Bridge. For `run`, if the Bridge isn't up (a scheduled run at 6:45),
// it runs the skill itself with the same rules and waits for it to finish.
import { loadConfig, saveConfig } from "../bridge/config.mjs";

const cfg = loadConfig();
const [cmd, ...rest] = process.argv.slice(2);
const flag = (name) => { const i = rest.indexOf("--" + name); return i >= 0 ? rest.splice(i, 2)[1] : null; };
const base = `http://127.0.0.1:${cfg.port}`;
const api = (p, body) => fetch(base + p, { method: body ? "POST" : "GET", headers: { "x-pyrex-token": cfg.token, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
const up = () => fetch(base + "/api/ping").then(r => r.ok).catch(() => false);

async function main() {
  if (!cmd || cmd === "help") {
    console.log('pyrex ask "<request>" | run <skill> [--repo <key>] [--args "<what>"] | status | open [repo] | doctor | update-self | config key=value'); return;
  }
  if (cmd === "config") {           // pyrex config workspace=D:\\repos voice.python=C:\\...\\python.exe
    for (const kv of rest) { const i = kv.indexOf("="); if (i < 1) continue; const [k, v] = [kv.slice(0, i), kv.slice(i + 1)];
      if (k.startsWith("voice.")) cfg.voice[k.slice(6)] = v; else if (["workspace", "engine", "quickModel", "workModel", "chatModel", "hotkey", "hudScreen", "termPython"].includes(k)) cfg[k] = v;
      else if (k === "tokenMeter") cfg[k] = v !== "false"; }
    saveConfig(cfg); console.log(`Saved os/config.json (port ${cfg.port}, workspace ${cfg.workspace})`); return;
  }
  if (cmd === "update-self") {      // Start Pyrex runs this before it starts the bridge; the bridge's Update button runs it too. One JSON line, never an error exit.
    const { updateCopy } = await import("../bridge/selfupdate.mjs"); const { ROOT } = await import("../bridge/config.mjs");
    console.log(JSON.stringify(updateCopy(ROOT, { keepEdits: rest.includes("--keep-edits") }))); return;
  }
  const live = await up();
  if (cmd === "doctor") {
    const { doctor } = await import("../bridge/doctor.mjs");
    const r = await doctor(cfg, { bridgeUp: live }); const mark = { ok: "ok  ", warn: "note", bad: "FIX " };
    for (const c of r.checks) console.log(`${mark[c.level]} ${c.name}: ${c.result}${c.fix ? "\n     -> " + c.fix : ""}`);
    console.log(r.bad ? `\n${r.bad} problem(s) to fix.` : "\nEverything that matters works."); process.exitCode = r.bad ? 1 : 0; return;
  }
  if (cmd === "ask") {
    if (!live) return console.log("Pyrex isn't running. Start it from the Pyrex shortcut.");
    const r = await api("/api/ask", { text: rest.join(" "), via: "cli" }); console.log(`[tier ${r.tier}] ${r.text}`); return;
  }
  if (cmd === "status") {
    if (!live) return console.log("Pyrex isn't running.");
    const s = await api("/api/state"); const v = s.vitals;
    console.log(`Waiting on you: ${v.waiting}. Commits, 7 days: ${v.commits7}. Web Forge contacted: ${v.contacted}. Runs today: ${v.runsToday}.`);
    for (const j of s.jobs.slice(-5)) console.log(`  ${j.status.padEnd(16)} ${j.label}`); return;
  }
  if (cmd === "open") {
    if (!live) return console.log("Pyrex isn't running.");
    const r = await api("/api/terminal", { repo: rest[0] || "pyrex" }); console.log(r.ok ? "Opened." : r.error); return;
  }
  if (cmd === "run") {
    const repo = flag("repo"), args = flag("args") || "";
    const skill = rest.join(" ");
    if (live) { const r = await api("/api/skills/run", { skill, repo, args, via: "cli" }); console.log(r.ok ? `${r.job.label}: ${r.job.status}` : r.error); return; }
    const { startSkill, onJobEvent } = await import("../bridge/jobs.mjs");
    const r = startSkill(cfg, skill, { repo, args, via: "schedule" });
    if (!r.ok) { console.log(r.error); process.exitCode = 1; return; }
    if (r.job.status !== "queued" && r.job.status !== "running") { console.log(`${r.job.label}: ${r.job.status}. ${r.job.note || ""}`); return; }
    await new Promise(resolve => onJobEvent(j => { if (j.id === r.job.id && ["done", "failed", "cancelled"].includes(j.status)) { console.log(`${j.label}: ${j.status}${j.outputFile ? " -> vault/" + j.outputFile : ""}`); resolve(); } }));
    return;
  }
  console.log("Unknown command. Try: pyrex help");
}
main().catch(e => { console.error(String(e.message || e)); process.exitCode = 1; });
