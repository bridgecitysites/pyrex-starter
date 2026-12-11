// Amaterasu (owner, Dec 4): the visual brain of the whole build. Every business, folder, note, skill, agent and
// memory page is a star; what holds what and what links to what are the threads between them, laid out as a
// galaxy turning slowly around Pyrex (Galaxy view, or Milky Way: the same disc seen almost edge-on). Stars fire like
// neurons, sending sparks down their threads. Hover a star for its name and links, click to fire it and follow its
// threads, drag to move, scroll to zoom. It shows links only: nothing opens from here. Behind it, Pyrex burns as a black flame.
// Data: /api/brain (bridge/brain.mjs), names only, private names already replaced by the bridge.
import { placeOrb, glowSprite, hideSilently as wsHide } from "./ws.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const token = () => (document.querySelector('meta[name="pyrex-token"]') || {}).content || "";
const jget = (u) => fetch(u, { headers: { "x-pyrex-token": token() } }).then(r => r.json());
const still = matchMedia("(prefers-reduced-motion: reduce)");
const HUD = () => window.pyrexHUD || {};

// colour per kind of star (RGB), and what each is called in the legend
const KIND = {
  core: ["255,255,255", "Pyrex"], biz: ["255,120,90", "Businesses"], folder: ["120,140,170", "Folders"], key: ["255,210,140", "Key files"],
  note: ["170,200,255", "Notes"], skill: ["190,120,255", "Skills"], agent: ["255,90,170", "Agents"], memory: ["110,240,210", "Memory"],
};
// any other project (the starter edition) takes a colour from this wheel, by its name
const WHEEL = ["120,190,255", "255,140,90", "120,240,170", "255,110,160", "250,240,140", "190,120,255", "110,240,230", "255,200,120"];
const armCol = (g) => ARMCOL[g] || WHEEL[[...String(g)].reduce((a, c) => a + c.charCodeAt(0), 0) % WHEEL.length];
const ARMCOL = { hq: "255,200,120", "skills-library": "190,120,255", websites: "120,190,255", marketing: "255,140,90", "e-commerce": "120,240,170", clipping: "255,110,160", "r-d": "250,240,140", "3d-model-house-tour": "90,215,235", pyrex: "255,90,90" };
let G = null, view = { x: 0, y: 0, k: 1 }, hover = null, pick = null, raf = 0, cv, ctx, W = 0, H = 0, dpr = 1, off = new Set(), q = "", stars = [], sprites = {}, pulses = [];

// ---------- open / close, through black fire ----------
export async function open() {
  if (document.body.dataset.page === "amaterasu") return;
  const from = document.body.dataset.page || "main";
  await blackfire(true);
  if (from === "ws") wsHide();
  if (from === "forge" && window.pyrexForge) window.pyrexForge.hideSilently();
  if (from === "lantern" && window.pyrexLantern) window.pyrexLantern.hideSilently();
  document.body.dataset.page = "amaterasu"; $("#brain").hidden = false; setBtn(true);
  placeOrb(true, false);
  if (!$("#brain").firstChild) shell();
  size(); if (!G) await load(); start();
}
export async function close() {
  if (document.body.dataset.page !== "amaterasu") return;
  await blackfire(false);
  hideSilently(); document.body.dataset.page = "main";
}
export function hideSilently() { $("#brain").hidden = true; setBtn(false); cancelAnimationFrame(raf); raf = 0; placeOrb(false); }
function setBtn(on) { const b = $("#brainbtn"); if (b) { b.setAttribute("aria-pressed", String(on)); b.querySelector(".fl").textContent = on ? "The Hearth" : "Amaterasu"; } }

