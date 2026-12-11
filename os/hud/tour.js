// Tours and help (owner, Dec 4), both editions.
// - A first-run tour per page, like an app's coach marks: a small Pyrex sphere flies to each part, a light frames it,
//   and two or three lines say what it's for. Back, Next and Skip; it never comes back once done or skipped
//   (Settings → Look and motion → Show the tour).
// - Help mode (the ? button, or press ?): a sphere sits on every box; point at one to read what the box is for.
//   After Mister Terrific's T-Spheres: small helpers that hover by what they explain and draw a line of light to it.
// - Page captions: entering a page, one line says what the page is for, then fades.
// - Starter edition: a short getting-started checklist, including a skills library of your own.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  const starter = () => !!(window.pyrexBrand && window.pyrexBrand.starter);
  const noun = () => (window.pyrexBrand && window.pyrexBrand.nouns) || "businesses";

  // what each page is for (shown on arrival and in help mode)
  const PAGES = {
    main: () => ["The Hearth", "Talk to Pyrex, see what's waiting on you, and run skills."],
    ws: () => ["Watchfire", `Every one of your ${noun()} in depth: its board, numbers, money, documents and AI agents.`],
    forge: () => ["The Forge", "Where the work happens: watch it being built live, and tell Claude Code what to do by typing or talking."],
    amaterasu: () => ["Amaterasu", "The map of everything Pyrex knows and how it links together. Look, search, follow links."],
    lantern: () => ["The Lantern", "Find skills, keep the ones that fit, and make new ones. Search here and out there; nothing installs from this page."],
  };
  // what each box is for: [selector, title, what it's for]
  const HELP = {
    main: [
      ["#vitals", "System vitals", "Live numbers from your work: changes, runs, tokens. Each shows its source and the week before."],
      ["#directives", "Directives", "Today's top three things to do, from what's actually happening. Refresh writes a new plan."],
      ["#waiting", "Waiting on you", "Everything that can't move until you decide, approve or reply."],
      [".core", "Pyrex", "Talk or type here. Pyrex answers, runs skills and proposes changes; nothing is recorded until you confirm."],
      ["#mic", "Mic", "Talk to Pyrex. It sends when you pause. Ctrl+Space, or say its name."],
      ["#mute", "Mute", "Pyrex stops listening completely (no wake word, no mic) until you press it again."],
      ["#browse", "Skills", "Browse all skills shows every skill, the whole skills library (each set on or off), and Add skill."],
      ["#morning", "Morning page", "A one-page brief of yesterday and today, written from your files."],
      ["#intel", "Intel wire", "What changed out in the world this week that matters to your work, with sources."],
      ["#outputs", "Documents", "The latest reports and briefs Pyrex wrote into your vault."],
      [".dock", "Runs and terminals", "Skill runs as they happen, terminals, Doctor, mode and Settings."],
      ["#brainbtn", "Amaterasu", "Open the map of everything Pyrex knows."],
      ["#forgebtn", "The Forge", "Where you work: watch it being built and tell Claude Code what to do."],
      ["#wsbtn", "Watchfire", "Open every project in depth."],
      ["#lanternbtn", "The Lantern", "The skill finder: search our skills and the places people post them, set rounds that keep looking, and make new skills."],
    ],
    ws: [
      ["#wsnav", "Your list", "Every one you follow. Pick one to dive in; Overview shows all of them at once."],
      [".wpulse", "Pulse", "The totals across everything, and the latest work."],
      [".wtheatre, .k-map, .wglobe", "The globe", "Where your work is. Click a place to fly in."],
      [".wbooks", "Board and money", "Cards you move between stages, and money in and out. The numbers on top are worked out from them."],
      [".wanet", "Agent network", "The AI agent team for this one: who does what, and what's live, ready or only planned."],
    ],
    forge: [
      [".fleft", "Work on", "Pick the project, and keep a list of work orders for it."],
      [".fbrief", "Quick briefs", "Ready-made instructions. One goes into the talk bar for you to finish; nothing is sent until you press Send."],
      [".st-live", "The live view", "The work as it's built: a website as whole pages side by side (zoom and drag like a canvas), or the file being written. It updates every time Claude saves."],
      ["#studioterm", "The session", "Claude Code running in the project's folder. It asks here before anything risky."],
      [".st-talk", "Talk to it", "Type or press the mic and say what to build or change. It goes to the session as your own message."],
      ["#fchanges", "Changes", "Every file the session changed, with the diff, live."],
    ],
    lantern: [
      ["#lq", "Search", "Type what you need a skill for. It looks through our shelf and four places with open search in seconds; Deep hunt sends a Claude run further."],
      ["#lshelf", "On our shelf", "Everything we already have: approved, in use, parked for a later stage, the inbox and the unreviewed index. Filter by business and stage."],
      ["#lweb", "Out there", "What the open sources found, each with how far to trust that place. Pick one for the library inbox, or say it's not for us."],
      ["#lhunts", "Deep hunts", "Claude runs that read X, Reddit, Hacker News, YouTube and the skill directories. A watch re-runs one on a schedule and marks what's new."],
      [".lsubs", "Seek, Rounds, Make", "Rounds are the scheduled jobs that keep finding skills; Make drafts a Pyrex skill, or briefs the Forge for a library skill or a mod."],
    ],
    amaterasu: [
      ["#bsearch", "Search", "Find any note, skill or folder and fly to it."],
      ["#brain canvas", "The galaxy", "Each star is something Pyrex knows; lines are links. Drag, zoom, click a star to follow its links."],
    ],
  };
  // the tours: a few steps each, the most useful parts first
  const TOURS = {
    main: () => [
      [".core", "Talk to Pyrex", starter() ? "Tell it what you do. It asks a few questions, then builds your boards, numbers and an AI agent team around your work." : "Ask, command or describe a new venture. It answers, runs skills, or builds a setup you confirm."],
      ["#mic", "Voice", "Press the mic, Ctrl+Space, or just say “Pyrex”. The crossed-out mic beside it mutes listening."],
      ["#waiting", "Waiting on you", "What can't move without you. Pyrex never approves anything itself."],
      ["#browse", "Skills", "Every skill Pyrex has, the skills library (each set on or off), and Add skill. The panels below each run their own skill."],
      ["#wsbtn", "Watchfire", `Each of your ${noun()} in depth. The Forge and Amaterasu sit beside it.`],
      ["#helpbtn", "Help", "Lost? Press ? anywhere and every box explains itself."],
      ["#settings", "Settings", starter() ? "Your profile and projects, API keys, voice, your phone, and box sizes." : "API keys, your Claude account, voice, your phone, ventures, and box sizes."],
    ],
    ws: () => [["#wsnav", "Pick one", "Overview shows everything; pick one to dive in."], [".wbooks, .wpulse", "Numbers that mean something", "Every number comes from a card on a board or a line in the money tab, never made up."], [".wanet, #wsnav", "AI agents", "Each one can have an agent team. Ask Pyrex “suggest an agent team for …”."]],
    forge: () => [[".fleft", "Choose", "The project, quick briefs and work orders."], [".st-live", "Watch", "The work being built, live. For a website: the whole page on Desktop and Phone; drag to move, Ctrl + wheel to zoom."], [".st-talk", "Tell it", "Type or talk to Claude Code working in this project. It asks before anything risky."]],
    lantern: () => [["#lq", "Ask for a skill", "Say what you need it for. Our shelf and four open sources answer in seconds."], ["#lshelf", "What we have", "The whole skills library, with what's parked for later and when to wake it."], ["#lweb", "Out there", "Leads, each with how far to trust where it came from. Nothing installs: you pick, the library reviews."], [".lsubs", "Rounds and Make", "Schedule the hunts that keep looking, and make new skills or mods."]],
    amaterasu: () => [["#brain canvas", "Everything Pyrex knows", "Stars are notes, skills, folders and agents; light along a line shows a link."], ["#bsearch", "Find", "Type to fly to any star."]],
  };
  const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== "hidden"; };
  const find = (sel) => sel.split(",").map(s => document.querySelector(s.trim())).find(visible) || null;
  const pageNow = () => document.body.dataset.page || "main";

  // ---------- the tour ----------
  let T = null;
  function start(page = pageNow(), force) {
    if (!force && store("pyrex.tour." + page) === "done") return;
    const steps = (TOURS[page] ? TOURS[page]() : []).filter(([sel]) => find(sel)); if (!steps.length) return;
    end(); T = { page, steps, i: 0 };
    T.el = document.createElement("div"); T.el.className = "tour"; T.el.innerHTML = `<i class="tcatch" title="Click anywhere to go on"></i><i class="tring"><b></b><b></b><b></b><b></b><s></s></i><svg class="tlink" aria-hidden="true"><line/></svg><i class="tsphere"></i><div class="tcard" role="dialog" aria-live="polite"></div>`;
    document.body.append(T.el); show();
    T.el.addEventListener("click", (e) => {
      if (e.target.classList.contains("tcatch") || e.target.classList.contains("tring")) { if (T.i < T.steps.length - 1) { T.i++; show(); } else done(); return; }   // anywhere on the screen goes on
      const b = e.target.closest("[data-t]"); if (!b) return; const a = b.dataset.t;
      if (a === "next") { if (T.i < T.steps.length - 1) { T.i++; show(); } else done(); } else if (a === "back") { T.i = Math.max(0, T.i - 1); show(); } else skip(); });
  }
  function show() {
    const [sel, title, text] = T.steps[T.i], el = find(sel); if (!el) { T.i < T.steps.length - 1 ? (T.i++, show()) : done(); return; }
    const r = el.getBoundingClientRect(), pad = 8, ring = T.el.querySelector(".tring"), card = T.el.querySelector(".tcard"), sph = T.el.querySelector(".tsphere");
    Object.assign(ring.style, { left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
    // the card goes where it doesn't cover the part it explains: below, above, to the right, to the left, else inside
    const W = 352, Hc = 190, clampX = (x) => Math.max(12, Math.min(innerWidth - W, x)), clampY = (y) => Math.max(12, Math.min(innerHeight - Hc, y));
    let cx, cy;
    if (r.bottom + pad + Hc + 12 < innerHeight) { cx = clampX(r.left); cy = r.bottom + pad + 12; }
    else if (r.top - pad - Hc - 12 > 0) { cx = clampX(r.left); cy = r.top - pad - Hc - 12; }
    else if (r.right + pad + W + 12 < innerWidth) { cx = r.right + pad + 14; cy = clampY(r.top + 20); }
    else if (r.left - pad - W - 12 > 0) { cx = r.left - pad - W - 14; cy = clampY(r.top + 20); }
    else { cx = clampX(r.right - W - 20); cy = clampY(r.top + 20); }
    Object.assign(card.style, { left: cx + "px", top: cy + "px" });
    Object.assign(sph.style, { left: Math.min(innerWidth - 24, r.right + pad - 10) + "px", top: Math.max(4, r.top - pad - 10) + "px" });
    card.innerHTML = `<small><em>${String(T.i + 1).padStart(2, "0")}</em> / ${String(T.steps.length).padStart(2, "0")} · ${esc(PAGES[T.page] ? PAGES[T.page]()[0] : "")}</small><b>${esc(title)}</b><p class="ttext"></p>
      <i class="tpips">${T.steps.map((_, j) => `<i class="${j < T.i ? "d" : j === T.i ? "on" : ""}"></i>`).join("")}</i>
      <div><button type="button" class="link" data-t="skip">Skip the tour</button><span></span>${T.i ? '<button type="button" class="btn" data-t="back">Back</button>' : ""}<button type="button" class="btn yes" data-t="next">${T.i === T.steps.length - 1 ? "Done" : "Next"}</button></div>`;
    card.querySelector('[data-t="next"]').focus({ preventScroll: true });
    // the lock-on: the frame snaps onto the part, a line of light joins it to the card, the words type in
    ring.classList.remove("lock"); void ring.offsetWidth; ring.classList.add("lock");
    const ln = T.el.querySelector(".tlink line"), cr = { x: cx + W / 2, y: cy < r.top ? cy + Hc - 20 : cy };
    const tx = Math.max(r.left, Math.min(r.right, cr.x)), ty = cy < r.top ? r.top - pad : r.bottom + pad;
    Object.entries({ x1: cr.x, y1: cr.y, x2: tx, y2: cx > r.right || cx + W < r.left ? r.top + r.height / 2 : ty }).forEach(([k, v]) => ln.setAttribute(k, v));
    const p = card.querySelector(".ttext"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches; let n = 0; clearInterval(T.typer);
    if (calm) p.textContent = text; else T.typer = setInterval(() => { n += 3; p.textContent = text.slice(0, n); if (n >= text.length) clearInterval(T.typer); }, 16);
  }
  // the end of the main tour, done or skipped, leads into calibration (once), which ends with the starter's checklist
  function done() { const pg = T && T.page; if (T) store("pyrex.tour." + T.page, "done"); end(); if (pg === "main") afterTour(); }
  function skip() { done(); }
  function afterTour() {
    if (window.pyrexCalibrate && !window.pyrexCalibrate.done() && store("pyrex.calibrated") !== "later") return setTimeout(() => window.pyrexCalibrate.open(), 500);
    if (starter() && store("pyrex.check.shown") !== "1") setTimeout(checklist, 600);
  }
  function end() { if (T) clearInterval(T.typer); if (T && T.el) T.el.remove(); T = null; }
  addEventListener("resize", () => { if (T) show(); });
  addEventListener("keydown", (e) => { if (!T) return; if (e.key === "Escape") { e.preventDefault(); done(); } else if (e.key === "ArrowRight") { e.preventDefault(); T.i < T.steps.length - 1 ? (T.i++, show()) : done(); } else if (e.key === "ArrowLeft") { e.preventDefault(); T.i = Math.max(0, T.i - 1); show(); } });

  // ---------- help mode ----------
  let helpOn = false;
  function help(on = !helpOn) {
    helpOn = on; document.querySelectorAll(".hsphere, .hcap").forEach(x => x.remove()); document.querySelectorAll(".hlit").forEach(x => x.classList.remove("hlit"));
    const btn = $("#helpbtn"); if (btn) btn.setAttribute("aria-pressed", String(on)); document.body.classList.toggle("helpmode", on);
    if (!on) return;
    const page = pageNow(), [pn, pd] = PAGES[page] ? PAGES[page]() : ["", ""];
    const cap = document.createElement("div"); cap.className = "hcap"; cap.innerHTML = `<b>${esc(pn)}</b><span>${esc(pd)}</span><small>Point at a sphere to see what that part does. Press ? or Esc to close.</small>`; document.body.append(cap);
    for (const [sel, title, text] of HELP[page] || []) {
      const el = find(sel); if (!el) continue; const r = el.getBoundingClientRect();
      const s = document.createElement("button"); s.type = "button"; s.className = "hsphere"; s.setAttribute("aria-label", title + ": " + text);
      s.style.left = Math.min(innerWidth - 30, r.right - 14) + "px"; s.style.top = Math.max(50, r.top + 4) + "px";
      s.innerHTML = `<i></i><span class="htip"><b>${esc(title)}</b>${esc(text)}</span>`;
      s.addEventListener("mouseenter", () => el.classList.add("hlit")); s.addEventListener("mouseleave", () => el.classList.remove("hlit"));
      s.addEventListener("focus", () => el.classList.add("hlit")); s.addEventListener("blur", () => el.classList.remove("hlit"));
      document.body.append(s);
    }
  }
  addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "") || (document.activeElement && document.activeElement.isContentEditable);
    if (e.key === "?" && !typing && !e.ctrlKey && !e.altKey) { e.preventDefault(); help(); }
    else if (e.key === "Escape" && helpOn) help(false);
  });
  addEventListener("resize", () => { if (helpOn) help(true); });
  document.addEventListener("click", (e) => { if (e.target.closest("#helpbtn")) help(); });

  // ---------- page captions ----------
  let last = "main", capT = 0;
  new MutationObserver(() => {
    const p = pageNow(); if (p === last) return; last = p; if (helpOn) help(false); if (T) end();
    let c = $("#pagecap"); if (!c) { c = document.createElement("div"); c.id = "pagecap"; c.setAttribute("aria-live", "polite"); document.body.append(c); }
    const [n, d] = PAGES[p] ? PAGES[p]() : ["", ""]; c.innerHTML = `<b>${esc(n)}</b><span>${esc(d)}</span>`; c.classList.add("on");
    clearTimeout(capT); capT = setTimeout(() => c.classList.remove("on"), 4200);
    if (store("pyrex.tour." + p) !== "done") setTimeout(() => { if (pageNow() === p && !document.querySelector("dialog[open]")) start(p); }, 1600);
  }).observe(document.body, { attributes: true, attributeFilter: ["data-page"] });

  // ---------- getting started (starter edition) ----------
  async function checklist() {
    store("pyrex.check.shown", "1");
    const H = window.pyrexHUD || {}; if (!H.modal) return;
    const st = (H.state && H.state()) || {}, p = st.profile || {}, keys = (await fetch("/api/keys", { headers: { "x-pyrex-token": (document.querySelector('meta[name="pyrex-token"]') || {}).content || "" } }).then(r => r.json()).catch(() => ({})));
    const has = (k) => keys[k] && keys[k].set;
    const items = [
      [!!(p.name || p.job), "Tell Pyrex who you are", "Talk to it, or Settings → You.", "you"],
      [(p.projects || []).length > 0, "Build your first project", "Describe it; Pyrex designs the board, numbers and AI team, and you press Build.", "build"],
      [!!p.library, "Make a skills library of your own", "Create a GitHub repo named skills-library and link it. Every skill you find or Pyrex learns goes there, so Pyrex can find, check and turn on the right one for each project.", "library"],
      [has("groq") || has("gemini"), "Give Pyrex a voice and a backup brain", "Free Groq and Gemini keys: Settings → API keys.", "keys"],
      [store("pyrex.tour.ws") === "done", "Look around the Watchfire", "Every project in depth.", "ws"],
      [false, "Put Pyrex on your phone", "Your own Pyrex, in your pocket: Settings → Phone walks you through it (free, private, about five minutes).", "phone"],
      [false, "Say “Pyrex” out loud", "It wakes on its name. The crossed-out mic mutes it.", "voice"],
    ];
    const n = items.filter(i => i[0]).length;
    H.modal("Getting started", `<div class="starter"><p class="lead">${n} of ${items.length} done. Each one makes Pyrex fit you better.</p>
      <ol class="checklist">${items.map(([ok, t, d, k]) => `<li class="${ok ? "ok" : ""}"><i>${ok ? "✓" : ""}</i><span><b>${esc(t)}</b><small>${esc(d)}</small></span>${ok ? "" : `<button type="button" class="mini" data-ck="${k}">${k === "library" ? "Set up" : "Do it"}</button>`}</li>`).join("")}</ol>
      <p class="dim">Find this list again under Settings → Look and motion → Show the tour.</p></div>`);
    $("#mbody").onclick = (e) => {
      const b = e.target.closest("[data-ck]"); if (!b) return; const k = b.dataset.ck; $("#modal").close();
      if (k === "you" && window.pyrexStarter) window.pyrexStarter.open();
      else if (k === "build" && window.pyrexBuild) window.pyrexBuild.start();
      else if (k === "library") library();
      else if (k === "keys" && window.pyrexSettings) window.pyrexSettings("keys");
      else if (k === "ws" && window.pyrexWS) window.pyrexWS.open();
      else if (k === "phone" && window.pyrexSettings) window.pyrexSettings("phone");
      else if (k === "voice" && H.addMsg) H.addMsg("Say “Pyrex, what can you do?” out loud. If nothing happens, check Settings → Voice → Wake on my voice, and that the window may use the mic.", "pyrex");
    };
  }
  // a skills library of the person's own: what it is, and linking it
  function library() {
    const H = window.pyrexHUD || {};
    H.modal("Your skills library", `<div class="starter"><p class="lead">A skills library is one GitHub repo where every skill you collect lives: ones you find online, ones you write, and ones Pyrex learns from your habits.</p>
      <ol class="steps"><li>On github.com, make a new repository named <b>skills-library</b> (private is fine).</li>
        <li>Paste its address below. Pyrex clones it to this PC and reads it; it never pushes without you.</li>
        <li>From then on, when a project needs something, Pyrex looks in your library first, checks the skill with its scanner, and turns it on for that project. A <code>CATALOG.md</code> in the repo (a list of skills, one line each) makes that faster.</li></ol>
      <div class="srow"><input id="liburl" placeholder="https://github.com/you/skills-library" spellcheck="false"><button type="button" class="btn yes" data-liblink>Link it</button></div>
      <p class="dim" id="libmsg">No GitHub yet? Skip this; Pyrex's core skills work without it.</p></div>`);
    $("#mbody").onclick = async (e) => {
      if (!e.target.closest("[data-liblink]")) return;
      const u = $("#liburl").value.trim(); if (!u) return; const m = $("#libmsg"); m.textContent = "Cloning…";
      const tok = (document.querySelector('meta[name="pyrex-token"]') || {}).content || "", post = (b) => fetch("/api/profile/connect", { method: "POST", headers: { "x-pyrex-token": tok, "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
      const r = await post({ url: u, library: true }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      m.textContent = r.ok ? "Linked. Pyrex will look here first whenever a project needs a skill." : (r.error || "That didn't link."); m.className = r.ok ? "ok" : "fix";
    };
  }

  // first run: the starter edition's tour starts after its welcome; the owner gets an offer once
  setTimeout(() => {
    if (store("pyrex.tour.main") === "done") return;
    const go = () => { if (document.querySelector("dialog[open]")) return setTimeout(go, 1500); start("main"); };
    if (starter()) go();
    else if (window.pyrexHUD && window.pyrexHUD.addMsg) {
      const d = window.pyrexHUD.addMsg("", "pyrex"); d.classList.add("propose");
      d.innerHTML = `<b>New: a quick tour, then calibration</b><p>Seven short steps on what everything does, then six on setting Pyrex up around you. Press ? any time for help.</p><div><button type="button" class="btn yes" data-tgo>Take the tour</button> <button type="button" class="btn" data-tno>No thanks</button></div>`;
      d.querySelector("[data-tgo]").onclick = () => { d.remove(); start("main", true); };
      d.querySelector("[data-tno]").onclick = () => { store("pyrex.tour.main", "done"); d.innerHTML = '<span class="dim">Press ? any time for help on every box. Settings → Help has the tour and calibration.</span>'; afterTour(); };
    }
  }, 5200);

  // ---------- the guide: every page and every part in one searchable place ----------
  function guide(q = "") {
    const H = window.pyrexHUD || {}; if (!H.modal) return;
    const keys = [["Ctrl+Space or Ctrl+Alt+J", "Talk to Pyrex (Ctrl+Alt+J works from any app)"], ["Esc", "Cancel listening, close a window, end a tour"], ["?", "Help mode: a sphere on every box"],
      ["Ctrl+Shift+W", "Watchfire"], ["Ctrl+Shift+F", "The Forge"], ["Ctrl+Shift+A", "Amaterasu"], ["Ctrl+Shift+L", "The Lantern (find a skill)"], ["← →", "Back and next in a tour"]];
    const draw = (q) => { const t = q.toLowerCase(), hit = (...x) => !t || x.join(" ").toLowerCase().includes(t);
      return Object.keys(PAGES).map(p => { const [pn, pd] = PAGES[p](), parts = (HELP[p] || []).filter(([, a, b]) => hit(pn, a, b));
        if (!parts.length && !hit(pn, pd)) return "";
        return `<section class="gpage"><h4>${esc(pn)}<button type="button" class="mini" data-gtour="${p}">Tour it</button></h4><p>${esc(pd)}</p><dl>${parts.map(([, a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl></section>`; }).join("")
        + (hit("keyboard shortcuts keys", ...keys.flat()) ? `<section class="gpage"><h4>Keyboard</h4><dl>${keys.map(([a, b]) => `<dt><kbd>${esc(a)}</kbd></dt><dd>${esc(b)}</dd>`).join("")}</dl></section>` : "") || '<p class="empty">Nothing matches. Try another word, or ask Pyrex.</p>'; };
    H.modal("Guide", `<div class="guide"><input class="search" id="gq" placeholder="What are you looking for? (e.g. money, agents, voice)" value="${esc(q)}"><div id="glist">${draw(q)}</div></div>`);
    $("#gq").oninput = (e) => { $("#glist").innerHTML = draw(e.target.value); };
    $("#mbody").onclick = (e) => { const b = e.target.closest("[data-gtour]"); if (!b) return; $("#modal").close(); const p = b.dataset.gtour;
      const go = () => setTimeout(() => start(p, true), p === "main" ? 100 : 1800);
      if (p === "ws" && window.pyrexWS) { window.pyrexWS.open(); go(); } else if (p === "forge" && window.pyrexForge) { window.pyrexForge.open(); go(); } else if (p === "amaterasu" && window.pyrexBrain) { window.pyrexBrain.open(); go(); } else if (p === "lantern" && window.pyrexLantern) { window.pyrexLantern.open(); go(); } else { if (window.pyrexWS && window.pyrexWS.isOpen && window.pyrexWS.isOpen()) window.pyrexWS.close(); go(); } };
  }
  window.pyrexTour = { start, help, checklist, library, guide, afterTour };
})();
