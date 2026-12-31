// Claude Code token use, measured from Claude Code's own local logs (~/.claude/projects/**/*.jsonl).
// Only the usage numbers on each reply are read; message text is never kept or sent anywhere.
// No sign-in token is touched (Chase AI's meter reads it to ask Anthropic for plan %; ours doesn't).
// Windows: last 5 hours (Claude's rolling window) and the last 7 days, plus a per-day series.
// Scans run in the background at most every two minutes; the HUD shows the last finished scan.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";

const DAY = 864e5;
let last = null, running = false, nextAt = 0;

export function claudeLogsDir() {
  const base = process.env.CLAUDE_CONFIG_DIR ? path.resolve(process.env.CLAUDE_CONFIG_DIR) : path.join(os.homedir(), ".claude");
  return path.join(base, "projects");
}
const skDay = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);   // Saskatchewan date

function listLogs(dir, since) {
  const out = [];
  const walk = (d, depth) => {
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 3) walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith(".jsonl")) { try { if (fs.statSync(p).mtimeMs >= since) out.push(p); } catch {} }
    }
  };
  walk(dir, 0); return out;
}

async function scan() {
  const dir = claudeLogsDir(), now = Date.now(), since7 = now - 7 * DAY, since5h = now - 5 * 3600e3;
  if (!fs.existsSync(dir)) return { status: "unavailable", message: "No Claude Code logs on this PC yet (" + dir + ").", checkedAt: new Date().toISOString() };
  const days = [...Array(7)].map((_, i) => skDay(now - (6 - i) * DAY));
  const perDay = Object.fromEntries(days.map(d => [d, 0]));
  let h5 = 0, d7 = 0, cacheRead7 = 0, replies = 0;
  const seen = new Set();
  for (const f of listLogs(dir, since7)) {
    const rl = readline.createInterface({ input: fs.createReadStream(f, { encoding: "utf8" }), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.includes('"usage"')) continue;
      let j; try { j = JSON.parse(line); } catch { continue; }
      const u = j && j.message && j.message.usage; if (!u) continue;
      const at = Date.parse(j.timestamp || ""); if (!(at >= since7)) continue;
      const key = (j.message.id || "") + ":" + (j.requestId || ""); if (key !== ":" && seen.has(key)) continue; seen.add(key);
      // fresh tokens: input + output + newly cached input. Cache reads are cheap re-reads, counted apart.
      const n = (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0);
      d7 += n; cacheRead7 += u.cache_read_input_tokens || 0; replies++;
      if (at >= since5h) h5 += n;
      const d = skDay(at); if (d in perDay) perDay[d] += n;
    }
  }
  return { status: "ok", checkedAt: new Date().toISOString(), h5, d7, cacheRead7, replies, days, series: days.map(d => perDay[d]) };
}

// Returns the latest finished scan right away and starts a new one in the background if it's due.
export function claudeTokens(enabled = true) {
  if (!enabled) return { status: "off", message: "Token meter is off (tokenMeter in os/config.json)." };
  if (!running && Date.now() >= nextAt) {
    running = true;
    scan().then(r => { last = r; }).catch(e => { last = { status: "unavailable", message: "Couldn't read Claude Code's logs: " + (e.message || e), checkedAt: new Date().toISOString() }; })
      .finally(() => { running = false; nextAt = Date.now() + 120000; });
  }
  return last || { status: "pending", message: "Counting Claude Code tokens…" };
}