// The switch: black flames climb the screen from the bottom, edged in violet, cover it, and burn away upward.
function blackfire(inward) {
  return new Promise((res) => {
    const anim = localStorage.getItem("pyrex.look.switchAnim") || "full";
    if (still.matches || anim === "off") { document.body.classList.add("ws-fade"); setTimeout(() => { document.body.classList.remove("ws-fade"); res(); }, 160); return; }
    if (window.pyrexSfx) window.pyrexSfx.whoosh({ dur: anim === "quick" ? 1.3 : 2.1 });
    const w = $("#warp"), g = w.getContext("2d"), d = Math.min(1.5, devicePixelRatio || 1);
    w.width = Math.round(innerWidth * d); w.height = Math.round(innerHeight * d); w.hidden = false;
    const WW = w.width, HH = w.height, dur = (anim === "quick" ? 900 : 1500) * (Number(window.__pyrexWarpSlow) || 1);
    const edge = glowSprite("150,70,255", 48), heart = glowSprite("8,2,14", 64);
    const N = 900, P = Array.from({ length: N }, () => ({ x: Math.random() * WW, s: .5 + Math.random(), ph: Math.random() * 6.28, sp: .6 + Math.random() * .8 }));
    let t0 = performance.now(), swapped = false, skip = false;
    const onSkip = () => skip = true; addEventListener("pointerdown", onSkip, true);
    const step = (now) => {
      let u = Math.min(1, (now - t0) / dur); if (skip) u = 1;
      // the burn line rises to the top by the middle, then the fire burns off upward
      const line = u < .5 ? HH * (1.1 - 2.4 * u) : -HH * .1, tail = u < .5 ? HH * 1.2 : HH * (1.2 - 2.5 * (u - .5));
      g.clearRect(0, 0, WW, HH);
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "rgba(4,1,8,.96)"; g.fillRect(0, Math.max(0, line + HH * .08), WW, Math.max(0, tail - line - HH * .08));
      for (const p of P) {
        const lick = Math.sin(now * .004 * p.sp + p.ph) * HH * .05 * p.s, y = line + lick + (Math.sin(p.x * .01 + now * .002) * HH * .03), r = 40 * d * p.s;
        g.globalCompositeOperation = "source-over"; g.drawImage(heart, p.x - r, y - r * .4, r * 2, r * 2.4);
        g.globalCompositeOperation = "lighter"; g.globalAlpha = .35; g.drawImage(edge, p.x - r * .6, y - r * .7, r * 1.2, r * .9); g.globalAlpha = 1;
        if (u >= .5) { const yb = tail + lick; g.globalCompositeOperation = "lighter"; g.globalAlpha = .25; g.drawImage(edge, p.x - r * .5, yb - r * .3, r, r * .6); g.globalAlpha = 1; }
      }
      if (!swapped && u >= .5) { swapped = true; res(); }
      if (u < 1) requestAnimationFrame(step);
      else { g.clearRect(0, 0, WW, HH); w.hidden = true; removeEventListener("pointerdown", onSkip, true); if (!swapped) res(); }
    };
    requestAnimationFrame(step);
  });
}

// ---------- the page ----------
function shell() {
  $("#brain").innerHTML = `<canvas id="braincv" aria-label="Map of Pyrex's notes, skills and links"></canvas>
    <div class="bhead"><h2>Amaterasu</h2><p>The map of everything Pyrex knows: every business, note, skill, agent and memory, and the links between them.</p>
      <p class="bcount" id="bcount">Reading the repos…</p>
      <input type="search" id="bsearch" placeholder="Find a star (a note, skill or folder)" autocomplete="off">
      <div class="bviews" role="group" aria-label="View"><button type="button" class="mini" data-bview="galaxy" aria-pressed="true">Galaxy</button><button type="button" class="mini" data-bview="milky" aria-pressed="false">Milky Way</button></div>
      <div class="blegend" id="blegend"></div>
      <button type="button" class="mini" id="brefresh">Read the repos again</button></div>
    <div class="bcard" id="bcard" hidden></div>
    <p class="bhint">Drag to move · scroll to zoom · click a star to fire it and follow its links · Esc goes back</p>`;
  cv = $("#braincv"); ctx = cv.getContext("2d");
  if (window.pyrexBrand && window.pyrexBrand.starter) KIND.biz[1] = String(window.pyrexBrand.nouns || "projects").replace(/^./, c => c.toUpperCase());
  $("#blegend").innerHTML = Object.entries(KIND).filter(([k]) => k !== "core").map(([k, [c, n]]) => `<button type="button" data-kind="${k}" aria-pressed="true"><i style="background:rgb(${c})"></i>${n}</button>`).join("");
  $("#blegend").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const k = b.dataset.kind; off.has(k) ? off.delete(k) : off.add(k); b.setAttribute("aria-pressed", String(!off.has(k))); };
  $("#brain .bviews").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; setView(b.dataset.bview); };
  $("#bsearch").oninput = (e) => { q = e.target.value.trim().toLowerCase(); if (q && G) { const n = G.nodes.find(n => n.label.toLowerCase().includes(q)); if (n) focusOn(n); } };
  $("#brefresh").onclick = () => load(true);
  // pan, zoom, hover, click
  let drag = null;
  cv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => {
    if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 3) drag.moved = true; view.x = drag.vx + dx * dpr / view.k; view.y = drag.vy + dy * dpr / view.k; return; }
    hover = nearest(e.clientX * dpr, e.clientY * dpr); cv.style.cursor = hover ? "pointer" : "grab"; card(hover || pick);
  });
  cv.addEventListener("pointerup", (e) => { if (drag && !drag.moved) { const n = nearest(e.clientX * dpr, e.clientY * dpr); pick = n && n !== pick ? n : null; card(pick); if (n) fire(n, 0, true); } drag = null; });
  cv.addEventListener("wheel", (e) => { e.preventDefault(); const f = Math.exp(-e.deltaY * .0012), mx = e.clientX * dpr, my = e.clientY * dpr;
    const wx = (mx - W / 2) / view.k - view.x, wy = (my - H / 2) / view.k - view.y; view.k = Math.max(.04, Math.min(6, view.k * f));
    view.x = (mx - W / 2) / view.k - wx; view.y = (my - H / 2) / view.k - wy; }, { passive: false });
  addEventListener("resize", () => { if (document.body.dataset.page === "amaterasu") { size(); if (G && G.nodes) fitView(); } });
}
function size() { if (!cv) return; dpr = Math.min(2, devicePixelRatio || 1); W = cv.width = Math.round(innerWidth * dpr); H = cv.height = Math.round(innerHeight * dpr); }
async function load(fresh) {
  $("#bcount").textContent = "Reading the repos…";
  const r = await jget("/api/brain" + (fresh ? "?fresh=1" : "")).catch(() => null);
  if (!r || !Array.isArray(r.nodes)) { $("#bcount").innerHTML = "The bridge running on this PC is older than this page. Restart Pyrex (Settings → System → Restart Pyrex) to read the map."; return; }
  G = r; layout();
  const c = r.counts;
  $("#bcount").textContent = `${c.businesses} businesses · ${c.notes} notes · ${c.skills} skills · ${c.agents} agents · ${c.memory} memory pages · ${c.links} links${r.capped ? " (the largest folders are trimmed)" : ""}`;
}

