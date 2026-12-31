// The instrument rings around Pyrex's core, in the line work of film HUDs: a degree scale that turns slowly,
// segmented arcs turning the other way, a dashed inner ring, cardinal crosshair ticks, and four fixed readouts
// that show real state (Pyrex's state, the engine, the mode, the time). Working adds a sweep; listening and
// speaking pulse with the voice level. Crisp 1px lines on their own canvas, over the WebGL reactor.
const cv = document.getElementById("corerings");
if (cv) {
  const ctx = cv.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const COL = { idle: [126, 166, 201], listening: [91, 143, 214], working: [224, 165, 38], speaking: [255, 122, 61], error: [255, 77, 61] };
  let letters = null, W = 0, H = 0, dpr = 1, t = 0, last = performance.now(), on = false, cur = [...COL.idle], lean = { x: 0, y: 0, tx: 0, ty: 0 }, sweep = 0;
  const size = () => { const r = cv.getBoundingClientRect(); dpr = Math.min(document.body.classList.contains("phone") ? 4 : 2, devicePixelRatio || 1); W = cv.width = Math.round(r.width * dpr); H = cv.height = Math.round(r.height * dpr); };
  new ResizeObserver(() => { size(); if (!on) draw(performance.now()); }).observe(cv);
  addEventListener("mousemove", (e) => { const mf = window.pyrexMotion ?? 1; lean.tx = (e.clientX / innerWidth - .5) * 7 * mf; lean.ty = (e.clientY / innerHeight - .5) * 5 * mf; }, { passive: true });

  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  function arc(r, a0, a1, w, color) { ctx.lineWidth = w; ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(0, 0, r, a0, a1); ctx.stroke(); }
  function label(text, x, y, align, color) { ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillText(text, x, y); }

  function draw(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    const st = document.body.dataset.state || "idle";
    const target = COL[st] || COL.idle; for (let i = 0; i < 3; i++) cur[i] += (target[i] - cur[i]) * (1 - Math.pow(.02, dt));
    lean.x += (lean.tx - lean.x) * (1 - Math.pow(.03, dt)); lean.y += (lean.ty - lean.y) * (1 - Math.pow(.03, dt));
    const lvl = Math.max(0, Math.min(1, window.pyrexLevel || 0));
    const busy = st === "working" ? 1 : 0; sweep = (sweep + dt * (busy ? 1.6 : 0)) % (Math.PI * 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    const R = Math.min(W, H) * .5; const px = dpr;
    ctx.translate(W / 2 + lean.x * dpr, H / 2 + lean.y * dpr);
    const small = `${Math.round(9 * dpr)}px "CC Mono", Consolas, monospace`, big = `${Math.round(Math.max(11, R / dpr * .03) * dpr)}px "CC Mono", Consolas, monospace`;
    ctx.font = small;

    // 1. outer degree scale, turning slowly
    const r1 = R * .9, spin1 = t * .035;
    ctx.save(); ctx.rotate(spin1);
    for (let i = 0; i < 120; i++) {
      const a = i / 120 * Math.PI * 2, long = i % 10 === 0, mid = i % 5 === 0;
      const r0 = r1 - (long ? 12 : mid ? 7 : 4) * px;
      ctx.strokeStyle = rgba(cur, long ? .7 : .32); ctx.lineWidth = px;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke();
      if (long) { ctx.save(); ctx.rotate(a + Math.PI / 2); label(String(i * 3).padStart(3, "0"), 0, -(r1 + 9 * px), "center", rgba(cur, .55)); ctx.restore(); }
    }
    arc(r1, 0, Math.PI * 2, px, rgba(cur, .22));
    ctx.restore();

    // 2. segmented arcs, turning the other way; they breathe with the voice
    const r2 = R * (.78 + lvl * .02), spin2 = -t * .09;
    ctx.save(); ctx.rotate(spin2);
    for (const [a0, len, w] of [[0, .9, 2.2], [1.35, .35, 2.2], [2.1, 1.2, 1.2], [3.6, .5, 2.2], [4.4, 1.1, 1.2], [5.7, .3, 2.2]]) arc(r2, a0, a0 + len, w * px, rgba(cur, .55 + lvl * .4));
    ctx.restore();
    // 3. inner dashed ring and a fine ring
    ctx.save(); ctx.rotate(t * .16); ctx.setLineDash([2 * px, 7 * px]); arc(R * .7, 0, Math.PI * 2, px, rgba(cur, .4)); ctx.setLineDash([]); ctx.restore();
    arc(R * .66, 0, Math.PI * 2, px, rgba(cur, .14));
    // 3b. the JARVIS-film-style stack the owner picked (Dec 3): a voice ring of radial bars (flat when Pyrex is quiet,
    //     alive when it listens or speaks), lettering turning on its own ring, Mark VII bracket arcs,
    //     and a Batcave-style emblem circle with four notches drawn tight around the flame
    const nb = 96, rb = R * .6;
    for (let i = 0; i < nb; i++) {
      const a = i / nb * Math.PI * 2 - Math.PI / 2;
      const wob = .5 + .5 * Math.sin(a * 5 + t * 3.1) * Math.sin(a * 3 - t * 1.7);
      const h = (1.5 + lvl * 26 * (.35 + .65 * wob)) * px;
      ctx.strokeStyle = rgba(cur, .22 + lvl * .55); ctx.lineWidth = 1.6 * px;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * rb, Math.sin(a) * rb); ctx.lineTo(Math.cos(a) * (rb + h), Math.sin(a) * (rb + h)); ctx.stroke();
    }
    // the lettering ring is drawn once into its own bitmap and then only turned (much cheaper per frame)
    const ringText = (window.pyrexBrand && window.pyrexBrand.ring) || "PYREX OS · YOUR OS · ";   // the starter edition writes its own
    const rt = R * .845, key = `${Math.round(rt)}|${small}|${ringText}`;
    if (!letters || letters.key !== key) {
      const sz = Math.ceil(rt * 2 + 40 * px), lc = document.createElement("canvas"); lc.width = lc.height = sz; const g = lc.getContext("2d");
      g.translate(sz / 2, sz / 2); g.font = small; g.fillStyle = "rgb(160,200,235)"; g.textAlign = "center";
      const ring = ringText, reps = Math.max(1, Math.floor(Math.PI * 2 * rt / (6.2 * px) / ring.length)), n = reps * ring.length, step = Math.PI * 2 / n;
      for (let k = 0; k < n; k++) { g.save(); g.rotate(k * step); g.translate(0, -rt); g.fillText(ring[k % ring.length], 0, 0); g.restore(); }
      letters = { key, c: lc, sz };
    }
    ctx.save(); ctx.rotate(-t * .05); ctx.globalAlpha = .42; ctx.filter = "none";
    ctx.drawImage(letters.c, -letters.sz / 2, -letters.sz / 2); ctx.globalAlpha = 1; ctx.restore();
    for (const q of [-1, 1]) for (const side of [0, Math.PI]) {   // brackets left and right, opening and closing a little with the voice
      const c = side, sp = .34 + lvl * .06, e0 = c - sp * q, e1 = c - (sp - .22) * q;
      arc(R * .95, Math.min(e0, e1), Math.max(e0, e1), 2.4 * px, rgba(cur, .65));
    }
    const re = R * .43; arc(re, 0, Math.PI * 2, px, rgba(cur, .16));
    ctx.save(); ctx.rotate(t * .25); for (let q = 0; q < 4; q++) arc(re, q * Math.PI / 2 - .09, q * Math.PI / 2 + .09, 2.2 * px, rgba(cur, .7)); ctx.restore();
    // 4. working: a bright sweep with a fading tail
    if (busy) for (let k = 0; k < 18; k++) arc(R * .74, sweep - k * .05 - .05, sweep - k * .05, 3 * px, rgba([255, 200, 120], .7 * (1 - k / 18)));
    // 5. cardinal crosshair ticks, fixed
    ctx.strokeStyle = rgba(cur, .75); ctx.lineWidth = px;
    for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2; const a0 = R * .955, a1 = R * 1.0;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * a0, Math.sin(a) * a0); ctx.lineTo(Math.cos(a) * a1, Math.sin(a) * a1); ctx.stroke(); }
    // 6. readouts at four corners of the ring: real values only
    const b = document.body.dataset;
    const now2 = new Date(); const clock = now2.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    const lines = [[`STATE · ${(st || "idle").toUpperCase()}`, -1, -1], [`ENGINE · ${(b.engine === "codex" ? "CODEX" : "CLAUDE CODE")}`, 1, -1],
      [`MODE · ${(b.mode || "guarded").toUpperCase()}`, -1, 1], [`T · ${clock}`, 1, 1]];
    ctx.font = big;
    for (const [txt, sx, sy] of lines) {
      const x = sx * R * .74, y = sy * R * .74;
      ctx.strokeStyle = rgba(cur, .45); ctx.lineWidth = px; ctx.beginPath(); ctx.moveTo(x * .86, y * .86); ctx.lineTo(x, y); ctx.lineTo(x + sx * 22 * px, y); ctx.lineTo(x + sx * 22 * px - sx * Math.min(150 * px, ctx.measureText(txt).width + 4 * px), y); ctx.stroke();
      label(txt, x + sx * 22 * px, y - 9 * px, sx > 0 ? "right" : "left", rgba([200, 220, 240], .8));   // above the leader, reading inward, so it never leaves the canvas
    }
  }
  const loop = (now) => { if (!on) return; draw(now); requestAnimationFrame(loop); };
  const go = () => { if (on || still.matches || document.hidden) return; on = true; last = performance.now(); requestAnimationFrame(loop); };
  document.addEventListener("visibilitychange", () => { if (document.hidden) on = false; else go(); });
  still.addEventListener("change", () => { if (still.matches) { on = false; draw(performance.now()); } else go(); });
  new MutationObserver(() => { if (still.matches) draw(performance.now()); }).observe(document.body, { attributes: true, attributeFilter: ["data-state", "data-engine", "data-mode"] });
  size(); draw(performance.now()); go();
}
