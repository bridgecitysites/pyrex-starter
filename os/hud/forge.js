// THE FORGE: where the owner gets work done on a business (owner, Dec 4; the Studio moved in on Dec 7: "the Forge is
// where we're supposed to actually work on things", the Watchfire is for looking).
// Now: the Studio fills the middle (the work shown live: a website as whole-page pictures or live pages, or the file being
// written, beside the Claude Code session and a talk bar). The left column keeps the business picker, quick briefs
// (they go into the talk bar; you press Send), work orders, what's waiting, and git's changes with their diffs.
// The Watchfire shows each business; the Forge is where it changes. Pick a business, pick or write a brief,
// and Pyrex opens a real Claude Code session in that business's folder with the brief typed in. You read it and
// press Enter yourself. Claude Code then works under that repo's own CLAUDE.md and asks before anything risky.
// Changes, beside it, shows what the session changed (git, read-only) and lets you read each file's diff.
// Work orders are your own to-do list per business, kept in the vault.
// Built from how agent workspaces are laid out (Conductor, Claude Code desktop): a brief, a session, a diff to review.
import { placeOrb, glowSprite, holoPoint, hideSilently as wsHide } from "./ws.js";
import { workRepo as studioRepo, html as studioHTML, mount as studioMount, release as studioRelease, fill as studioFill } from "./studio.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TOKEN = document.querySelector('meta[name="pyrex-token"]').content;
const jget = (p) => fetch(p, { headers: { "x-pyrex-token": TOKEN } }).then(r => r.json());
const jpost = (p, b = {}) => fetch(p, { method: "POST", headers: { "x-pyrex-token": TOKEN, "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
const HUD = () => window.pyrexHUD || {};
const still = matchMedia("(prefers-reduced-motion: reduce)");
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };

let BIZ = [], NOTCLONED = [], ORDERS = [], CH = null, cur = store("pyrex.forge.biz") || null, poll = 0, from = "main";

// ---------- the briefs ----------
const BRIEFS = [
  ["next", "Next action", (b) => `Read CLAUDE.md and STATUS.md first. Then work on the next action: ${b.next || "(say what)"}. Stop at every approval gate in CLAUDE.md, and show me what you changed before committing.`],
  ["draft", "Draft for my OK", () => `Draft ___ for me to review. Don't send, post, publish or spend anything: stop and show me the draft.`],
  ["change", "Make a change", () => `I want to change ___. Make the change, then show me the diff before committing.`],
  ["research", "Research", () => `Research ___ and write what you find into the repo's research notes with sources and dates. Mark anything unverified.`],
  ["review", "Review changes", () => `Review the uncommitted changes in this repo (git diff). Tell me what changed, what looks risky and what's left. Don't commit.`],
  ["close", "Close the session", () => `Do the session close from CLAUDE.md: update STATUS.md and updates/latest.json, then show me the commit before you push.`],
];

// briefs that belong to one business only: they come after the general ones and follow that business's own gates
const BIZ_BRIEFS = {
  "3d-model-house-tour": [
    ["t-validate", "Check a capture", () => `Run pipeline/ingest/validate_capture.py on the capture folder I name: ___. Report frame count, blur and overlap in plain words and say whether it is good enough for reconstruction. Don't send anything to a client.`],
    ["t-photos", "Build photos-only tour", () => `Build the photos-only tour from the photos I name: ___, with pipeline/deliver/build_photos_only_tour.py. Confirm we have the right to use these photos first. Label it a photos tour, never a 3D model. Give me the one HTML file and don't send it to anyone.`],
    ["t-toolkit", "Test a free route", () => `Read docs/free-toolkit.md and test the free route for ___ (floor plan, staging, HDR, sky or flythrough) on my test property. Record what worked, what it cost (it must stay $0) and update the table. Install nothing from outside the library without a scan and my OK.`],
    ["t-guide", "Draft capture guide", () => `Draft the shot list and walking guide for a client or our own shooter: steady phone walk, room overlap, bracketed interiors, good light. Keep it plain and for me to review; don't send it.`],
    ["t-claims", "Claims check", () => `Check every claim in ___ against CLAUDE.md's gates: 3D only for guided capture, staged and edited images labelled, no invented numbers or reviews. List what to fix.`],
  ],
};
const briefsFor = (b) => [...BRIEFS, ...(BIZ_BRIEFS[b && b.key] || [])];

// ---------- open / close ----------
export async function open(key) {
  if (typeof key === "string" && key) { cur = key; store("pyrex.forge.biz", cur); }
  if (document.body.dataset.page === "forge") { await load(); render(); return; }
  from = document.body.dataset.page || "main";
  await steam(true);
  if (from === "ws") wsHide();
  if (from === "amaterasu" && window.pyrexBrain) window.pyrexBrain.hideSilently();
  if (from === "lantern" && window.pyrexLantern) window.pyrexLantern.hideSilently();
  document.body.dataset.page = "forge"; $("#forge").hidden = false; setBtn(true);
  await load(); render();
  clearInterval(poll); poll = setInterval(() => { if (document.body.dataset.page === "forge" && !document.hidden) refreshChanges(); }, 6000);
}
export async function close() {
  if (document.body.dataset.page !== "forge") return;
  await steam(false);
  hideSilently();
  document.body.dataset.page = "main";
}
export function hideSilently() { studioRelease(); $("#forge").hidden = true; setBtn(false); clearInterval(poll); }
function setBtn(on) { const b = $("#forgebtn"); if (b) { b.setAttribute("aria-pressed", String(on)); b.querySelector(".fl").textContent = on ? "THE HEARTH" : "THE FORGE"; } }

// ---------- data ----------
async function load() {
  const [b, o] = await Promise.all([jget("/api/biz").catch(() => null), jget("/api/forge/orders").catch(() => [])]);
  BIZ = b && Array.isArray(b.businesses) ? b.businesses.filter(x => x.started && !x.missing) : [];
  NOTCLONED = b && Array.isArray(b.businesses) ? b.businesses.filter(x => x.started && x.missing).map(x => x.name) : [];   // started businesses whose repo isn't on this PC: say so, don't hide them
  if (cur === "cozy" && HUD().state?.()?.edition === "owner" && BIZ.some(x => x.key === "websites")) {
    cur = "websites";
    store("pyrex.forge.biz", cur);
    store("pyrex.studio.view.websites", { kind: "site", biz: "cozy", dir: "site-v4" });
    HUD().setFocus?.(cur);
  }
  BIZ.push({ key: "pyrex", name: "Pyrex itself", stage: "This OS", next: "", waits: [] });
  if (!(window.pyrexBrand && window.pyrexBrand.starter)) BIZ.push({ key: "skills-library", name: "Skills library", stage: "Every skill we find", next: "", waits: [] });   // the Lantern briefs library work here
  ORDERS = Array.isArray(o) ? o : [];
  if (!cur || !BIZ.some(x => x.key === cur)) cur = (HUD().focusOf && BIZ.some(x => x.key === HUD().focusOf()) ? HUD().focusOf() : (BIZ[0] || {}).key);
  if (!b || !Array.isArray(b.businesses)) $("#forge").dataset.stale = "1"; else delete $("#forge").dataset.stale;
}
const changeRepo = () => cur === "websites" && studioRepo() === "cozy" ? "cozy" : cur;
async function refreshChanges() {
  if (!cur) return;
  const repo = changeRepo();
  const c = await jget(`/api/forge/${repo}/changes`).catch(() => null); if (!c || repo !== changeRepo()) return;
  CH = c; const el = $("#fchanges"); if (el) el.innerHTML = changesHTML();
}

// ---------- render ----------
const biz = () => BIZ.find(x => x.key === cur) || BIZ[0] || {};
function render() {
  studioRelease();   // the docked terminal goes home before the page is redrawn
  const b = biz();
  if ($("#forge").dataset.stale) { $("#forge").innerHTML = `<div class="fstale wcard"><h3>Pyrex needs a restart</h3><p>Double-click <b>Start Pyrex</b>: it replaces the old bridge by itself, and the Forge opens.</p></div>`; return; }
  const orders = ORDERS.filter(o => o.biz === b.key);
  $("#forge").innerHTML = `
  <aside class="fcol fleft">
    <div class="wcard"><h3>Work on</h3><div class="fbiz">${BIZ.map(x => `<button type="button" data-fbiz="${esc(x.key)}" aria-current="${x.key === b.key}"><b>${esc(x.name)}</b><small>${esc(String(x.stage || "").split(/[;(]/)[0].slice(0, 54))}</small>${(x.waits || []).length ? `<em>${x.waits.length}</em>` : ""}</button>`).join("")}</div>${NOTCLONED.length ? `<p class="fnote">Not on this PC yet: ${esc(NOTCLONED.join(", "))}. Run Install Pyrex and say yes to cloning the repos, then press Pull repos.</p>` : ""}</div>
    <div class="wcard fbrief"><h3>Quick briefs</h3><div class="fchips">${briefsFor(b).map(([k, n]) => `<button type="button" class="chipbtn" data-fbrief="${k}">${esc(n)}</button>`).join("")}</div>
      <p class="wmuted">A brief goes into the talk bar for you to finish; nothing is sent until you press Send.</p></div>
    <div class="wcard forders"><h3>Work orders <span class="wmuted">${esc(b.name)}</span></h3>
      <form class="faddorder" autocomplete="off"><input type="text" placeholder="Add something to do for ${esc(b.name)}…" aria-label="New work order"><button type="submit" class="btn">Add</button></form>
      <ul>${orders.map(o => `<li class="${o.done ? "done" : ""}"><button type="button" class="ftick" data-fdone="${esc(o.id)}" aria-label="${o.done ? "Mark not done" : "Mark done"}">${o.done ? "✓" : ""}</button><span>${esc(o.text)}</span>
        <span class="facts">${o.done ? "" : `<button type="button" class="mini" data-fstart="${esc(o.id)}">Start</button>`}<button type="button" class="mini" data-fdel="${esc(o.id)}" aria-label="Remove">✕</button></span></li>`).join("") || '<li class="empty">Nothing yet.</li>'}</ul>
      ${(b.waits || []).length ? `<h4>Waiting on you</h4><ol class="waiting">${b.waits.map(w => `<li>${esc(w)}</li>`).join("")}</ol>` : ""}</div>
    <div class="wcard"><h3>Changes <span class="wmuted">git, live</span></h3><div id="fchanges">${changesHTML()}</div></div>
  </aside>
  <main class="fcol fmid">
    <header class="fhead"><div><h2>The Forge <span>· ${esc(b.name)}</span></h2><p>See the work as it's built, and tell ${HUD().state?.()?.engine === "codex" ? "Codex" : "Claude Code"} what to do. It follows ${esc(b.name)}'s own CLAUDE.md: nothing public, nothing that spends money and no sign-ups without your OK, and nothing is committed or pushed until you've seen the changes.</p></div></header>
    ${studioHTML(b)}
  </main>`;
  studioMount(b);
  refreshChanges();
}
function changesHTML() {
  const c = CH;
  if (!c || c.repo !== changeRepo()) return '<p class="wmuted">Reading…</p>';
  if (c.missing) return '<p class="empty">This repo isn\'t on this PC.</p>';
  const sync = c.ahead || c.behind ? ` · ${c.ahead ? c.ahead + " to push" : ""}${c.ahead && c.behind ? ", " : ""}${c.behind ? c.behind + " to pull" : ""}` : "";
  return `<p class="fbranch"><code>${esc(c.branch)}</code>${esc(sync)}${c.stat ? ` · ${esc(c.stat)}` : ""}</p>
    ${c.files.length ? `<ul class="ffiles">${c.files.slice(0, 60).map(f => `<li><button type="button" data-fdiff="${esc(f.path)}"><i class="k-${esc(f.kind)}">${esc(f.kind)}</i>${esc(f.path)}</button></li>`).join("")}</ul>${c.files.length > 60 ? `<p class="wmuted">and ${c.files.length - 60} more</p>` : ""}`
      : '<p class="wmuted">No uncommitted changes.</p>'}
    <h4>Last commits</h4><ul class="wfeed">${c.log.map(l => `<li><time>${esc(l.at.slice(5, 10))}</time><span>${esc(l.text)}</span></li>`).join("")}</ul>`;
}

// ---------- events ----------
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.id === "forgebtn") return document.body.dataset.page === "forge" ? close() : open();
  if (!t.closest("#forge")) return;
  if (t.dataset.fbiz) return switchTo(t.dataset.fbiz);
  if (t.dataset.fbrief) { const b = biz(), f = briefsFor(b).find(x => x[0] === t.dataset.fbrief); studioFill(f[2](b)); return; }
  if (t.dataset.fstart) { const o = ORDERS.find(x => x.id === t.dataset.fstart); if (o) studioFill(`Work order: ${o.text}. Read CLAUDE.md and STATUS.md first, stop at every approval gate, and show me what changed before committing.`); return; }
  if (t.dataset.fdone) { const o = ORDERS.find(x => x.id === t.dataset.fdone); const r = await jpost("/api/forge/orders", { action: o && o.done ? "undo" : "done", id: t.dataset.fdone }); if (r.ok) { ORDERS = r.orders; render(); } return; }
  if (t.dataset.fdel) { const r = await jpost("/api/forge/orders", { action: "remove", id: t.dataset.fdel }); if (r.ok) { ORDERS = r.orders; render(); } return; }
  if (t.dataset.fdiff) {
    const d = await jget(`/api/forge/${changeRepo()}/diff?path=${encodeURIComponent(t.dataset.fdiff)}`).catch(() => ({ error: "The bridge didn't answer." }));
    const body = d.error ? `<p class="fix">${esc(d.error)}</p>` : `<pre class="fdiff">${d.text.split("\n").map(l => `<span class="${l.startsWith("+") && !l.startsWith("+++") ? "a" : l.startsWith("-") && !l.startsWith("---") ? "d" : l.startsWith("@@") ? "h" : ""}">${esc(l)}</span>`).join("\n")}</pre>`;
    const m = $("#modal"); $("#mtitle").textContent = t.dataset.fdiff; $("#mbody").innerHTML = body; m.dataset.job = ""; if (!m.open) m.showModal();
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest(".faddorder"); if (!f) return; e.preventDefault();
  const inp = f.querySelector("input"); const text = inp.value.trim(); if (!text) return;
  const r = await jpost("/api/forge/orders", { action: "add", biz: cur, text }); if (r.ok) { ORDERS = r.orders; render(); } else HUD().note && HUD().note(r.error);
});
addEventListener("keydown", (e) => { if (e.ctrlKey && e.shiftKey && e.code === "KeyF") { e.preventDefault(); document.body.dataset.page === "forge" ? close() : open(); } });

// ---------- the switch: hologram → fire tornado → it burns away top to bottom → steam fills the room → the Forge ----------
let puffImg = null;
function puff() {
  if (puffImg) return puffImg;
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, "rgba(228,232,236,.55)"); gr.addColorStop(.45, "rgba(214,220,226,.25)"); gr.addColorStop(1, "rgba(200,206,214,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return (puffImg = c);
}
function steam(inward) {
  return new Promise((res) => {
    const anim = localStorage.getItem("pyrex.look.switchAnim") || "full";
    if (still.matches || anim === "off") { document.body.classList.add("ws-fade"); setTimeout(() => { document.body.classList.remove("ws-fade"); res(); }, 160); return; }
    if (window.pyrexSfx) window.pyrexSfx.whoosh(inward ? { dur: 2.4, steam: true, steamAt: anim === "quick" ? .9 : 1.9 } : { dur: 1.6, steam: true, steamAt: .1 });   // fire, then steam
    const cv = $("#warp"), ctx = cv.getContext("2d"), dpr = Math.min(1.5, devicePixelRatio || 1);
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); cv.hidden = false;
    const W = cv.width, H = cv.height, cx = W / 2, M = Math.min(W, H);
    const PAL = ["200,16,46", "255,70,60", "255,122,61", "255,170,60", "255,214,120", "255,240,200", "255,90,120"].map(c => glowSprite(c, 32));
    const orb = document.getElementById("orb"), ob = orb ? orb.getBoundingClientRect() : null;
    const hasHolo = inward && ob && ob.width > 20;
    const hx = hasHolo ? (ob.left + ob.width / 2) * dpr : cx, hy = hasHolo ? (ob.top + ob.height / 2) * dpr : H * .47, hR = hasHolo ? ob.width * .37 * dpr : M * .2;
    const N = 2200, P = Array.from({ length: N }, (_, i) => { const t = holoPoint(i); return { tx: t.x, ty: t.y, tcol: t.c, h: Math.pow(Math.random(), .8), th: Math.random() * Math.PI * 2, size: .6 + Math.random() * .9, gone: false }; });
    const S = [];   // steam puffs
    const T = inward ? { holo: hasHolo ? 450 : 0, tornado: 850, burn: 1100, fill: 700, clear: 1100 } : { holo: 0, tornado: 0, burn: 0, fill: 700, clear: 1100 };
    const t1 = T.holo, t2 = t1 + T.tornado, t3 = t2 + T.burn, t4 = t3 + T.fill, t5 = t4 + T.clear;
    const ease = (x) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, cl = (x) => Math.max(0, Math.min(1, x)), lerp = (a, b, u) => a + (b - a) * u;
    let clock = 0, last = performance.now(), swapped = false, skip = false;
    const slow = anim === "quick" ? .5 : 1;
    const onSkip = (e) => { if (e.type === "pointerdown" || e.key === "Escape") skip = true; };
    addEventListener("pointerdown", onSkip, true); addEventListener("keydown", onSkip, true);
    if (hasHolo && orb) orb.style.opacity = "0";   // the particles take the hologram's place
    const addPuff = (x, y, big) => S.push({ x, y, r: (big ? 120 : 40 + Math.random() * 50) * dpr, vx: (Math.random() - .5) * .4 * dpr, vy: -(0.4 + Math.random() * .9) * dpr, a: 0, life: 0, max: 1600 + Math.random() * 1400 });
    const step = (now) => {
      const dt = Math.min(40, now - last); clock += dt * (1 / slow); last = now;
      let el = clock; if (skip) el = clock = Math.max(el, t5);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "source-over"; ctx.clearRect(0, 0, W, H);
      const dark = el < t3 ? ease(cl(el / Math.max(1, t1 + 300))) * .85 : el < t4 ? .85 : .85 * (1 - ease(cl((el - t4) / T.clear)));
      ctx.fillStyle = `rgba(3,4,6,${dark})`; ctx.fillRect(0, 0, W, H);
      const tt = el / 1000;
      // fire: the hologram, then the tornado, burning away from the top
      if (el < t3) {
        ctx.globalCompositeOperation = "lighter";
        const cut = el < t2 ? 1.1 : 1.05 - ease(cl((el - t2) / T.burn)) * 1.15;   // the burn line moves from the top of the funnel to its floor
        for (const p of P) {
          if (p.gone) continue;
          const th = p.th + tt * (3.2 + p.h * 4.5), fr = (M * .03 + M * .2 * Math.pow(p.h, 1.6)) * (1 + .12 * Math.sin(tt * 5 + p.h * 9));
          const vx = cx + Math.cos(th) * fr, vy = H * .86 - p.h * H * .72, depth = .55 + .45 * Math.sin(th);
          const ex = hx + p.tx * hR, ey = hy + p.ty * hR;
          let x, y, a, col, s = p.size;
          if (el < t1) { x = ex; y = ey; a = .9; col = p.tcol; }
          else { const u = ease(cl((el - t1) / Math.max(1, T.tornado * .8))); x = lerp(ex, vx, u); y = lerp(ey, vy, u); a = lerp(.9, .45 + .55 * depth, u); col = u > .4 ? Math.min(5, (1 + p.h * 3 + depth * 1.5) | 0) : p.tcol; s *= lerp(1, .7 + .6 * depth, u); }
          if (el >= t2 && p.h > cut) { p.gone = true; if (Math.random() < .09) addPuff(x, y, false); continue; }
          const r = 7 * dpr * s; ctx.globalAlpha = Math.max(0, Math.min(1, a)); ctx.drawImage(PAL[col], x - r, y - r, r * 2, r * 2);
        }
        ctx.globalAlpha = 1;
      }
      // steam: puffs from the burn, then the room fills and slowly clears
      ctx.globalCompositeOperation = "source-over";
      if (el >= t3 && el < t4 && S.length < 260) for (let k = 0; k < 6; k++) addPuff(Math.random() * W, H * (.35 + Math.random() * .75), true);
      const img = puff();
      for (const s of S) {
        s.life += dt / slow; s.x += s.vx * dt / 16; s.y += s.vy * dt / 16; s.r *= 1 + .0009 * dt;
        const k = s.life / s.max; s.a = k < .2 ? k / .2 : 1 - (k - .2) / .8;
        const fade = el > t4 ? 1 - ease(cl((el - t4) / T.clear)) : 1;
        ctx.globalAlpha = Math.max(0, s.a) * .9 * fade; ctx.drawImage(img, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      }
      ctx.globalAlpha = 1;
      const fog = el < t3 ? 0 : el < t4 ? ease(cl((el - t3) / T.fill)) * .62 : .62 * (1 - ease(cl((el - t4) / T.clear)));
      if (fog > 0) { ctx.fillStyle = `rgba(206,212,218,${fog})`; ctx.fillRect(0, 0, W, H); }
      if (!swapped && el >= t3 + T.fill * .8) { swapped = true; if (orb) orb.style.opacity = ""; res(); }   // the room is full of steam: swap behind it
      if (el < t5) requestAnimationFrame(step);
      else {
        if (!swapped) { swapped = true; if (orb) orb.style.opacity = ""; res(); }
        ctx.clearRect(0, 0, W, H); cv.hidden = true;
        removeEventListener("pointerdown", onSkip, true); removeEventListener("keydown", onSkip, true);
      }
    };
    requestAnimationFrame(step);
  });
}

// move the Forge to another business (the Work on list, and the Switch panel in the Live bar)
function switchTo(k) { if (!BIZ.some(x => x.key === k) || k === cur) return false; cur = k; store("pyrex.forge.biz", cur); CH = null; HUD().setFocus && HUD().setFocus(cur); render(); return true; }
// a brief from another page (the Lantern): open the Forge on that folder with the brief in the talk bar; you press Send
async function brief(key, text) { await open(key); setTimeout(() => studioFill(text), 400); }
window.pyrexForge = { refreshChanges, open, close, hideSilently, brief, switchTo, list: () => BIZ.map(x => ({ key: x.key, name: x.name, stage: x.stage })), isOpen: () => document.body.dataset.page === "forge" };
