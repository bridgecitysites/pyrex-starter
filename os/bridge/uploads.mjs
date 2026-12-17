// Pictures for a Claude Code session (Dec 11, owner): a picture added in the Forge is saved inside the business's own folder, under
// .pyrex-uploads/, where the session can open it without asking. Only pictures (checked by their first bytes, not their name), at most
// 12 MB each, and the folder is kept out of git on this PC (.git/info/exclude, never committed). Pictures older than 14 days are tidied away.
import fs from "node:fs";
import path from "node:path";
import { repoDir } from "./config.mjs";

const DIR = ".pyrex-uploads", MAX = 12 * 1024 * 1024, KEEP_DAYS = 14;
export function kind(b) {
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 6 && b.toString("latin1", 0, 4) === "GIF8") return "gif";
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}
export function saveImage(cfg, repo, name, buf) {
  if (!buf || !buf.length) return { ok: false, error: "That picture was empty." };
  if (buf.length > MAX) return { ok: false, error: "That picture is over 12 MB. Make it smaller and try again." };
  const ext = kind(buf);
  if (!ext) return { ok: false, error: "Only PNG, JPEG, GIF or WebP pictures work here. A phone's HEIC photo needs saving as JPEG first." };
  const root = repoDir(cfg, repo); if (!root || !fs.existsSync(root)) return { ok: false, error: "That business's folder isn't on this PC yet." };
  const dir = path.join(root, DIR); fs.mkdirSync(dir, { recursive: true });
  hide(root); tidy(dir);
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
  const base = String(name || "picture").replace(/\.[a-z0-9]{1,5}$/i, "").normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "picture";
  let file = `${stamp}-${base}.${ext}`, n = 1; while (fs.existsSync(path.join(dir, file))) file = `${stamp}-${base}-${++n}.${ext}`;
  fs.writeFileSync(path.join(dir, file), buf);
  return { ok: true, path: `${DIR}/${file}`, bytes: buf.length, type: ext };
}
function hide(root) {   // this PC only: .git/info/exclude is never committed
  try { const f = path.join(root, ".git", "info", "exclude"); if (!fs.existsSync(path.join(root, ".git"))) return;
    const have = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : ""; if (have.split(/\r?\n/).includes(`/${DIR}/`)) return;
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, (have && !have.endsWith("\n") ? "\n" : "") + `/${DIR}/\n`); } catch { /* not a git folder */ }
}
function tidy(dir) {   // only files this module made (date-stamped names)
  try { const cut = Date.now() - KEEP_DAYS * 864e5; for (const f of fs.readdirSync(dir)) { if (!/^\d{4}-\d{2}-\d{2}-\d{6}-.+\.(png|jpg|gif|webp)$/.test(f)) continue; const p = path.join(dir, f); if (fs.statSync(p).mtimeMs < cut) fs.unlinkSync(p); } } catch { /* leave it */ }
}
