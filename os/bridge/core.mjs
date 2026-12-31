// Core skills (owner, Dec 4): the skills every Pyrex must always have (os/core-skills/README.md). At start, and when
// asked, the bridge copies each into .claude/skills/<name>/ if it's missing or differs from the shipped copy, so a
// deleted or edited core skill comes back. It never touches any other skill. claude-security is a plugin (it ships a
// program), so it's declared in .claude/settings.json instead; this only reports whether it is.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { OS_DIR, ROOT, VAULT } from "./config.mjs";

const SRC = path.join(OS_DIR, "core-skills"), DST = path.join(ROOT, ".claude", "skills");
const PLUGINS = ["claude-security@claude-plugins-official"];
const walk = (d, rel = "") => { let out = []; for (const e of fs.readdirSync(path.join(d, rel), { withFileTypes: true })) { const r = path.join(rel, e.name); if (e.isDirectory()) out = out.concat(walk(d, r)); else out.push(r); } return out; };
const hash = (f) => { try { return crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"); } catch { return null; } };

// Switched off (Browse all skills, owner, Dec 4): the skill stays installed, but its SKILL.md gets
// "disable-model-invocation: true", so Claude never picks it up by itself (typing /<name> still runs it).
const STATE = path.join(VAULT, "core-skills.json");
const offList = () => { try { return JSON.parse(fs.readFileSync(STATE, "utf8")).off || []; } catch { return []; } };
const hashBuf = (b) => crypto.createHash("sha256").update(b).digest("hex");
function shipped(n, f) {   // the file as it should be installed: the shipped copy, switched off if the person said so
  let buf = fs.readFileSync(path.join(SRC, n, f));
  if (f === "SKILL.md" && offList().includes(n)) {
    const t = buf.toString("utf8"), nl = t.includes("\r\n") ? "\r\n" : "\n", m = /^---\r?\n[\s\S]*?\r?\n---/.exec(t);
    if (m && !/disable-model-invocation:/.test(m[0])) buf = Buffer.from(t.slice(0, m[0].length - 3) + "disable-model-invocation: true" + nl + t.slice(m[0].length - 3));
  }
  return buf;
}
export function setCore(name, on) {
  const all = coreList().map(x => x.name); if (!all.includes(name)) return { ok: false, error: "That isn't a core skill." };
  const off = new Set(offList()); on ? off.delete(name) : off.add(name);
  fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify({ off: [...off] }, null, 2));
  ensureCore(); return { ok: true, skills: coreList() };
}
// each core skill: its name, one-line description, and whether it's on
export function coreList() {
  let names = []; try { names = fs.readdirSync(SRC, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return []; }
  const off = offList();
  return names.map(n => { let d = ""; try { const t = fs.readFileSync(path.join(SRC, n, "SKILL.md"), "utf8"); const m = /^description:\s*(?:[>|][-+]?\s*\r?\n)?\s*['"]?([\s\S]*?)(?:\r?\n[a-z-]+:|\r?\n---)/m.exec(t); d = (m ? m[1] : "").replace(/\s+/g, " ").replace(/['"]$/, "").trim().slice(0, 220); } catch {}
    return { name: n, description: d, on: !off.includes(n) }; });
}

export function ensureCore() {
  const out = { skills: [], restored: [], plugins: [], errors: [], off: offList() };
  let names = []; try { names = fs.readdirSync(SRC, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return out; }
  for (const n of names) {
    const files = walk(path.join(SRC, n)); let changed = false;
    try {
      for (const f of files) { const a = shipped(n, f), b = path.join(DST, n, f); if (hashBuf(a) !== hash(b)) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.writeFileSync(b, a); changed = true; } }
      out.skills.push(n); if (changed) out.restored.push(n);
    } catch (e) { out.errors.push(`${n}: ${e.message}`); }
  }
  let settings = {}; try { settings = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude", "settings.json"), "utf8")); } catch {}
  for (const p of PLUGINS) out.plugins.push({ name: p, declared: !!(settings.enabledPlugins || {})[p] });
  return out;
}
