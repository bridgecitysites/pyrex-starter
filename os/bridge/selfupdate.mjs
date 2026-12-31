// Brings Pyrex's own folder up to GitHub's main. One routine, used by the bridge (Update and restart, Pull repos)
// and by Start-Pyrex (`node os/cli/pyrex.mjs update-self`), so the two can never drift apart (Dec 10: a PC sat
// six days behind because nothing pulled it, then a pull was blocked by files Pyrex itself had written).
//
// What it does, in order, and why:
//  1. a leftover .git\index.lock stops everything with a plain sentence (git only says "File exists");
//  2. a rebase left half-done by an earlier failure is undone;
//  2b. only the main branch is followed (a side branch or detached head is left alone);
//  3. the vault is committed first: Pyrex's own files (skill toggles, books, learn state) live in vault/ and,
//     once a Sync has committed them once, every toggle edits a tracked file. Those must never block an update;
//  4. any other edited tracked file stops it, and says which (nothing is ever overwritten or discarded). Only when the
//     owner asks for it (`--keep-edits`, the "keep my edits aside" button) are those files first copied, byte for byte,
//     to os/backups/<date>-<time>/ and only then put back to the committed version, so the update can go ahead and the
//     edits are still on disk (Dec 17: Codex's local Nexus update left 14 files edited on his PC, and since then every
//     start said "dirty" and stayed on the old build);
//  5. fetch, then rebase onto GitHub. If the only local commits are vault ones and they clash, they win (it is the
//     owner's own record); any other clash is undone and explained.
// Nothing here pushes, deletes or force-anything; the one reset is the keep-edits case above, after the copies are checked.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const NET = ["-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=15"];
const stamp = () => new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);   // Saskatchewan date

function G(dir, args, ms = 90000) {
  const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", windowsHide: true, timeout: ms,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" } });
  return { ok: r.status === 0, out: (r.stdout || "") + (r.stderr || ""), timedOut: !!(r.error && r.error.code === "ETIMEDOUT") };
}

// Is a git lock file sitting in the folder? (Returns its path, or null.)
export function lockFile(dir) {
  for (const n of ["index.lock", "HEAD.lock"]) { const f = path.join(dir, ".git", n); try { if (fs.existsSync(f)) return f; } catch {} }
  return null;
}
const lockWhy = (f) => `A leftover git lock file (${f ? path.relative(path.dirname(path.dirname(f)), f) : ".git\\index.lock"}) is blocking git here. If no other git window or Pyrex is working in this folder, delete that file and try again.`;

const list = (t) => String(t).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const some = (a, n = 6) => a.slice(0, n).join(", ") + (a.length > n ? ` (+${a.length - n} more)` : "");

// Plain words for a git failure (also used for the business repos' pulls).
export function whyText(t) {
  t = String(t || "");
  if (/index\.lock|HEAD\.lock|\.lock': File exists|another git process/i.test(t)) return lockWhy(((t.match(/'([^']+\.lock)'/) || [])[1]) || null);
  if (/overwritten by (merge|checkout)|local changes|uncommitted|unstaged|cannot pull with rebase/i.test(t)) return "This copy has local edits that the update would overwrite.";
  if (/untracked working tree files/i.test(t)) return "Files here that GitHub doesn't know about are in the way of the update.";
  if (/not possible to fast-forward|diverg|conflict/i.test(t)) return "This copy has commits GitHub doesn't, and they clash with the update, so it can't catch up by itself.";
  if (/Authentication failed|could not read Username|Permission denied|403|401/i.test(t)) return "GitHub didn't accept this PC's sign-in.";
  if (/Could not resolve|unable to access|Failed to connect|timed out|Connection|early EOF|RPC failed/i.test(t)) return "GitHub couldn't be reached (offline?).";
  return list(t).slice(0, 2).join(" ").slice(0, 200) || "The update didn't work.";
}

