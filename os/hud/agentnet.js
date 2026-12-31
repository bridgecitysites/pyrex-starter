// Agent network: each business's AI agents drawn as a living tree (owner's ask, Dec 3, 23:15).
// Claude, the orchestrator, sits at the centre (the agent map's "center"); departments ring it; each agent hangs
// off its department. Everything comes from the business's own agent map (docs/agent-map.json or shared/):
//   live    = runs in our work now: a lit node, with signals flowing to it from the centre
//   ready   = exists, not yet used on real work: a steady outlined node
//   planned = a faint dashed node
// When Pyrex is running a skill for this business, the centre turns amber and the run is named under it.
// No invented activity: if nothing is running, the card says so.
(function () {
  const COL = { live: [255, 90, 106], ready: [160, 200, 235], planned: [126, 166, 201], hub: [236, 230, 214], run: [224, 165, 38] };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nets = new Set(); let raf = 0;

  function layout(n) {
    const { W, H, m } = n, cx = W / 2, cy = H / 2;
    const deps = m.departments, total = deps.reduce((s, d) => s + Math.max(1, d.agents.length), 0);
    const rx = W * .40, ry = H * .40, dx = rx * .5, dy = ry * .5;
    let acc = 0; n.nodes = []; n.edges = [];
    const hub = { kind: "hub", x: cx, y: cy, r: 13 };
    n.nodes.push(hub);
    deps.forEach((d, i) => {
      const span = Math.max(1, d.agents.length) / total * Math.PI * 2, mid = -Math.PI / 2 + acc + span / 2;
      const live = d.agents.filter(a => a.status === "live").length;
      const dn = { kind: "dept", name: d.name, job: d.job, gate: d.gate, a: mid, x: cx + Math.cos(mid) * dx, y: cy + Math.sin(mid) * dy, r: 6, live, count: d.agents.length };
      n.nodes.push(dn); n.edges.push({ from: hub, to: dn, live: live > 0 });
      d.agents.forEach((a, j) => {
        const ang = -Math.PI / 2 + acc + span * (j + .5) / Math.max(1, d.agents.length);
        const an = { kind: "agent", name: a.name, job: a.job, status: a.status, dept: d.name, a: ang, x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry, r: a.status === "live" ? 5 : 4 };
        n.nodes.push(an); n.edges.push({ from: dn, to: an, live: a.status === "live", status: a.status });
      });
      acc += span;
    });
  }

  function draw(n, now) {
    const { ctx, W, H, dpr } = n, t = now / 1000, run = n.running();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const hub = n.nodes[0], hubCol = run ? COL.run : COL.hub;
    // rings around the hub: a turning tick ring and a dashed orbit
    ctx.save(); ctx.translate(hub.x, hub.y);
    ctx.strokeStyle = rgba(COL.ready, .3); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(0, 0, W * .2, H * .2, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([2, 6]); ctx.lineDashOffset = -t * 8; ctx.beginPath(); ctx.ellipse(0, 0, W * .4, H * .4, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.rotate(t * .25);
    for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, r0 = 24, r1 = i % 6 ? 27 : 31; ctx.strokeStyle = rgba(hubCol, i % 6 ? .3 : .7); ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke(); }
    ctx.restore();
    // edges: curved; live ones carry signals out from the centre
    for (const e of n.edges) {
      const { from: f, to: g } = e, mx = (f.x + g.x) / 2 + (hub.y - (f.y + g.y) / 2) * .08, my = (f.y + g.y) / 2 + ((f.x + g.x) / 2 - hub.x) * .08;
      // owner, Dec 4: thicker, stronger threads so the tree reads at a glance
      ctx.strokeStyle = e.live ? rgba(COL.live, .85) : e.status === "planned" ? rgba(COL.planned, .42) : rgba(COL.ready, .62);
      ctx.lineWidth = e.live ? 2.6 : e.status === "planned" ? 1.6 : 2.1; if (e.status === "planned") ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.quadraticCurveTo(mx, my, g.x, g.y); ctx.stroke(); ctx.setLineDash([]);
      if (e.live && !n.still) for (let k = 0; k < 2; k++) {
        const u = ((t * (run ? .9 : .45) + k * .5 + (g.a || 0) * .13) % 1), iu = 1 - u;
        const px = iu * iu * f.x + 2 * iu * u * mx + u * u * g.x, py = iu * iu * f.y + 2 * iu * u * my + u * u * g.y;
        ctx.fillStyle = rgba(run ? COL.run : COL.live, .95); ctx.shadowColor = rgba(run ? COL.run : COL.live, .9); ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(px, py, 1.8, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
      }
    }
    // nodes
    ctx.textBaseline = "middle";
    for (const d of n.nodes) {
      const hot = n.hover === d;
      if (d.kind === "hub") {
        const p = .5 + .5 * Math.sin(t * 2.2);
        ctx.fillStyle = rgba(hubCol, .12 + p * .1); ctx.beginPath(); ctx.arc(d.x, d.y, 20, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = rgba(hubCol, .9); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = rgba(hubCol, 1); ctx.beginPath(); ctx.arc(d.x, d.y, 4, 0, Math.PI * 2); ctx.fill();
        ctx.font = `600 11px ${n.mono}`; ctx.textAlign = "center"; ctx.fillStyle = rgba(COL.hub, .95);
        ctx.fillText("CLAUDE · ORCHESTRATOR", d.x, d.y + 44);
        ctx.font = `10px ${n.mono}`; ctx.fillStyle = run ? rgba(COL.run, 1) : rgba(COL.ready, .7);
        ctx.fillText(run ? `PYREX RUN · ${run.label.toUpperCase()} · ${run.status.toUpperCase()}` : "NO RUN IN PROGRESS", d.x, d.y + 58);
        continue;
      }
      if (d.kind === "dept") {
        ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = rgba(d.live ? COL.live : COL.ready, hot ? 1 : .8); ctx.lineWidth = 1.2; ctx.strokeRect(-d.r, -d.r, d.r * 2, d.r * 2);
        if (d.live) { ctx.fillStyle = rgba(COL.live, .35); ctx.fillRect(-d.r + 2, -d.r + 2, d.r * 2 - 4, d.r * 2 - 4); }
        ctx.restore();
        ctx.font = `600 10px ${n.mono}`; ctx.fillStyle = rgba(COL.ready, hot ? 1 : .85);
        const right = Math.cos(d.a) >= 0; ctx.textAlign = right ? "left" : "right";
        const lbl = d.name.toUpperCase().replace(/\s*\(.*\)/, "");
        ctx.fillText(lbl.length > 26 ? lbl.slice(0, 25) + "…" : lbl, d.x + (right ? 12 : -12), d.y - 9);
        continue;
      }
      const c = COL[d.status] || COL.planned, lit = d.status === "live";
      if (lit) { const p = .5 + .5 * Math.sin(t * 3 + d.a * 5); ctx.fillStyle = rgba(c, .15 + .15 * p); ctx.beginPath(); ctx.arc(d.x, d.y, 10 + p * 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r + (hot ? 2 : 0), 0, Math.PI * 2);
      if (d.status === "planned") { ctx.setLineDash([2, 2]); ctx.strokeStyle = rgba(c, .55); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]); }
      else if (d.status === "ready") { ctx.strokeStyle = rgba(c, .9); ctx.lineWidth = 1.3; ctx.stroke(); }
      else { ctx.fillStyle = rgba(c, 1); ctx.shadowColor = rgba(c, .9); ctx.shadowBlur = 10; ctx.fill(); ctx.shadowBlur = 0; }
      const right = Math.cos(d.a) >= -0.05, up = Math.sin(d.a);
      ctx.font = `${lit ? "600 " : ""}11px ${n.font}`; ctx.textAlign = right ? "left" : "right";
      ctx.fillStyle = lit ? "rgba(236,230,214,.95)" : d.status === "ready" ? "rgba(200,215,230,.8)" : "rgba(160,175,190,.55)";
      const nm = d.name.length > 24 ? d.name.slice(0, 23) + "…" : d.name;
      ctx.fillText(nm, d.x + (right ? 10 : -10), d.y + (Math.abs(up) > .92 ? (up > 0 ? 10 : -10) : 0));
    }
  }

  function loop(now) {
    raf = 0;
    for (const n of [...nets]) { if (!n.el.isConnected) { nets.delete(n); continue; } draw(n, now); }
    if (nets.size && !still()) raf = requestAnimationFrame(loop);
  }

  function mount(el, b, running) {
    const m = b.agents; if (!m || !m.departments.length) return;
    const canvas = el.querySelector("canvas"), tip = el.querySelector(".anet-tip");
    const cs = getComputedStyle(document.body);
    const n = { el, canvas, ctx: canvas.getContext("2d"), m, running, hover: null, still: still(),
      font: cs.fontFamily || "sans-serif", mono: (cs.getPropertyValue("--mono") || "monospace").trim() };
    const size = () => { const r = canvas.getBoundingClientRect(); n.dpr = Math.min(2, devicePixelRatio || 1); n.W = Math.max(300, r.width); n.H = Math.max(240, r.height);
      canvas.width = Math.round(n.W * n.dpr); canvas.height = Math.round(n.H * n.dpr); layout(n); draw(n, performance.now()); };
    new ResizeObserver(size).observe(canvas);
    canvas.addEventListener("mousemove", (e) => {
      const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      let best = null, bd = 16;
      for (const d of n.nodes || []) { const dd = Math.hypot(d.x - x, d.y - y); if (dd < bd) { bd = dd; best = d; } }
      n.hover = best;
      if (!best || best.kind === "hub") { tip.hidden = true; return; }
      const esc = (s) => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      tip.innerHTML = best.kind === "dept"
        ? `<b>${esc(best.name)}</b><span>${best.count} agents · ${best.live} live</span>${best.job ? `<p>${esc(best.job)}</p>` : ""}${best.gate ? `<p class="g">Gate: ${esc(best.gate)}</p>` : ""}`
        : `<b>${esc(best.name)}</b><span class="${esc(best.status)}">${esc(best.status)} · ${esc(best.dept)}</span>${best.job ? `<p>${esc(best.job)}</p>` : ""}`;
      tip.hidden = false;
      tip.style.left = Math.min(r.width - 260, x + 14) + "px"; tip.style.top = Math.min(r.height - 90, y + 12) + "px";
      if (n.still) draw(n, performance.now());
    });
    canvas.addEventListener("mouseleave", () => { n.hover = null; tip.hidden = true; });
    nets.add(n); size();
    if (!raf && !n.still) raf = requestAnimationFrame(loop);
  }
  window.PyrexAgentNet = { mount };
})();
