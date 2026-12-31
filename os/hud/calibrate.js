// Calibration (owner, Dec 4, 14:41): the onboarding that turns Pyrex into this person's own assistant, both editions.
// It comes up on its own once the tour is done or skipped, and any time from Settings → Help. Six short steps, one
// question each, on a full-screen HUD: who you are, your work, what to watch, how Pyrex talks, power-ups, review.
// Nothing changes until the last step's Calibrate; every write goes through the same checked endpoints as Settings.
// After research on onboarding (Appcues, Userpilot, UserGuiding): a choice rather than a forced tour, one idea per step,
// a visible progress ring, every step skippable, and a short checklist at the end.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const token = () => (document.querySelector('meta[name="pyrex-token"]') || {}).content || "";
  const api = (p, b) => fetch(p, b === undefined ? { headers: { "x-pyrex-token": token() } } : { method: "POST", headers: { "x-pyrex-token": token(), "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json()).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  const H = () => window.pyrexHUD || {};
  // a small glyph per kind of work, drawn in the HUD's own line style
  const GLYPH = { general: "◇", software: "</>", data: "▥", realtor: "⌂", smallbiz: "▣", agency: "◎", ecommerce: "⛁", creator: "▶", student: "✎", research: "⚗", sales: "↗",
    fashion: "✂", trades: "⚒", restaurant: "♨", health: "✚", legal: "§", product: "◈", recruiter: "☍", events: "✦", teacher: "✐", finance: "$" };
  const WATCH = [["waiting", "What's waiting on me"], ["deadlines", "Deadlines and overdue work"], ["money", "Money in and out"], ["pipeline", "Clients, leads and deals"],
    ["progress", "Progress on my projects"], ["news", "News and changes in my field"], ["ideas", "New ideas and opportunities"], ["learning", "What I'm learning"]];

  let P = null, T = {}, K = {}, starter = false, step = 0, A = null, el = null;
  const STEPS = [
    ["you", "Who you are", "So Pyrex knows who it works for."],
    ["work", "Your work", "What Pyrex should follow and build boards for."],
    ["watch", "What to watch", "What the morning page and your numbers focus on."],
    ["style", "How Pyrex talks", "Short or detailed, out loud or quiet."],
    ["power", "Power-ups", "Optional: voice, a backup brain, your own skills library."],
    ["go", "Calibrate", "Check it, then Pyrex rebuilds itself around you."],
  ];

  async function open() {
    const r = await api("/api/profile"); if (!r || !r.profile) { if (H().modal) H().modal("Calibration", '<p class="fix">The bridge didn\'t answer. Restart Pyrex and try again.</p>'); return; }
    P = r.profile; T = r.templates || {}; starter = r.edition === "starter"; K = await api("/api/keys");
    const look = (k, d) => store("pyrex.look." + k) ?? d;
    A = { name: P.name || "", job: P.job || "", role: starter ? (P.role || "") : (P.role && P.role !== "general" ? P.role : ""), about: P.about || "", projects: [], watch: new Set(["waiting", "deadlines"]),
      tone: store("pyrex.tone") || "short", speak: look("speakDefault", "off") === "on", talkBack: look("talkBack", "on") !== "off", wake: look("wake", "on") !== "off",
      groq: "", gemini: "", library: "" };
    step = 0; document.querySelectorAll(".calib").forEach(x => x.remove());
    el = document.createElement("div"); el.className = "calib"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Calibrate Pyrex");
    el.innerHTML = `<div class="cgrid" aria-hidden="true"></div><i class="cscan" aria-hidden="true"></i>
      <header class="chead"><b>Pyrex calibration</b><span id="cstep"></span><button type="button" class="link" data-cx>Exit (Esc)</button></header>
      <aside class="cring" aria-hidden="true"><svg viewBox="0 0 200 200"><circle class="r0" cx="100" cy="100" r="92"/><circle class="r1" cx="100" cy="100" r="80"/>
        ${STEPS.map((_, i) => { const a0 = -90 + i * 60 + 3, a1 = a0 + 54, p = (a) => [100 + 70 * Math.cos(a * Math.PI / 180), 100 + 70 * Math.sin(a * Math.PI / 180)];
          const [x0, y0] = p(a0), [x1, y1] = p(a1); return `<path class="seg" data-seg="${i}" d="M${x0.toFixed(1)} ${y0.toFixed(1)} A70 70 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}"/>`; }).join("")}
        <text x="100" y="96" id="cnum">01</text><text x="100" y="118" class="sub" id="cname"></text></svg></aside>
      <main class="cbody" id="cbody"></main>
      <footer class="cfoot"><button type="button" class="btn" data-cb>Back</button><span></span><button type="button" class="link" data-cs>Skip this step</button><button type="button" class="btn yes" data-cn>Next</button></footer>`;
    document.body.append(el); document.body.classList.add("calibrating");
    el.addEventListener("click", onClick); el.addEventListener("input", onInput); el.addEventListener("change", onInput);
    render();
  }
  function close(done) {
    store("pyrex.calibrated", done ? "done" : "later");
    if (el) el.remove(); el = null; document.body.classList.remove("calibrating");
    if (!done && H().addMsg) H().addMsg("Calibration is waiting for you whenever you want it: Settings → Help → Calibrate Pyrex.", "pyrex");
  }
  addEventListener("keydown", (e) => { if (el && e.key === "Escape") { e.preventDefault(); close(false); } });

  function render() {
    const [k, title, why] = STEPS[step];
    $("#cstep", el).textContent = `Step ${step + 1} of ${STEPS.length} · ${title}`;
    $("#cnum", el).textContent = String(step + 1).padStart(2, "0"); $("#cname", el).textContent = title.toUpperCase();
    el.querySelectorAll(".seg").forEach(s => s.setAttribute("class", "seg" + (+s.dataset.seg < step ? " done" : +s.dataset.seg === step ? " on" : "")));
    $("[data-cb]", el).style.visibility = step ? "visible" : "hidden";
    $("[data-cs]", el).style.visibility = k === "go" ? "hidden" : "visible";
    $("[data-cn]", el).textContent = k === "go" ? "Calibrate" : "Next";
    const body = $("#cbody", el); body.classList.remove("in"); void body.offsetWidth; body.classList.add("in");
    body.innerHTML = `<h2>${esc(title)}</h2><p class="cwhy">${esc(why)}</p>` + ({ you, work, watch, style, power, go })[k]();
    const f = body.querySelector("input, textarea"); if (f && k !== "go") setTimeout(() => f.focus({ preventScroll: true }), 250);
  }
  // ---------- the steps ----------
  const you = () => `<div class="cfields"><label><span>What should Pyrex call you?</span><input id="c-name" value="${esc(A.name)}" maxlength="60" placeholder="Your first name"></label>
      <label><span>What do you do?</span><input id="c-job" value="${esc(A.job)}" maxlength="120" placeholder="e.g. Realtor in Calgary · Data analyst at a bank · I run a bakery"></label></div>
    <p class="clabel">${starter ? "Closest to your work" : "Your kind of work, for new ventures (optional)"}</p>
    <div class="croles">${Object.entries(T).map(([k, t]) => `<button type="button" class="crole" data-role="${esc(k)}" aria-pressed="${A.role === k}"><i>${esc(GLYPH[k] || "◇")}</i><b>${esc(t.label)}</b><small>${esc(String(t.who || "").split(":")[0])}</small></button>`).join("")}</div>`;
  const work = () => `<p class="clabel">Add what you're working on. A business, a job, a side project, a course. Pyrex builds a board, numbers and an AI agent team for each one.</p>
    <div class="cadd"><input id="c-pname" placeholder="Name, e.g. Spring listings · Q1 churn model · Etsy shop" maxlength="80">
      <input id="c-plink" placeholder="Optional: GitHub repo link, or a folder or Obsidian vault on this PC" spellcheck="false"><button type="button" class="btn" data-padd>Add</button></div>
    <textarea id="c-about" rows="3" maxlength="1200" placeholder="In a sentence or two: what are you trying to get done in the next 90 days?">${esc(A.about)}</textarea>
    <ul class="cprojects">${A.projects.map((p, i) => `<li><b>${esc(p.name)}</b><small>${esc(p.link || "from conversation")}</small><button type="button" class="mini" data-pdel="${i}">Remove</button></li>`).join("") || (P.projects.length ? `<li class="dim">Already following: ${P.projects.map(x => esc(x.name)).join(", ")}</li>` : "")}</ul>`;
  const watch = () => {
    const kp = A.role && T[A.role] ? T[A.role].board.kpis.map(x => x.label) : [];
    return `<p class="clabel">Pick what matters most. Pyrex puts these first in briefs and on your boards.</p>
      <div class="cchips">${WATCH.map(([k, n]) => `<button type="button" class="cchip" data-watch="${k}" aria-pressed="${A.watch.has(k)}">${esc(n)}</button>`).join("")}</div>
      ${kp.length ? `<p class="clabel">Numbers your ${esc(T[A.role].label.toLowerCase())} board tracks</p><div class="cchips static">${kp.map(x => `<span class="cchip on">${esc(x)}</span>`).join("")}</div>` : ""}`;
  };
  const style = () => `<p class="clabel">How should answers sound?</p>
    <div class="ctone">${[["short", "Short and direct", "The next step first, no filler. Best for busy days."], ["balanced", "Balanced", "Short answers, with a line of why."], ["detailed", "Detailed", "Full explanations and options."]]
      .map(([k, n, d]) => `<button type="button" class="crole" data-tone="${k}" aria-pressed="${A.tone === k}"><b>${n}</b><small>${d}</small></button>`).join("")}</div>
    <div class="ctogs">${[["speak", "Speak every answer out loud"], ["talkBack", "Answer out loud when I talk to it"], ["wake", "Wake when I say “Pyrex”"]]
      .map(([k, n]) => `<label class="ctog"><input type="checkbox" data-tog="${k}" ${A[k] ? "checked" : ""}><i></i><span>${n}</span></label>`).join("")}</div>`;
  const power = () => {
    const key = (k, n, hint, ph) => `<label class="ckey"><span>${n}${K[k] && K[k].set ? ` <em>saved ••••${esc(K[k].tail)}</em>` : ""}</span><input type="password" autocomplete="off" spellcheck="false" data-key="${k}" placeholder="${K[k] && K[k].set ? "Paste a new one to replace it" : ph}"><small>${hint}</small></label>`;
    return `<p class="clabel">All optional and free to start. Keys stay on this PC only; Pyrex never shows them again.</p>
      ${key("groq", "Groq key", "Fast listening, and a backup brain when Claude can't answer. console.groq.com → API keys.", "gsk_…")}
      ${key("gemini", "Gemini key", "Pyrex's voice, and a second backup brain. aistudio.google.com → Get API key.", "Paste your Google AI Studio key")}
      <label class="ckey"><span>Your skills library${P.library ? " <em>linked</em>" : ""}</span><input id="c-lib" placeholder="https://github.com/you/skills-library" spellcheck="false" value="${esc(A.library)}">
        <small>A GitHub repo named skills-library holds every skill you collect or Pyrex learns. Pyrex checks it first, scans what it finds, and turns on what fits each project.</small></label>`;
  };
  const go = () => {
    const role = A.role && T[A.role] ? T[A.role].label : starter ? "General" : "(unchanged)";
    const L = [["Name", A.name || "—"], ["Work", A.job || "—"], ["Kind of work", role], ["Projects to add", A.projects.map(p => p.name).join(", ") || "none"],
      ["Watch", WATCH.filter(([k]) => A.watch.has(k)).map(x => x[1]).join(", ") || "—"], ["Answers", ({ short: "Short and direct", balanced: "Balanced", detailed: "Detailed" })[A.tone]],
      ["Voice", [A.speak && "speaks answers", A.talkBack && "talks back", A.wake && "wakes on its name"].filter(Boolean).join(", ") || "quiet"],
      ["Power-ups", [A.groq && "Groq key", A.gemini && "Gemini key", A.library && "skills library"].filter(Boolean).join(", ") || "none now"]];
    return `<dl class="creview">${L.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join("")}</dl>
      <p class="clabel">${A.projects.length || A.about ? "After this, Pyrex designs your first setup (board, numbers, AI agent team) and shows it as a card to Build." : "Then tell Pyrex what you're working on any time and it builds the setup for it."}</p><p class="cmsg" id="cmsg"></p>`;
  };

  // ---------- input ----------
  function onInput(e) {
    const t = e.target;
    if (t.id === "c-name") A.name = t.value; else if (t.id === "c-job") A.job = t.value; else if (t.id === "c-about") A.about = t.value; else if (t.id === "c-lib") A.library = t.value.trim();
    else if (t.dataset.key) A[t.dataset.key] = t.value.trim(); else if (t.dataset.tog) A[t.dataset.tog] = t.checked;
  }
  async function onClick(e) {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.cx !== undefined) return close(false);
    if (b.dataset.cb !== undefined) { step = Math.max(0, step - 1); return render(); }
    if (b.dataset.cs !== undefined) { step = Math.min(STEPS.length - 1, step + 1); return render(); }
    if (b.dataset.cn !== undefined) { if (STEPS[step][0] === "go") return apply(b); if (STEPS[step][0] === "work") addProject(); step++; return render(); }
    if (b.dataset.role) { A.role = A.role === b.dataset.role && !starter ? "" : b.dataset.role; el.querySelectorAll("[data-role]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.role === A.role))); return; }
    if (b.dataset.tone) { A.tone = b.dataset.tone; el.querySelectorAll("[data-tone]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.tone === A.tone))); return; }
    if (b.dataset.watch) { A.watch.has(b.dataset.watch) ? A.watch.delete(b.dataset.watch) : A.watch.add(b.dataset.watch); b.setAttribute("aria-pressed", String(A.watch.has(b.dataset.watch))); return; }
    if (b.dataset.padd !== undefined) { addProject(); return render(); }
    if (b.dataset.pdel) { A.projects.splice(+b.dataset.pdel, 1); return render(); }
  }
  function addProject() { const n = $("#c-pname", el), l = $("#c-plink", el); if (!n || !n.value.trim()) return; A.projects.push({ name: n.value.trim().slice(0, 80), link: l.value.trim() }); n.value = ""; l.value = ""; }

  // ---------- Calibrate: write it all, then hand over to the builder ----------
  async function apply(btn) {
    btn.disabled = true; btn.textContent = "Calibrating…"; const msg = (t, bad) => { const m = $("#cmsg", el); if (m) { m.textContent = t; m.className = "cmsg " + (bad ? "fix" : ""); } };
    const errs = [];
    const fields = { name: A.name.trim(), job: A.job.trim(), about: A.about.trim(), setupDone: true };
    if (A.role) fields.role = A.role;
    let r = await api("/api/profile", { action: "set", fields }); if (!r.ok) errs.push(r.error);
    const watchTxt = WATCH.filter(([k]) => A.watch.has(k)).map(x => x[1].toLowerCase()).join(", ");
    if (watchTxt) await api("/api/profile", { action: "note", text: `Watch closely: ${watchTxt}. Answers: ${A.tone}.` });
    for (const p of A.projects) {
      const l = p.link; const body = /^https?:\/\//i.test(l) ? { url: l, name: p.name } : l ? { path: l, name: p.name } : { name: p.name };
      msg(`Linking ${p.name}…`); r = await api("/api/profile/connect", body); if (!r.ok) errs.push(`${p.name}: ${r.error}`);
      else if (A.role) { const key = (r.profile.projects.slice(-1)[0] || {}).key; if (key) await api("/api/profile", { action: "updateProject", key, project: { template: A.role } }); }
    }
    for (const k of ["groq", "gemini"]) if (A[k]) { r = await api("/api/keys", { name: k, value: A[k] }); if (!r.ok) errs.push(r.error); }
    if (A.library) { msg("Linking your skills library…"); r = await api("/api/profile/connect", { url: A.library, library: true }); if (!r.ok) errs.push("Skills library: " + r.error); }
    // how Pyrex talks: short answers lean on the core skills caveman and i-have-adhd; detailed turns caveman off
    await api("/api/core/toggle", { name: "caveman", on: A.tone !== "detailed" });
    await api("/api/core/toggle", { name: "i-have-adhd", on: A.tone === "short" });
    store("pyrex.tone", A.tone);
    store("pyrex.look.talkBack", A.talkBack ? "on" : "off"); store("pyrex.look.wake", A.wake ? "on" : "off");
    const sp = document.getElementById("speak"); if (sp && (sp.getAttribute("aria-pressed") === "true") !== A.speak) sp.click();
    if (window.pyrexPresence) A.wake ? window.pyrexPresence.startWake() : window.pyrexPresence.stopWake();
    if (errs.length) { msg("Most of it is set. These need another look: " + errs.join(" · "), true); btn.disabled = false; btn.textContent = "Finish anyway"; btn.dataset.cn = ""; btn.onclick = () => finish(); return; }
    finish();
  }
  async function finish() {
    const first = A.projects[0];
    el.innerHTML = `<div class="cgrid" aria-hidden="true"></div><div class="cdone"><i class="cflare" aria-hidden="true"></i><h2>Calibrated${A.name ? `, ${esc(A.name)}` : ""}.</h2>
      <p>Pyrex now follows ${A.projects.length ? esc(A.projects.map(p => p.name).join(", ")) : "what you tell it"}, puts ${A.watch.size ? "what you picked" : "your work"} first, and answers ${A.tone === "detailed" ? "in detail" : A.tone === "short" ? "short and direct" : "short, with a line of why"}.</p>
      <p class="dim">Change any of it in Settings, or run this again from Settings → Help.</p></div>`;
    store("pyrex.calibrated", "done"); if (H().reload) await H().reload(); if (window.pyrexWS && window.pyrexWS.reload) window.pyrexWS.reload();
    setTimeout(() => {
      if (el) el.remove(); el = null; document.body.classList.remove("calibrating");
      if (first || A.about) buildFirst(first);
      else if (starter && window.pyrexTour && store("pyrex.check.shown") !== "1") window.pyrexTour.checklist();
    }, 2600);
  }

  // the first project goes straight to the builder: a card with its board, numbers and AI agent team (or one more question)
  async function buildFirst(first) {
    const text = `${first ? first.name : "My work"}${A.about ? ": " + A.about : ""}${A.job ? ". I'm a " + A.job + "." : ""}`;
    const prof = await api("/api/profile"), key = first && prof.profile ? (prof.profile.projects.find(x => x.name === first.name) || {}).key : null;
    if (H().addMsg) H().addMsg(`Designing a setup for ${first ? first.name : "your work"}…`, "pyrex");
    const r = await api("/api/build", { text, key, history: [{ who: "you", text }] });
    if (r.blueprint && window.pyrexBuild) window.pyrexBuild.card(H().addMsg("", "pyrex"), r.blueprint);
    else if (r.ask && H().addMsg) H().addMsg(r.ask, "pyrex");
    else if (H().addMsg) H().addMsg(r.error || "Tell me a bit more about it and I'll design the setup.", "pyrex");
    if (starter && window.pyrexTour && store("pyrex.check.shown") !== "1") setTimeout(() => { if (!document.querySelector("dialog[open]")) window.pyrexTour.checklist(); }, 15000);
  }
  window.pyrexCalibrate = { open, done: () => store("pyrex.calibrated") === "done" };
})();