// Copy every edited tracked file to os/backups/<date>-<time>/<same path> (checked by size and bytes), then put those
// files back to what is committed. Any copy that does not check out stops everything before anything is reset.
// Copies the files byte for byte to os/backups/<time>/ and puts the tracked ones back as GitHub has them.
// untracked = files git doesn't know that GitHub is about to add (Codex's own copies of the Nexus files, an AGENTS.md): they are MOVED
// there, after the copy is checked, so the update can land and nothing is lost. again = the folder of an earlier call in the same update.
function keepAside(dir, files, { untracked = false, again = null } = {}) {
  const at = new Date(Date.now() - 6 * 3600e3).toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const root = again ? path.join(dir, ...again.split("/")) : path.join(dir, "os", "backups", at), saved = [];
  try {
    for (const f of files) {
      if (!/^[A-Za-z0-9 ._()\/-]{1,200}$/.test(f) || f.split("/").some(s => s === ".." || s === "")) return { ok: false, why: `Won't touch an unusual file name: ${f}. Nothing was changed.` };
      const src = path.join(dir, ...f.split("/"));
      if (!fs.existsSync(src)) continue;   // deleted on this PC: nothing to copy, restoring it brings it back
      const dst = path.join(root, ...f.split("/")); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst);
      if (!fs.readFileSync(src).equals(fs.readFileSync(dst))) return { ok: false, why: `The copy of ${f} didn't check out, so nothing was changed.` };
      saved.push(f);
    }
    fs.mkdirSync(root, { recursive: true });
    if (again) fs.appendFileSync(path.join(root, "README.txt"), `\r\nAlso moved here (new files GitHub has its own copy of):\r\n${saved.join("\r\n")}\r\n`);
    else fs.writeFileSync(path.join(root, "README.txt"), `Pyrex put these ${saved.length} edited file(s) here before updating, so the update could go ahead.\r\nThey are your versions, exactly as they were. Compare with the updated ones in the Pyrex folder if you need something back.\r\n\r\n${saved.join("\r\n")}\r\n`);
  } catch (e) { return { ok: false, why: "Couldn't copy your edits aside (" + String(e.message || e).slice(0, 120) + "), so nothing was changed." }; }
  if (untracked) {
    try { for (const f of saved) fs.unlinkSync(path.join(dir, ...f.split("/"))); } catch (e) { return { ok: false, why: "Couldn't move " + String(e.message || e).slice(0, 120) + " aside. Your copies are safe in os/backups." }; }
  } else {
    const r = G(dir, ["checkout", "-q", "--", ...files]);
    if (!r.ok) return { ok: false, why: whyText(r.out) + " Your edits are safe in os/backups." };
  }
  return { ok: true, dir: path.relative(dir, root).replace(/\\/g, "/"), files: saved };
}

// The GitHub repo was renamed from Jarvis to Pyrex on 2026-12-17. A copy cloned before that still has the old address as its
// "origin". GitHub forwards the old address for now, but not forever, so point the copy at the new one (only that exact
// owner/name, https, and only when the folder is a git copy with no lock file in the way).
export function healOrigin(dir) {
  if (!fs.existsSync(path.join(dir, ".git")) || lockFile(dir)) return null;
  const u = G(dir, ["remote", "get-url", "origin"]);
  const url = u.ok ? u.out.trim() : "";
  const m = url.match(/^(https:\/\/github\.com\/bridgecitysites\/)Jarvis(\.git)?\/?$/i);
  if (!m) return null;
  const to = m[1] + "Pyrex" + (m[2] || "");
  return G(dir, ["remote", "set-url", "origin", to]).ok ? { from: url, to } : null;
}

export function updateCopy(dir, opts = {}) {
  const fixed = healOrigin(dir);
  const r = updateCopyInner(dir, opts);
  return fixed ? { ...r, remoteFixed: fixed } : r;
}

