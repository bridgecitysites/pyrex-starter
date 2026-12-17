// Tier 3: skill runs. Each run is a job: gated by its risk tier, run headless by the engine,
// its report saved to the vault, and a receipt written for every step.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, VAULT, repoDir, isStarter, REPOS } from "./config.mjs";
import { runHeadless, gitRun, ensureDir, today } from "./engine.mjs";
import { whyText } from "./selfupdate.mjs";
import { listSkills, invalidate, jobHistory } from "./state.mjs";

export const jobs = new Map();
const listeners = new Set();
export function onJobEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(job) { for (const fn of listeners) fn(publicJob(job)); }

export function publicJob(j) {
  const { kill, ...rest } = j;
  return { ...rest, events: (j.events || []).slice(-12) };
}

export function receipt(entry) {
  const dir = ensureDir(path.join(VAULT, "receipts"));
  fs.appendFileSync(path.join(dir, today() + ".jsonl"), JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
}

export function findSkill(name) {
  const n = String(name || "").toLowerCase().trim().replace(/\s+skill$/, "");
  const all = listSkills();
  return all.find(s => s.name === n) || all.find(s => s.label.toLowerCase() === n)
    || all.find(s => n && (s.name.includes(n.replace(/\s+/g, "-")) || s.label.toLowerCase().includes(n)));
}

export function startSkill(cfg, name, { repo = null, args = "", via = "hud" } = {}) {
  const skill = findSkill(name);
  if (!skill) return { ok: false, error: `No skill called "${name}". Open Browse skills to see them all.` };
  if (skill.scope === "business" && !repo) return { ok: false, error: `${skill.label} needs a ${isStarter() ? "project" : "business"}. Say which one.` };
  if (repo && repo !== "pyrex" && !REPOS.includes(repo)) return { ok: false, error: `Pyrex doesn't follow a ${isStarter() ? "project" : "repo"} called "${repo}".` };
  if (skill.scope !== "pyrex" && skill.scope !== "business") repo = skill.scope;
  const id = crypto.randomBytes(5).toString("hex");
  const job = { id, skill: skill.name, label: skill.label + (repo ? " · " + repo : ""), repo, args, via, risk: skill.risk,
    status: "queued", created: new Date().toISOString(), events: [] };
  jobs.set(id, job);
  if (skill.risk === "T3") { job.status = "prepare-only"; job.note = "T3 work is never run by Pyrex. Open a terminal and do it with Claude, then you take the outside step."; }
  else if (skill.risk === "T2" && cfg.mode !== "trusted") { job.status = "waiting-approval"; job.note = "T2: changes a plan or a repo. Approve it here to run."; }
  receipt({ kind: "job-created", id, skill: skill.name, repo, risk: skill.risk, status: job.status, via });
  emit(job);
  if (job.status === "queued") execute(cfg, job);
  return { ok: true, job: publicJob(job) };
}

export function decide(cfg, id, choice) {
  const job = jobs.get(id);
  if (!job || job.status !== "waiting-approval") return { ok: false, error: "Nothing waiting with that id." };
  receipt({ kind: "job-decision", id, skill: job.skill, choice, via: "hud button" });
  if (choice === "approve") { job.status = "queued"; job.approvedAt = new Date().toISOString(); emit(job); execute(cfg, job); }
  else { job.status = "cancelled"; emit(job); }
  return { ok: true, job: publicJob(job) };
}

export function cancel(id) {
  const job = jobs.get(id);
  if (!job || !job.kill) return { ok: false, error: "That job isn't running." };
  job.kill(); job.status = "cancelled"; emit(job); receipt({ kind: "job-cancelled", id, skill: job.skill });
  return { ok: true };
}

function execute(cfg, job) {
  // Changing the selected engine must not change how a running job is read or saved.
  const runConfig = { ...cfg };
  job.engine = runConfig.engine === "codex" ? "codex" : "claude";
  const codex = job.engine === "codex";
  const outDir = ensureDir(path.join(VAULT, "outputs", job.skill));
  const outFile = path.join(outDir, today() + (job.repo ? "-" + job.repo : "") + (codex ? "-codex-" + job.id : "") + ".md");
  job.outputFile = path.relative(VAULT, outFile).split(path.sep).join("/");
  const before = fs.existsSync(outFile) ? fs.statSync(outFile).mtimeMs : 0;
  const repoPath = job.repo ? repoDir(cfg, job.repo) : null;
  const ws = path.resolve(cfg.workspace);
  const wsInside = ws.startsWith(ROOT + path.sep);
  const starter = isStarter();
  const prompt = [
    `Use the "${job.skill}" skill from this project's .claude/skills folder.`,
    repoPath ? `The ${starter ? "project folder" : "business repo"} for this run is ${repoPath} (key: ${job.repo}).` : "",
    starter ? `Who the person is and the projects they follow are in vault/profile.json (each project's key, name, role template and linked folder in source.path; some have no folder and live in conversation only). Each project's board and money are in vault/books/<key>.json. Read the linked folders; never change them.`
      : `The business repos are in ${ws}, one folder per key (hq, skills-library, websites, marketing, e-commerce, clipping, r-d, 3d-model-house-tour, job-finder). Read them; never change them. job-finder is personal: commit counts only.`,
    job.args ? `Request: ${job.args}` : "",
    codex ? "Return the complete Markdown report as your final answer. Pyrex saves it. Do not edit business records or any files." : `When you finish, write your report as markdown to vault/${job.outputFile} (relative to this folder; overwrite it if it exists). You may write only inside vault/.`,
    "Real figures only: every number comes from a file or a source you read, with where it came from. Say plainly what you couldn't read.",
    `Never send, post, publish, spend, sign up, delete or push. If the work needs one of those, stop and say what the ${starter ? "person" : "owner"} has to do.`
  ].filter(Boolean).join("\n");
  // the starter edition's linked folders can be anywhere on the PC: let the run read them (never write: only vault/ is writable)
  job.addDirs = starter ? [...new Set([...(wsInside ? [] : [ws]), ...REPOS.map(k => repoDir(cfg, k)).filter(d => d && fs.existsSync(d) && !path.resolve(d).startsWith(ROOT + path.sep))])] : wsInside ? [] : [ws];
  job.status = "running"; job.started = new Date().toISOString(); emit(job);
  job.kill = runHeadless(runConfig, job, {
    cwd: ROOT, prompt,
    onEvent: (ev) => { job.events.push({ at: Date.now(), ...ev }); if (job.events.length > 60) job.events.shift(); emit(job); },
    onDone: (r) => {
      delete job.kill;
      const wrote = fs.existsSync(outFile) && fs.statSync(outFile).mtimeMs > before;
      if (codex && r.ok) {
        try {
          fs.writeFileSync(outFile, `# ${job.label}\n\n${r.result}\n`, { flag: "wx" });
        } catch {
          r.ok = false; r.err = "Could not save the Codex report. Existing reports were left intact.";
        }
      } else if (!wrote && r.result && r.ok) fs.writeFileSync(outFile, `# ${job.label}\n\n${r.result}\n`);   // a failed run leaves no "output" (Dec 7: billing errors were filed as briefs)
      job.status = r.ok ? "done" : (job.status === "cancelled" ? "cancelled" : "failed");
      job.ended = new Date().toISOString(); job.ms = r.ms; job.cost = r.cost; job.tools = r.tools; job.error = r.err ? r.err.slice(0, 600) : "";
      fs.appendFileSync(path.join(ensureDir(path.join(VAULT, "receipts")), "jobs.jsonl"),
        JSON.stringify({ at: job.ended, id: job.id, skill: job.skill, repo: job.repo, engine: job.engine, ok: r.ok, ms: r.ms, cost: r.cost, out: job.outputFile }) + "\n");
      receipt({ kind: "job-finished", id: job.id, skill: job.skill, ok: r.ok, out: job.outputFile });
      invalidate();
      if (r.ok && cfg.autoSyncVault) syncVault(`pyrex: ${job.skill} ${today()}`);
      emit(job);
    }
  });
}

// Mark a finished run as "needed a fix" for the training grid (the owner's call, from the HUD).
export function markFix(id, note) {
  const job = jobs.get(id) || jobHistory().find(h => h.id === id); if (!job) return { ok: false, error: "Unknown run." };
  fs.appendFileSync(path.join(VAULT, "receipts", "jobs.jsonl"), JSON.stringify({ at: new Date().toISOString(), id, skill: job.skill, ok: true, fix: true, note: String(note || "").slice(0, 300) }) + "\n");
  receipt({ kind: "job-fix", id, skill: job.skill, note }); invalidate();
  return { ok: true };
}

export function syncVault(message) {
  // The backup goes to GitHub's main, from the main branch only: a side branch (Codex starts its own) would push
  // the vault to a stray branch and the copy on main would drift (Dec 17).
  const br = gitRun(ROOT, ["symbolic-ref", "--short", "-q", "HEAD"]).out.trim();
  if (br !== "main") return { ok: false, error: br ? `This Pyrex folder is on the branch '${br}', so the vault isn't pushed (it only backs up from main). Switch it back to main, or press Update Pyrex.` : "This Pyrex folder isn't on a branch, so the vault isn't pushed." };
  const add = gitRun(ROOT, ["add", "--", "vault"]);
  if (!add.ok) return { ok: false, error: whyText(add.out) };
  const st = gitRun(ROOT, ["diff", "--cached", "--quiet", "--", "vault"]);
  if (!st.ok) {
    const c = gitRun(ROOT, ["commit", "-m", message || `pyrex: vault ${today()}`, "--", "vault"]);   // vault files only: anything else staged stays as it is
    if (!c.ok) return { ok: false, error: whyText(c.out) };
  }
  gitRun(ROOT, ["fetch", "-q", "origin", "main"]);
  const ahead = Number((gitRun(ROOT, ["rev-list", "--count", "origin/main..HEAD"]).out || "0").trim()) || 0;
  if (!ahead) return { ok: true, note: "Nothing new in the vault." };   // also covers a commit an earlier attempt made but could not push
  const edited = gitRun(ROOT, ["status", "--porcelain", "--untracked-files=no"]).out.trim().length > 0;
  const behind = Number((gitRun(ROOT, ["rev-list", "--count", "HEAD..origin/main"]).out || "0").trim()) || 0;
  if (behind && edited) {   // a rebase would have to move edited files out of the way: not done behind the owner's back
    receipt({ kind: "vault-sync", ok: false });
    return { ok: false, error: "Vault saved on this PC but not pushed: GitHub has newer changes and some Pyrex files here are edited. Press Update Pyrex (it can keep your edits aside), then Sync again." };
  }
  if (behind) {   // GitHub may have moved on: put the vault commit on top, or the push is refused and the copy drifts
    const rb = gitRun(ROOT, ["rebase", "-q", "origin/main"]);
    if (!rb.ok) { gitRun(ROOT, ["rebase", "--abort"]); receipt({ kind: "vault-sync", ok: false }); return { ok: false, error: "Vault saved on this PC but not pushed: " + whyText(rb.out) }; }
  }
  const p = gitRun(ROOT, ["push", "origin", "HEAD:main"]);
  receipt({ kind: "vault-sync", ok: p.ok });
  return p.ok ? { ok: true } : { ok: false, error: whyText(p.out) };
}
