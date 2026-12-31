// The starter edition's own page parts (only when the bridge says edition "starter"; the owner's Pyrex never runs this).
// - Dresses the HUD for its person: their name, their city, their words (deals, requests, projects).
// - First run: a welcome that offers three ways in: talk, link a project, or pick a role.
// - "You": the profile (name, job, role template, about, city) and the projects Pyrex follows, linked to a GitHub
//   repo (cloned), a folder or an Obsidian vault on this PC, or known only from conversation.
// - Learns: every few exchanges Pyrex suggests how to fit the person better. Each suggestion is a card; nothing
//   changes until they press Confirm.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const H = () => window.pyrexHUD || {};
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const token = () => (document.querySelector('meta[name="pyrex-token"]') || {}).content || "";
  const api = (p, b) => fetch(p, b === undefined ? { headers: { "x-pyrex-token": token() } } : { method: "POST", headers: { "x-pyrex-token": token(), "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  let T = null, P = null, greeted = false;
  // a few cities for the map pin (anything else: type its latitude and longitude)
  const CITIES = { "Toronto": [43.65, -79.38], "Vancouver": [49.28, -123.12], "Montreal": [45.5, -73.57], "Calgary": [51.05, -114.07], "Edmonton": [53.55, -113.49], "Ottawa": [45.42, -75.7],
    "Winnipeg": [49.9, -97.14], "Saskatoon": [52.13, -106.67], "Regina": [50.45, -104.62], "Halifax": [44.65, -63.57], "Quebec City": [46.81, -71.21], "Victoria": [48.43, -123.37],
    "New York": [40.71, -74.01], "Los Angeles": [34.05, -118.24], "Chicago": [41.88, -87.63], "Houston": [29.76, -95.37], "Seattle": [47.61, -122.33], "San Francisco": [37.77, -122.42],
    "Austin": [30.27, -97.74], "Denver": [39.74, -104.99], "Boston": [42.36, -71.06], "Miami": [25.76, -80.19], "Atlanta": [33.75, -84.39], "Dallas": [32.78, -96.8], "Phoenix": [33.45, -112.07],
    "London": [51.51, -0.13], "Paris": [48.86, 2.35], "Berlin": [52.52, 13.4], "Madrid": [40.42, -3.7], "Amsterdam": [52.37, 4.9], "Dublin": [53.35, -6.26], "Lisbon": [38.72, -9.14],
    "Mexico City": [19.43, -99.13], "São Paulo": [-23.55, -46.63], "Sydney": [-33.87, 151.21], "Melbourne": [-37.81, 144.96], "Tokyo": [35.68, 139.69], "Singapore": [1.35, 103.82],
    "Dubai": [25.2, 55.27], "Mumbai": [19.08, 72.88], "Lagos": [6.52, 3.38], "Nairobi": [-1.29, 36.82], "Johannesburg": [-26.2, 28.05], "Manila": [14.6, 120.98], "Seoul": [37.57, 126.98] };

  // ---------- dressing the page ----------
  function render(S) {
    const p = S.profile || {}; P = p; document.body.dataset.edition = "starter";
    if (!T) api("/api/profile").then(r => { if (r && r.templates) T = r.templates; }).catch(() => {});
    const name = p.name ? `${p.name}'s OS` : "Pyrex OS", city = p.location && p.location.city;
    if ($("#brandname")) $("#brandname").textContent = name;
    if ($("#brandsub")) $("#brandsub").textContent = p.roleLabel && p.role !== "general" ? `${p.roleLabel} · run by Pyrex` : "run by Pyrex";
    const ro = $("#readoutplace");
    if (ro) ro.innerHTML = city ? `${p.location.lat != null ? `${Math.abs(p.location.lat).toFixed(4)}°${p.location.lat >= 0 ? "N" : "S"} · ${Math.abs(p.location.lon).toFixed(4)}°${p.location.lon >= 0 ? "E" : "W"} · ` : ""}<b>${esc(city)}</b>` : "";
    const ring = ["PYREX", p.name ? p.name.toUpperCase() + "'S OS" : "YOUR OS", city ? city.toUpperCase() : ""].filter(Boolean).join(" · ") + " · ";
    window.pyrexBrand = { ring, nouns: p.nouns || "projects", noun: p.noun || "project", place: p.place || "Where you work", starter: true };
    document.title = name;
    // first run: the tour, then calibration (tour.js, calibrate.js) do the welcoming; the old welcome stays for Settings → You
    if (!greeted) { greeted = true; if (!p.setupDone && (p.projects || []).length) hello(p); else if (!p.setupDone && !window.pyrexTour && store("pyrex.starter.welcomed") !== "1") setTimeout(welcome, 1400); }
  }
  function hello(p) {
    H().addMsg && H().addMsg(p.name ? `Welcome back, ${p.name}. Tell me what you're working on and I'll keep up.` : "I'm still getting to know you. Tell me what you do, or link a project in Settings → You.", "pyrex");
  }

  // ---------- first run ----------
  function welcome() {
    store("pyrex.starter.welcomed", "1");
    H().modal("Make Pyrex yours", `<div class="starter">
      <p class="lead">I'm Pyrex. Right now I know nothing about you, so this screen is empty on purpose. Tell me what you do and what you're working on, and I'll rebuild myself around it: the boards, the numbers worth watching, the morning page, the map of everything you know.</p>
      <div class="sways">
        <button type="button" class="sway" data-sw="talk"><b>Talk to me</b><span>Say or type what you do. I'll ask a few questions and suggest how to set up. Nothing changes until you confirm.</span></button>
        <button type="button" class="sway" data-sw="link"><b>Link a project</b><span>A GitHub repo, a folder on this PC, or an Obsidian vault. I read it; I never change it.</span></button>
        <button type="button" class="sway" data-sw="role"><b>Pick your role</b><span>Realtor, data analyst, software engineer, creator, student and more. It sets what each board tracks.</span></button>
      </div>
      <p class="dim">You can do all three, in any order, any time: Settings → You.</p></div>`);
    $("#mbody").onclick = (e) => {
      const b = e.target.closest("[data-sw]"); if (!b) return;
      $("#modal").close();
      if (b.dataset.sw === "talk") { const msg = "Hi! What do you do for work, and what are you working on right now, at work or on your own time?"; H().addMsg(msg, "pyrex"); const q = $("#q"); if (q) { q.focus(); q.placeholder = "Tell Pyrex about your work… (or press the mic)"; } if (H().isSpeaking && H().isSpeaking()) H().speak(msg); }
      else open(b.dataset.sw === "role" ? "role" : "link");
    };
  }

  // ---------- "You": profile and projects ----------
  async function open(focusOn) {
    const r = await api("/api/profile").catch(() => null);
    if (!r || !r.profile) return H().modal("You", '<p class="fix">The bridge didn\'t answer. Restart Pyrex.</p>');
    T = r.templates; const p = r.profile;
    const roleSel = (cur, attr) => `<select ${attr}>${Object.entries(T).map(([k, t]) => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(t.label)}</option>`).join("")}</select>`;
    const kind = (s) => !s || s.type === "none" ? "from conversation" : ({ git: "git repo", obsidian: "Obsidian vault", folder: "folder" })[s.type] + " · " + s.path;
    H().modal("You and your work", `<div class="starter">
      <section class="sblock"><h3>You</h3>
        <div class="sform">
          <label><span>Name</span><input id="sp-name" value="${esc(p.name)}" maxlength="60" placeholder="What should I call you?"></label>
          <label><span>Job or field</span><input id="sp-job" value="${esc(p.job)}" maxlength="120" placeholder="e.g. Data analyst at a fintech"></label>
          <label><span>Role template</span>${roleSel(p.role, 'id="sp-role"')}</label>
          <label><span>City (for the map)</span><input id="sp-city" list="sp-cities" value="${esc(p.location ? p.location.city : "")}" placeholder="e.g. Toronto"><datalist id="sp-cities">${Object.keys(CITIES).map(c => `<option value="${esc(c)}">`).join("")}</datalist></label>
          <label class="wide"><span>About you and your work (I read this before every answer)</span><textarea id="sp-about" rows="3" maxlength="1200" placeholder="What you do, what matters to you, what you want me to keep track of.">${esc(p.about)}</textarea></label>
        </div>
        <p class="rolewho" id="sp-who">${esc((T[p.role] || T.general).who)}</p>
        <button type="button" class="btn yes" data-ssave>Save</button> <span class="dim" id="sp-msg"></span></section>
      <section class="sblock"><h3>Projects I follow <span class="dim">${p.projects.length}</span></h3>
        ${p.projects.length ? `<ul class="sprojects">${p.projects.map(x => `<li><div><input class="spname" data-prename="${esc(x.key)}" value="${esc(x.name)}" maxlength="80" aria-label="Name"><button type="button" class="mini" data-prensave="${esc(x.key)}">Save name</button><small>${esc(kind(x.source))}</small></div>
          ${roleSel(x.template || p.role, `data-ptemplate="${esc(x.key)}" aria-label="Template for ${esc(x.name)}"`)}
          <button type="button" class="mini" data-premove="${esc(x.key)}">Unlink</button></li>`).join("")}</ul>` : '<p class="empty">Nothing linked yet.</p>'}
      </section>
      <section class="sblock" id="sp-link"><h3>Link a project</h3>
        <div class="slink"><b>A GitHub repo</b><div class="srow"><input id="sp-url" placeholder="https://github.com/you/project" spellcheck="false"><button type="button" class="btn" data-sclone>Clone and link</button></div>
          <small>I copy it into Pyrex's workspace folder and read it from there. A private repo needs you signed in to GitHub on this PC.</small></div>
        <div class="slink"><b>A folder on this PC</b> <span class="dim">a repo, an Obsidian vault, any folder of notes</span><div class="srow"><input id="sp-path" placeholder="C:\\Users\\you\\Documents\\My vault" spellcheck="false"><button type="button" class="btn" data-spath>Link folder</button></div>
          <button type="button" class="link" data-sfind>Look for repos and vaults on this PC</button><div id="sp-found"></div></div>
        <div class="slink"><b>Just a name</b> <span class="dim">something you'll tell me about, with no files</span><div class="srow"><input id="sp-pname" placeholder="e.g. Kitchen renovation"><button type="button" class="btn" data-sname>Add</button></div></div>
        <p class="dim" id="sp-linkmsg"></p></section>
      <section class="sblock"><h3>Adapt</h3><p class="dim">I read what you've told me and what you've linked, and suggest changes: your role, projects to follow, facts to remember. You confirm each one.</p>
        <button type="button" class="btn" data-sadapt>Adapt Pyrex to me now</button></section></div>`);
    if (focusOn === "link") $("#sp-link").scrollIntoView({ block: "start" });
    if (focusOn === "role") $("#sp-role").focus();
    $("#sp-role").onchange = (e) => { $("#sp-who").textContent = (T[e.target.value] || T.general).who; };
    const msg = (id, t, bad) => { const m = $(id); if (m) { m.textContent = t; m.className = bad ? "fix" : "dim"; } };
    const done = async (r, id, again) => { if (!r || !r.ok) return msg(id, (r && r.error) || "That didn't save.", true); await H().reload(); if (window.pyrexWS && window.pyrexWS.reload) window.pyrexWS.reload(); if (again) open(again); else msg(id, "Saved."); };
    $("#mbody").onchange = async (e) => {
      const t = e.target.dataset.ptemplate; if (t) return done(await api("/api/profile", { action: "updateProject", key: t, project: { template: e.target.value } }), "#sp-linkmsg");
    };
    $("#mbody").onclick = async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.prensave) { const inp = $(`[data-prename="${CSS.escape(b.dataset.prensave)}"]`); if (!inp || !inp.value.trim()) return msg("#sp-linkmsg", "Type a name first.", true);
        b.disabled = true; b.textContent = "Saving…"; return done(await api("/api/profile", { action: "updateProject", key: b.dataset.prensave, project: { name: inp.value.trim() } }), "#sp-linkmsg"); }
      if (b.dataset.ssave !== undefined) {
        const city = $("#sp-city").value.trim(), ll = CITIES[city] || (/^(-?\d+(\.\d+)?)\s*,\s*(-?\d+(\.\d+)?)$/.exec(city) ? city.split(",").map(Number) : null);
        const fields = { name: $("#sp-name").value, job: $("#sp-job").value, role: $("#sp-role").value, about: $("#sp-about").value, location: city ? { city: ll && !CITIES[city] ? "Home" : city, lat: ll ? ll[0] : null, lon: ll ? ll[1] : null } : null };
        if (fields.name || fields.job || fields.about) fields.setupDone = true;
        return done(await api("/api/profile", { action: "set", fields }), "#sp-msg");
      }
      if (b.dataset.premove) return done(await api("/api/profile", { action: "removeProject", key: b.dataset.premove }), "#sp-linkmsg", "link");
      if (b.dataset.sclone !== undefined) { const u = $("#sp-url").value.trim(); if (!u) return; msg("#sp-linkmsg", "Cloning… a big repo can take a minute."); b.disabled = true; const r = await api("/api/profile/connect", { url: u }); b.disabled = false; return done(r, "#sp-linkmsg", r && r.ok ? "link" : null); }
      if (b.dataset.spath !== undefined) { const v = $("#sp-path").value.trim(); if (!v) return; return done(await api("/api/profile/connect", { path: v }), "#sp-linkmsg", "link"); }
      if (b.dataset.sname !== undefined) { const v = $("#sp-pname").value.trim(); if (!v) return; return done(await api("/api/profile/connect", { name: v }), "#sp-linkmsg", "link"); }
      if (b.dataset.sfind !== undefined) { msg("#sp-linkmsg", "Looking…"); const r = await api("/api/profile/find"); msg("#sp-linkmsg", "");
        $("#sp-found").innerHTML = r.found && r.found.length ? `<ul class="sfound">${r.found.map(f => `<li><span><b>${esc(f.name)}</b><small>${esc(f.type === "obsidian" ? "Obsidian vault" : "git repo")} · ${esc(f.path)}</small></span><button type="button" class="mini" data-slinkfound="${esc(f.path)}" data-stype="${esc(f.type)}">Link</button></li>`).join("")}</ul>` : '<p class="empty">No repos or vaults in the usual places. Paste a folder path above.</p>'; return; }
      if (b.dataset.slinkfound) return done(await api("/api/profile/connect", { path: b.dataset.slinkfound, type: b.dataset.stype }), "#sp-linkmsg", "link");
      if (b.dataset.sadapt !== undefined) { $("#modal").close(); adapt(true); }
    };
  }

  // ---------- learning ----------
  function afterTurn(talk) {
    const n = Number(store("pyrex.starter.turns") || 0) + 1; store("pyrex.starter.turns", String(n));
    if (n % 8 === 0) setTimeout(() => adapt(false, talk), 1200);
  }
  async function adapt(asked, talk) {
    if (asked) H().addMsg("Let me look at what you've told me and what's linked…", "pyrex");
    const r = await api("/api/profile/suggest", { history: talk || (H().talk ? H().talk() : []) }).catch(() => null);
    const list = (r && r.proposals) || [];
    if (!list.length) { if (asked) H().addMsg(r && r.error ? `I couldn't think it through just now: ${r.error}` : "Nothing to change yet. Tell me more about your work and I'll suggest a setup.", "pyrex"); return; }
    H().addMsg(asked ? "Here's how I could fit you better:" : "I've been listening. A few ways I could fit you better:", "pyrex");
    for (const p of list) { const d = H().addMsg("", "pyrex"); d.classList.add("propose"); card(d, p); }
  }
  // a proposal card for a change to what Pyrex tracks: only Confirm writes it
  function card(d, p) {
    const f = p.fields || {}, pr = p.project || {};
    const role = f.role && T && T[f.role] ? T[f.role].label : f.role;
    const lines = p.action === "profile.set" ? [f.name && `Name: ${f.name}`, role && `Role: ${role}`, f.job && `Job: ${f.job}`, f.about && `About: ${f.about}`]
      : p.action === "project.add" ? [`Follow a new project: ${pr.name || "(unnamed)"}`, pr.template && `Template: ${pr.template}`, pr.stage && `Stage: ${pr.stage}`, pr.next && `Next: ${pr.next}`]
      : p.action === "project.update" ? [`Update ${p.key}`, pr.stage && `Stage: ${pr.stage}`, pr.next && `Next: ${pr.next}`, pr.blocked && `Blocked on: ${pr.blocked}`]
      : [`Remember: ${p.text}`];
    d.innerHTML = `<b>${esc(p.say || "Change this?")}</b><p>${lines.filter(Boolean).map(esc).join("<br>")}</p><div><button type="button" class="btn yes" data-pyes>Confirm</button> <button type="button" class="btn" data-pno>Skip</button></div>`;
    d.querySelector("[data-pno]").onclick = () => { d.innerHTML = '<span class="dim">Skipped. Nothing changed.</span>'; };
    d.querySelector("[data-pyes]").onclick = async () => {
      const body = p.action === "profile.set" ? { action: "set", fields: { ...f, setupDone: true } } : p.action === "project.add" ? { action: "addProject", project: { ...pr, source: { type: "none" } } }
        : p.action === "project.update" ? { action: "updateProject", key: p.key, project: pr } : { action: "note", text: p.text };
      const r = await api("/api/profile", body).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      d.innerHTML = r.ok ? '<span class="ok">Done. Pyrex has adapted.</span>' : `<span class="fix">${esc(r.error || "That didn't save.")}</span>`;
      if (r.ok) { await H().reload(); if (window.pyrexWS && window.pyrexWS.reload) window.pyrexWS.reload(); }
    };
    if (!T) api("/api/profile").then(r => { if (r && r.templates) { T = r.templates; } }).catch(() => {});
  }
  window.pyrexStarter = { render, open, card, afterTurn, adapt, welcome };
})();