// ---------- the galaxy ----------
// Each business is a spiral arm, wound as a logarithmic spiral out of a bright central bulge where Pyrex sits.
// A business's stars run along its arm in folder order (a folder's notes stay together), so a big business makes
// a long arm and a small one a short spur. A short relaxation then pushes stars apart and pulls each note toward
// its folder, like an Obsidian graph, while a soft anchor keeps the spiral. Every star also has a little height
// above or below the disc, so the Milky Way view (the disc seen almost edge-on) is a thick band with a bulge.
const R = 3400, R0 = 420, WIND = 1.55;
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
const armAt = (th, r) => th + WIND * Math.log(Math.max(1, r) / R0);   // the arm's angle at radius r
let tilt = .62, tiltTo = .62, neb = null, arms = [], dust = [];
function layout() {
  const kids = new Map(), byId = new Map(G.nodes.map(n => [n.id, n]));
  for (const [a, b, k] of G.edges) if (k === "holds" || k === "runs") (kids.get(a) || kids.set(a, []).get(a)).push(b);
  const rank = (id) => { const n = byId.get(id); return n ? ({ key: 0, folder: 1, skill: 2, agent: 2, memory: 3, note: 4 })[n.kind] ?? 5 : 9; };
  const roots = G.nodes.filter(n => n.kind === "biz");
  const order = (id, depth, out) => { const c = (kids.get(id) || []).slice().sort((a, b) => rank(a) - rank(b)); for (const x of c) { const n = byId.get(x); if (!n || n.placed) continue; n.placed = 1; n.depth = depth; out.push(n); order(x, depth + 1, out); } return out; };
  const lists = roots.map(b => { b.placed = 1; return order(b.id, 1, []); });
  const nmax = Math.max(1, ...lists.map(l => l.length));
  const core = G.nodes.find(n => n.kind === "core"); if (core) Object.assign(core, { x: 0, y: 0, z: 0, ax: 0, ay: 0 });
  // a big business gets several arms (about one per 220 stars), cut at folder boundaries so a folder stays on one arm
  const plan = [];
  roots.forEach((b, i) => { const L = lists[i], m = Math.max(1, Math.round(L.length / 220)); let start = 0;
    for (let a = 0; a < m; a++) { let end = a === m - 1 ? L.length : Math.round(L.length * (a + 1) / m); while (end < L.length && L[end].depth > 2) end++;
      if (end > start) plan.push({ b, L: L.slice(start, end), first: a === 0 }); start = end; } });
  const per = Math.max(1, ...plan.map(p => p.L.length));
  arms = [];
  plan.forEach((p, i) => {
    const th = i / plan.length * Math.PI * 2 + .3, L = p.L, Rmax = R * .5 + R * .5 * Math.pow(L.length / per, .6);   // a small business is a short spur near the core
    arms.push({ th, Rmax, col: armCol(p.b.group) });
    const put = (n, r, perp) => { const a = armAt(th, r); n.x = Math.cos(a) * r - Math.sin(a) * perp; n.y = Math.sin(a) * r + Math.cos(a) * perp; n.ax = n.x; n.ay = n.y; };
    if (p.first) { put(p.b, R0 * 1.3, 0); p.b.z = 0; }
    L.forEach((n, j) => { const t = (j + 1) / (L.length + 1), r = R0 * 1.55 + (Rmax - R0 * 1.55) * Math.pow(t, .85);
      put(n, r + gauss() * 40, gauss() * (60 + r * .06) + (n.depth - 2) * 22);
      n.z = gauss() * (40 + 260 * Math.exp(-r / 900)); });
  });
  G.stray = G.nodes.filter(n => n.x == null).map(n => n.id); window.__brainStray = G.stray;
  for (const n of G.nodes) if (n.x == null) { const r = R * (.3 + Math.random() * .7), a = Math.random() * 6.28; n.x = n.ax = Math.cos(a) * r; n.y = n.ay = Math.sin(a) * r; n.z = gauss() * 60; }
  // relax: neighbours push apart (a grid keeps it fast), folders pull their notes in, the spiral anchors everything
  const CELL = 120, MIN = 95;
  for (let it = 0; it < 90; it++) {
    const grid = new Map(); for (const n of G.nodes) { const k = ((n.x / CELL) | 0) + "," + ((n.y / CELL) | 0); (grid.get(k) || grid.set(k, []).get(k)).push(n); }
    for (const n of G.nodes) { if (n.kind === "core" || n.kind === "biz") continue; const cx = (n.x / CELL) | 0, cy = (n.y / CELL) | 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const m of grid.get((cx + dx) + "," + (cy + dy)) || []) {
        if (m === n) continue; let ex = n.x - m.x, ey = n.y - m.y, d = Math.hypot(ex, ey) || .01; if (d < MIN) { const f = (MIN - d) / d * .25; n.x += ex * f; n.y += ey * f; } } }
    for (const n of G.nodes) { if (n.kind === "core") continue; n.x += (n.ax - n.x) * .03; n.y += (n.ay - n.y) * .03; }
  }
  for (const n of G.nodes) {
    n.col = n.kind === "biz" || n.kind === "folder" ? armCol(n.group) : KIND[n.kind] ? KIND[n.kind][0] : "200,200,200";
    n.size = n.kind === "core" ? 30 : n.kind === "biz" ? 20 : n.kind === "key" ? 9 : n.kind === "skill" || n.kind === "agent" ? 8 : n.kind === "folder" ? 6 + Math.min(8, n.deg * .3) : 4 + Math.min(6, n.deg * .5);
    n.flash = 0;
  }
  G.byId = byId;
  G.nbr = new Map(); G.out = new Map();
  for (const e of G.edges) { const [a, b] = e; (G.nbr.get(a) || G.nbr.set(a, new Set()).get(a)).add(b); (G.nbr.get(b) || G.nbr.set(b, new Set()).get(b)).add(a); }
  // The threads drawn: a small folder joins each of its notes directly; a big one becomes a filament (its notes
  // joined one to the next along the arm, the folder tied to the first), so a 300-note folder reads as a strand
  // instead of a fan. Links between notes are always drawn as they are. The card still lists every real link.
  G.draw = [];
  for (const [p, c] of kids) { const list = c.map(id => byId.get(id)).filter(Boolean).sort((a, b) => Math.hypot(a.ax, a.ay) - Math.hypot(b.ax, b.ay));
    if (list.length <= 14 || p === "core:") for (const n of list) G.draw.push([p, n.id, "holds"]);
    else { G.draw.push([p, list[0].id, "holds"]); for (let i = 1; i < list.length; i++) G.draw.push([list[i - 1].id, list[i].id, "holds"]); } }
  for (const e of G.edges) if (e[2] !== "holds" && e[2] !== "runs") G.draw.push(e);
  for (const e of G.draw) { (G.out.get(e[0]) || G.out.set(e[0], []).get(e[0])).push(e); (G.out.get(e[1]) || G.out.set(e[1], []).get(e[1])).push(e); }
  G.weighted = G.nodes.filter(n => n.kind !== "core").flatMap(n => Array(Math.min(6, 1 + (n.deg >> 1))).fill(n));
  // the Milky Way's own stars: dust along the arms, a dense bulge, a thin halo
  dust = [];
  const STARC = ["255,255,255", "200,220,255", "220,200,255", "255,225,200", "180,160,255"];
  for (const a of arms) for (let i = 0; i < 1100; i++) { const r = R0 * .8 + Math.pow(Math.random(), .9) * (a.Rmax * 1.08 - R0 * .8), w = gauss() * (90 + r * .1), an = armAt(a.th, r);
    dust.push({ x: Math.cos(an) * r - Math.sin(an) * w, y: Math.sin(an) * r + Math.cos(an) * w, z: gauss() * 50, s: .5 + Math.random() * 1.3, c: Math.random() < .25 ? a.col : STARC[(Math.random() * 5) | 0], ph: (Math.random() * 4) | 0 }); }
  for (let i = 0; i < 1800; i++) { const r = Math.abs(gauss()) * 520, an = Math.random() * 6.28; dust.push({ x: Math.cos(an) * r, y: Math.sin(an) * r * .9, z: gauss() * 260 * Math.exp(-r / 900), s: .5 + Math.random(), c: Math.random() < .5 ? "255,230,210" : "235,220,255", ph: (Math.random() * 4) | 0 }); }
  for (let i = 0; i < 900; i++) { const r = Math.sqrt(Math.random()) * R * 1.25, an = Math.random() * 6.28; dust.push({ x: Math.cos(an) * r, y: Math.sin(an) * r, z: gauss() * 400, s: .4 + Math.random() * .8, c: STARC[(Math.random() * 5) | 0], ph: (Math.random() * 4) | 0 }); }
  { const rs = G.nodes.map(n => Math.hypot(n.x, n.y)).sort((a, b) => a - b); reach = Math.max(R0 * 3, rs[Math.floor(rs.length * .97)] || R); }
  nebula(); pulses = []; fitView();
}
// the arms' glow and dark dust lanes, painted once into a picture of the disc and turned with it every frame
function nebula() {
  const S = 2048, half = R * 1.2, sc = S / (2 * half), c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d");
  const blob = (x, y, r, col, a, op = "lighter") => { g.globalCompositeOperation = op; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const at = (x, y) => [S / 2 + x * sc, S / 2 + y * sc];
  for (const a of arms) for (let i = 0; i < 70; i++) { const r = R0 * .7 + Math.random() * (a.Rmax * 1.05 - R0 * .7), w = gauss() * (60 + r * .07), an = armAt(a.th, r), [x, y] = at(Math.cos(an) * r - Math.sin(an) * w, Math.sin(an) * r + Math.cos(an) * w);
    blob(x, y, (120 + Math.random() * 220) * sc * (1 + r / R), Math.random() < .5 ? a.col : "150,90,255", .05 + Math.random() * .04); }
  for (const a of arms) for (let i = 0; i < 45; i++) { const r = R0 + Math.random() * (a.Rmax - R0), an = armAt(a.th, r) - .08, [x, y] = at(Math.cos(an) * r, Math.sin(an) * r);
    blob(x, y, (90 + Math.random() * 150) * sc, "0,0,0", .35, "source-over"); }                       // dust lanes on the inner edge of each arm
  for (const a of arms) for (let i = 0; i < 14; i++) { const r = R0 + Math.random() * (a.Rmax - R0), an = armAt(a.th, r), [x, y] = at(Math.cos(an) * r, Math.sin(an) * r);
    blob(x, y, (30 + Math.random() * 50) * sc, "255,120,200", .22); }                                      // pink star-forming knots
  neb = { c, half };
}
let fitK = .2, reach = R;
// fit the disc to the screen, by how far the stars actually reach (most of them), not the largest possible arm
function fitView() { const m = tiltTo < .4; fitK = m ? W / (reach * 2.2) : Math.min(W / (reach * 2.3), H / (reach * 2 * .62 * 1.12)); view = { x: W > 1400 ? W * .05 / fitK : 0, y: H * .02 / fitK, k: fitK }; }   // nudged right of the side panel
function setView(v) {
  tiltTo = v === "milky" ? .14 : .62; fitView();
  for (const b of document.querySelectorAll("#brain [data-bview]")) b.setAttribute("aria-pressed", String(b.dataset.bview === v));
}
function focusOn(n) {
  pick = n; card(n); view.k = Math.max(view.k, Math.min(W, H) / 1600);
  const [x, y] = place(n, performance.now()); view.x = -x; view.y = -y; fire(n, 0, true);
}
// galaxy coordinates → the disc turned, then tipped toward you (tilt 1 = face-on, near 0 = edge-on)
function place(n, t) {
  const rot = still.matches ? 0 : t * .000008, c = Math.cos(rot), s = Math.sin(rot), sinT = Math.sqrt(1 - tilt * tilt);
  const x = n.x * c - n.y * s, y = n.x * s + n.y * c; return [x, y * tilt - (n.z || 0) * sinT];
}
function proj(n, t) { const [x, y] = place(n, t); return [W / 2 + (x + view.x) * view.k, H / 2 + (y + view.y) * view.k]; }
function nearest(mx, my) {
  if (!G || !G.nodes) return null; let best = null, bd = 14 * dpr; const t = performance.now();
  for (const n of G.nodes) { if (off.has(n.kind)) continue; const [x, y] = proj(n, t); const d = Math.hypot(x - mx, y - my); if (d < bd + rad(n) * .6) { bd = d; best = n; } }
  return best;
}
const rad = (n) => n.size * dpr * Math.max(.6, Math.min(1.7, Math.sqrt(view.k / fitK) * 1.1));
function card(n) {
  const el = $("#bcard"); if (!el) return;
  if (!n) { el.hidden = true; return; }
  const nb = [...(G.nbr.get(n.id) || [])].map(id => G.byId.get(id)).filter(Boolean);
  const biz = G.byId.get(n.group + ":"), kind = (KIND[n.kind] || ["", n.kind])[1].replace(/s$/, "").replace(/^Businesse$/, "Business").replace(/^Memor[y]$/, "Memory page");
  el.hidden = false;
  el.innerHTML = `<b>${esc(n.label)}</b><span>${esc(kind)}${biz && biz !== n ? " · " + esc(biz.label) : ""}</span>
    <p>${nb.length} link${nb.length === 1 ? "" : "s"}${nb.length ? ": " + nb.slice(0, 8).map(x => esc(x.label)).join(", ") + (nb.length > 8 ? ` and ${nb.length - 8} more` : "") : ""}</p>`;
}

// ---------- neurons ----------
// A star fires: it flashes, a ring blasts out of it, and a spark runs down every thread it has. Where a spark
// lands, that star lights up and may fire on in turn, so signals cascade across the brain for a moment and die
// out. A few stars fire by themselves all the time; clicking one fires it on purpose, harder and further.
let lastFire = 0;
function fire(n, gen, big) {
  if (!n || off.has(n.kind)) return;
  n.flash = big ? 1.6 : 1; n.ring = 0; n.ringBig = !!big;
  const out = G.out.get(n.id) || [];
  for (const e of out.slice(0, big ? 40 : 14)) {
    if (pulses.length > 500) break;
    const to = e[0] === n.id ? e[1] : e[0];
    pulses.push({ a: n, b: G.byId.get(to), u: 0, sp: (big ? .012 : .008) + Math.random() * .01, gen, big: !!big, col: e[2] === "holds" || e[2] === "runs" ? n.col : "230,200,255" });
  }
}
function neurons(t) {
  if (still.matches || !G.weighted.length) return;
  if (t - lastFire > 160) { lastFire = t; fire(G.weighted[(Math.random() * G.weighted.length) | 0], 0, false); }
  for (const p of pulses) {
    p.u += p.sp;
    if (p.u >= 1 && !p.done) { p.done = true; if (p.b) { p.b.flash = Math.max(p.b.flash, .8); if (p.gen < (p.big ? 4 : 2) && Math.random() < (p.big ? .55 : .3)) fire(p.b, p.gen + 1, false); } }
  }
  pulses = pulses.filter(p => p.u < 1.15);
}

// ---------- drawing ----------
function start() { if (!raf) raf = requestAnimationFrame(frame); }
function frame(t) {
  raf = 0; if (document.body.dataset.page !== "amaterasu") return;
  const dt = Math.min(100, t - (frame.last || t)); frame.last = t;
  if (!document.hidden && G && G.nodes && W) { tilt += (tiltTo - tilt) * (1 - Math.exp(-dt / 350)); neurons(t); const t0 = performance.now(); draw(t); window.__brainMs = performance.now() - t0; }
  raf = requestAnimationFrame(frame);
}
function sprite(rgb) { return sprites[rgb] || (sprites[rgb] = glowSprite(rgb, 48)); }
function draw(t) {
  const k = view.k, cx = W / 2 + view.x * k, cy = H / 2 + view.y * k;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  // 1. the disc: nebula glow and dust lanes, turned and tipped with the stars
  if (neb) {
    const rot = still.matches ? 0 : t * .000008, c = Math.cos(rot), s = Math.sin(rot), u = 2 * neb.half / neb.c.width;
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = .95;
    ctx.setTransform(k * u * c, k * u * s * tilt, -k * u * s, k * u * c * tilt, cx, cy);
    ctx.drawImage(neb.c, -neb.c.width / 2, -neb.c.height / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  }
  // 2. the bulge: a round glow at the heart (round from any angle)
  const br = R * .42 * k, bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, br);
  bg.addColorStop(0, "rgba(255,235,255,.4)"); bg.addColorStop(.18, "rgba(210,160,255,.22)"); bg.addColorStop(.5, "rgba(120,60,220,.1)"); bg.addColorStop(1, "rgba(60,20,120,0)");
  ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = bg; ctx.fillRect(cx - br, cy - br, br * 2, br * 2);
  // 3. dust stars
  // batched by colour and by one of four twinkle phases, so thousands of stars cost a few fills
  const ds = Math.max(.7, Math.min(2.2, k / fitK)) * dpr, bins = new Map();
  for (const d of dust) { const [x, y] = proj(d, t); if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
    const key = d.c + "|" + d.ph; let pth = bins.get(key); if (!pth) bins.set(key, pth = new Path2D()); const s = d.s * ds; pth.rect(x - s / 2, y - s / 2, s, s); }
  for (const [key, pth] of bins) { const [c, ph] = key.split("|"); ctx.fillStyle = `rgba(${c},${(.38 + .3 * Math.sin(t * .0016 + ph * 1.57)).toFixed(2)})`; ctx.fill(pth); }
  const focus = pick || hover, near = focus ? G.nbr.get(focus.id) || new Set() : null;
  const match = q ? new Set(G.nodes.filter(n => n.label.toLowerCase().includes(q)).map(n => n.id)) : null;
  // 4. threads, batched by colour: what holds what (an arm's colour), what links to what (violet, curved)
  for (const n of G.nodes) n._p = proj(n, t);
  const lw = Math.max(1, Math.min(2.6, 1.4 * k / fitK)) * dpr;
  const groups = new Map();
  for (const e of G.draw) { const A = G.byId.get(e[0]), B = G.byId.get(e[1]); if (!A || !B || off.has(A.kind) || off.has(B.kind)) continue;
    const lit = focus && (A === focus || B === focus || (near.has(A.id) && near.has(B.id) && e[2] === "holds")); const key = lit ? "lit" : e[2] === "links" || e[2] === "points" ? "link" : A.col;
    (groups.get(key) || groups.set(key, []).get(key)).push([A._p, B._p, e[2]]); }
  for (const [key, list] of groups) {
    const isLink = key === "link", lit = key === "lit";
    ctx.strokeStyle = lit ? "rgba(255,240,255,.85)" : isLink ? `rgba(200,160,255,${focus ? .08 : .2})` : `rgba(${key},${focus ? .08 : .3})`;
    ctx.lineWidth = lit ? lw * 1.6 : isLink ? lw * 1.1 : lw; ctx.beginPath();
    for (const [[x1, y1], [x2, y2], kd] of list) {
      if ((x1 < 0 && x2 < 0) || (x1 > W && x2 > W) || (y1 < 0 && y2 < 0) || (y1 > H && y2 > H)) continue;
      ctx.moveTo(x1, y1);
      if (kd === "links" || kd === "points") ctx.quadraticCurveTo((x1 + x2) / 2 - (y2 - y1) * .18, (y1 + y2) / 2 + (x2 - x1) * .18, x2, y2); else ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }
  // 5. sparks running down the threads, each with a fading tail, lighting the thread behind it
  for (const p of pulses) { if (!p.b || p.u > 1) continue;
    const [x1, y1] = p.a._p, [x2, y2] = p.b._p, u = p.u, u0 = Math.max(0, u - .22);
    const hx = x1 + (x2 - x1) * u, hy = y1 + (y2 - y1) * u;
    ctx.globalCompositeOperation = "lighter"; ctx.lineWidth = lw * (p.big ? 2.4 : 1.6);
    for (let i = 0; i < 3; i++) { const a0 = u0 + (u - u0) * i / 3, a1 = u0 + (u - u0) * (i + 1) / 3;   // a tail fading in three steps
      ctx.strokeStyle = `rgba(${i === 2 ? "255,255,255" : p.col},${((i + 1) / 3 * (p.big ? .95 : .7)).toFixed(2)})`; ctx.beginPath(); ctx.moveTo(x1 + (x2 - x1) * a0, y1 + (y2 - y1) * a0); ctx.lineTo(x1 + (x2 - x1) * a1, y1 + (y2 - y1) * a1); ctx.stroke(); }
    const r = (p.big ? 9 : 6) * dpr; ctx.drawImage(sprite(p.col), hx - r, hy - r, r * 2, r * 2); ctx.drawImage(sprite("255,255,255"), hx - r * .45, hy - r * .45, r * .9, r * .9); }
  // 6. the stars, Obsidian-style: a solid dot inside a soft glow; firing stars flash and throw a ring
  for (const n of G.nodes) {
    if (off.has(n.kind)) continue;
    const [x, y] = n._p; if (x < -60 || y < -60 || x > W + 60 || y > H + 60) { n.flash *= .94; continue; }
    const lit = focus && (n === focus || near.has(n.id)), dim = (focus && !lit) || (match && !match.has(n.id));
    const r = rad(n) * (lit ? 1.35 : 1), f = n.flash;
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = dim ? .08 : .3 + Math.min(.6, f * .55);
    const gr = r * (2 + f * 2.4); ctx.drawImage(sprite(n.col), x - gr, y - gr, gr * 2, gr * 2);
    if (f > .05) { ctx.globalAlpha = Math.min(1, f) * .9; const wr = r * (1.4 + f); ctx.drawImage(sprite("255,255,255"), x - wr, y - wr, wr * 2, wr * 2); }
    if (n.ring != null && n.ring < 1) { n.ring += n.ringBig ? .02 : .035; ctx.globalAlpha = (1 - n.ring) * (n.ringBig ? .9 : .5); ctx.strokeStyle = `rgba(${n.col},1)`; ctx.lineWidth = dpr * (n.ringBig ? 2.2 : 1.3);
      ctx.beginPath(); ctx.arc(x, y, r + n.ring * (n.ringBig ? 90 : 40) * dpr, 0, 6.2832); ctx.stroke(); }
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = dim ? .25 : 1;
    ctx.fillStyle = `rgb(${n.col})`; ctx.beginPath(); ctx.arc(x, y, Math.max(1.2 * dpr, r * .45), 0, 6.2832); ctx.fill();
    if (f > .2) { ctx.fillStyle = `rgba(255,255,255,${Math.min(1, f) * .9})`; ctx.beginPath(); ctx.arc(x, y, Math.max(1, r * .3), 0, 6.2832); ctx.fill(); }
    n.flash *= .93;
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  // 7. names: businesses always, the rest as you zoom in or light them
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  for (const n of G.nodes) {
    if (off.has(n.kind)) continue;
    const lit = focus && (n === focus || near.has(n.id)), big = n.kind === "biz" || n.kind === "core";
    if (!(big || lit || (match && match.has(n.id)) || k > fitK * (n.kind === "folder" || n.kind === "key" || n.kind === "skill" || n.kind === "agent" ? 1.9 : 3.2))) continue;
    const [x, y] = n._p; if (x < 0 || y < 0 || x > W || y > H) continue;
    const fs = (big ? 13 : 10.5) * dpr; ctx.font = `${big ? 700 : 400} ${fs}px "JetBrains Mono", Consolas, monospace`;
    ctx.fillStyle = big ? `rgba(${n.col},.95)` : lit ? "rgba(240,235,255,.95)" : "rgba(205,210,230,.62)";
    ctx.shadowColor = "rgba(0,0,0,.9)"; ctx.shadowBlur = 4 * dpr;
    ctx.fillText(big ? n.label.toUpperCase() : n.label, x, y + rad(n) * .55 + 3 * dpr);
    ctx.shadowBlur = 0;
  }
}

// ---------- events ----------
document.addEventListener("click", (e) => { const t = e.target.closest("button"); if (t && t.id === "brainbtn") document.body.dataset.page === "amaterasu" ? close() : open(); });
addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.shiftKey && e.code === "KeyA") { e.preventDefault(); document.body.dataset.page === "amaterasu" ? close() : open(); }
  else if (document.body.dataset.page === "amaterasu" && e.key === "Escape" && !document.querySelector("dialog[open]") && !(e.target.closest && e.target.closest("input"))) close();
});
window.pyrexBrain = { open, close, hideSilently, isOpen: () => document.body.dataset.page === "amaterasu" };
