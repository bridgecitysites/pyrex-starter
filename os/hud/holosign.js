// Hologram signs for the page buttons (owner, Dec 4): each button is drawn in Pyrex's own particles, like a
// projected sign: a shape made of points of light, a word across its middle, a slow scan line and a faint flicker.
//   The Forge: the anvil with Pyrex's flame burning on top, "THE FORGE" across it (ember red and amber)
//   Watchfire: a turning globe, "WATCHFIRE" (ice blue)
//   Amaterasu: the black flame, "AMATERASU" (black points with a violet edge)
//   The Lantern: a hanging lantern with Pyrex's flame behind its glass, "THE LANTERN" (lantern gold); the skill finder
//   The Hearth (the main page): when a button leads back home it shows Pyrex's own orb, "THE HEARTH" (Pyrex red)
// The button keeps its text for screen readers; the canvas is decoration. Reduced motion: drawn once, still.
(function () {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  // the Pyrex emblem's flame (icons/pyrex.svg), as a polygon in a unit box
  const PYFLAME = [[256, 100], [330, 230], [318, 330], [256, 370], [194, 330], [182, 250], [214, 170], [238, 226]].map(([x, y]) => [(x - 182) / 148, (y - 100) / 270]);
  const poly = (g, pts, x, y, w, h) => { g.beginPath(); pts.forEach(([u, v], i) => g[i ? "lineTo" : "moveTo"](x + u * w, y + v * h)); g.closePath(); g.fill(); };
  const SHAPES = {
    nexus(g, W, H) {
      g.save(); g.translate(W / 2, H / 2); g.lineWidth = H * .035;
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3, x = Math.cos(a) * H * .76, y = Math.sin(a) * H * .43;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y);
        g.lineTo(Math.cos(a + Math.PI / 3) * H * .76, Math.sin(a + Math.PI / 3) * H * .43);
        g.stroke(); g.beginPath(); g.arc(x, y, H * .085, 0, 2 * Math.PI); g.fill();
      }
      g.restore();
    },
    forge(g, W, H) {   // anvil body (from the old button's path), Pyrex's flame on top
      const sx = W / 122, sy = (H * .6) / 35, ox = W * .01, oy = H * .4 - 27 * sy;
      g.save(); g.translate(ox, oy); g.scale(sx, sy);
      g.fill(new Path2D("M2 27H104C109 27 111 24 113 21L116 27C114 35 108 37 101 37H85C80 39 78 42 78 47V50H88V62H32V50H42V47C42 42 40 39 35 37H22C10 36 5 33 2 27Z"));
      g.restore();
      const fh = H * .44, fw = fh * .5; poly(g, PYFLAME, W * .43 - fw / 2, H * .01, fw, fh);
    },
    ws(g, W, H) {      // a globe: rim, meridians and parallels
      const r = H * .46, cx = W / 2, cy = H / 2; g.lineWidth = Math.max(1.4, H * .045);
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      for (const k of [.35, .72]) { g.beginPath(); g.ellipse(cx, cy, r * k, r, 0, 0, Math.PI * 2); g.stroke(); }
      for (const k of [-.5, 0, .5]) { const y = cy + k * r, w = Math.sqrt(1 - k * k) * r; g.beginPath(); g.moveTo(cx - w, y); g.lineTo(cx + w, y); g.stroke(); }
      g.lineWidth = H * .03; g.beginPath(); g.ellipse(cx, cy, r * 1.5, r * .32, -.18, 0, Math.PI * 2); g.stroke();
    },
    brain(g, W, H) {   // the black flame: a tall flame with two tongues
      const fh = H * .96, fw = fh * .7, x = W / 2 - fw / 2, y = H * .02;
      poly(g, PYFLAME, x, y, fw, fh);
      poly(g, PYFLAME, x - fw * .32, y + fh * .3, fw * .55, fh * .7); poly(g, PYFLAME, x + fw * .78, y + fh * .4, fw * .48, fh * .6);
    },
    lantern(g, W, H) {   // a hanging lantern: ring, cap, glass with bars, Pyrex's flame inside, base (pixel blocks, like its icon)
      const u = H / 16, cx = W / 2, x0 = cx - 5 * u;
      const box = (x, y, w, h) => g.fillRect(x, y, w, h);
      g.lineWidth = Math.max(1.4, u * .9);
      g.beginPath(); g.arc(cx, u * 1.9, u * 1.5, Math.PI, 0); g.stroke();                  // the ring
      box(cx - 4 * u, u * 2.6, 8 * u, u); box(cx - 5 * u, u * 3.6, 10 * u, u * 1.1);        // the cap
      box(x0, u * 4.7, u, u * 7.2); box(x0 + 9 * u, u * 4.7, u, u * 7.2);                    // the glass's sides
      box(x0 + 3 * u, u * 4.7, u * .5, u * 7.2); box(x0 + 6.5 * u, u * 4.7, u * .5, u * 7.2); // two bars
      const fh = u * 5.6, fw = fh * .55; poly(g, PYFLAME, cx - fw / 2, u * 5.6, fw, fh);       // the flame
      box(cx - 5 * u, u * 11.9, 10 * u, u * 1.1); box(cx - 4 * u, u * 13, 8 * u, u * .9);      // the base
    },
    main(g, W, H) {    // Pyrex's orb: shell, tilted ring, the flame at its heart
      const r = H * .44, cx = W / 2, cy = H / 2; g.lineWidth = Math.max(1.4, H * .05);
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      g.lineWidth = H * .035; g.beginPath(); g.ellipse(cx, cy, r * 1.55, r * .36, -.14, 0, Math.PI * 2); g.stroke();
      const fh = r * 1.3, fw = fh * .55; poly(g, PYFLAME, cx - fw / 2, cy - fh * .55, fw, fh);
    },
  };
  const LOOK = {   // dot colours: edge, inside, word; glow behind
    forge: { edge: "255,150,90", fill: "255,70,60", word: "255,235,215", glow: "255,50,40", hot: "255,200,90" },
    nexus: { edge: "146,255,237", fill: "56,177,168", word: "203,255,246", glow: "42,210,186" },
    ws: { edge: "150,210,255", fill: "90,150,210", word: "225,242,255", glow: "80,150,230" },
    brain: { edge: "185,120,255", fill: "45,20,70", word: "232,215,255", glow: "120,50,220", dark: true },
    lantern: { edge: "255,205,120", fill: "224,150,40", word: "255,240,212", glow: "240,160,40", hot: "255,236,170" },
    main: { edge: "255,110,130", fill: "200,20,50", word: "255,228,232", glow: "220,30,60", hot: "255,190,90" },
  };
  const signs = [];
  function build(s) {
    const r = s.btn.getBoundingClientRect(), dpr = Math.max(2, Math.min(3, devicePixelRatio || 1));   // at least 2×, so the points stay fine
    const W = Math.max(40, Math.round(r.width * dpr)), H = Math.max(20, Math.round(r.height * dpr));
    s.cv.width = W; s.cv.height = H; s.W = W; s.H = H;
    const m = document.createElement("canvas"); m.width = W; m.height = H; const g = m.getContext("2d", { willReadFrequently: true });
    const kind = s.btn.getAttribute("aria-pressed") === "true" ? "main" : s.kind, word = s.btn.getAttribute("aria-pressed") === "true" ? "THE HEARTH" : s.word;
    s.look = LOOK[kind];
    g.fillStyle = g.strokeStyle = "#fff"; SHAPES[kind](g, W, H * .98);
    // clear a band for the word, so it reads cleanly across the middle
    const fs = Math.round(H * .27); g.font = `700 ${fs}px "JetBrains Mono", Consolas, monospace`;
    const tw = Math.min(W * .96, g.measureText(word).width + fs * .5), ty = kind === "forge" ? H * .5 : H * .52;
    s.band = { y: ty, h: fs * 1.25, w: tw }; s.word2 = word; s.fs = fs;
    const shape = g.getImageData(0, 0, W, H).data;
    const pts = [], step = Math.max(2, Math.round(dpr * 1.15)), a = (d, x, y) => x < 0 || y < 0 || x >= W || y >= H ? 0 : d[(y * W + x) * 4 + 3];
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      const jx = x + ((Math.random() * step) | 0), jy = y + ((Math.random() * step) | 0);
      if (a(shape, jx, jy) > 110) {
        const edge = (a(shape, jx - step, jy) < 60 || a(shape, jx + step, jy) < 60 || a(shape, jx, jy - step) < 60 || a(shape, jx, jy + step) < 60) ? 1 : 0;
        const under = Math.abs(jy - ty) < fs * .62 && Math.abs(jx - W / 2) < tw / 2;   // behind the word: fainter, so it reads
        pts.push({ x: jx, y: jy, w: 0, edge, under, ph: Math.random() * 6.28, hot: kind === "forge" ? jy < H * .4 : kind === "main" ? jy < H * .5 && Math.abs(jx - W / 2) < W * .08 : kind === "lantern" ? jy > H * .34 && jy < H * .72 && Math.abs(jx - W / 2) < H * .17 : false });
      }
    }
    s.pts = pts; s.dpr = dpr; s.kindNow = kind;
  }
  function draw(s, t) {
    const { cv, W, H, look } = s, g = cv.getContext("2d"); if (!s.pts) return;
    g.clearRect(0, 0, W, H);
    const gl = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * .5); gl.addColorStop(0, `rgba(${look.glow},${s.hover ? .28 : .16})`); gl.addColorStop(1, `rgba(${look.glow},0)`);
    g.fillStyle = gl; g.fillRect(0, 0, W, H);
    const scan = ((t * .00035) % 1.4 - .2) * H, flick = .9 + .1 * Math.sin(t * .013) * Math.sin(t * .0071), glitch = Math.random() < .006 ? (Math.random() - .5) * 6 * s.dpr : 0;
    const sz = Math.max(1, s.dpr * 1.05), spread = s.hover ? 1.6 * s.dpr : 0;
    for (const p of s.pts) {
      const near = Math.max(0, 1 - Math.abs(p.y - scan) / (H * .08));
      const tw = .75 + .25 * Math.sin(t * .004 + p.ph);
      let col, al;
      if (look.dark) { col = p.edge ? look.edge : look.fill; al = p.edge ? .85 : .95; }
      else { col = p.hot ? look.hot : p.edge ? look.edge : look.fill; al = p.edge ? .9 : .55; }
      al = Math.min(1, al * tw * flick + near * .5) * (p.under ? .3 : 1);
      const dx = (p.y > H * .4 && p.y < H * .5 ? glitch : 0) + (spread ? Math.sin(t * .006 + p.ph) * spread : 0);
      const dy = p.hot && !still.matches ? -((t * .02 + p.ph * 10) % 3) * s.dpr * .6 : 0;
      g.fillStyle = `rgba(${near > .4 && !look.dark ? "255,255,255" : col},${al})`; g.fillRect(p.x + dx, p.y + dy, sz, sz);
    }
    // the word: crisp light, letters spread across the band, a soft glow and the same flicker
    g.save(); g.font = `700 ${s.fs}px "JetBrains Mono", Consolas, monospace`; g.textAlign = "center"; g.textBaseline = "middle";
    const plain = g.measureText(s.word2).width; g.letterSpacing = Math.max(0, Math.min(s.fs * .5, (s.band.w - s.fs * .4 - plain) / Math.max(1, s.word2.length - 1))) + "px";
    g.shadowColor = `rgba(${look.glow},.95)`; g.shadowBlur = 6 * s.dpr; g.fillStyle = `rgba(${look.word},${(.92 * flick).toFixed(3)})`;
    g.fillText(s.word2, W / 2 + glitch * .5, s.band.y, W * .96); g.restore();
    // scan lines across the whole sign
    g.fillStyle = "rgba(0,0,0,.18)"; for (let y = 0; y < H; y += 3 * s.dpr) g.fillRect(0, y, W, s.dpr * .8);
  }
  function add(btn, kind, word) {
    if (!btn || btn.querySelector(".holosign")) return;
    const cv = document.createElement("canvas"); cv.className = "holosign"; cv.setAttribute("aria-hidden", "true");
    btn.classList.add("holo"); btn.prepend(cv);
    const s = { btn, cv, kind, word, hover: false };
    btn.addEventListener("pointerenter", () => s.hover = true); btn.addEventListener("pointerleave", () => s.hover = false);
    new MutationObserver(() => build(s)).observe(btn, { attributes: true, attributeFilter: ["aria-pressed"] });
    new ResizeObserver(() => { build(s); draw(s, performance.now()); }).observe(btn);
    signs.push(s);
  }
  let last = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (document.hidden || still.matches || t - last < 33) return; last = t;
    for (const s of signs) draw(s, t);
  }
  function init() {
    add(document.getElementById("nexusbtn"), "nexus", "THE NEXUS");
    add(document.getElementById("forgebtn"), "forge", "THE FORGE");
    add(document.getElementById("wsbtn"), "ws", "WATCHFIRE");
    add(document.getElementById("brainbtn"), "brain", "AMATERASU");
    add(document.getElementById("lanternbtn"), "lantern", "THE LANTERN");
    document.fonts && document.fonts.ready.then(() => signs.forEach(s => { build(s); draw(s, performance.now()); }));
    requestAnimationFrame(loop);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  window.pyrexHoloSigns = { rebuild: () => signs.forEach(build) };
})();
