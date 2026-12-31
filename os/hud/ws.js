import { slot as booksSlot, mountAll as booksMount, CONF as BOOKS } from "./books.js";
// The Watchfire: Pyrex's second page, for running each business. Opened with the Watchfire button,
// Ctrl+Shift+W, or by saying "switch to workstation" / "open e-commerce"; "main page" goes back.
//   Overview   the globe (the old control centre's map engine) and every business, each one folding open
//   per business  a deep dive laid out like the apps in that niche (Shopify, AgencyAnalytics, Pipedrive and
//              Moxie, YouTube Studio and Content Rewards, a research board), with its animated pipeline,
//              its skills, its agents and its documents.
// Every figure comes from /api/biz, which reads each business's own repo; nothing here is invented.
const TOKEN = document.querySelector('meta[name="pyrex-token"]').content;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const jget = (p) => fetch(p, { headers: { "x-pyrex-token": TOKEN } }).then(r => r.json());
const jpost = (p, b = {}) => fetch(p, { method: "POST", headers: { "x-pyrex-token": TOKEN, "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
const still = matchMedia("(prefers-reduced-motion: reduce)");
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
const HUD = () => window.pyrexHUD || {};

let B = null;                       // /api/biz
let tab = store("pyrex.ws.tab") || "overview";
const sub = store("pyrex.ws.sub") || {};
const folded = store("pyrex.ws.folded") || {};
let map = null;

// ---------- open / close, with the warp ----------
export async function open(key) {
  if (key) { tab = key; store("pyrex.ws.tab", tab); }
  if (key && key !== "overview" && window.pyrexHUD && window.pyrexHUD.setFocus) window.pyrexHUD.setFocus(key);   // the business you open becomes Pyrex's focus
  if (document.body.dataset.page === "ws") { render(); return; }
  await warp(true);
  if (window.pyrexForge) window.pyrexForge.hideSilently();   // coming from the Forge
  if (window.pyrexBrain) window.pyrexBrain.hideSilently();   // coming from Amaterasu
  if (window.pyrexLantern) window.pyrexLantern.hideSilently();   // coming from the Lantern
  document.body.dataset.page = "ws"; $("#ws").hidden = false; $("#wsbtn").setAttribute("aria-pressed", "true"); $("#wsbtn span").textContent = "The Hearth";
  if (!B) await load(); else render();
  load();                            // refresh in the background
}
// hide the Watchfire without its animation (another page's switch is covering the screen)
export function hideSilently() {
  $("#ws").hidden = true; $("#wsbtn").setAttribute("aria-pressed", "false"); $("#wsbtn span").textContent = "The Watchfire"; placeOrb(false);
}
export async function close() {
  if (document.body.dataset.page !== "ws") return;
  await warp(false);
  document.body.dataset.page = "main"; $("#ws").hidden = true; $("#wsbtn").setAttribute("aria-pressed", "false"); $("#wsbtn span").textContent = "The Watchfire";
}
const STALE = `<div class="wcard"><h3>Pyrex needs a restart</h3><p>The page updated, but the bridge running on this PC is still the older one, so it can't serve the Watchfire yet.</p>
  <p>Double-click <b>Start Pyrex</b> (in the Pyrex folder on your Desktop, under os\\setup): it replaces the old bridge by itself.</p></div>`;
async function load() {
  try {
    const r = await jget("/api/biz");
    if (!r || !Array.isArray(r.businesses)) { B = null; $("#wsnav").innerHTML = ""; $("#wsmain").innerHTML = STALE; return; }
    B = r; render();
  } catch { $("#wsmain").innerHTML = '<p class="empty">The bridge didn\'t answer. Start Pyrex from its shortcut.</p>'; }
}

// The switch between the main page and the Watchfire, in Pyrex's own particles (owner, Dec 3):
// fire catches along the bottom of the screen, gathers into a fire tornado, the tornado becomes Pyrex's
// hologram (shell, ring and flame), and then the real hologram takes over: going in, it backs away into the
// Watchfire's background and hovers there behind the pages; coming out, it returns to its place on the main page.
// The page swaps while the hologram holds. Click or Esc skips to the end. Reduced motion: a short fade.
const orbEl = document.getElementById("orb"), orbHome = document.createComment("orb home");
if (orbEl) orbEl.before(orbHome);
const wsbg = (() => { const d = document.createElement("div"); d.id = "wsbg"; d.setAttribute("aria-hidden", "true"); document.body.prepend(d); return d; })();
// put the hologram behind the Watchfire, or back on the main page
export function placeOrb(onWs, front) {
  if (!orbEl) return;
  if (onWs && document.body.dataset.wsholo === "off") onWs = false;   // Settings: no hologram behind the Watchfire
  if (onWs) { if (orbEl.parentElement !== wsbg) wsbg.append(orbEl); wsbg.classList.toggle("front", !!front); }
  else { wsbg.classList.remove("front"); if (orbEl.parentElement === wsbg) orbHome.after(orbEl); }
}
export function glowSprite(rgb, px) {
  const c = document.createElement("canvas"); c.width = c.height = px; const g = c.getContext("2d");
  const gr = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(.25, `rgba(${rgb},.55)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, px, px); return c;
}
// points of the hologram, in units of its radius: a rim-lit shell, the tilted ring, and the flame at the heart
export function holoPoint(i) {
  const r = Math.random(), TAU = Math.PI * 2;
  if (r < .55) { const a = Math.random() * TAU, z = Math.pow(Math.random(), .35); return { x: Math.cos(a) * z, y: Math.sin(a) * z, c: 6 }; }   // shell, denser at the rim
  if (r < .78) { const a = Math.random() * TAU, x = Math.cos(a) * 1.22, y = Math.sin(a) * .34, k = -.14; return { x: x * Math.cos(k) - y * Math.sin(k), y: x * Math.sin(k) + y * Math.cos(k), c: 1 }; }   // ring
  const h = Math.random(), w = .16 * Math.sin(Math.PI * Math.min(1, h * 1.15)) * (1 - h * .6);   // flame: a teardrop, hot at the base
  return { x: (Math.random() - .5) * 2 * w, y: .32 - h * .72, c: h < .3 ? 5 : h < .6 ? 4 : 3 };
}
function warp(inward) {
  return new Promise(async (res) => {
    const anim = localStorage.getItem("pyrex.look.switchAnim") || "full";   // Settings → Page switch
    if (still.matches || anim === "off") { document.body.classList.add("ws-fade"); setTimeout(() => { document.body.classList.remove("ws-fade"); res(); placeOrb(inward, false); }, 160); return; }
    if (window.pyrexSfx) window.pyrexSfx.whoosh({ dur: anim === "quick" ? 1.4 : 2.4 });   // the fire's sound
    const cv = $("#warp"), ctx = cv.getContext("2d"), dpr = Math.min(1.5, devicePixelRatio || 1);
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); cv.hidden = false;
    const W = cv.width, H = cv.height, cx = W / 2, M = Math.min(W, H);
    // the flame palette of the core: deep red to amber to white-hot, plus the shell's pink
    const PAL = ["200,16,46", "255,70,60", "255,122,61", "255,170,60", "255,214,120", "255,240,200", "255,90,120"];
    const spr = PAL.map(c => glowSprite(c, 32));
    const N = 2400;
    const P = Array.from({ length: N }, (_, i) => { const t = holoPoint(i);
      return { bx: Math.random() * W, seed: Math.random() * 1000, h: Math.pow(Math.random(), .8), th: Math.random() * Math.PI * 2, heat: Math.random(), tx: t.x, ty: t.y, tcol: t.c, size: .6 + Math.random() * .9 }; });
    const T = { fire: 650, tornado: 850, holo: 700, hold: 350, settle: 650 };
    const t1 = T.fire, t2 = t1 + T.tornado, t3 = t2 + T.holo, t4 = t3 + T.hold, t5 = t4 + T.settle;
    const ease = (x) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, cl = (x) => Math.max(0, Math.min(1, x));
    const lerp = (a, b, u) => a + (b - a) * u;
    let clock = 0, last = performance.now(), swapped = false, dest = null, skip = false;
    const slow = (Number(window.__pyrexWarpSlow) || 1) * (anim === "quick" ? .5 : 1);   // __pyrexWarpSlow: tests only
    const onSkip = (e) => { if (e.type === "pointerdown" || e.key === "Escape") skip = true; };
    addEventListener("pointerdown", onSkip, true); addEventListener("keydown", onSkip, true);
    document.body.classList.add(inward ? "ws-going" : "ws-leaving");
    // the hologram forms where the real one is now, at its size
    const ob = orbEl ? orbEl.getBoundingClientRect() : { left: innerWidth / 2 - 200, top: innerHeight * .25, width: 400, height: 400 };
    const hR0 = ob.width * .37 * dpr, hx0 = (ob.left + ob.width / 2) * dpr, hy0 = (ob.top + ob.height / 2) * dpr;
    const hR = Math.max(hR0, M * .2), hx = cx, hy = H * .47;
    const finish = () => {
      ctx.clearRect(0, 0, W, H); cv.hidden = true; document.body.classList.remove("ws-going", "ws-leaving");
      removeEventListener("pointerdown", onSkip, true); removeEventListener("keydown", onSkip, true);
      if (inward) requestAnimationFrame(() => placeOrb(true, false));   // the hologram backs away into the background
    };
    const step = (now) => {
      // the clock moves at most 40 ms a frame, so a busy moment (the new page building) pauses the fire instead of skipping it
      clock += Math.min(40, now - last) / slow; last = now;
      let el = clock; if (skip) el = clock = Math.max(el, t5);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "source-over"; ctx.clearRect(0, 0, W, H);
      const bg = el < t1 ? ease(el / t1) * .9 : el < t4 ? .9 : .9 * (1 - ease(cl((el - t4) / T.settle)));
      ctx.fillStyle = `rgba(3,4,6,${bg})`; ctx.fillRect(0, 0, W, H);
      if (!swapped && el >= t3) {   // swap while the hologram holds; the real one is put front and centre for the hand-off
        swapped = true; res(); placeOrb(inward, true);
        requestAnimationFrame(() => { const b = orbEl ? orbEl.getBoundingClientRect() : ob; dest = { x: (b.left + b.width / 2) * dpr, y: (b.top + b.height / 2) * dpr, r: b.width * .37 * dpr }; });
      }
      ctx.globalCompositeOperation = "lighter";
      const tt = el / 1000, fade = el < t4 ? 1 : 1 - ease(cl((el - t4) / T.settle));
      for (const p of P) {
        // 1. fire along the bottom: tongues rising and licking sideways
        const life = (tt * (1.4 + p.heat) + p.seed) % 1, rise = Math.pow(life, 1.3) * H * (.18 + .3 * p.heat) * cl(el / (t1 * .7));
        const fx = p.bx + Math.sin(tt * 6 + p.seed) * 14 * dpr * life, fy = H + 6 * dpr - rise;
        // 2. the fire tornado: narrow at the floor, wide at the top, turning faster as it rises
        const th = p.th + tt * (3.2 + p.h * 4.5), fr = (M * .03 + M * .2 * Math.pow(p.h, 1.6)) * (1 + .12 * Math.sin(tt * 5 + p.h * 9));
        const vx = cx + Math.cos(th) * fr + Math.sin(tt * 2.3 + p.h * 4) * M * .03 * p.h, vy = H * .86 - p.h * H * .72, depth = .55 + .45 * Math.sin(th);
        // 3. the hologram, turning slowly
        const gx = p.tx, gy = p.ty;
        const d = dest && el > t4 ? { x: lerp(hx, dest.x, ease(cl((el - t4) / T.settle))), y: lerp(hy, dest.y, ease(cl((el - t4) / T.settle))), r: lerp(hR, dest.r, ease(cl((el - t4) / T.settle))) } : { x: hx, y: hy, r: hR };
        const ex = d.x + gx * d.r, ey = d.y + gy * d.r;
        let x, y, a = 1, s = p.size, col;
        if (el < t1) { x = fx; y = fy; a = (1 - life) * .9; col = Math.min(5, (p.heat * 3 + (1 - life) * 2) | 0); }
        else if (el < t2) { const u = ease(cl((el - t1) / T.tornado)); x = lerp(fx, vx, u); y = lerp(fy, vy, u); a = lerp((1 - life) * .9, .45 + .55 * depth, u); s *= lerp(1, .7 + .6 * depth, u); col = Math.min(5, (1 + p.h * 3 + depth * 1.5) | 0); }
        else if (el < t3) { const u = ease(cl((el - t2) / T.holo)), sw = (1 - u) * (1 - u) * 2.2;
          const ox = ex - hx, oy = ey - hy, rx = hx + ox * Math.cos(sw) - oy * Math.sin(sw), ry = hy + ox * Math.sin(sw) + oy * Math.cos(sw);
          x = lerp(vx, rx, u); y = lerp(vy, ry, u); a = lerp(.45 + .55 * depth, .9, u); col = u > .6 ? p.tcol : Math.min(5, (2 + p.h * 3) | 0); }
        else { x = ex; y = ey; a = .9 * fade; col = p.tcol; s *= lerp(1, .6, 1 - fade); }
        const r = 7 * dpr * s;
        ctx.globalAlpha = Math.max(0, Math.min(1, a));
        ctx.drawImage(spr[col], x - r, y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
      if (el < t5) requestAnimationFrame(step);
      else { if (!swapped) { swapped = true; res(); placeOrb(inward, true); } finish(); }
    };
    requestAnimationFrame(step);
  });
}

// ---------- the skills library: always linked here (owner, Dec 3) ----------
let LIB = null, libSub = store("pyrex.ws.libsub") || "matrix", libQ = "";
async function renderLibrary() {
  if (!LIB) { $("#wsmain").innerHTML = '<p class="wmuted">Reading the skills library…</p>'; LIB = await jget("/api/library").catch(() => ({ error: true })); if (tab !== "library") return; }
  const L = LIB;
  if (L.error || L.missing) { $("#wsmain").innerHTML = `<header class="wshead"><div><h2>Skills library</h2><p>${L.missing ? "The skills-library repo isn't on this PC yet. Run Install Pyrex to clone it." : "The bridge didn't answer. Restart Pyrex."}</p></div></header>`; return; }
  const used = L.approved.filter(r => r.usedBy.length).length;
  const tabs = [["matrix", "Who uses what"], ["approved", `Approved (${L.approved.length})`], ["inbox", `Inbox (${L.inbox.length})`], ["tools", `Tools and software (${L.tools.length + L.software.length})`], ["skipped", `Skipped (${L.skipped.length})`], ["index", `Not reviewed yet (${L.indexTotal})`]];
  const k = (label, v, note) => `<div class="wkpi"><span>${esc(label)}</span><b>${esc(String(v))}</b>${note ? `<small>${esc(note)}</small>` : ""}</div>`;
  $("#wsmain").innerHTML = `
  <header class="wshead"><div><h2><i class="dot lib"></i>Skills library</h2><p>bridgecitysites/skills-library · last change ${esc(L.updated || "?")} · every project checks it at each stage</p></div>
    <div class="wshead-acts"><button type="button" class="btn" data-libfresh>Re-read</button><button type="button" class="btn" data-wsterm="skills-library">Open Claude Code here</button></div></header>
  <div class="wcard span2"><div class="wkpis">${k("Approved", L.approved.length, "reviewed, installable")}${k("In use", used, "approved and enabled somewhere")}${k("Inbox", L.inbox.length, "found, not reviewed")}${k("Tools", L.tools.length, "paid apps and sites")}${k("Software we own", L.software.length, "the Craft suite and more")}${k("Unreviewed index", L.indexTotal, L.index.map(i => i.file).join(", "))}</div></div>
  <nav class="wsubtabs" role="tablist">${tabs.map(([kk, n]) => `<button type="button" role="tab" data-libsub="${kk}" aria-selected="${kk === libSub}">${esc(n)}</button>`).join("")}</nav>
  <div class="wlibbar"><input type="search" class="search" id="libq" placeholder="Filter by name or what it does…" value="${esc(libQ)}" aria-label="Filter the library"></div>
  <div class="wsbody" id="libbody">${libBody()}</div>`;
  $("#libq").addEventListener("input", (e) => { libQ = e.target.value; $("#libbody").innerHTML = libBody(); });
}
function libBody() {
  const L = LIB, q = libQ.trim().toLowerCase(), hit = (r) => !q || (r.name + " " + r.what + " " + r.projects).toLowerCase().includes(q);
  const users = L.users;
  if (libSub === "matrix") {
    const rows = L.approved.filter(hit).sort((a, b) => b.usedBy.length - a.usedBy.length || a.name.localeCompare(b.name));
    const col = (u) => L.approved.filter(r => r.usedBy.includes(u.key)).length;
    return `<div class="wcard"><h3>Who uses what <span class="wmuted">approved skills × businesses · lit = enabled in that repo</span></h3>
      <div class="wmatrix"><table><thead><tr><th>Skill</th>${users.map(u => `<th title="${esc(u.name)}"><span>${esc(u.name)}</span><small>${col(u)}</small></th>`).join("")}</tr></thead>
      <tbody>${rows.map(r => `<tr><td><b>${esc(r.name)}</b><small>${esc(r.what.slice(0, 110))}${r.what.length > 110 ? "…" : ""}</small></td>${users.map(u => `<td class="${r.usedBy.includes(u.key) ? "on" : ""}" title="${esc(r.name)} · ${esc(u.name)}: ${r.usedBy.includes(u.key) ? "enabled" : "not enabled"}">${r.usedBy.includes(u.key) ? "<i></i>" : ""}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="wsrc">Source: ${esc(L.source)}. Adding a skill to a business stays a scan and, for anything outside Approved, your OK.</p></div>`;
  }
  if (libSub === "index") return `<div class="wcard"><h3>Not reviewed yet</h3><ul class="wdocs">${L.index.map(i => `<li><b>${esc(i.file)}</b> · ${i.count} skills from ${i.link ? `<a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.source)}</a>` : esc(i.source)}</li>`).join("")}</ul><p class="wsrc">Search these before building anything from scratch; ask to add one and it goes to the Inbox for review.</p></div>`;
  const list = libSub === "tools" ? [...L.tools, ...L.software.map(r => ({ ...r, kind: "Software we own" }))] : (L[libSub] || []);
  const card = (r) => `<article class="wlib"><header><b>${esc(r.name)}</b>${r.usedBy.length ? `<span class="wused">${r.usedBy.map(u => esc((users.find(x => x.key === u) || { name: u }).name)).join(" · ")}</span>` : ""}</header>
    <p>${esc(r.what)}</p><footer>${r.projects ? `<span>tags: ${esc(r.projects)}</span>` : ""}${r.cost ? `<span>${esc(r.cost)}</span>` : ""}${r.verdict ? `<span class="v">${esc(r.verdict.slice(0, 140))}</span>` : ""}${r.install ? `<code>${esc(r.install)}</code>` : ""}${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">source</a>` : ""}</footer></article>`;
  const shown = list.filter(hit);
  return `<div class="wlibgrid">${shown.map(card).join("") || '<p class="empty">Nothing matches.</p>'}</div>`;
}

// ---------- rendering ----------
const BIZ = () => (B ? B.businesses : []);
// the starter edition: its person's own words (deals, requests, projects) instead of Bridge City's
const ST = () => !!(B && B.starter);
const W = () => (B && B.profile) || { noun: "project", nouns: "projects", place: "Where you work" };
const cap = (s) => String(s || "").replace(/^./, c => c.toUpperCase());
function render() {
  if (!B) return;
  $("#wsnav").innerHTML = [`<button type="button" data-wstab="overview" aria-current="${tab === "overview"}"><i class="dot base"></i><span><b>Overview</b><small>${ST() ? `every ${esc(W().noun)}, at a glance` : "every business, on the map"}</small></span></button>`,
    ...(ST() ? [] : [`<button type="button" data-wstab="library" aria-current="${tab === "library"}"><i class="dot lib"></i><span><b>Skills library</b><small>every skill, and who uses it</small></span></button>`]),
    ...BIZ().filter(b => b.started !== false).map(b => `<button type="button" data-wstab="${esc(b.key)}" aria-current="${tab === b.key}"><i class="dot ${light(b)}"></i><span><b>${esc(b.name)}</b><small>${esc(short(b.stage))}</small></span>${(b.waits || []).length ? `<em title="waiting on you">${b.waits.length}</em>` : ""}</button>`)].join("");
  const b = BIZ().find(x => x.key === tab);
  if (ST() && !BIZ().length && tab === "overview") { renderEmpty(); pipelines.scan(); return; }
  if (tab === "library" && !ST()) renderLibrary(); else if (tab === "overview" || !b) renderOverview(); else renderBiz(b);
  pipelines.scan();
}
const short = (s) => String(s || "").split(/[;(]/)[0].slice(0, 60);
const light = (b) => !b.started ? "planned" : (b.waits || []).length ? "waits" : "live";

function kpiHTML(k) {
  return `<div class="wkpi${k.hot ? " hot" : ""}" title="${esc(k.source)}${k.note ? " · " + esc(k.note) : ""}"><span>${esc(k.label)}</span><b>${esc(k.value)}</b>${k.note ? `<small>${esc(k.note)}</small>` : ""}</div>`;
}
function pipeHTML(p, big) {
  if (!p) return "";
  return `<div class="wpipe${big ? " big" : ""}"><canvas data-pipe='${esc(JSON.stringify(p))}' aria-hidden="true"></canvas>
    <ol class="wpipe-labels">${p.stages.map(s => `<li class="${p.kind === "milestone" ? (s.done ? "done" : s.current ? "cur" : "") : (s.count ? "done" : "")}"><b>${p.kind === "milestone" ? (s.done ? "✓" : s.current ? "●" : "○") : esc(s.count)}</b><span>${esc(s.name)}</span>${s.note ? `<small>${esc(s.note)}</small>` : ""}</li>`).join("")}</ol>
    <p class="wsrc">Source: ${esc(p.source)}</p></div>`;
}
function spark30(a) {
  if (!a) return "";
  const max = Math.max(1, ...a.series), w = 100, h = 22, step = w / 29;
  const d = a.series.map((v, i) => (i ? "L" : "M") + (i * step).toFixed(1) + " " + (h - 2 - (v / max) * (h - 4)).toFixed(1)).join(" ");
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="${d} L${w} ${h} L0 ${h} Z"/><path class="line" d="${d}"/></svg>`;
}

// ---------- Overview: the globe and every business ----------
function renderOverview() {
  const all = BIZ(), started = all.filter(b => b.started && !b.missing);
  const waits = all.reduce((n, b) => n + (b.waits || []).length, 0);
  const commits = started.reduce((n, b) => n + ((b.activity || {}).total30 || 0), 0);
  const feed = started.flatMap(b => ((b.activity || {}).recent || []).map(r => ({ ...r, biz: b.name }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 9);
  const st = ST(), w = W();
  $("#wsmain").innerHTML = `
  <header class="wshead"><div><h2>Overview</h2><p>${st ? `${esc(w.place)}, and how each ${esc(w.noun)} stands.` : "Where Bridge City works, and how each business stands."} Updated ${esc(new Date(B.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}.</p></div>
    <div class="wshead-acts"><button type="button" class="mini" id="wsrefresh">Refresh</button></div></header>
  <section class="wtheatre">
    <div class="wmapcol">
      <nav class="k-crumbs" aria-label="Map level" ${st ? "hidden" : ""}>${[["globe", "Globe"], ["continent", "North America"], ["country", "Canada"], ["province", "Saskatchewan"], ["city", "Saskatoon"]].map(([l, n], i) => `<button type="button" class="k-crumb" data-level="${l}" aria-current="${i === 0}">${n}</button>`).join("")}</nav>
      <div class="k-map" id="wsmap" tabindex="0" role="application" aria-label="Map of where Bridge City works, from the globe down to Saskatoon. Arrow keys pan, plus and minus zoom, Backspace goes up a level."></div>
      <div class="k-map-foot">
        <div class="k-map-legend" role="group" aria-label="Map layers">
          <button type="button" class="k-map-toggle" data-layer="hq" aria-pressed="true"><i class="k-lg k-lg--hq"></i>Home base</button>
          ${st ? "" : `<button type="button" class="k-map-toggle" data-layer="leads" aria-pressed="true"><i class="k-lg k-lg--lead"></i>Web Forge leads</button>
          <button type="button" class="k-map-toggle" data-layer="markets" aria-pressed="true"><i class="k-lg k-lg--market"></i>Shop #1 markets</button>`}
        </div>
        <p class="k-map-attrib">Map data © OpenStreetMap contributors (ODbL) through OpenMapTiles and OpenFreeMap, and Natural Earth. Click a place to fly in; double-click to dive.</p>
      </div>
    </div>
    <aside class="wpulse">
      <h3>${st ? "Pulse" : "Company pulse"}</h3>
      <div class="wkpis two">${st ? kpiHTML({ label: cap(w.nouns) + " followed", value: all.length, source: "your profile" }) + kpiHTML({ label: "Linked to files", value: all.filter(b => b.source && b.source.type !== "none").length, source: "repos, folders and vaults" })
        : kpiHTML({ label: "Businesses running", value: started.length, source: "repos on this PC" }) + kpiHTML({ label: "Planned", value: all.length - started.length, source: "hq/businesses", note: all.filter(b => b.started === false).map(b => b.name).join(", ") })}
        ${kpiHTML({ label: "Waiting on you", value: waits, source: st ? "what each project waits on you for" : "each business's updates/latest.json", hot: waits > 0 })}${kpiHTML({ label: st ? "Changes, 30 days" : "Commits, 30 days", value: commits, source: st ? "git commits and edited notes" : "git log of each business repo" })}</div>
      <h3>Latest work</h3>
      <ul class="wfeed">${feed.map(f => `<li><time>${esc(f.date.slice(5))}</time><b>${esc(f.biz)}</b><span>${esc(f.text)}</span></li>`).join("") || '<li class="empty">No commits in 30 days.</li>'}</ul>
    </aside>
  </section>
  <section class="wbizlist">
    <div class="wbizlist-head"><h3>${st ? esc(cap(w.nouns)) : "Businesses"}</h3><span><button type="button" class="link" data-foldall="open">Open all</button> · <button type="button" class="link" data-foldall="close">Fold all</button></span></div>
    ${all.filter(b => b.started !== false).map(b => {
      const isFolded = folded[b.key] ?? !b.started;      // businesses that haven't started fold away by default
      return `<article class="wbiz${isFolded ? " folded" : ""}" data-biz="${esc(b.key)}">
        <header><button type="button" class="wfold" data-fold="${esc(b.key)}" aria-expanded="${!isFolded}" aria-label="${isFolded ? "Open" : "Fold"} ${esc(b.name)}"><i></i></button>
          <i class="dot ${light(b)}"></i><div class="wbiz-name"><b>${esc(b.name)}</b><small>${esc(b.sub)}</small></div>
          <span class="wbiz-stage">${esc(short(b.stage))}</span>
          ${(b.waits || []).length ? `<em class="wwaits">${b.waits.length} waiting on you</em>` : ""}
          <button type="button" class="btn" data-wstab="${esc(b.key)}">Deep dive →</button></header>
        <div class="wbiz-body">
          <div class="wkpis">${(b.kpis || []).slice(0, 6).map(kpiHTML).join("")}</div>
          ${pipeHTML(b.pipeline)}
          <div class="wnext"><p><span>Next</span>${esc(b.next || "—")}</p>${b.blocked ? `<p><span>Blocked on</span>${esc(b.blocked)}</p>` : ""}${b.summary ? `<p><span>What it is</span>${esc(b.summary)}</p>` : ""}</div>
        </div></article>`;
    }).join("")}
  </section>`;
  mountMap();
}

function mountMap() {
  if (map) { try { map.destroy(); } catch {} map = null; }
  const el = $("#wsmap"); if (!el || !window.CCMap) return;
  const data = {};
  const fetchSet = (id) => {
    if (data[id]) return data[id];
    data[id] = { status: "loading" };
    (id === "places" ? jget("/api/geo/places") : fetch(`/geo/${id}.json`).then(r => r.json()))
      .then(d => { data[id] = { status: "ok", data: d }; map && map.update(); })
      .catch(() => { data[id] = { status: "error" }; });
    return data[id];
  };
  map = window.CCMap.create(el, { dash: { data: fetchSet } }); window.__pyrexMap = map;
}
document.addEventListener("cc:map-at", (e) => { for (const b of document.querySelectorAll("#ws .k-crumb")) b.setAttribute("aria-current", String(b.dataset.level === (e.detail && e.detail.level))); });

// ---------- a business, deep ----------
const TABS = {
  websites: [["overview", "Overview"], ["sites", "Websites and jobs"], ["crm", "Lead pipeline"], ["projects", "Projects"], ["money", "Clients and money"], ["skills", "Skills"], ["agents", "Agents"], ["docs", "Documents"]],
  "e-commerce": [["overview", "Home"], ["setup", "Setup guide"], ["products", "Products and suppliers"], ["shops", "Shops"], ["money", "Money"], ["skills", "Skills"], ["agents", "Agents"], ["docs", "Research and docs"]],
  marketing: [["overview", "Agency overview"], ["clients", "Clients and pipeline"], ["money", "Money"], ["playbook", "Playbook"], ["skills", "Skills"], ["agents", "Agents"], ["docs", "Documents"]],
  clipping: [["overview", "Dashboard"], ["campaigns", "Campaigns"], ["money", "Money"], ["decisions", "Decisions"], ["skills", "Skills"], ["agents", "Agents"], ["docs", "Research"]],
  "3d-model-house-tour": [["overview", "Tour desk"], ["jobs", "Tour jobs"], ["money", "Money"], ["toolkit", "Free toolkit"], ["decisions", "Decisions"], ["skills", "Skills"], ["agents", "Agents"], ["docs", "Start here and docs"]],
  "r-d": [["overview", "Overview"], ["board", "Ideas board"], ["experiments", "Experiments"], ["watch", "Watchlist"], ["skills", "Skills"], ["agents", "Agents"], ["docs", "Documents"]],
};
function renderBiz(b) {
  let tabs = b.tabs || (b.started ? (TABS[b.key] || [["overview", "Overview"], ["skills", "Skills"], ["agents", "Agents"]]) : [["overview", "Plan"], ["agents", "Agents (planned)"]]);
  const home = (tabs.find(t => t[0] !== "studio") || tabs[0])[0];
  const cur = tabs.some(t => t[0] === sub[b.key]) ? sub[b.key] : tabs[0][0];
  $("#wsmain").innerHTML = `
  <header class="wshead"><div><h2><i class="dot ${light(b)}"></i>${esc(b.name)}</h2><p>${esc(b.sub)}${b.model ? ` · laid out like ${esc(b.model)}` : ""}${b.packet ? ` · update packet ${esc(b.packet.date)}` : ""}</p></div>
    <div class="wshead-acts">${b.started && !b.missing ? `<button type="button" class="btn yes" data-wsforge="${esc(b.key)}">Work on it in the Forge</button><button type="button" class="btn" data-wsskill="${esc(b.updateSkill || "business-update")}" data-repo="${esc(b.key)}">Run ${b.updateSkill ? "project" : "business"} update</button>` : ""}</div></header>
  ${b.started && !b.missing ? `<form class="wask" data-wsask="${esc(b.key)}" autocomplete="off"><input type="text" placeholder="Ask Pyrex about ${esc(b.name)}… (e.g. what's the bottleneck?)" aria-label="Ask about ${esc(b.name)}"><button type="submit" class="btn">Ask</button></form><div class="wanswer" id="wanswer" hidden></div>` : ""}
  <nav class="wsubtabs" role="tablist">${tabs.map(([k, n]) => `<button type="button" role="tab" data-wssub="${k}" aria-selected="${k === cur}">${esc(n)}</button>`).join("")}</nav>
  <div class="wsbody">${b.missing ? '<p class="empty">This repo isn\'t on this PC yet. Run Install Pyrex to clone it.</p>' : section(b, cur)}</div>`;
  // the books card on each first page, then fill every books slot on the page
  if (!b.missing && (b.books || BOOKS[b.key]) && cur === home) { const g = $("#wsmain .wsbody .wgrid"), first = g && g.querySelector(":scope > .wcard"); if (first) first.insertAdjacentHTML("afterend", booksSlot(b.key, "summary")); else if (g) g.insertAdjacentHTML("afterbegin", booksSlot(b.key, "summary")); }
  booksMount($("#wsmain"));
  sitesMount($("#wsmain"));
  // the agent network sits on every business's first page (second card) and tops its Agents page
  if (!b.missing && b.agents && b.agents.departments && b.agents.departments.length && (cur === home || cur === "agents")) {
    const body = $("#wsmain .wsbody"), grid = body.querySelector(".wgrid"), first = grid && grid.querySelector(":scope > .wcard");
    const html = agentNetHTML(b);
    if (cur === "agents" || !grid) body.insertAdjacentHTML("afterbegin", html);
    else if (first) first.insertAdjacentHTML("afterend", html); else grid.insertAdjacentHTML("afterbegin", html);
    const el = $("#wsmain .wanet");
    if (el && window.PyrexAgentNet) window.PyrexAgentNet.mount(el, b, () => runningFor(b));
  }
}

// Pyrex runs for this business, newest first (real jobs from the bridge, not a guess)
function runningFor(b) {
  const all = (window.pyrexHUD && window.pyrexHUD.jobs) ? window.pyrexHUD.jobs() : [];
  return all.filter(j => j.repo === b.key && ["running", "queued", "waiting-approval"].includes(j.status)).sort((x, y) => String(y.started || "").localeCompare(String(x.started || "")))[0] || null;
}
function agentNetHTML(b) {
  const m = normMap(b.agents), all = m.departments.flatMap(d => d.agents), c = (st) => all.filter(a => a.status === st).length;
  const n = all.length || 1, seg = (st, cls) => `<i class="${cls}" style="flex:${c(st)}"></i>`;
  const run = runningFor(b);
  const recent = ((window.pyrexHUD && window.pyrexHUD.jobs) ? window.pyrexHUD.jobs() : []).filter(j => j.repo === b.key && !["running", "queued", "waiting-approval"].includes(j.status)).slice(-1)[0];
  return `<div class="wcard span2 wanet"><h3>Agent network <span class="wmuted">${all.length} agents in ${m.departments.length} departments · from the agent map${m.basedOn ? `, based on <span title="${esc(m.basedOn)}">${esc(m.basedOn.split(/[;(:]/)[0].trim().slice(0, 40))}</span>` : ""}</span></h3>
    <div class="anet-wrap"><div class="anet-stage"><canvas aria-label="Agent network for ${esc(b.name)}: ${c("live")} live, ${c("ready")} ready, ${c("planned")} planned"></canvas><div class="anet-tip" hidden></div></div>
    <aside class="anet-side">
      <div class="anet-count"><b>${c("live")}</b><span>live</span><b>${c("ready")}</b><span>ready</span><b>${c("planned")}</b><span>planned</span></div>
      <div class="anet-bar" title="${c("live")} live, ${c("ready")} ready, ${c("planned")} planned of ${all.length}">${seg("live", "l")}${seg("ready", "r")}${seg("planned", "p")}</div>
      <h4>Working now</h4>${run ? `<p class="anet-run"><i></i>${esc(run.label)} <small>${esc(run.status)}</small></p>` : `<p class="wmuted">No agent run in progress for ${esc(b.name)}.${recent ? ` Last: ${esc(recent.label)} (${esc(recent.status)}).` : ""}</p>`}
      <h4>Next up</h4><p>${esc(b.next || "—")}</p>
      ${b.blocked ? `<h4>Held by</h4><p class="wmuted">${esc(b.blocked)}</p>` : ""}
      <p class="wsrc">Live = runs in our work now. Ready = exists, not used on real work yet. Planned = on the map only. Hover a node for its one job.</p>
    </aside></div></div>`;
}

function section(b, s) {
  if (s === "skills") return skillsHTML(b);
  if (s === "agents") return agentsHTML(b);
  if (s === "docs") return docsHTML(b);
  if (ST() || b.venture) {   // the starter edition, and the owner's new ventures: tabs filled from the role template and its files
    if (s === "board") return booksSlot(b.key, "crm");
    if (s === "money") return booksSlot(b.key, "money");
    if (s === "activity") return activityHTML(b);
    return overviewHTML(b);
  }
  const f = SECTIONS[b.key] && SECTIONS[b.key][s];
  if (f) return f(b);
  return overviewHTML(b);
}

function overviewHTML(b) {
  const a = b.activity;
  return `<div class="wgrid">
    <div class="wcard span2"><h3>Scoreboard</h3><div class="wkpis">${(b.kpis || []).map(kpiHTML).join("")}</div></div>
    <div class="wcard span2"><h3>Pipeline</h3>${pipeHTML(b.pipeline, true)}</div>
    <div class="wcard"><h3>Right now</h3><div class="wnext"><p><span>Stage</span>${esc(b.stage)}</p><p><span>Next</span>${esc(b.next || "—")}</p>${b.blocked ? `<p><span>Blocked on</span>${esc(b.blocked)}</p>` : ""}</div>
      ${(b.waits || []).length ? `<h4>Waiting on you</h4><ol class="waiting">${b.waits.map(w => `<li>${esc(w)}</li>`).join("")}</ol>` : ""}${b.summary ? `<p class="wmuted">${esc(b.summary)}</p>` : ""}</div>
    <div class="wcard"><h3>Activity</h3>${a ? `<p class="wmuted">${a.total30} commits in 30 days · last ${esc((a.last || "").slice(0, 10))}</p>${spark30(a)}<ul class="wfeed">${a.recent.map(r => `<li><time>${esc(r.date.slice(5))}</time><span>${esc(r.text)}</span></li>`).join("")}</ul>` : '<p class="empty">No repo yet.</p>'}</div>
    ${(b.statusLog || []).length ? `<div class="wcard span2"><h3>Status log</h3><ul class="wfeed">${b.statusLog.map(r => `<li><time>${esc(r.date.slice(5))}</time><span>${esc(r.text)}</span></li>`).join("")}</ul></div>` : ""}
  </div>`;
}

function activityHTML(b) {
  const a = b.activity;
  return `<div class="wgrid"><div class="wcard span2"><h3>Activity <span class="wmuted">${a ? `${a.total30} ${a.unit || "commits"} in 30 days` : "not linked to files"}</span></h3>${a ? spark30(a) + `<ul class="wfeed">${a.recent.map(r => `<li><time>${esc(r.date.slice(5))}</time><span>${esc(r.text)}</span></li>`).join("") || '<li class="empty">Nothing in 30 days.</li>'}</ul>` : '<p class="empty">This one lives in conversation only. Link a repo, folder or vault in Settings → You to see its activity.</p>'}</div>
    ${(b.todo || []).length ? `<div class="wcard"><h3>Open on its TODO list</h3><ol class="waiting">${b.todo.map(t => `<li>${esc(t)}</li>`).join("")}</ol><p class="wsrc">Source: TODO.md</p></div>` : ""}
    ${(b.statusLog || []).length ? `<div class="wcard"><h3>Status log</h3><ul class="wfeed">${b.statusLog.map(r => `<li><time>${esc(r.date.slice(5))}</time><span>${esc(r.text)}</span></li>`).join("")}</ul></div>` : ""}</div>`;
}
// the starter edition before anything is linked: an invitation, not an empty page
function renderEmpty() {
  $("#wsmain").innerHTML = `<header class="wshead"><div><h2>Overview</h2><p>Nothing to show yet: Pyrex hasn't met your work.</p></div></header>
    <div class="wcard wempty"><h3>Make this page yours</h3><p>Every ${esc(W().noun)} you link shows up here with its own board, activity, notes and the numbers your role cares about.</p>
      <p><button type="button" class="btn yes" data-wsyou="link">Link a project</button> <button type="button" class="btn" data-wsyou="role">Pick your role</button> <button type="button" class="btn" data-wsyou="talk">Tell Pyrex what you do</button></p></div>`;
}
function skillsHTML(b) {
  const s = b.skills; if (!s) return '<p class="empty">No repo yet, so no skills are enabled.</p>';
  const by = {}; for (const p of s.plugins) (by[p.from || "other"] ||= []).push(p.name);
  return `<div class="wgrid">
    <div class="wcard span2"><h3>Active skills <span class="wmuted">${s.plugins.length} plugins, ${s.local.length} local skills, ${s.agents.length} agents, ${s.mcp.length} connectors</span></h3>
      ${Object.entries(by).map(([from, names]) => `<h4>From ${esc(from)}</h4><div class="wchips">${names.sort().map(n => `<span class="wchip">${esc(n)}</span>`).join("")}</div>`).join("")}
      ${s.local.length ? `<h4>This repo's own skills</h4><div class="wchips">${s.local.map(n => `<span class="wchip local">${esc(n)}</span>`).join("")}</div>` : ""}
      ${s.agents.length ? `<h4>Agents</h4><div class="wchips">${s.agents.map(n => `<span class="wchip agent">${esc(n)}</span>`).join("")}</div>` : ""}
      ${s.mcp.length ? `<h4>Connectors</h4><div class="wchips">${s.mcp.map(n => `<span class="wchip mcp">${esc(n)}</span>`).join("")}</div>` : ""}
      <p class="wsrc">Source: ${esc(s.source)} · <button type="button" class="link" data-wstab="library">See the whole skills library</button></p></div></div>`;
}
const normMap = (m) => m && { ...m, basedOn: Array.isArray(m.basedOn) ? m.basedOn.join("; ") : m.basedOn || "", departments: (m.departments || []).map(d => ({ ...d, agents: (d.agents || []).map(a => ({ status: "planned", ...a })) })) };
function agentsHTML(b) {
  const m = normMap(b.agents); if (!m || !m.departments.length) return '<p class="empty">No agent map in this repo yet.</p>';
  const all = m.departments.flatMap(d => d.agents); const c = (st) => all.filter(a => a.status === st).length;
  return `<div class="wcard"><h3>${esc(m.title || "Agent map")}</h3><p class="wmuted">${c("live")} live · ${c("ready")} ready · ${c("planned")} planned${m.basedOn ? ` · based on ${esc(m.basedOn)}` : ""}</p>
    <div class="worg">${m.departments.map(d => `<section><h4>${esc(d.name)}</h4>${d.job ? `<p class="wmuted">${esc(d.job)}</p>` : ""}
      <ul>${d.agents.map(a => `<li class="${esc(a.status)}" title="${esc(a.job)}"><i></i>${esc(a.name)}<small>${esc(a.status)}</small></li>`).join("")}</ul>${d.gate ? `<p class="wgate">Gate: ${esc(d.gate)}</p>` : ""}</section>`).join("")}</div></div>`;
}
function docsHTML(b) {
  const list = b.docs || b.research || [];
  return `<div class="wcard"><h3>Documents</h3><ul class="wdocs">${list.map(d => `<li><button type="button" data-bizdoc="${esc(b.key)}" data-path="${esc(d.path)}">${esc(d.title)}</button>${d.title !== d.path ? `<small>${esc(d.path)}</small>` : ""}</li>`).join("") || '<li class="empty">None found.</li>'}</ul></div>`;
}
const toolTable = (b) => (b.toolkit || []).length ? `<table class="wtable"><tr><th>Gap</th><th>Free route</th><th>Cost</th><th>Status</th></tr>${b.toolkit.map(r => `<tr><td>${esc(r.gap)}</td><td>${esc(r.route)}</td><td>${esc(r.cost)}</td><td>${esc(r.status)}</td></tr>`).join("")}</table>` : '<p class="empty">No toolkit file in the repo yet.</p>';
const money = (n) => "$" + Number(n || 0).toLocaleString("en-CA");

// ---------- Website creation → Websites and jobs (owner, Dec 23): every job's money together, then one job at a time ----------
// Data from /api/sites (sites.mjs): each site's own folder, the private websites repo's lead and client rows, the books,
// and a live site's own visit feed. Job details stay on this PC (owner's decision, Dec 23).
let siteSel = localStorage.getItem("pyrex.ws.site") || "", siteDays = 30;
const cash = (n) => (n < 0 ? "−" : "") + "$" + Math.abs(Number(n) || 0).toLocaleString("en-CA", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const rowsTable = (head, rows) => `<table class="wtable"><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${esc(String(c))}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${head.length}" class="empty">Nothing yet.</td></tr>`}</table>`;
async function sitesMount(root) {
  const box = root && root.querySelector("[data-wsites]"); if (!box) return;
  const L = await jget("/api/sites").catch(() => null);
  if (!L || !L.sites) { box.innerHTML = '<p class="empty">The bridge didn\'t answer.</p>'; return; }
  if (!L.sites.some(s => s.id === siteSel)) siteSel = "";
  const T = L.byJob.total, list = (g, title) => { const s = L.sites.filter(x => x.group === g); return s.length ? `<h4>${title}</h4><ul class="wsitelist">${s.map(x => `<li><button type="button" data-wsite="${esc(x.id)}" aria-pressed="${x.id === siteSel}"><b>${esc(x.name)}</b><span>${esc(x.kind)} · ${esc(x.stage || x.status)}</span><em>${x.earned ? cash(x.earned) : ""}</em></button></li>`).join("")}</ul>` : ""; };
  box.innerHTML = `<div class="wgrid">
    <div class="wcard span2"><h3>Money from every job <span class="wmuted">received, from the Studio app, client records and your books · CAD</span></h3>
      <div class="wkpis"><div class="wkpi"><span>Received</span><b>${cash(T.in)}</b></div><div class="wkpi"><span>Spent on jobs</span><b>${cash(T.out)}</b></div><div class="wkpi"><span>Net</span><b class="${T.net < 0 ? "neg" : ""}">${cash(T.net)}</b></div><div class="wkpi"><span>Care plans a month</span><b>${cash(T.monthly)}</b><small>active, from clients.csv</small></div></div>
      ${rowsTable(["Job", "Received", "Spent", "Net", "Build price", "From"], L.byJob.rows.map(r => [r.job, cash(r.in), cash(r.out), cash(r.net), r.booked ? cash(r.booked) : "", r.from]))}
      <p class="wsrc">Sources: the Studio app's payments, websites/data/clients.csv (a deposit or balance counts once it has a date; skipped for a business the app has money for) and Watchfire books → Clients and money ("For" ties a line to a job).</p></div>
    <div class="wcard"><h3>Pick a website <span class="wmuted">${L.sites.length}</span></h3>${list("ours", "Our own sites")}${list("drafts", "Client jobs")}</div>
    <div class="wcard span2 wsitebody" data-wsitebody>${siteSel ? '<p class="wmuted">Opening…</p>' : '<p class="empty">Pick a website to see its details, its money and its visits.</p>'}</div></div>`;
  if (siteSel) siteOpen(box);
}
async function siteOpen(box) {
  const body = box.querySelector("[data-wsitebody]"); if (!body) return;
  const d = await jget(`/api/sites/${encodeURIComponent(siteSel)}?days=${siteDays}`).catch(() => null);
  if (!d || d.error) { body.innerHTML = `<p class="empty">${esc((d && d.error) || "The bridge didn't answer.")}</p>`; return; }
  const j = d.job || {}, v = d.visits, dl = (o) => o && Object.values(o).some(Boolean) ? `<dl class="wdl">${Object.entries(o).filter(([, x]) => x).map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(String(x))}</dd></div>`).join("")}</dl>` : "";
  const visits = v ? `<div class="wkpis"><div class="wkpi"><span>Visitors</span><b>${v.funnel.visitors || 0}</b></div><div class="wkpi"><span>Page views</span><b>${v.funnel.views || 0}</b></div><div class="wkpi"><span>Went toward contact</span><b>${v.funnel.asked || 0}</b></div><div class="wkpi"><span>Tapped Instagram or email</span><b>${v.funnel.reached || 0}</b></div></div>
      <div class="wsitebars">${(() => { const m = Math.max(1, ...v.byDay.map(x => x.visitors)); return v.byDay.map(x => `<i title="${esc(x.day)}: ${x.visitors} visitors, ${x.views} views" style="height:${Math.max(2, 100 * x.visitors / m).toFixed(1)}%"></i>`).join(""); })()}</div>
      <div class="wgrid">${[["Pages", v.pages], ["Where visits came from", v.sources], ["What people asked about", v.needs], ["Language", v.lang], ["Device", v.device], ["City", v.city]].map(([h, r]) => `<div><h4>${h}</h4>${rowsTable(["", "Visitors"], (r || []).map(x => [x.label, x.visitors]))}</div>`).join("")}</div>
      <p class="wsrc">From the site's own feed, ${esc(v.from)} to ${esc(v.to)}. No cookies, no IP addresses; rows deleted after ${v.keepDays} days.</p>` : `<p class="empty">${esc(d.why)}</p>`;
  body.innerHTML = `<h3>${esc(d.name)} <span class="wmuted">${esc(d.kind)} · ${esc(d.status)}${d.url ? ` · ${esc(d.url)}` : ""}</span></h3>
    <div class="wkpis"><div class="wkpi"><span>Received</span><b>${cash(j.in)}</b></div><div class="wkpi"><span>Spent</span><b>${cash(j.out)}</b></div><div class="wkpi"><span>Net</span><b class="${j.net < 0 ? "neg" : ""}">${cash(j.net)}</b></div><div class="wkpi"><span>Build price</span><b>${j.booked ? cash(j.booked) : "—"}</b></div><div class="wkpi"><span>Care a month</span><b>${j.monthly ? cash(j.monthly) : "—"}</b></div></div>
    <h4>Payments and costs</h4>${rowsTable(["Date", "In / out", "What", "Amount", "From"], (j.lines || []).map(x => [x.date || "", x.dir, x.category + (x.note ? " · " + x.note : ""), (x.dir === "in" ? "+" : "−") + cash(x.amount), x.from]))}
    <p class="wsrc">Record a payment in Clients and money with "For" set to ${esc(d.name)}, or in websites/data/clients.csv.</p>
    <h4>Visits <span class="wmuted">${[7, 30, 90, 365].map(n => `<button type="button" class="link" data-wsitedays="${n}" aria-pressed="${n === siteDays}">${n === 365 ? "a year" : n + " days"}</button>`).join(" ")}</span></h4>${visits}
    <h4>The site</h4><div class="wnext"><p><span>Pages</span>${esc(String(d.pages))}${d.languages ? ` · ${esc(d.languages)}` : ""}</p><p><span>Last change</span>${esc((d.changed || "—").slice(0, 10))}</p>${d.backend ? `<p><span>Back end</span>${esc(d.backend)}</p>` : ""}<p><span>Folder</span>${esc(d.source)}</p></div>
    ${(d.pending || []).length ? `<h4>Before it can launch</h4><ol class="waiting">${d.pending.map(p => `<li>${esc(p)}</li>`).join("")}</ol>` : ""}
    ${j.project ? `<h4>Project card</h4>${dl({ Stage: j.project.stage, Package: j.project.package, "Next step": j.project.next, "Next date": j.project.nextDate })}` : ""}
    ${j.client ? `<h4>Client record</h4>${dl(j.client)}` : ""}
    ${j.lead ? `<details class="wdetails"><summary>Lead record (from the private websites repo)</summary>${dl(j.lead)}</details>` : ""}
    <p class="wsrc">Sources: ${esc((j.sources || []).join(", "))}, and the site's folder. Shown on this PC only.</p>`;
}
document.addEventListener("click", (e) => {
  const s = e.target.closest("[data-wsite]"), dd = e.target.closest("[data-wsitedays]"), box = e.target.closest("[data-wsites]"); if (!box) return;
  if (s) { siteSel = s.dataset.wsite; localStorage.setItem("pyrex.ws.site", siteSel); for (const x of box.querySelectorAll("[data-wsite]")) x.setAttribute("aria-pressed", String(x === s)); box.querySelector("[data-wsitebody]").innerHTML = '<p class="wmuted">Opening…</p>'; siteOpen(box); }
  else if (dd) { siteDays = Number(dd.dataset.wsitedays); siteOpen(box); }
});

const SECTIONS = {
  websites: {
    crm: (b) => {
      const c = b.crm;
      return `<div class="wcard"><h3>Pipeline <span class="wmuted">${c.board.reduce((n, x) => n + x.count, 0)} businesses · cards show business name, niche, temperature and next date only</span></h3>
        <div class="wboard">${c.board.map(col => `<section class="wcol"><header><b>${esc(col.name)}</b><em>${col.count}</em></header>
          <div class="wcards">${col.cards.map(x => `<div class="wdeal${x.overdue ? " rot" : ""}" title="${x.overdue ? "Next action date has passed" : ""}"><b>${esc(x.name)}</b><span>${esc(x.niche)}${x.area ? " · " + esc(x.area) : ""}</span>
            <small>${x.temp ? `<i class="t ${esc(x.temp)}">${esc(x.temp)}</i>` : ""}${x.next ? ` next ${esc(x.next.slice(5))}` : ""}</small></div>`).join("") || '<p class="empty">Empty</p>'}${col.count > col.cards.length ? `<p class="wmuted">+${col.count - col.cards.length} more</p>` : ""}</div></section>`).join("")}</div>
        <p class="wsrc">Source: ${esc(c.source)}. Cards turn red when their next action date has passed, as in Pipedrive.</p></div>
        <div class="wgrid">
          <div class="wcard"><h3>Due today or earlier</h3><ul class="wfeed">${c.due.map(x => `<li><time>${esc(x.next.slice(5))}</time><b>${esc(x.name)}</b><span>${esc(x.niche)}</span></li>`).join("") || '<li class="empty">Nothing due.</li>'}</ul></div>
          <div class="wcard"><h3>By niche</h3>${bars(c.niches)}<h4>By temperature</h4>${bars(c.temps)}</div></div>`;
    },
    sites: () => `<div class="wsites" data-wsites><p class="wmuted">Reading the websites…</p></div>`,
    projects: (b) => booksSlot(b.key, "crm"),
    money: (b) => { const m = b.money; if (!m.clients) return booksSlot(b.key, "money"); return `<div class="wgrid"><div class="wcard span2"><h3>Clients and money <span class="wmuted">like Moxie's client snapshot and quick P&amp;L</span></h3>
      <div class="wkpis">${kpiHTML({ label: "Clients", value: m.clients, source: m.source })}${kpiHTML({ label: "Build revenue", value: money(m.builds), source: m.source })}${kpiHTML({ label: "Deposits in", value: money(m.deposits), source: m.source })}
      ${kpiHTML({ label: "Monthly care (MRR)", value: money(m.mrr), source: m.source })}${kpiHTML({ label: "Expenses", value: money(m.spent), source: m.source })}${kpiHTML({ label: "Profit so far", value: money(m.deposits - m.spent), source: "deposits minus expenses" })}</div>
      ${m.clients ? "" : '<p class="empty">No clients yet. The first one lands here with its build price, deposit, balance and monthly care fee.</p>'}<p class="wsrc">Source: ${esc(m.source)}</p></div></div>${booksSlot(b.key, "money")}`; },
  },
  "e-commerce": {
    overview: (b) => `<div class="wgrid">
      <div class="wcard span2"><h3>Today</h3><div class="wkpis">${b.kpis.map(kpiHTML).join("")}</div></div>
      <div class="wcard span2"><h3>Launch path</h3>${pipeHTML(b.pipeline, true)}</div>
      <div class="wcard"><h3>Things to do next</h3><div class="wnext"><p><span>Next</span>${esc(b.shop1.next || b.next)}</p>${b.blocked ? `<p><span>Blocked on</span>${esc(b.blocked)}</p>` : ""}</div>${(b.waits || []).length ? `<ol class="waiting">${b.waits.map(w => `<li>${esc(w)}</li>`).join("")}</ol>` : ""}</div>
      <div class="wcard"><h3>Shop #1</h3><div class="wnext"><p><span>Stage</span>${esc(b.shop1.stage)}</p><p><span>Locked</span>${esc(b.shop1.locked)}</p>${b.shop1.name ? `<p><span>Proposed name</span>${esc(b.shop1.name)}</p>` : ""}${b.shop1.proposal ? `<p><span>Proposal</span>${esc(b.shop1.proposal)}</p>` : ""}</div></div>
    </div>`,
    setup: (b) => `<div class="wcard"><h3>Setup guide <span class="wmuted">${b.setup.filter(s => s.done).length} of ${b.setup.length} done</span></h3>
      <ol class="wsetup">${b.setup.map(s => `<li class="${s.done ? "done" : ""}"><i></i><div><b>${esc(s.name)}</b>${s.note ? `<small>${esc(s.note)}</small>` : ""}${s.you && !s.done ? '<em>needs you</em>' : ""}</div></li>`).join("")}</ol><p class="wsrc">Source: shops/shop-1/STATUS.md</p></div>`,
    shops: (b) => `<div class="wcard"><h3>Shops</h3><table class="wtable"><tr><th>Shop</th><th>Stage</th><th>Sales</th><th>Next</th></tr>${b.shops.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.stage)}</td><td>${esc(s.sales)}</td><td>${esc(s.next)}</td></tr>`).join("")}</table><p class="wsrc">Source: STATUS.md</p></div>`,
    products: (b) => booksSlot(b.key, "crm"),
    money: (b) => `${booksSlot(b.key, "money")}<div class="wcard"><h3>From the shop's own files</h3><div class="wkpis">${b.kpis.filter(k => /sales|spent|budget/i.test(k.label)).map(kpiHTML).join("")}</div><p class="wmuted">${esc(b.shop1.money)}</p><p class="empty">Profit per product, ad spend and refunds appear once the store has orders.</p></div>`,
  },
  marketing: {
    overview: (b) => `<div class="wgrid">
      <div class="wcard span2"><h3>Agency scoreboard</h3><div class="wkpis">${b.kpis.map(kpiHTML).join("")}</div></div>
      <div class="wcard span2"><h3>Agency path</h3>${pipeHTML(b.pipeline, true)}</div>
      <div class="wcard"><h3>Decisions to confirm <span class="wmuted">${b.decisions.done} of ${b.decisions.of}</span></h3><div class="wbar"><i style="width:${b.decisions.of ? (100 * b.decisions.done / b.decisions.of) : 0}%"></i></div>
        <p class="wmuted">${esc(b.decisions.text)}</p><div class="wnext"><p><span>Next</span>${esc(b.next)}</p></div></div>
      ${b.rdQuestion ? `<div class="wcard"><h3>R&amp;D's open question</h3><p class="wmuted">${esc(b.rdQuestion)}</p></div>` : ""}</div>`,
    clients: (b) => booksSlot(b.key, "crm"),
    playbook: (b) => `<div class="wcard"><h3>First-client playbook <span class="wmuted">${b.playbook.length} steps</span></h3><ol class="wsetup">${b.playbook.map(s => `<li><i></i><div><b>${esc(s)}</b></div></li>`).join("")}</ol><p class="wsrc">Source: docs/first-client-step-by-step.md</p></div>`,
    money: (b) => `${booksSlot(b.key, "money")}<div class="wcard"><h3>From the agency's own files</h3><div class="wkpis">${b.kpis.filter(k => /revenue|spent|clients/i.test(k.label)).map(kpiHTML).join("")}</div></div>`,
  },
  clipping: {
    overview: (b) => `<div class="wgrid">
      <div class="wcard span2"><h3>Channel analytics</h3><div class="wkpis">${b.kpis.map(kpiHTML).join("")}</div></div>
      <div class="wcard"><h3>Decisions for you</h3><ol class="waiting">${b.decisions.map(d => `<li><b>${esc(d.q)}</b> ${esc(d.detail)}</li>`).join("")}</ol></div>
      <div class="wcard span2"><h3>Pipeline</h3>${pipeHTML(b.pipeline, true)}</div></div>`,
    money: (b) => booksSlot(b.key, "money"),
    campaigns: (b) => `${booksSlot(b.key, "crm")}`,
    decisions: (b) => `<div class="wcard"><h3>Decisions for you</h3><ol class="waiting">${b.decisions.map(d => `<li><b>${esc(d.q)}</b> ${esc(d.detail)}</li>`).join("")}</ol><p class="wsrc">Source: STATUS.md</p></div>`,
  },
  "3d-model-house-tour": {
    overview: (b) => `<div class="wgrid">
      <div class="wcard span2"><h3>Tour desk</h3><div class="wkpis">${b.kpis.map(kpiHTML).join("")}</div></div>
      <div class="wcard span2"><h3>Where the business is</h3>${pipeHTML(b.pipeline, true)}</div>
      <div class="wcard"><h3>Right now</h3><div class="wnext"><p><span>Stage</span>${esc(b.stage)}</p><p><span>Next</span>${esc(b.next || "—")}</p>${b.blocked ? `<p><span>Blocked on</span>${esc(b.blocked)}</p>` : ""}</div></div>
      <div class="wcard"><h3>Two honest products</h3><p><b>Guided-capture tour:</b> a real walkable 3D model from a phone walkthrough.</p><p><b>Photos-only tour:</b> pan and zoom over real photos. Never called 3D.</p><p class="wsrc">Source: CLAUDE.md in the repo</p></div>
      <div class="wcard span2"><h3>Gaps against Giraffe360 <span class="wmuted">free routes found 2026-12-09</span></h3>${toolTable(b)}</div>
      ${(b.statusLog || []).length ? `<div class="wcard span2"><h3>Status log</h3><ul class="wfeed">${b.statusLog.map(r => `<li><time>${esc(r.date.slice(5))}</time><span>${esc(r.text)}</span></li>`).join("")}</ul></div>` : ""}</div>`,
    jobs: (b) => booksSlot(b.key, "crm"),
    money: (b) => booksSlot(b.key, "money"),
    toolkit: (b) => `<div class="wcard"><h3>Free toolkit <span class="wmuted">$0 routes for floor plans, staging, HDR and sky, flythroughs</span></h3>${toolTable(b)}<p class="wsrc">Source: docs/free-toolkit.md. Every route is untested on a real property until the test property is shot.</p></div>`,
    decisions: (b) => `<div class="wcard"><h3>Decisions for you</h3><ol class="waiting">${(b.decisions || []).map(d => `<li><b>${esc(d.q)}</b> ${esc(d.detail)}</li>`).join("") || "<li>None open.</li>"}</ol><p class="wsrc">Source: STATUS.md</p></div>`,
  },
  "r-d": {
    experiments: (b) => booksSlot(b.key, "crm"),
    board: (b) => {
      const cols = ["New", "Test", "Later", "Dropped", "Kept"];
      return `<div class="wcard"><h3>Ideas board <span class="wmuted">you mark Test, Later or Drop on R&amp;D HQ</span></h3><div class="wboard">${cols.map(c => {
        const items = b.ideas.filter(i => (c === "New" ? /^(new|scored)$/i : new RegExp("^" + c.slice(0, 4), "i")).test(i.status));
        return `<section class="wcol"><header><b>${c}</b><em>${items.length}</em></header><div class="wcards">${items.map(i => `<div class="wdeal"><b>${esc(i.id)}</b><span>${esc(i.idea)}</span></div>`).join("") || '<p class="empty">Empty</p>'}</div></section>`; }).join("")}</div><p class="wsrc">Source: ventures/ideas.md</p></div>`;
    },
    watch: (b) => `<div class="wcard"><h3>Watchlist</h3><table class="wtable"><tr><th>ID</th><th>Product or trend</th><th>Score</th><th>Status</th></tr>${b.watch.map(w => `<tr><td>${esc(w.id)}</td><td>${esc(w.name)}</td><td>${esc(w.score)}</td><td>${esc(w.status)}</td></tr>`).join("")}</table><p class="wsrc">Source: radar/watchlist.md</p></div>`,
  },
};
function bars(pairs) {
  const max = Math.max(1, ...pairs.map(p => p[1]));
  return `<ul class="wbars">${pairs.map(([k, v]) => `<li><span>${esc(k)}</span><i style="width:${(100 * v / max).toFixed(1)}%"></i><b>${v}</b></li>`).join("")}</ul>`;
}

// ---------- the pipeline animation: stages as nodes on a track, work flowing as particles ----------
// Count pipelines: particles flow along each link in proportion to what reached the next stage; a stage
// that nothing reached is dark, and the first such stage after a lit one pulses red: the bottleneck.
// Milestone pipelines: done stages glow, the current one pulses amber, the rest wait.
const pipelines = (() => {
  const live = new Set(); let raf = 0, t0 = performance.now();
  function scan() { live.clear(); for (const c of document.querySelectorAll("#ws canvas[data-pipe]")) { try { live.add({ c, p: JSON.parse(c.dataset.pipe), parts: [] }); } catch {} } if (!raf) raf = requestAnimationFrame(loop); }
  function loop(now) {
    raf = 0; if (document.body.dataset.page !== "ws" || document.hidden || !live.size) return;
    for (const L of live) draw(L, now);
    if (!still.matches) raf = requestAnimationFrame(loop);
  }
  function draw(L, now) {
    const { c, p } = L; const r = c.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const ctx = c.getContext("2d"); ctx.clearRect(0, 0, W, H);
    const n = p.stages.length, y = H / 2, xs = p.stages.map((_, i) => W * (i + .5) / n);   // under each label
    const t = (now - t0) / 1000;
    const lit = p.stages.map(s => p.kind === "milestone" ? (s.done ? 1 : s.current ? .6 : 0) : (s.count > 0 ? 1 : 0));
    const stuck = p.kind === "milestone" ? p.stages.findIndex(s => s.current) : p.stages.findIndex((s, i) => i > 0 && !s.count && p.stages[i - 1].count);
    // track
    ctx.lineWidth = 2 * dpr; ctx.strokeStyle = "rgba(126,166,201,.18)"; ctx.beginPath(); ctx.moveTo(xs[0], y); ctx.lineTo(xs[n - 1], y); ctx.stroke();
    // flow on lit links
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n - 1; i++) {
      const on = p.kind === "milestone" ? (p.stages[i].done) : (p.stages[i + 1].count > 0);
      if (!on) continue;
      const strength = p.kind === "milestone" ? 4 : Math.min(9, 2 + Math.log2(1 + p.stages[i + 1].count) * 1.4);
      ctx.strokeStyle = "rgba(255,90,106,.5)"; ctx.beginPath(); ctx.moveTo(xs[i], y); ctx.lineTo(xs[i + 1], y); ctx.stroke();
      for (let k = 0; k < strength; k++) {
        const f = (t * (.35 + k * .03) + k / strength) % 1; const x = xs[i] + (xs[i + 1] - xs[i]) * f;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 7 * dpr); g.addColorStop(0, "rgba(255,200,170,.95)"); g.addColorStop(.3, "rgba(255,90,106,.6)"); g.addColorStop(1, "rgba(255,90,106,0)");
        ctx.fillStyle = g; ctx.fillRect(x - 7 * dpr, y - 7 * dpr, 14 * dpr, 14 * dpr);
      }
    }
    ctx.globalCompositeOperation = "source-over";
    // nodes
    p.stages.forEach((s, i) => {
      const pulse = i === stuck ? .5 + .5 * Math.sin(t * 4) : 0;
      const R = (7 + (p.kind === "count" && s.count ? Math.min(6, Math.log10(1 + s.count) * 3) : 0)) * dpr;
      if (i === stuck) { ctx.strokeStyle = p.kind === "milestone" ? `rgba(224,165,38,${.35 + pulse * .5})` : `rgba(255,77,61,${.35 + pulse * .5})`; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(xs[i], y, R + (4 + pulse * 6) * dpr, 0, Math.PI * 2); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(xs[i], y, R, 0, Math.PI * 2);
      ctx.fillStyle = lit[i] >= 1 ? "#ff5a6a" : lit[i] > 0 ? "#e0a526" : "#1a2028"; ctx.fill();
      ctx.lineWidth = 1.5 * dpr; ctx.strokeStyle = lit[i] ? "rgba(255,220,200,.8)" : "rgba(126,166,201,.35)"; ctx.stroke();
    });
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !raf) raf = requestAnimationFrame(loop); });
  return { scan, kick() { if (!raf) raf = requestAnimationFrame(loop); } };
})();

// ---------- events ----------
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button"); if (!t || !t.closest("#ws, #wsbtn")) return;
  if (t.id === "wsbtn") return document.body.dataset.page === "ws" ? close() : open();
  if (t.dataset.wstab) { tab = t.dataset.wstab; store("pyrex.ws.tab", tab); if (tab !== "overview" && window.pyrexHUD && window.pyrexHUD.setFocus) window.pyrexHUD.setFocus(tab); render(); $("#wsmain").scrollTop = 0; return; }
  if (t.dataset.wsyou) { if (t.dataset.wsyou === "talk") { close(); setTimeout(() => window.pyrexStarter && window.pyrexStarter.welcome(), 600); } else if (window.pyrexStarter) window.pyrexStarter.open(t.dataset.wsyou); return; }
  if (t.dataset.libsub) { libSub = t.dataset.libsub; store("pyrex.ws.libsub", libSub); renderLibrary(); return; }
  if (t.dataset.libfresh !== undefined) { LIB = await jget("/api/library?fresh=1").catch(() => ({ error: true })); renderLibrary(); return; }
  if (t.dataset.wssub) { const b = BIZ().find(x => x.key === tab); sub[b.key] = t.dataset.wssub; store("pyrex.ws.sub", sub); renderBiz(b); pipelines.scan(); return; }
  if (t.dataset.fold) { const k = t.dataset.fold; const art = t.closest(".wbiz"); const now = !art.classList.contains("folded"); folded[k] = now; store("pyrex.ws.folded", folded); art.classList.toggle("folded", now); t.setAttribute("aria-expanded", String(!now)); pipelines.kick(); return; }
  if (t.dataset.foldall) { const fold = t.dataset.foldall === "close"; for (const b of BIZ()) folded[b.key] = fold; store("pyrex.ws.folded", folded); renderOverview(); pipelines.scan(); return; }
  if (t.id === "wsrefresh") { B = await jget("/api/biz?fresh=1"); render(); return; }
  if (t.dataset.level) return document.dispatchEvent(new CustomEvent("cc:map-level", { detail: { level: t.dataset.level } }));
  if (t.classList.contains("k-map-toggle")) { t.setAttribute("aria-pressed", t.getAttribute("aria-pressed") === "false" ? "true" : "false"); document.dispatchEvent(new CustomEvent("cc:map-toggle")); return; }
  if (t.dataset.wsterm) { HUD().newTerminal ? HUD().newTerminal(t.dataset.wsterm) : null; return; }
  if (t.dataset.wsforge) { if (window.pyrexForge) window.pyrexForge.open(t.dataset.wsforge); return; }
  if (t.dataset.wsskill) { const r = await jpost("/api/skills/run", { skill: t.dataset.wsskill, repo: t.dataset.repo }); HUD().note && HUD().note(r.ok ? `${r.job.label}: running. The report lands in the vault.` : r.error); return; }
  if (t.dataset.bizdoc) { const r = await fetch(`/api/biz/${t.dataset.bizdoc}/doc?path=${encodeURIComponent(t.dataset.path)}`, { headers: { "x-pyrex-token": TOKEN } }); HUD().showDoc && HUD().showDoc(t.dataset.path, r.ok ? await r.text() : null); return; }
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("form[data-wsask]"); if (!f) return; e.preventDefault();
  const q = f.querySelector("input").value.trim(); if (!q) return;
  const b = BIZ().find(x => x.key === f.dataset.wsask); const box = $("#wanswer"); box.hidden = false; box.textContent = "Thinking…";
  const r = await jpost("/api/ask", { text: `About the ${b.name} business (repo ${b.key}): ${q}`, via: "typed" }).catch(() => null);
  box.innerHTML = r ? `<span class="tier">TIER ${esc(r.tier)}</span>${esc(r.text)}` : "The bridge didn't answer.";
});
document.addEventListener("keydown", (e) => {
  if (document.body.dataset.page === "ws" && !e.ctrlKey && !e.altKey && !e.metaKey && /^[0-7]$/.test(e.key) && !(e.target.closest && e.target.closest("input, textarea, #termdrawer, .k-map"))) {
    const keys = ["overview", ...BIZ().map(b => b.key)]; const k = keys[Number(e.key)]; if (k) { tab = k; store("pyrex.ws.tab", tab); render(); } return;
  }
  if (e.target.closest && e.target.closest("input, textarea, #termdrawer, .k-map")) return;
  if (e.ctrlKey && e.shiftKey && e.code === "KeyW") { e.preventDefault(); document.body.dataset.page === "ws" ? close() : open(); }
  else if (document.body.dataset.page === "ws" && e.key === "Escape" && !document.querySelector("dialog[open]")) close();
});
window.pyrexWS = { open, close, isOpen: () => document.body.dataset.page === "ws", reload: () => load() };
