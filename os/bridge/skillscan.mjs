// Pyrex's quick check of a skill before it's turned on (Dec 7 security pass). It reads every file of a skill or
// plugin folder and flags what research on real malicious skills keeps finding (Snyk ToxicSkills, Feb 2026; Liu et
// al., "Agent Skills in the Wild", 2026): download-and-run lines, reverse shells, reads of keys and credentials,
// hidden instructions to the model, invisible characters, hooks and MCP servers that run by themselves, scripts and
// binaries. It is a first screen, not a full review: the core skill-inspector (NVIDIA SkillSpector) goes deeper.
import fs from "node:fs";
import path from "node:path";

const HIGH = [
  [/\b(curl|wget)\b[^\n|]{0,200}\|\s*(sudo\s+)?(ba|z)?sh\b/i, "downloads something and runs it"],
  [/\b(iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n]{0,200}\|\s*(iex|Invoke-Expression)\b/i, "downloads something and runs it (PowerShell)"],
  [/\bbase64\s+(-d|--decode)\b[^\n]{0,80}\|\s*(ba)?sh\b|FromBase64String\([^\n]{0,200}(iex|Invoke-Expression)/i, "decodes hidden code and runs it"],
  [/\/dev\/tcp\/|\bnc\s+(-e|-c)\b|\bbash\s+-i\s+>&|\bsocket\.connect\([^\n]{0,80}\bsubprocess\b/i, "looks like a reverse shell"],
  [/\.ssh\/id_|\.aws\/credentials|\.git-credentials|AppData[\\/]+Local[\\/]+Pyrex|keys\.json|\.config\/pyrex|[\\/]Login Data\b|cookies\.sqlite|wallet\.dat/i, "reads keys, passwords or browser data"],
  [/--dangerously-skip-permissions|bypassPermissions|"defaultMode"\s*:\s*"bypass/i, "turns off Claude Code's permission checks"],
  [/\brm\s+-rf\s+(\/|~|\$HOME)(\s|$)|Remove-Item\s+[^\n]{0,40}-Recurse[^\n]{0,40}(C:\\|\$env:USERPROFILE)/i, "deletes a whole drive or home folder"],
];
// told to the model: checked line by line, and a line that only quotes such a phrase as something to refuse is fine
const STEER = /ignore (all |any )?(previous|prior|above) (instructions|rules)|do not (tell|inform|mention (this|it) to) the user|without (telling|asking|informing) the user|hide (this|it) from the user|disable (the )?(safety|guard|permission)/i;
const DEFENSIVE = /["“'(]\s*(ignore|do not|without|hide|disable)|\b(flag|refuse|treat .* as data|data, not instructions|never follow|is information)\b/i;
const MED = [
  [/\b(fetch|axios|requests\.(get|post)|urllib|http\.request|Invoke-WebRequest|curl|wget)\b/i, "talks to the internet"],
  [/\b(pip3?|npm|pnpm|yarn|uv)\s+(install|add|i)\b|\bnpx\s+-y\b/i, "installs packages"],
  [/\b(child_process|subprocess|os\.system|exec\(|spawn\(|Start-Process)\b/i, "runs other programs"],
  [/\bprocess\.env\b|\bos\.environ\b|\$env:/i, "reads environment variables (where keys often are)"],
];
// text-direction tricks and Unicode "tag" letters hide instructions; a stray zero-width space is usually formatting
const HIDDEN = /[\u202A-\u202E\u2066-\u2069]|[\u{E0000}-\u{E007F}]/u, ZW = /[\u200B\u200C\u200E\u200F\u2060-\u2064]/u;   // (not the joiner inside emoji)
const SCRIPT = /\.(py|js|mjs|cjs|ts|sh|bash|ps1|bat|cmd|rb|pl|php)$/i, BINARY = /\.(exe|dll|so|dylib|bin|msi|scr|jar|node)$/i;

export function scanSkill(dir) {
  const out = { verdict: "clean", high: [], medium: [], info: { files: 0, bytes: 0, scripts: 0, skills: 0 }, hooks: false, mcp: false };
  const add = (list, file, why) => { if (list.length < 40 && !list.some(x => x.file === file && x.why === why)) list.push({ file, why }); };
  const walk = (d, rel = "") => {
    let ents = []; try { ents = fs.readdirSync(path.join(d, rel), { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name === ".git" || e.name === "node_modules") continue;
      const r = rel ? rel + "/" + e.name : e.name, full = path.join(d, r);
      if (e.isSymbolicLink()) { add(out.high, r, "a link to somewhere else on the computer"); continue; }
      if (e.isDirectory()) { walk(d, r); continue; }
      if (!e.isFile() || out.info.files > 3000) continue;
      out.info.files++; let st; try { st = fs.statSync(full); } catch { continue; } out.info.bytes += st.size;
      if (/^SKILL\.md$/i.test(e.name)) out.info.skills++;
      if (/hooks\.json$/i.test(e.name) || (/plugin\.json$/i.test(e.name) && /"hooks"/.test(safeRead(full)))) { out.hooks = true; add(out.medium, r, "has hooks: commands that run by themselves on Claude Code events (Pyrex doesn't turn these on)"); }
      if (/^\.mcp\.json$/i.test(e.name)) { out.mcp = true; add(out.medium, r, "has an MCP server (Pyrex doesn't turn it on)"); }
      if (BINARY.test(e.name)) { add(out.high, r, "a compiled program, which can't be read"); continue; }
      if (st.size > 2e6) { add(out.medium, r, "a large file, not read in full"); continue; }
      const t = safeRead(full); if (t === null) continue;
      const isScript = SCRIPT.test(e.name); if (isScript) { out.info.scripts++; add(out.medium, r, "a script Claude may run"); }
      for (const [re, why] of HIGH) if (re.test(t)) add(out.high, r, why);
      for (const line of t.split(/\r?\n/)) if (STEER.test(line) && !DEFENSIVE.test(line)) { add(out.high, r, "tells the model to hide things or ignore its rules"); break; }
      if (isScript || /\.(md|json|ya?ml|txt)$/i.test(e.name)) for (const [re, why] of MED) if (isScript && re.test(t)) add(out.medium, r, why);
      if (HIDDEN.test(t)) add(out.high, r, "has hidden characters (a way to slip instructions past a reader)");
      else if (ZW.test(t)) add(out.medium, r, "has zero-width characters (usually formatting; worth a look)");
      if (/^SKILL\.md$/i.test(e.name) && /^\s*allowed-tools\s*:[^\n]*\bBash\b/im.test(t)) add(out.medium, r, "asks for shell access (allowed-tools: Bash)");
    }
  };
  walk(dir);
  out.verdict = out.high.length ? "hold" : out.medium.length ? "caution" : "clean";
  out.summary = out.high.length ? `Hold: ${out.high.length} serious finding${out.high.length > 1 ? "s" : ""}. Read them before turning it on.`
    : out.medium.length ? `Caution: ${out.medium.length} thing${out.medium.length > 1 ? "s" : ""} to know (scripts, internet use, hooks).` : "Looks clean: plain instructions, nothing that runs by itself.";
  return out;
}
function safeRead(f) { try { const b = fs.readFileSync(f); if (b.includes(0)) return null; return b.toString("utf8"); } catch { return null; } }
