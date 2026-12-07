// The builder's cards (both editions): what Pyrex would build for a new business or project, and the skills it
// learned from habits. Each card shows exactly what will be written; only the person's Build or Make it writes.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const H = () => window.pyrexHUD || {};
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const token = () => (document.querySelector('meta[name="pyrex-token"]') || {}).content || "";
  const api = (p, b) => fetch(p, b === undefined ? { headers: { "x-pyrex-token": token() } } : { method: "POST", headers: { "x-pyrex-token": token(), "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
  const chips = (L, cls = "") => `<span class="bpchips ${cls}">${L.map(x => `<i>${esc(x)}</i>`).join("")}</span>`;

  // ---------- the blueprint: board, numbers, money, AI team and first steps, on one card ----------
  function card(d, bp) {
    d.classList.add("propose", "bpcard");
    const a = bp.agents, deps = a ? a.departments : [];
    d.innerHTML = `<b>${bp.key ? "Rebuild" : "Build"}: ${esc(bp.project.name)} <small>${esc(bp.label)}${bp.template ? " · a new template" : ""}</small></b>
      ${bp.say ? `<p>${esc(bp.say)}</p>` : ""}
      ${bp.project.goals ? `<p class="bpgoal"><span>Goal</span>${esc(bp.project.goals)}</p>` : ""}
      <div class="bpgrid">
        <section><h5>${esc(bp.board.title)}</h5>${chips(bp.board.stages, "flow")}<small>Each card holds: ${esc(bp.board.fields.join(", "))}</small></section>
        <section><h5>Numbers to watch</h5>${chips(bp.board.kpis)}</section>
        ${bp.money ? `<section><h5>Money tab</h5>${chips(bp.money)}</section>` : ""}
        ${deps.length ? `<section class="bpteam"><h5>AI agent team <small>${bp.agentCount} agents · ${deps.length} departments</small></h5>
          <ul>${deps.map(x => `<li><b>${esc(x.name)}</b><span>${esc(x.job || "")}</span><small>${x.agents.map(g => esc(g.name)).join(" · ")}</small>${x.gate ? `<em>Gate: ${esc(x.gate)}</em>` : ""}</li>`).join("")}</ul>
          <small>Every agent starts as planned: it recommends and drafts; anything public, paid or sent waits for you.</small></section>` : ""}
        ${bp.firstSteps.length ? `<section><h5>First steps <small>go on the board</small></h5><ol>${bp.firstSteps.map(x => `<li>${esc(x)}</li>`).join("")}</ol></section>` : ""}
      </div>
      <div><button type="button" class="btn yes" data-bpgo>${bp.key ? "Rebuild it" : "Build it"}</button> <button type="button" class="btn" data-bpedit>Change something</button> <button type="button" class="btn" data-bpno>Not now</button></div>`;
    setTimeout(() => d.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
    d.querySelector("[data-bpno]").onclick = () => { d.innerHTML = '<span class="dim">Not built. Nothing changed. Say "build it" whenever you\'re ready.</span>'; };
    d.querySelector("[data-bpedit]").onclick = () => { const q = $("#q"); if (q) { q.value = "Change the setup: "; q.focus(); } };
    d.querySelector("[data-bpgo]").onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = "Building…";
      const r = await api("/api/build/apply", { blueprint: bp }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      if (!r.ok) { d.querySelector("div:last-child").insertAdjacentHTML("beforeend", ` <span class="fix">${esc(r.error || "That didn't build.")}</span>`); e.target.disabled = false; e.target.textContent = "Try again"; return; }
      d.innerHTML = `<span class="ok">Built: ${esc(bp.project.name)}. Its board, numbers${bp.money ? ", money tab" : ""}${deps.length ? " and agent team" : ""} are in the Workstation${bp.firstSteps.length ? `, with ${bp.firstSteps.length} first steps on the board` : ""}.</span>
        <div><button type="button" class="btn yes" data-bpopen>Open it</button></div>`;
      d.querySelector("[data-bpopen]").onclick = () => window.pyrexWS && window.pyrexWS.open(r.key);
      if (H().reload) await H().reload(); if (window.pyrexWS && window.pyrexWS.reload) window.pyrexWS.reload();
      if (H().isSpeaking && H().isSpeaking()) H().speak(`${bp.project.name} is built.`);
    };
  }
  // start a build conversation (Settings, the tour, the Workstation's empty state)
  function start(what) {
    if (window.pyrexWS && window.pyrexWS.isOpen && window.pyrexWS.isOpen()) window.pyrexWS.close();
    const msg = what ? `Let's set up ${what}. Tell me what it is, who it's for, and what a good first 90 days looks like.`
      : "Let's build something. What's the business, job or project? Tell me what it does and who it's for; I'll ask a few questions, then show you the board, the numbers and an AI agent team for it before anything is set up.";
    H().addMsg && H().addMsg(msg, "pyrex");
    const q = $("#q"); if (q) { q.focus(); q.placeholder = "Describe the business or project… (or press the mic)"; }
  }

  // ---------- learning: workflows Pyrex noticed you repeat, offered as skills ----------
  async function habits(asked) {
    const r = await api("/api/learn").catch(() => null), list = (r && r.habits) || [];
    if (!list.length) { if (asked) H().addMsg("Nothing repeats often enough yet. I look for the same kind of request on at least two days.", "pyrex"); return 0; }
    H().addMsg(list.length === 1 ? "I noticed something you do often. Want it as a skill?" : `I noticed ${list.length} things you do often. Want any as skills?`, "pyrex");
    for (const h of list.slice(0, 3)) { const d = H().addMsg("", "pyrex"); habitCard(d, h); }
    return list.length;
  }
  function habitCard(d, h) {
    d.classList.add("propose");
    d.innerHTML = `<b>You've asked this ${h.count} times on ${h.days} days</b><p>${h.examples.slice(0, 3).map(x => "“" + esc(x) + "”").join("<br>")}</p>
      <div><button type="button" class="btn yes" data-hdraft>Draft a skill</button> <button type="button" class="btn" data-hno>Not useful</button></div>`;
    d.querySelector("[data-hno]").onclick = async () => { await api("/api/learn/dismiss", { id: h.id }); d.innerHTML = '<span class="dim">I won\'t suggest that one again.</span>'; };
    d.querySelector("[data-hdraft]").onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = "Drafting…";
      const r = await api("/api/learn/draft", { id: h.id }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      if (!r.ok) { d.innerHTML = `<span class="fix">${esc(r.error || "I couldn't draft it.")}</span>`; return; }
      const sk = r.skill;
      d.innerHTML = `<b>New skill: ${esc(sk.name)}</b><p>${esc(sk.description)}</p><details><summary>What it does, step by step</summary><pre class="skillpre">${esc(sk.body)}</pre></details>
        <p class="dim">Read-only and safe: it can read and write notes in the vault, nothing else. It shows up under Browse all skills.</p>
        <div><button type="button" class="btn yes" data-hmake>Make it a skill</button> <button type="button" class="btn" data-hno2>Skip</button></div>`;
      d.querySelector("[data-hno2]").onclick = () => { d.innerHTML = '<span class="dim">Skipped. Nothing was made.</span>'; };
      d.querySelector("[data-hmake]").onclick = async () => {
        const c = await api("/api/learn/create", { skill: sk, id: h.id }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
        d.innerHTML = c.ok ? `<span class="ok">Made: ${esc(c.name)}. Say “run ${esc(c.name)}” or find it under Browse all skills.</span>` : `<span class="fix">${esc(c.error || "That didn't save.")}</span>`;
        if (c.ok && H().reload) H().reload();
      };
    };
  }
  // look once a day, a little after the page opens (never while asleep)
  setTimeout(() => {
    let last = 0; try { last = Number(localStorage.getItem("pyrex.learn.last") || 0); } catch {}
    if (Date.now() - last < 20 * 3600e3) return;
    try { localStorage.setItem("pyrex.learn.last", String(Date.now())); } catch {}
    habits(false).catch(() => {});
  }, 90000);

  // ---------- updates (a shared Pyrex): once a day look for a new version from whoever shared it; ask, never install by itself ----------
  setTimeout(async () => {
    let done = null; try { done = JSON.parse(localStorage.getItem("pyrex.updated") || "null"); localStorage.removeItem("pyrex.updated"); } catch {}
    const u = await api("/api/update").catch(() => null); if (!u || !u.source) return;
    if (done && done.to) { const d = H().addMsg("", "pyrex"); d.classList.add("propose"); d.innerHTML = `<b>Updated to Pyrex ${esc(done.to)}</b><p>${(u.current.notes || []).map(esc).join("<br>")}</p><p class="dim">Your profile, boards and notes are as you left them.</p>`; }
    let last = 0; try { last = Number(localStorage.getItem("pyrex.update.checked") || 0); } catch {}
    if (Date.now() - last < 20 * 3600e3) return; try { localStorage.setItem("pyrex.update.checked", String(Date.now())); } catch {}
    const c = await api("/api/update/check", {}).catch(() => null); if (!c || !c.available) return;
    const d = H().addMsg("", "pyrex"); d.classList.add("propose");
    d.innerHTML = `<b>An update is ready: Pyrex ${esc(c.available.version)}</b><p>${c.available.notes.slice(0, 6).map(esc).join("<br>")}</p><p class="dim">Your profile, boards, money, notes and keys stay as they are.</p>
      <div><button type="button" class="btn yes" data-upgo>See it and update</button> <button type="button" class="btn" data-upno>Later</button></div>`;
    d.querySelector("[data-upgo]").onclick = () => window.pyrexSettings && window.pyrexSettings("updates");
    d.querySelector("[data-upno]").onclick = () => { d.innerHTML = '<span class="dim">Later it is. It stays in Settings → Updates.</span>'; };
  }, 12000);

  window.pyrexBuild = { card, start, habits };
})();