function updateCopyInner(dir, opts = {}) {
  const fail = (code, why, extra = {}) => ({ ok: false, code, why, ...extra });
  if (!fs.existsSync(path.join(dir, ".git"))) return fail("nogit", "This folder isn't a git copy, so it can't be updated this way.");

  const lk = lockFile(dir); if (lk) return fail("lock", lockWhy(lk));

  // an earlier failure may have left a rebase half done: undo it (restores exactly what was there before)
  if (fs.existsSync(path.join(dir, ".git", "rebase-merge")) || fs.existsSync(path.join(dir, ".git", "rebase-apply"))) {
    G(dir, ["rebase", "--abort"]);
    if (fs.existsSync(path.join(dir, ".git", "rebase-merge")) || fs.existsSync(path.join(dir, ".git", "rebase-apply"))) return fail("midrebase", "An earlier update was left half done and git won't clear it. Open PowerShell in this folder and run: git rebase --abort");
  }

  const br = G(dir, ["symbolic-ref", "--short", "-q", "HEAD"]).out.trim();   // only main is followed; a side branch or detached head is left alone
  if (br !== "main") return fail("branch", br ? `This copy is on the branch '${br}', not main, so it isn't updated automatically.` : "This copy isn't on a branch (detached head), so it isn't updated automatically.");

  // Pyrex's own files first (vault/ only; other staged work is left exactly as it is)
  const hasVault = fs.existsSync(path.join(dir, "vault"));
  const add = hasVault ? G(dir, ["add", "--", "vault"]) : { ok: true, out: "" }; if (!add.ok) return fail(/\.lock/.test(add.out) ? "lock" : "git", whyText(add.out));
  if (hasVault && !G(dir, ["diff", "--cached", "--quiet", "--", "vault"]).ok) {
    const c = G(dir, ["commit", "-q", "-m", `pyrex: vault ${stamp()} (before an update)`, "--", "vault"]);
    if (!c.ok) return fail(/\.lock/.test(c.out) ? "lock" : "git", whyText(c.out));
  }

  // anything else edited stops the update, by name
  const st = G(dir, ["status", "--porcelain", "--untracked-files=no"]);
  if (!st.ok) return fail("git", whyText(st.out));
  const dirty = String(st.out).split(/\r?\n/).filter(Boolean).map(l => l.slice(3).replace(/^"|"$/g, "").replace(/^.* -> /, ""));   // "XY path": the two status columns must not be trimmed
  // GitHub is asked first: edits are only set aside when there is really an update to land (offline or up to date leaves them in place)
  const fetch = () => G(dir, [...NET, "fetch", "--quiet", "origin", "main"]);
  const count = () => { const c = G(dir, ["rev-list", "--left-right", "--count", "HEAD...origin/main"]); return c.ok ? c.out.trim().split(/\s+/).map(Number) : [0, 0]; };
  const unreachable = (f) => fail(/Authentication|Permission|403|401|Username/i.test(f.out) ? "auth" : /\.lock/.test(f.out) ? "lock" : "offline", whyText(f.out + (f.timedOut ? " timed out" : "")));
  let kept = null;
  if (dirty.length && opts.keepEdits) {
    const f = fetch(); if (!f.ok) return unreachable(f);
    const [ahead, behind] = count();
    if (!behind) return { ok: true, changed: false, behind: 0, ahead: ahead || 0 };
    const k = keepAside(dir, dirty); if (!k.ok) return fail("keep", k.why, { files: dirty });
    kept = k;
  } else if (dirty.length) return fail("dirty", `These files have edits on this PC, so the update would overwrite them: ${some(dirty)}.`,
    { files: dirty, fix: "Press \"Update and keep my edits aside\" (they are copied to os/backups first), or open PowerShell in this folder, run  git stash  then update again (git stash pop brings them back)." });

  const f = fetch(); if (!f.ok) return unreachable(f);
  const [ahead, behind] = count();
  if (!behind) return { ok: true, changed: false, behind: 0, ahead: ahead || 0, ...(kept ? { keptAside: kept } : {}) };

  const old = G(dir, ["rev-parse", "HEAD"]).out.trim();
  let rb = G(dir, ["rebase", "-q", "origin/main"]);
  if (!rb.ok) {
    G(dir, ["rebase", "--abort"]);
    const out = rb.out;
    if (/untracked working tree files/i.test(out)) {
      const files = list(out).filter(l => !/^(error|warning|Please|Aborting|hint|fatal|Rebasing|Successfully)/i.test(l) && !/untracked/i.test(l));
      if (opts.keepEdits && files.length) {   // "keep my edits aside" also covers the new files that sit where GitHub's go: move them to os/backups, try once more
        const k = keepAside(dir, files, { untracked: true, again: kept && kept.dir });
        if (!k.ok) return fail("keep", k.why, { files });
        kept = kept ? { ...kept, files: [...kept.files, ...k.files] } : k;
        rb = G(dir, ["rebase", "-q", "origin/main"]);
        if (rb.ok) return done(dir, old, behind, kept);
        G(dir, ["rebase", "--abort"]);
        return fail("conflict", "The update still couldn't land after the new files were moved aside to " + k.dir + " (your copies are safe there). " + whyText(rb.out), { keptAside: kept });
      }
      return fail("untracked", `Files here that GitHub doesn't know about are in the way of the update: ${some(files)}. Move or rename them and try again.`, { files });
    }
    // every local-only commit touches only vault/? then the owner's own record wins any clash
    const names = list(G(dir, ["diff", "--name-only", "origin/main...HEAD"]).out);
    if (names.length && names.every(n => n.startsWith("vault/"))) {
      rb = G(dir, ["rebase", "-q", "-X", "theirs", "origin/main"]);
      if (rb.ok) return done(dir, old, behind, kept);
      G(dir, ["rebase", "--abort"]);
    }
    const mine = list(G(dir, ["log", "--format=%h %s", "-5", "origin/main..HEAD"]).out);
    return fail(/\.lock/.test(out) ? "lock" : "conflict", /\.lock/.test(out) ? whyText(out) : `Commits made on this PC clash with the update (${some(mine, 3)}), so it can't catch up by itself. Nothing was changed.`, { commits: mine });
  }
  return done(dir, old, behind, kept);
}

function done(dir, old, behind, kept) {
  const now = G(dir, ["rev-parse", "HEAD"]).out.trim();
  const files = list(G(dir, ["diff", "--name-only", old, now]).out);
  return { ok: true, changed: true, behind, restart: files.some(n => n.startsWith("os/")), from: old.slice(0, 7), to: now.slice(0, 7), ...(kept ? { keptAside: kept } : {}) };
}
