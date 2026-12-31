// Full-page pictures for the Studio (owner, Dec 7: "I want to see the website as a whole, not scroll it").
// A headless Edge or Chrome on this PC opens a business's draft from Pyrex's own walled-off preview address and takes a
// picture of the entire page, top to bottom, at a real device width (Desktop 1440, Phone 390). The HUD lays the
// pictures side by side on a canvas you zoom and pan. They're retaken whenever the draft's files change.
//
// It talks to the browser over a pipe (--remote-debugging-pipe), not a network port, so nothing else on the PC can
// drive it. Its profile is a throwaway temp folder, deleted when it quits; the browser quits after two idle minutes.
// It only ever opens http://127.0.0.1:<port>/preview/... (checked here), never another address.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import os from "node:os";

const CANDIDATES = () => [process.env.PYREX_BROWSER,
  ...(process.platform === "win32" ? [
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe")]
  : process.platform === "darwin" ? ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
  : ["/usr/bin/microsoft-edge", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"])].filter(Boolean);
export const browserPath = () => CANDIDATES().find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;

let B = null;            // { child, send, pending, idle }
function start() {
  const exe = browserPath(); if (!exe) throw new Error("No Edge or Chrome found on this PC for page pictures.");
  // a fresh throwaway profile each time (two browsers can't share one), removed when the browser quits
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pyrex-shot-"));
  const child = spawn(exe, ["--headless=new", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync",
    "--disable-background-networking", "--hide-scrollbars", "--mute-audio", "--disable-gpu", `--user-data-dir=${profile}`,
    ...(process.platform === "linux" && process.getuid && process.getuid() === 0 ? ["--no-sandbox"] : []), "about:blank"],   // (Linux as root, test machines only)
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true });
  const out = child.stdio[3], inp = child.stdio[4];
  out.on("error", () => {}); inp.on("error", () => {});
  let id = 0, buf = Buffer.alloc(0); const pending = new Map(), events = new Set();
  inp.on("data", (d) => {
    buf = Buffer.concat([buf, d]); let i;
    while ((i = buf.indexOf(0)) >= 0) {
      const msg = buf.subarray(0, i).toString("utf8"); buf = buf.subarray(i + 1);
      let j; try { j = JSON.parse(msg); } catch { continue; }
      if (j.id && pending.has(j.id)) { const p = pending.get(j.id); pending.delete(j.id); j.error ? p.no(new Error(j.error.message)) : p.ok(j.result); }
      else if (j.method) for (const f of events) f(j);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const n = ++id; pending.set(n, { ok, no }); out.write(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
    setTimeout(() => { if (pending.has(n)) { pending.delete(n); no(new Error("The browser didn't answer: " + method)); } }, 30000); });
  const b = { child, send, events, idle: 0 };
  child.on("exit", () => { setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }, 1500); if (B === b) B = null; for (const p of pending.values()) p.no(new Error("The browser closed.")); });
  child.on("error", () => { if (B === b) B = null; });
  return b;
}
function touch() { clearTimeout(B.idle); B.idle = setTimeout(() => { try { B.child.kill(); } catch {} B = null; }, 120000); }

let queue = Promise.resolve();
// one picture at a time: { width, height (the screen), mobile } → { jpeg Buffer, w, h (the whole page, in CSS px) }
export function capture(url, dev) {
  const run = async () => {
    if (!/^http:\/\/127\.0\.0\.1:\d+\/preview\/[a-f0-9]{24}\//.test(url)) throw new Error("Pictures are only taken of Pyrex's own previews.");
    if (!B) B = start(); touch();
    const { targetId } = await B.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await B.send("Target.attachToTarget", { targetId, flatten: true });
    const s = (m, p) => B.send(m, p, sessionId);
    try {
      await s("Emulation.setDeviceMetricsOverride", { width: dev.width, height: dev.height, deviceScaleFactor: 1, mobile: !!dev.mobile });
      if (dev.mobile) await s("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" });
      await s("Page.enable");
      const loaded = new Promise((ok) => { const f = (e) => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") { B.events.delete(f); ok(); } }; B.events.add(f); setTimeout(() => { B && B.events.delete(f); ok(); }, 15000); });
      await s("Page.navigate", { url }); await loaded;
      await new Promise(r => setTimeout(r, 900));   // web fonts and first animations settle
      // scroll to the bottom and back so lazy images and scroll-reveal sections load, then measure the whole page
      await s("Runtime.evaluate", { expression: "(async()=>{const h=()=>document.documentElement.scrollHeight;for(let y=0;y<h();y+=innerHeight){scrollTo(0,y);await new Promise(r=>setTimeout(r,120))}scrollTo(0,0)})()", awaitPromise: true });
      await new Promise(r => setTimeout(r, 300));
      const m = await s("Page.getLayoutMetrics");
      const size = m.cssContentSize || m.contentSize, W = dev.width, H = Math.min(Math.ceil(size.height), 24000);
      const scale = Math.min(1, 12000 / H);   // sharp at 100%; very long pages are scaled to stay a sane size
      const shot = await s("Page.captureScreenshot", { format: "jpeg", quality: 82, captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: H, scale } });
      return { jpeg: Buffer.from(shot.data, "base64"), w: W, h: H };
    } finally { B && B.send("Target.closeTarget", { targetId }).catch(() => {}); }
  };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p;
}
// Point and tell: what is at (x, y) on the whole page (CSS px from its top left)? Opens the page like capture() and
// asks the browser for the element there, then climbs to something a person would name: a heading, a button, a link,
// a picture, a paragraph. Returns its kind, its words, and the heading of the section it sits in.
export function pointAt(url, dev, x, y) {
  const run = async () => {
    if (!/^http:\/\/127\.0\.0\.1:\d+\/preview\/[a-f0-9]{24}\//.test(url)) throw new Error("Only Pyrex's own previews.");
    if (!B) B = start(); touch();
    const { targetId } = await B.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await B.send("Target.attachToTarget", { targetId, flatten: true });
    const s = (m, p) => B.send(m, p, sessionId);
    try {
      await s("Emulation.setDeviceMetricsOverride", { width: dev.width, height: dev.height, deviceScaleFactor: 1, mobile: !!dev.mobile });
      await s("Page.enable");
      const loaded = new Promise((ok) => { const f = (e) => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") { B.events.delete(f); ok(); } }; B.events.add(f); setTimeout(() => { B && B.events.delete(f); ok(); }, 15000); });
      await s("Page.navigate", { url }); await loaded; await new Promise(r => setTimeout(r, 500));
      const expr = `(async () => { const X = ${Number(x) || 0}, Y = ${Number(y) || 0};
        const h = () => document.documentElement.scrollHeight; for (let t = 0; t < h(); t += innerHeight) { scrollTo(0, t); await new Promise(r => setTimeout(r, 60)); }
        scrollTo(0, Math.max(0, Y - innerHeight / 2)); await new Promise(r => setTimeout(r, 120));
        let el = document.elementFromPoint(X, Y - scrollY); if (!el) return null;
        const NAMED = /^(H[1-6]|BUTTON|A|IMG|P|LI|LABEL|INPUT|TEXTAREA|SELECT|FIGURE|BLOCKQUOTE|TD|TH|SUMMARY|VIDEO)$/;
        let e = el; for (let i = 0; e && i < 6 && !NAMED.test(e.tagName); i++) e = e.parentElement; if (!e || e === document.body) e = el;
        const kind = ({ H1: "main heading", H2: "heading", H3: "heading", H4: "heading", H5: "heading", H6: "heading", BUTTON: "button", A: "link", IMG: "picture", P: "paragraph", LI: "list item", INPUT: "field", TEXTAREA: "field", SELECT: "menu", FIGURE: "picture", BLOCKQUOTE: "quote", VIDEO: "video" })[e.tagName] || "block";
        const words = (e.innerText || e.alt || e.getAttribute("aria-label") || e.value || "").replace(/\\s+/g, " ").trim().slice(0, 110);
        let sec = e.closest("section, header, footer, nav, main, article"), heading = "";
        if (sec) { const hh = sec.querySelector("h1, h2, h3"); if (hh && hh !== e) heading = hh.innerText.replace(/\\s+/g, " ").trim().slice(0, 80); }
        const where = sec ? (sec.tagName === "HEADER" ? "the top bar" : sec.tagName === "FOOTER" ? "the footer" : sec.tagName === "NAV" ? "the menu" : "") : "";
        return { kind, words, heading, where, tag: e.tagName.toLowerCase() }; })()`;
      const r = await s("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
      return (r && r.result && r.result.value) || null;
    } finally { B && B.send("Target.closeTarget", { targetId }).catch(() => {}); }
  };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p;
}
export function stopShots() { if (B) { try { B.child.kill(); } catch {} B = null; } }
