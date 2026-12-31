// Pyrex's core, 2D fallback (used when WebGL is unavailable): a sphere of drifting embers, with sparks rising from its centre as the flame.
// It follows the page's state (body[data-state]): idle drifts and breathes, listening pulls in
// and brightens, working spins and churns in amber, speaking ripples with the voice, error flares red.
// Audio level comes from window.pyrexLevel (0..1), set by hud.js from the mic or Pyrex's voice.
// One requestAnimationFrame loop, paused while the window is hidden; a still frame under reduced motion.

const canvas = document.getElementById("corefx");
const flame = document.getElementById("flame");
const ctx = canvas.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)");
window.pyrexLevel = 0;

// ---- palette (Pyrex's fire) as glowing sprites, drawn additively ----
const COLORS = { ember: [200, 16, 46], hot: [255, 90, 106], amber: [224, 165, 38], bone: [236, 230, 214], steel: [126, 166, 201] };
const sprites = {};
for (const [k, [r, g, b]] of Object.entries(COLORS)) {
  const s = document.createElement("canvas"); s.width = s.height = 64; const c = s.getContext("2d");
  const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(255,255,255,1)`); grad.addColorStop(.18, `rgba(${r},${g},${b},.95)`);
  grad.addColorStop(.45, `rgba(${r},${g},${b},.25)`); grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  c.fillStyle = grad; c.fillRect(0, 0, 64, 64); sprites[k] = s;
}

// ---- the sphere: points on a Fibonacci lattice, each with its own wobble ----
const N = 1100;
const pts = [];
const golden = Math.PI * (3 - Math.sqrt(5));
for (let i = 0; i < N; i++) {
  const y = 1 - (i / (N - 1)) * 2, rad = Math.sqrt(1 - y * y), th = golden * i;
  const shell = Math.random() < .18 ? 1.18 + Math.random() * .25 : .92 + Math.random() * .14;
  pts.push({ x: Math.cos(th) * rad, y, z: Math.sin(th) * rad, shell, seed: Math.random() * 1000,
    size: .5 + Math.random() * 1.1, color: Math.random() < .55 ? "ember" : Math.random() < .6 ? "amber" : "bone" });
}
// embers rising off the flame
const sparks = Array.from({ length: 160 }, () => newSpark(true));
function newSpark(scatter) {
  return { x: (Math.random() - .5) * .16, y: .1 + Math.random() * .05, vx: (Math.random() - .5) * .04, vy: -(.12 + Math.random() * .22),
    life: scatter ? Math.random() : 1, decay: .25 + Math.random() * .45, size: .6 + Math.random() * 1.4, color: Math.random() < .5 ? "amber" : "hot" };
}

// ---- state targets, eased toward each frame ----
const TARGET = {
  idle:      { radius: 1,   spin: .09, churn: .03, bright: .55, warm: 0,  ring: .10, red: 0 },
  listening: { radius: .84, spin: .16, churn: .05, bright: .95, warm: 0,  ring: .45, red: .2 },
  working:   { radius: 1.04, spin: .75, churn: .16, bright: .85, warm: 1, ring: .35, red: 0 },
  speaking:  { radius: 1,   spin: .2,  churn: .06, bright: .9,  warm: .3, ring: .3,  red: 0 },
  error:     { radius: 1.1, spin: .05, churn: .22, bright: .7,  warm: 0,  ring: .2,  red: 1 },
};
const P = { ...TARGET.idle, level: 0 };
let W = 0, H = 0, dpr = 1, last = performance.now(), t = 0, angle = 0, running = false;

function resize() {
  const r = canvas.getBoundingClientRect(); dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr));
  canvas.width = W; canvas.height = H; if (still.matches) frame(performance.now());
}
new ResizeObserver(resize).observe(canvas);

function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
  const st = TARGET[document.body.dataset.state] || TARGET.idle;
  const k = 1 - Math.pow(.03, dt);               // ease about 95% of the way per second
  for (const key in st) P[key] += (st[key] - P[key]) * k;
  const lvlIn = Math.max(0, Math.min(1, window.pyrexLevel || 0));
  const speaking = document.body.dataset.state === "speaking";
  // with no real audio level (browser voice), speaking gets a soft synthetic one
  const lvl = speaking && lvlIn < .02 ? .35 + .35 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1)) : lvlIn;
  P.level += (lvl - P.level) * (1 - Math.pow(.0005, dt));
  angle += P.spin * dt;

  const cx = W / 2, cy = H / 2;
  // the whole core drifts on a slow figure-eight, so it never sits dead still
  const driftX = Math.sin(t * .23) * W * .012, driftY = Math.sin(t * .37) * H * .01;
  const R = Math.min(W, H) * .36 * P.radius * (1 + P.level * .08 + Math.sin(t * 1.1) * .012);
  ctx.clearRect(0, 0, W, H);

  // inner glow behind the flame
  const glow = ctx.createRadialGradient(cx + driftX, cy + driftY, 0, cx + driftX, cy + driftY, R * 1.05);
  const g0 = P.red > .5 ? "255,60,70" : P.warm > .5 ? "224,140,38" : "200,16,46";
  glow.addColorStop(0, `rgba(${g0},${.22 + P.bright * .18 + P.level * .2})`); glow.addColorStop(.45, `rgba(${g0},.06)`); glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  ctx.globalCompositeOperation = "lighter";
  const tilt = .38 + Math.sin(t * .15) * .08, ct = Math.cos(tilt), stt = Math.sin(tilt);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const base = Math.max(1.2, Math.min(W, H) / 260);
  for (const p of pts) {
    // churn: each point wanders along the surface; speaking adds a ripple that runs pole to pole
    const wob = P.churn * Math.sin(t * 1.3 + p.seed) ;
    const ripple = P.level * .22 * Math.sin(p.y * 9 - t * 9);
    const r = p.shell * (1 + wob + ripple);
    let x = p.x * r, y = p.y * r, z = p.z * r;
    if (P.churn > .1) { const sw = P.churn * .9 * Math.sin(t * 2 + p.y * 4); const nx = x * Math.cos(sw) - z * Math.sin(sw); z = x * Math.sin(sw) + z * Math.cos(sw); x = nx; }
    const x1 = x * ca - z * sa, z1 = x * sa + z * ca;          // spin around the vertical axis
    const y2 = y * ct - z1 * stt, z2 = y * stt + z1 * ct;      // tilt toward the viewer
    const persp = 1 / (1.9 - z2 * .55);
    const px = cx + driftX + x1 * R * persp * 1.6, py = cy + driftY + y2 * R * persp * 1.6;
    const depth = (z2 + 1.3) / 2.6;                            // 0 back .. 1 front
    const size = p.size * base * (2.2 + depth * 3) * (1 + P.level * .5);
    let col = p.color;
    if (P.red > .5) col = p.color === "bone" ? "bone" : "hot";
    else if (P.warm > .5 && p.color === "ember") col = "amber";
    ctx.globalAlpha = Math.min(1, (.08 + depth * .7) * P.bright * (.75 + .25 * Math.sin(t * 2.2 + p.seed)));
    ctx.drawImage(sprites[col], px - size / 2, py - size / 2, size, size);
  }

  // rising embers from the flame
  const fs = Math.min(W, H);
  for (const s of sparks) {
    s.life -= s.decay * dt * (1 + P.spin); s.x += s.vx * dt + Math.sin(t * 3 + s.decay * 9) * .0006; s.y += s.vy * dt * (1 + P.warm * .8 + P.level);
    if (s.life <= 0) Object.assign(s, newSpark(false));
    const size = s.size * base * 3 * s.life;
    ctx.globalAlpha = Math.max(0, s.life) * (.5 + P.bright * .5);
    ctx.drawImage(sprites[P.red > .5 ? "hot" : s.color], cx + driftX + s.x * fs - size / 2, cy + driftY + s.y * fs - size / 2, size, size);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";

  // two thin HUD rings: one ticks round, one tilts, both brighten with the state
  ctx.save(); ctx.translate(cx + driftX, cy + driftY);
  const ringCol = P.red > .5 ? "255,90,106" : P.warm > .5 ? "224,165,38" : "126,166,201";
  ctx.strokeStyle = `rgba(${ringCol},${.12 + P.ring * .5})`; ctx.lineWidth = Math.max(1, dpr);
  ctx.rotate(angle * .6);
  ctx.setLineDash([2 * dpr, 10 * dpr]); ctx.beginPath(); ctx.arc(0, 0, R * 1.42, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]); ctx.beginPath(); ctx.arc(0, 0, R * 1.42, -.6, .6); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, R * 1.42, Math.PI - .6, Math.PI + .6); ctx.stroke();
  ctx.rotate(-angle * 1.4);
  ctx.strokeStyle = `rgba(${ringCol},${.08 + P.ring * .35})`;
  ctx.beginPath(); ctx.ellipse(0, 0, R * 1.62, R * 1.62 * (.28 + .05 * Math.sin(t * .4)), .3, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  // the flame floats with the core and flickers a little
  if (flame) {
    const s = 1 + P.level * .1 + Math.sin(t * 9) * .006 + Math.sin(t * 13.7) * .004 + (P.radius - 1) * .3;
    flame.style.transform = `translate(${driftX / dpr}px, ${driftY / dpr}px) scale(${s.toFixed(4)})`;
  }
}

function loop(now) { if (!running) return; frame(now); requestAnimationFrame(loop); }
function start() { if (running || still.matches || document.hidden) return; running = true; last = performance.now(); requestAnimationFrame(loop); }
function stop() { running = false; }
document.addEventListener("visibilitychange", () => document.hidden ? stop() : start());
still.addEventListener("change", () => { if (still.matches) { stop(); frame(performance.now()); } else start(); });
// under reduced motion, redraw a still frame when the state changes
new MutationObserver(() => { if (still.matches) { for (let i = 0; i < 60; i++) frame(last + 50); } }).observe(document.body, { attributes: true, attributeFilter: ["data-state"] });
resize(); start();
