// Pyrex v2 HUD. Talks only to the Bridge on this PC (same origin, token in the page).
const NEEDS_RESTART = '<span class="hot">PYREX NEEDS A RESTART TO LOAD ITS UPDATE</span>  ·  double-click <b>Start Pyrex</b> (it replaces the old bridge by itself)';
// every button that needs Pyrex's state says so plainly when it isn't there, instead of doing nothing
const needS = (title) => { if (S) return false; modal(title, `<p>${NEEDS_RESTART}</p><p class="dim">The page is newer than the bridge running on this PC, so the bridge can't answer it yet.</p>`); return true; };
const HUD_BUILD = "2026-12-17.2";   // must match the bridge's BUILD (server.mjs)
const TOKEN = document.querySelector('meta[name="pyrex-token"]').content;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const api = (p, body, opts = {}) => fetch(p, { method: body !== undefined ? "POST" : "GET", headers: { "x-pyrex-token": TOKEN, ...(body instanceof Blob ? { "content-type": body.type || "audio/webm" } : { "content-type": "application/json" }) },
  body: body instanceof Blob ? body : body !== undefined ? JSON.stringify(body) : undefined, ...opts });
const jget = (p) => api(p).then(r => r.json());
const jpost = (p, b = {}) => api(p, b).then(r => r.json());

let S = null;              // last /api/state
const jobs = new Map();    // live jobs from SSE
// settings saved before the rename move to their new names once
for (const k of ["speak", "view", "chat"]) { const old = localStorageGet("jar" + "vis." + k); if (old != null && localStorageGet("pyrex." + k) == null) localStorageSet("pyrex." + k, old); }
let speakOn = localStorageGet("pyrex.speak") === "1";
let view = localStorageGet("pyrex.view") === "chat" ? "chat" : "pyrex";   // "chat" = the Claude tab
document.body.dataset.view = view;

function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch { /* fine */ } }
function setState(s) { document.body.dataset.state = s; }

// ---------- clock ----------
function tick() {
  const d = new Date();
  $("#clock").textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  $("#date").textContent = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}
setInterval(tick, 15000); tick();
// is this copy of Pyrex behind GitHub? (Dec 10) The status line then offers "Update and restart"
let UPD = null;
async function checkUpd(fresh) { UPD = await jget("/api/pyrex/behind" + (fresh ? "?fresh" : "")).catch(() => null); if (UPD?.behind > 0 && S) render(); }   // show the button now, not at the next state change
checkUpd(); setInterval(checkUpd, 30 * 60e3);

// ---------- state ----------
async function load(fresh = false) {
  let got = null;
  try { got = await jget("/api/state" + (fresh ? "?fresh=1" : "")); }
  catch { S = null; $("#statusline").innerHTML = '<span class="hot">Can\'t reach the Pyrex bridge. Start it from the Pyrex shortcut.</span>'; setState("error"); return; }
  // an answer without the state (an older bridge from before an update, or a refused token): say what to do, don't half-draw
  if (!got || !Array.isArray(got.skills)) { S = null; $("#statusline").innerHTML = NEEDS_RESTART; return; }
  S = got;
  for (const j of S.jobs || []) jobs.set(j.id, j);
  render();
}

const TIERTIP = { T0: "T0: reads only", T1: "T1: writes only in the vault", T2: "T2: changes plans or repos; waits for your Approve in Guarded mode", T3: "T3: Pyrex never runs it; it prepares and stops" };
// the businesses by the names the owner uses (repo keys stay underneath)
const BIZNAME = { websites: "Website creation", marketing: "Marketing agency", "e-commerce": "E-commerce", clipping: "Clipping", "r-d": "R&D", "3d-model-house-tour": "3D House Tours", hq: "HQ", pyrex: "Pyrex itself", "skills-library": "Skills library" };
// the starter edition names its person's own projects
const bizName = (k) => (S && S.profile && (S.profile.projects.find(p => p.key === k) || {}).name) || (S && S.edition === "starter" ? (k === "pyrex" ? "Pyrex itself" : k) : BIZNAME[k] || k);
// Focus: the business Pyrex is working on. New terminals open in its repo, business skills offer it first,
// and opening a business in the Watchfire sets it. Saved per browser.
let focus = (() => { try { return localStorage.getItem("pyrex.focus") || "pyrex"; } catch { return "pyrex"; } })();
function setFocus(k, quiet) {
  if (!k || k === focus || (S && !S.repos.some(r => r.key === k && r.present))) return;
  focus = k; localStorageSet("pyrex.focus", k);
  const sel = $("#termrepo"); if ([...sel.options].some(o => o.value === k)) sel.value = k;
  if (S) render();
  if (!quiet) addMsg(`Focus: ${bizName(k)}. New terminals open in its folder, and business skills start with it.`, "pyrex");
}

function vital(label, value, note, hot, extra = {}) {
  const v = value == null || value === "" ? "—" : value;
  const delta = extra.delta ? `<span class="delta ${extra.delta.cls || ""}">${esc(extra.delta.text)}</span>` : "";
  // the little bar meter is a picture; its real numbers go in the tooltip and in text for screen readers (dataviz: a chart's values must not be colour or shape alone)
  const perDay = extra.series && extra.series.length ? "Per day, oldest to newest: " + extra.series.join(", ") : "";
  const tip = [extra.title, note, perDay].filter(Boolean).join(" · ");
  return `<div class="vital ${extra.cls || ""}" ${tip ? `title="${esc(tip)}"` : ""}><div class="row"><span>${esc(label)}</span>${delta}</div><b class="${hot ? "hot" : ""}">${esc(v)}</b>${extra.series ? spark(extra.series) + `<span class="sr">${esc(perDay)}</span>` : ""}${note ? `<small>${esc(note)}</small>` : ""}</div>`;
}
// a column meter from real daily counts, one column a day, built of segments like a film HUD's level bars
// (no smoothing, no invented points; an empty day shows only its floor tick; today is the amber column)
function spark(vals) {
  if (!vals || !vals.length) return "";
  const n = vals.length, rows = 6, max = Math.max(1, ...vals), cw = 100 / n, gap = Math.min(2.2, cw * .28), sh = 24 / rows;
  let out = "";
  vals.forEach((v, i) => {
    const lit = v > 0 ? Math.max(1, Math.round(v / max * rows)) : 0, x = (i * cw + gap / 2).toFixed(2), w = (cw - gap).toFixed(2), today = i === n - 1;
    out += `<rect class="floor" x="${x}" y="23.2" width="${w}" height=".8"/>`;
    for (let r = 0; r < lit; r++) out += `<rect class="${today ? "seg now" : "seg"}" x="${x}" y="${(24 - (r + 1) * sh + .5).toFixed(2)}" width="${w}" height="${(sh - 1).toFixed(2)}"/>`;
  });
  return `<svg class="spark bars" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
}
const fmtTok = (n) => n == null ? "—" : n >= 1e9 ? (n / 1e9).toFixed(1) + "B" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n);
function ago(iso) {
  const ms = Date.now() - Date.parse(iso || ""); if (!(ms >= 0)) return "";
  const m = Math.round(ms / 6e4); if (m < 1) return "now"; if (m < 60) return m + "m"; const h = Math.round(m / 60); if (h < 48) return h + "h"; return Math.round(h / 24) + "d";
}

function render() {
  document.body.dataset.engine = S.engine || "claude"; document.body.dataset.mode = S.mode || "guarded";
  const v = S.vitals;
  renderView();
  for (const b of document.querySelectorAll(".engine button[data-engine]")) {
    b.disabled = !S.engines[b.dataset.engine];
    b.title = S.engines[b.dataset.engine] ? "" : `${b.dataset.engine === "codex" ? "Codex" : "Claude Code"} isn't installed on this PC`;
  }
  const running = [...jobs.values()].filter(j => j.status === "running").length;
  $("#statusline").innerHTML = [
    `<b>${S.engines.claude ? "CLAUDE CODE READY" : "CLAUDE CODE MISSING"}</b>`,
    `${running} RUNNING`, `${v.requestsToday} RECEIPTS TODAY`,
    `MIC: ${({ groq: "GROQ WHISPER", whisper: "LOCAL WHISPER" })[S.voice && S.voice.sttVia] || "BROWSER"}`,
    `VOICE: ${({ gemini: "GEMINI", kokoro: "KOKORO" })[S.voice && S.voice.ttsVia] || "WINDOWS"}`,
    `FOCUS: <b>${esc(bizName(focus).toUpperCase())}</b>`,
    S.mode === "trusted" ? '<span class="hot">TRUSTED</span>' : "GUARDED"
  ].join("  ·  ");
  // the page and the bridge are from different updates: say so, and restart from here when the bridge can
  if (S.build !== HUD_BUILD) $("#statusline").innerHTML = `<span class="hot">PYREX WAS UPDATED · RESTART IT TO LOAD EVERYTHING</span>  ·  ` +
    (S.build ? `<button type="button" class="mini" data-restart>Restart Pyrex</button>` : `double-click <b>Stop Pyrex</b>, then <b>Start Pyrex</b>`);

  // edited files here block a plain update, so the button says what it will really do (and still does after a redraw)
  const aside = UPD && (UPD.dirty || UPD.needsKeep);
  const upBtn = (label) => `<button type="button" class="mini" data-pyupdate${aside ? ` data-keep="1" title="${esc("Edited on this PC: " + (UPD.files || []).join(", "))}"` : ""}>${aside ? "Update and keep my edits aside" : label}</button>`;
  if (UPD && UPD.behind > 0 && S.build === HUD_BUILD) $("#statusline").innerHTML += `  ·  <span class="hot">PYREX UPDATE READY (${UPD.behind} change${UPD.behind > 1 ? "s" : ""})</span> ${upBtn("Update and restart")}`;
  else if (UPD && UPD.behind > 0) $("#statusline").innerHTML += `  ·  ${upBtn("Update first")}`;

  const sr = S.series || {}, tk = S.tokens || {};
  const diff = v.commits7 != null && sr.commitsPrev != null ? v.commits7 - sr.commitsPrev : null;
  const before = [...document.querySelectorAll("#vitals .vital b")].map(b => b.textContent);
  queueMicrotask(() => document.querySelectorAll("#vitals .vital b").forEach((b, i) => { if (before.length && before[i] !== b.textContent) { b.classList.remove("ticked"); void b.offsetWidth; b.classList.add("ticked"); } }));
  $("#vitals").innerHTML = [
    // (Dec 7) no "Waiting on you" tile: the Waiting on you panel right below already counts and lists them
    vital("Commits, 7d", v.commits7, "every business repo, job-finder excluded", false,
      { series: sr.commits, delta: diff == null ? null : { text: (diff >= 0 ? "▲" : "▼") + Math.abs(diff) + " wk/wk", cls: diff >= 0 ? "up" : "down" }, title: "Commits per day for the last 7 days (git log)" }),
    vital("Runs today", v.runsToday, "skill runs in the vault receipts", false, { series: sr.runs, delta: sr.runs ? { text: sr.runs.reduce((a, b) => a + b, 0) + " this wk" } : null }),
    ...(v.extra ? v.extra.map(x => vital(x.label, x.value, x.source + (x.note ? " · " + x.note : ""), false, x.note ? { delta: { text: x.note, cls: "down" } } : {}))
      : [vital("Web Forge contacted", v.contacted, "from SESSION_LOG scoreboard"), vital("Library", `${v.libraryApproved} / ${v.libraryInbox}`, "approved / inbox")]),
    // the token tile only when Claude Code was actually used this week; otherwise it measures nothing (owner, Dec 7)
    tk.status === "ok" && (tk.d7 || tk.h5)
      ? vital("Claude Code tokens, last 5 h", fmtTok(tk.h5), `7 days: ${fmtTok(tk.d7)} fresh, ${fmtTok(tk.cacheRead7)} cache reads · from Claude Code's local logs`, false,
        { cls: "wide tokens", series: tk.series, delta: { text: tk.replies + " replies / 7d" }, title: "Input + output + newly cached tokens, counted from the usage numbers in ~/.claude/projects logs. Not your plan's % (that needs your sign-in token, which Pyrex doesn't read)." })
      : ""
  ].join("") + (S.missing.length ? `<small class="empty">Not read: ${esc(S.missing.join("; "))}</small>` : "");

  const dir = S.directives;
  $("#directives").innerHTML = dir && dir.items.length
    ? `<ul class="checks">${dir.items.map((d, i) => `<li><label><input type="checkbox" data-tick="${i}" ${d.done ? "checked" : ""}${dir.stale ? " disabled" : ""}><span>${esc(d.text)}</span></label></li>`).join("")}</ul>
       <p class="dim" style="margin:.6rem 0 0">${dir.stale ? "From " + esc(dir.date) + " (press Refresh for today) · " : ""}<button class="link" data-open="${esc(dir.file)}" type="button">open the plan</button></p>`
    : '<span class="empty">No plan yet today. Press Refresh to run “plan today”.</span>';
  $("#intel").innerHTML = S.intel && S.intel.length ? S.intel.map(t => `<li>${esc(t)}</li>`).join("") + (S.panels.intel ? `<li class="dim" style="list-style:none">${esc(S.panels.intel.date)} · <button class="link" data-open="${esc(S.panels.intel.file)}" type="button">open the brief</button></li>` : "")
    : '<li class="empty" style="list-style:none">No intel brief yet. Press Run.</li>';
  const mp = S.panels.morning;
  $("#morning").innerHTML = mp ? esc(firstLines(mp.text, 24)) + `\n<small class="dim">${esc(mp.date)} · <button class="link" data-open="${esc(mp.file)}" type="button">open</button></small>` : '<span class="empty">No morning page yet. Press Run.</span>';
  $("#waitcount").textContent = S.openItems.length ? String(S.openItems.length) : "";
  $("#waiting").innerHTML = S.openItems.length ? S.openItems.map(t => `<li>${esc(t)}</li>`).join("") : `<li class="empty">${S.edition === "starter" ? "Nothing waits on you." : "Nothing waiting in HQ."}</li>`;

  $("#pinned").innerHTML = S.skills.filter(s => s.pinned).slice(0, 10).map(s =>
    `<button type="button" data-skill="${esc(s.name)}" data-scope="${esc(s.scope)}" data-label="${esc(s.label)}" title="${esc(s.description)}">${esc(s.label)} <small title="${esc(TIERTIP[s.risk] || s.risk)}">${esc(s.risk)}</small></button>`).join("") || '<span class="empty">No skills found in .claude/skills.</span>';

  const sel = $("#termrepo");
  const order = ["pyrex", "websites", "marketing", "e-commerce", "clipping", "r-d", "3d-model-house-tour", "hq", "skills-library"];
  const present = S.repos.filter(r => r.present && r.key !== "job-finder" && !(S.edition === "owner" && r.key === "cozy")).sort((a, b) => (order.indexOf(a.key) + 99) % 99 - (order.indexOf(b.key) + 99) % 99);
  sel.innerHTML = present.map(r => `<option value="${esc(r.key)}"${r.key === focus ? " selected" : ""}>${esc(bizName(r.key))}</option>`).join("");
  if (!present.some(r => r.key === focus) && present[0]) { focus = present[0].key; sel.value = focus; }
  $("#mode").textContent = S.mode === "trusted" ? "Mode: Trusted" : "Mode: Guarded";
  renderJobs(); loadOutputs();
  if (S.edition === "starter" && window.pyrexStarter) window.pyrexStarter.render(S);
  if (S.tokens && S.tokens.status === "pending") setTimeout(() => load(), 5000);   // first token count is still running
}

function renderView() {
  document.body.dataset.view = view;
  const chat = view === "chat";
  const eng = S && S.engine === "codex" ? "Codex" : "Claude Code";
  for (const b of document.querySelectorAll(".engine button")) {
    b.setAttribute("aria-pressed", String(chat ? b.dataset.view === "chat" : (S && b.dataset.engine === S.engine)));
  }
  $("#enginelabel").textContent = chat ? "Claude · a normal conversation, with web search" : `Core · ${eng} mode`;
  $("#newchat").hidden = !chat;
  $("#convo").hidden = chat; $("#chat").hidden = !chat;
  $("#q").placeholder = chat ? "Message Claude…" : "Ask or command Pyrex… (try “what's waiting on me”, “run morning page”)";
}

const firstLines = (t, n) => (t || "").split(/\r?\n/).filter(l => l.trim() && !/^#\s/.test(l)).slice(0, n).join("\n").replace(/\*\*/g, "");

async function loadOutputs() {
  const list = await jget("/api/vault/outputs").catch(() => []);
  $("#outputs").innerHTML = list.length ? list.slice(0, 8).map(o => `<li><button type="button" data-open="${esc(o.file)}">${esc(o.file.replace(/^outputs\//, ""))}</button><time datetime="${esc(o.mtime || "")}">${esc(ago(o.mtime))}</time></li>`).join("") : '<li class="empty">Nothing yet. Reports from skill runs land here.</li>';
}

// ---------- jobs dock ----------
function elapsed(j) {
  const a = Date.parse(j.started || j.created), b = j.ended ? Date.parse(j.ended) : Date.now();
  const s = Math.max(0, Math.round((b - a) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function renderJobs() {
  const list = [...jobs.values()].slice(-12).reverse();
  $("#jobs").innerHTML = list.length ? list.map(j => `<button type="button" class="chip ${esc(j.status)}" data-job="${esc(j.id)}"><i></i>${esc(j.label)}<time>${j.status === "running" || j.ended ? elapsed(j) : esc(j.status)}</time></button>`).join("")
    : '<span class="empty">No runs yet. Run a skill or open a terminal.</span>';
}
setInterval(() => { if ([...jobs.values()].some(j => j.status === "running")) renderJobs(); }, 1000);

function jobModal(j) {
  const ev = (j.events || []).map(e => e.kind === "tool" ? `→ ${e.name}` : e.text || "").filter(Boolean).join("\n");
  const actions = [];
  if (j.status === "waiting-approval") actions.push(`<button class="btn yes" data-approve="${j.id}" type="button">Approve and run</button>`, `<button class="btn" data-decline="${j.id}" type="button">Decline</button>`);
  if (j.status === "running") actions.push(`<button class="btn" data-cancel="${j.id}" type="button">Stop</button>`);
  if (j.status === "done") actions.push(`<button class="btn" data-open="${esc(j.outputFile)}" type="button">Open report</button>`, `<button class="btn" data-fix="${j.id}" type="button">Needed a fix</button>`);
  modal(j.label, `<p><span class="tier ${esc(j.risk)}">${esc(j.risk)}</span> ${esc(j.status)}${j.note ? " · " + esc(j.note) : ""}${j.cost ? ` · $${Number(j.cost).toFixed(3)}` : ""}${j.error ? `<br><span class="fix">${esc(j.error)}</span>` : ""}</p>
    <div class="log">${esc(ev || "No activity yet.")}</div><p>${actions.join(" ")}</p>`);
}

// ---------- events ----------
function connect() {
  const es = new EventSource("/api/events?t=" + encodeURIComponent(TOKEN));
  es.addEventListener("job", (e) => {
    const j = JSON.parse(e.data); const before = jobs.get(j.id); jobs.set(j.id, j); renderJobs();
    if (before && before.status !== j.status && ["done", "failed"].includes(j.status)) {
      say(`${j.label} ${j.status === "done" ? "is done. The report is in the vault." : "failed."}`, 3);
      load(true);
    }
    if ($("#modal").open && $("#modal").dataset.job === j.id) jobModal(j);
  });
  es.addEventListener("engine", () => load());
  es.addEventListener("listen", () => $("#mic").click());   // the global hotkey
  es.addEventListener("term", (e) => { const m = JSON.parse(e.data); const u = tabsUI.get(m.id); if (!u) return; if (m.d) { u.got = true; u.term.write(m.d); } if (m.exit != null) endTab(u, m.exit); });
  es.onerror = () => { setState("error"); setTimeout(() => { es.close(); connect(); load(); }, 4000); };
  es.addEventListener("hello", () => { if (document.body.dataset.state === "error") setState("idle"); });
}

// ---------- conversation ----------
function addMsg(text, who, tier, opts = {}) {
  const box = opts.box || $("#convo");
  const d = document.createElement("div"); d.className = "msg " + (who === "me" ? "me" : "") + (opts.md ? " md-msg" : "") + (opts.pending ? " pending" : "");
  d.innerHTML = (tier ? `<span class="tier">TIER ${tier}${tier === 1 ? " · RULES" : tier === 2 ? " · QUICK" : " · WORK"}</span>` : "") + (opts.md ? md(text) : esc(text));
  box.append(d); box.scrollTop = 1e9; return d;
}

// ---------- the Claude tab ----------
const chatLog = (() => { try { return JSON.parse(localStorageGet("pyrex.chat") || "[]"); } catch { return []; } })();
function saveChat() { localStorageSet("pyrex.chat", JSON.stringify(chatLog.slice(-60))); }
for (const m of chatLog) addMsg(m.text, m.who, 0, { box: $("#chat"), md: m.who !== "me" });
if (!chatLog.length) addMsg("This is a normal Claude conversation. It can search the web; it can't see or change your files. Pyrex's skills stay on the Claude Code tab.", "pyrex", 0, { box: $("#chat") });
let chatBusy = false;
async function sendChat(text, via = "typed") {
  text = text.trim(); if (!text || chatBusy) return;
  chatBusy = true;
  addMsg(text, "me", 0, { box: $("#chat") }); chatLog.push({ who: "me", text }); saveChat();
  const wait = addMsg("Claude is thinking", "pyrex", 0, { box: $("#chat"), pending: true }); setState("working");
  try {
    const r = await jpost("/api/chat", { text, via });
    wait.remove(); setState("idle");
    const answer = (r.text || r.error || "No answer.") + (r.backup ? `\n\n*Answered by ${r.backup}, the backup: Claude couldn't be reached.*` : "");
    addMsg(answer, "pyrex", 0, { box: $("#chat"), md: true }); chatLog.push({ who: "claude", text: answer }); saveChat();
    if (speakOn) await speak(plain(answer));
  } catch { wait.remove(); setState("error"); addMsg("The bridge didn't answer. Is Pyrex still running?", "pyrex", 0, { box: $("#chat") }); }
  finally { chatBusy = false; }
}
const plain = (t) => String(t).replace(/```[\s\S]*?```/g, " (code) ").replace(/[*_`#>|]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").slice(0, 1500);
$("#newchat").addEventListener("click", async () => {
  await jpost("/api/chat", { reset: true }).catch(() => {});
  chatLog.length = 0; saveChat(); $("#chat").innerHTML = "";
  addMsg("New conversation.", "pyrex", 0, { box: $("#chat") });
});
// The conversation Pyrex remembers: the last few exchanges go with each question, so "and the agency?" works.
const talk = [];
// Talk back: when you speak to Pyrex it answers aloud (Settings → Voice); typed questions follow the speaker button.
async function say(text, tier, via) {
  addMsg(text, "pyrex", tier);
  if (speakOn || (via === "voice" && look("talkBack") !== "off")) await speak(text);
}
// When Pyrex proposes to record something, it shows a card: only your Confirm writes it (through the same endpoints as the forms).
function proposeCard(p) {
  const d = addMsg("", "pyrex"); d.classList.add("propose");
  if (/^(profile\.set|project\.add|project\.update|note\.add)$/.test(p.action)) return window.pyrexStarter && window.pyrexStarter.card(d, p);
  if (p.action === "session.send") {   // continue or direct a business's Claude Code session: only Confirm sends it (the phone and the Forge's message box do the same)
    d.innerHTML = `<b>Send this to Claude Code?</b><p>Tell ${esc(bizName(p.biz))}'s session: ${esc(p.text)}</p><div><button type="button" class="btn yes" data-pyes>Confirm</button> <button type="button" class="btn" data-pno>Cancel</button></div>`;
    d.querySelector("[data-pno]").onclick = () => { d.innerHTML = '<span class="dim">Cancelled. Nothing was sent.</span>'; };
    d.querySelector("[data-pyes]").onclick = async () => { const r = await jpost("/api/forge/send", { repo: p.biz, text: p.text, via: "PC card" }).catch(() => ({ ok: false, error: "Couldn't reach the bridge." }));
      d.innerHTML = r.ok ? `<span class="ok">${r.started ? "Started a new Claude Code session and sent it." : "Sent to the running session."}</span>` : `<span class="fix">${esc(r.error || "That didn't send.")}</span>`; };
    return;
  }
  const name = bizName(p.biz), it = p.item || {};
  const lines = p.action === "order.add" ? [`Work order for ${name}: ${it.text || ""}`]
    : p.action === "crm.move" ? [`${p.name} → ${it.stage} (${name})`]
    : p.action === "money.add" ? [`${name}: ${it.dir === "out" ? "money out" : "money in"} $${Number(it.amount || 0).toLocaleString("en-CA")} · ${it.category || ""}${it.who ? " · " + it.who : ""}${it.recurring ? " · monthly" : ""}`, it.date || ""]
    : [`${name}: ${it.name || ""}${it.stage ? " · " + it.stage : ""}`, Object.entries(it).filter(([k]) => !["name", "stage"].includes(k)).map(([k, v]) => `${k}: ${v}`).join(" · ")];
  d.innerHTML = `<b>Record this?</b><p>${lines.filter(Boolean).map(esc).join("<br>")}</p><div><button type="button" class="btn yes" data-pyes>Confirm</button> <button type="button" class="btn" data-pno>Cancel</button></div>`;
  d.querySelector("[data-pno]").onclick = () => { d.innerHTML = '<span class="dim">Cancelled. Nothing was recorded.</span>'; };
  d.querySelector("[data-pyes]").onclick = async () => {
    const r = p.action === "order.add" ? await jpost("/api/forge/orders", { action: "add", biz: p.biz, text: it.text })
      : p.action === "crm.move" ? await jpost(`/api/books/${p.biz}`, { kind: "crm", action: "update", id: p.id, item: it })
      : await jpost(`/api/books/${p.biz}`, { kind: p.action === "money.add" ? "money" : "crm", action: "add", item: it });
    d.innerHTML = r.ok ? `<span class="ok">Recorded in ${esc(name)}.</span>` : `<span class="fix">${esc(r.error || "That didn't save.")}</span>`;
    if (r.ok && speakOn) speak("Done.");
  };
}
async function speak(text) {
  setState("speaking");
  try {
    if (S && S.voice && S.voice.tts) {
      const r = await api("/api/voice/tts", { text });
      if (r.ok) { const url = URL.createObjectURL(await r.blob()); const a = new Audio(url); meter(a); await new Promise(res => { a.onended = res; a.onerror = res; a.play().catch(res); }); URL.revokeObjectURL(url); setState("idle"); return; }
    }
    if ("speechSynthesis" in window) await new Promise(res => { const u = new SpeechSynthesisUtterance(text.replace(/\n/g, ". ")); u.rate = 1.05; u.onend = res; u.onerror = res; speechSynthesis.speak(u); });
  } finally { setState("idle"); stopMeter(); }
}

// ---------- audio level for the core (mic or Pyrex's voice) ----------
let actx = null, meterStop = null;
function meter(src) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const node = src instanceof MediaStream ? actx.createMediaStreamSource(src) : actx.createMediaElementSource(src);
    const an = actx.createAnalyser(); an.fftSize = 512; node.connect(an);
    if (!(src instanceof MediaStream)) an.connect(actx.destination);
    const buf = new Uint8Array(an.fftSize); let on = true;
    const step = () => { if (!on) return; an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
      window.pyrexLevel = Math.min(1, Math.sqrt(sum / buf.length) * 4); requestAnimationFrame(step); };
    stopMeter(); meterStop = () => { on = false; try { node.disconnect(); } catch {} window.pyrexLevel = 0; }; step();
  } catch { /* the core falls back to its own pulse */ }
}
function stopMeter() { if (meterStop) meterStop(); meterStop = null; window.pyrexLevel = 0; }
// "switch to workstation", "open e-commerce", "main page": handled here, instantly, in either tab
const NAV_BIZ = [[/e-?commerce|shop ?#?1|the (store|shop)/i, "e-commerce"], [/marketing|agency/i, "marketing"], [/web ?forge|websites?|website creation/i, "websites"],
  [/clipping|clips/i, "clipping"], [/3 ?d (house )?tours?|house tours?|virtual tours?|3d model house/i, "3d-model-house-tour"], [/r ?(&|and) ?d\b|research/i, "r-d"], [/happy paws/i, "happy-paws"], [/ai influencer|influencer/i, "ai-influencer"]];
function navigate(text) {
  const t = String(text || "").trim().toLowerCase().replace(/[.!?]+$/, "");
  if (!window.pyrexWS) return false;
  // Dec 10: a long sentence that merely mentions "forge" or "go back" is a request, not a page change. Only short commands navigate (the Lantern's "find a skill for ..." below keeps its own longer pattern).
  const shortCmd = t.split(/\s+/).length <= 8;
  if (shortCmd && /^(go )?(back|home)$|\b(main page|main screen|home screen|(the )?hearth|back to (the )?main|close (the )?(workstation|watch ?fire|forge|amaterasu|brain|map|lantern|skill finder))\b/.test(t)) { if (window.pyrexLantern && window.pyrexLantern.isOpen()) { window.pyrexLantern.close(); return true; } if (window.pyrexForge && window.pyrexForge.isOpen()) window.pyrexForge.close(); else if (window.pyrexBrain && window.pyrexBrain.isOpen()) window.pyrexBrain.close(); else window.pyrexWS.close(); return true; }
  if (shortCmd && /\b(amaterasu|ama ?terasu|black flame|(the |your )?brain|memory (map|graph)|knowledge (map|graph))\b/.test(t) && /\b(switch|open|go|show|take|pull|enter)\b|^(amaterasu|the brain)$/.test(t)) { if (window.pyrexBrain) window.pyrexBrain.open(); return true; }
  // the Lantern: "find a skill for product photos" opens it and searches; "open the lantern" just opens it
  { const f = /^(?:pyrex,? )?(?:can you )?(?:find|hunt for|look for|search for|get) (?:me )?(?:a |an |some )?(?:new )?(?:claude )?(?:skills?|plugins?|mcp(?: servers?)?|tools?) (?:for|to|that|which|about|on) (.{3,120})$/.exec(t) || /^(?:pyrex,? )?search (?:the )?(?:lantern|skills?) for (.{3,120})$/.exec(t);
    if (f && window.pyrexLantern) { window.pyrexLantern.open(f[1]); return true; } }
  if (shortCmd && /\b(the )?lantern\b|\bskill ?finder\b/.test(t) && /\b(switch|open|go|show|take|pull|enter)\b|^(the )?(lantern|skill ?finder)$/.test(t)) { if (window.pyrexLantern) window.pyrexLantern.open(); return true; }
  if (shortCmd && /\b(the )?forge\b|\bworkshop\b/.test(t) && /\b(switch|open|go|show|take|pull|enter)\b|^(the )?forge$/.test(t)) { if (window.pyrexForge) window.pyrexForge.open(); return true; }
  const m = !shortCmd ? null : /^(?:pyrex,? )?(?:open|show( me)?|go to|switch to|take me to|pull up)\s+(?:the\s+)?(.+?)(?:\s+(?:tab|page|business))?$/.exec(t);
  if (m && S && S.profile) { for (const x of S.profile.projects) if (m[2].includes(x.name.toLowerCase())) { window.pyrexWS.open(x.key); return true; } }   // the starter edition's own projects
  else if (m) { for (const [re, key] of NAV_BIZ) if (re.test(m[2]) && !/workstation|watch ?fire/.test(m[2])) { window.pyrexWS.open(key); return true; } }
  if (shortCmd && /\bwork ?station\b|\bwatch ?fire\b/.test(t) && /\b(switch|open|go|show|take|pull)\b|^(the )?(work ?station|watch ?fire)$/.test(t)) { window.pyrexWS.open(); return true; }
  return false;
}
async function ask(text, via = "typed") {
  if (navigate(text)) { addMsg(text, "me"); return; }
  if (view === "chat") return sendChat(text, via);
  text = text.trim(); if (!text) return;
  addMsg(text, "me"); setState("working");
  talk.push({ who: "you", text }); talk.splice(0, Math.max(0, talk.length - 12));
  try { const r = await jpost("/api/ask", { text, via, history: talk.slice(0, -1) }); setState("idle");
    talk.push({ who: "pyrex", text: r.text || "" });
    if (S && S.edition === "starter" && window.pyrexStarter) window.pyrexStarter.afterTurn(talk);
    await say(r.text, r.tier, via); if (r.proposal) proposeCard(r.proposal); if (r.blueprint && window.pyrexBuild) window.pyrexBuild.card(addMsg("", "pyrex"), r.blueprint); if (r.job) { jobs.set(r.job.id, r.job); renderJobs(); } if (r.file) openFile(r.file); }
  catch { setState("error"); addMsg("The bridge didn't answer. Is Pyrex still running?", "pyrex"); }
}
$("#ask").addEventListener("submit", (e) => { e.preventDefault(); const q = $("#q"); ask(q.value); q.value = ""; });

// ---------- voice in ----------
let rec = null, chunks = [], recog = null, vad = null, cancelled = false;
// Auto-send on a pause: once speech is heard, 1.3 s of quiet ends the recording. Nothing heard in 8 s
// cancels; 45 s is the most one request can run. Esc cancels at any time.
function watchSilence() {
  clearInterval(vad); const t0 = Date.now(); let heard = false, quietAt = 0;
  vad = setInterval(() => {
    const lvl = window.pyrexLevel || 0, now = Date.now();
    if (lvl > 0.08) { heard = true; quietAt = 0; } else if (heard && !quietAt) quietAt = now;
    if ((heard && quietAt && now - quietAt > 1300) || now - t0 > 45000) { clearInterval(vad); stopListening(); }
    else if (!heard && now - t0 > 8000) { clearInterval(vad); cancelListening("I didn't hear anything."); }
  }, 100);
}
function cancelListening(why) {
  clearInterval(vad); cancelled = true;
  if (rec && rec.state === "recording") { rec.stop(); rec = null; }
  if (recog) { try { recog.abort(); } catch {} recog = null; }
  $("#mic").setAttribute("aria-pressed", "false"); stopMeter(); setState("idle");
  if (why) addMsg(why, "pyrex", 0, view === "chat" ? { box: $("#chat") } : {});
}
// Mute (owner, Dec 4): Pyrex stops listening entirely (no wake word, no mic, no hotkey) until unmuted. Kept across restarts.
const muted = () => localStorageGet("pyrex.muted") === "1";
function setMute(on) {
  localStorageSet("pyrex.muted", on ? "1" : "0"); $("#mute").setAttribute("aria-pressed", String(on)); document.body.classList.toggle("muted", on);
  if (on) { if ($("#mic").getAttribute("aria-pressed") === "true") cancelListening("Muted."); if (window.pyrexPresence) window.pyrexPresence.stopWake(); }
  else if (window.pyrexPresence && look("wake") !== "off") window.pyrexPresence.startWake();
}
$("#mute").addEventListener("click", () => { const on = !muted(); setMute(on); addMsg(on ? "Muted. I'm not listening until you press the mute button again." : "Listening again.", "pyrex"); });
async function startListening() {
  if (muted()) { addMsg("I'm muted. Press the mute button (beside the mic) to let me listen.", "pyrex"); return; }
  setState("listening"); $("#mic").setAttribute("aria-pressed", "true"); cancelled = false;
  if (S && S.voice && S.voice.stt && navigator.mediaDevices) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = rec = new MediaRecorder(stream); chunks = []; meter(stream); watchSilence();
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach(t => t.stop()); stopMeter(); clearInterval(vad);
        if (cancelled) { cancelled = false; return; }
        setState("working");
        const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
        const out = await api("/api/voice/stt", blob).then(x => x.json()).catch(() => ({ ok: false }));   // (was named r too: it hid the recorder above)
        setState("idle"); if (out.ok && out.text) ask(out.text, "voice"); else addMsg("I didn't catch that." + (out.error ? " (" + out.error + ")" : ""), "pyrex");
      };
      r.start(); return;
    } catch (e) { addMsg(`The microphone didn't open (${e.name || "blocked"}), so I'm using the browser's speech instead.`, "pyrex"); }
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { stopListening(); addMsg("No speech input here: run the voice step of the installer for Whisper, or use Edge.", "pyrex"); return; }
  recog = new SR(); recog.lang = "en-CA"; recog.interimResults = false;
  recog.onresult = (e) => ask(e.results[0][0].transcript, "voice");
  recog.onend = () => stopListening(true);
  recog.onerror = (e) => { stopListening(true); if (e.error && !["no-speech", "aborted"].includes(e.error)) addMsg(`The microphone didn't start (${e.error}). Check that Windows lets this window use the microphone.`, "pyrex"); };
  recog.start();
}
function stopListening(quiet) {
  clearInterval(vad);
  $("#mic").setAttribute("aria-pressed", "false");
  if (rec && rec.state === "recording") { rec.stop(); rec = null; return; }
  if (recog) { try { recog.stop(); } catch {} recog = null; }
  if (!quiet || document.body.dataset.state === "listening") setState("idle");
}
$("#mic").addEventListener("click", () => $("#mic").getAttribute("aria-pressed") === "true" ? stopListening() : startListening());
$("#speak").setAttribute("aria-pressed", String(speakOn));
$("#speak").addEventListener("click", () => {
  speakOn = !speakOn; localStorageSet("pyrex.speak", speakOn ? "1" : "0"); $("#speak").setAttribute("aria-pressed", String(speakOn));
  if (!speakOn && "speechSynthesis" in window) speechSynthesis.cancel();
  const via = S && S.voice && S.voice.ttsVia === "gemini" ? "the Gemini voice" : S && S.voice && S.voice.ttsVia === "kokoro" ? "Kokoro" : "a Windows voice";
  addMsg(speakOn ? `Speaking on: Pyrex reads its answers aloud with ${via}.` : "Speaking off: answers show here only.", "pyrex");
  if (speakOn) speak("Speaking on.");
});
// Talk: Ctrl+Space or Ctrl+Alt+J in this window, Ctrl+Alt+J anywhere in Windows (the hotkey helper). Esc cancels.
document.addEventListener("keydown", (e) => {
  if (e.target.closest && e.target.closest("#termdrawer")) return;   // keys typed in a terminal belong to it
  if ((e.ctrlKey && e.code === "Space") || (e.ctrlKey && e.altKey && e.code === "KeyJ")) { e.preventDefault(); $("#mic").click(); }
  else if (e.key === "Escape" && $("#mic").getAttribute("aria-pressed") === "true") { e.preventDefault(); cancelListening("Cancelled."); }
});

// ---------- modal + markdown ----------
function modal(title, html, jobId) { $("#mtitle").textContent = title; $("#mbody").innerHTML = html; $("#modal").dataset.job = jobId || ""; delete $("#modal").dataset.kind; if (!$("#modal").open) $("#modal").showModal(); }
$("#mclose").addEventListener("click", () => $("#modal").close());
window.pyrexMD = (src) => md(src);   // the Studio shows markdown files the same way as reports
function md(src) {
  const lines = String(src || "").replace(/^---[\s\S]*?\n---\n/, "").split(/\r?\n/); let out = "", list = null, para = [];
  const inline = (t) => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const flush = () => { if (para.length) { out += `<p>${inline(para.join(" "))}</p>`; para = []; } if (list) { out += `</${list}>`; list = null; } };
  for (const l of lines) {
    let m;
    if ((m = /^(#{1,3})\s+(.*)/.exec(l))) { flush(); out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; }
    else if ((m = /^\s*[-*]\s+(.*)/.exec(l))) { if (para.length) { out += `<p>${inline(para.join(" "))}</p>`; para = []; } if (list !== "ul") { if (list) out += `</${list}>`; out += "<ul>"; list = "ul"; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = /^\s*\d+\.\s+(.*)/.exec(l))) { if (para.length) { out += `<p>${inline(para.join(" "))}</p>`; para = []; } if (list !== "ol") { if (list) out += `</${list}>`; out += "<ol>"; list = "ol"; } out += `<li>${inline(m[1])}</li>`; }
    else if (!l.trim()) flush();
    else if (/^\|/.test(l)) { flush(); out += `<pre class="log">${esc(l)}</pre>`; }
    else para.push(l);
  }
  flush(); return `<div class="md">${out}</div>`;
}
async function openFile(rel) {
  const r = await api("/api/vault/file?path=" + encodeURIComponent(rel));
  modal(rel.replace(/^outputs\//, ""), r.ok ? md(await r.text()) : '<p class="empty">That file isn\'t in the vault.</p>');
}

// ---------- skills browser, training, company map ----------
function skillCard(s) {
  const needsRepo = s.scope === "business";
  const repos = S.repos.filter(r => r.present && r.key !== "job-finder");
  return `<div class="skill"><b>${esc(s.label)} <span class="tier ${esc(s.risk)}">${esc(s.risk)}</span></b><p>${esc(s.description)}</p>
    <span class="meta">${esc(s.name)}${s.scope !== "pyrex" && s.scope !== "business" ? " · runs in " + esc(s.scope) : ""}</span>
    <div>${needsRepo ? `<select data-for="${esc(s.name)}" aria-label="Business">${repos.map(r => `<option>${esc(r.key)}</option>`).join("")}</select> ` : ""}
    <button class="btn" type="button" data-skill="${esc(s.name)}" data-scope="${esc(s.scope)}">${s.risk === "T3" ? "Prepare" : "Run"}</button></div></div>`;
}
// the skills library, sorted by what each skill is for (owner, Dec 9): General, Security, this business's own, what also helps it
// (more than it needs), then everything that belongs to other businesses, folded away. Any new skill is sorted by its words.
const libRow = (x, scope, cats) => `<label class="corerow lib" data-libname="${esc(x.name)}"><span><b>${esc(x.name)}</b><small>${esc(x.description)}</small>${x.paid ? `<em class="caution">Paid: ${esc(x.paid)}</em>` : ""}${x.on && x.scan ? `<em class="${x.scan.verdict}">${esc(x.scan.summary)}</em>` : ""}${(x.usedIn || []).filter(k => k !== scope).length ? `<small class="dim">also on for: ${esc((x.usedIn || []).filter(k => k !== scope).join(", "))}</small>` : ""}${x.offLocal ? `<small class="dim">switched off here on this PC (its repo still lists it)</small>` : ""}
    <small class="dim">Sorted under <select data-libmove="${esc(x.name)}" aria-label="Category of ${esc(x.name)}">${cats.map(c => `<option value="${esc(c.key)}"${c.key === x.cat.home ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select>${x.cat.by === "you" ? " (your choice)" : ""}</small></span>${x.core ? `<span class="dim">core · always installed</span>` : `<span class="tog"><input type="checkbox" data-libset="${esc(x.name)}" ${x.on || x.viaRepo ? "checked" : ""}><i></i></span>`}</label>`;
function libGroups(L, scope, label) {
  const sets = L.sets || [], cats = L.categories || [], by = (f) => sets.filter(f), row = (x) => libRow(x, scope, cats);
  const isOn = (x) => x.on || x.viaRepo || x.core;
  const sec = (title, list, open = false) => list.length ? `<details class="libgrp" ${open ? "open" : ""}><summary><b>${esc(title)}</b> <small class="dim">${list.length}${list.some(isOn) ? ` · ${list.filter(isOn).length} on` : ""}</small></summary><div class="corelist">${list.map(row).join("")}</div></details>` : "";
  const home = (k) => by(x => x.cat.home === k), biz = scope !== "pyrex";
  const mine = biz ? home(scope) : [], also = biz ? by(x => x.cat.home !== scope && x.cat.home !== "general" && x.cat.home !== "security" && (x.cat.also || []).includes(scope)) : [];
  const used = new Set([...home("general"), ...home("security"), ...mine, ...also].map(x => x.name));
  const others = cats.filter(c => !["general", "security", scope].includes(c.key)).map(c => sec(`Belongs to ${c.label}`, home(c.key).filter(x => !used.has(x.name)))).join("");
  const first = mine.length ? "mine" : "general";   // one group open so the page opens short; the rest are one line each
  return (biz ? sec(`${label}: fits best`, mine, first === "mine") : "") + sec("General · every business", home("general"), first === "general") + sec("Security · every business", home("security")) + (biz ? sec(`${label}: also helps, but more than it needs`, also) : "") + others;
}
// Browse all skills (owner, Dec 9: "cramped… I hate how much I have to keep scrolling"): a side rail picks what to look at (the
// skills Pyrex can run, the core skills, or one business's library) and the right side shows only that. Set up is there for every business.
const SKORDER = ["pyrex", "websites", "marketing", "e-commerce", "clipping", "r-d", "3d-model-house-tour", "job-finder", "hq", "skills-library"];
$("#browse").addEventListener("click", () => { if (needS("All skills")) return;
  modal("All skills", `<div class="skb"><nav class="skrail" aria-label="Skills"></nav><section class="skpane" aria-label="Skills list"><p class="dim skbody">Loading…</p></section></div>`);
  $("#modal").dataset.kind = "skills";
  const box = $("#mbody .skb"), rail = box.querySelector(".skrail"), pane = box.querySelector(".skpane");
  let scope = window.__skillScope || "pyrex", page = "lib", L = null, coreList = [], q = "", note = null;
  window.__skillScope = scope;
  // which control has focus, so a redraw puts it back (a keyboard user isn't thrown to the top of the window)
  const keyOf = (el) => !el || !box.contains(el) ? "" : el.id ? "#" + el.id : el.dataset.skpage ? `[data-skpage="${el.dataset.skpage}"]${el.dataset.skscope ? `[data-skscope="${el.dataset.skscope}"]` : ""}` : el.dataset.libset ? `[data-libset="${el.dataset.libset}"]` : el.dataset.core ? `[data-core="${el.dataset.core}"]` : el.dataset.setupscope !== undefined ? "[data-setupscope]" : el.dataset.skselect !== undefined ? "[data-skselect]" : "";
  const drawRail = () => {
    const sc = ((L && L.scopes) || []).slice().sort((a, b) => (SKORDER.indexOf(a.key) + 1 || 99) - (SKORDER.indexOf(b.key) + 1 || 99));
    const item = (pg, sk, label, n, todo) => `<button type="button" class="skitem" data-skpage="${pg}"${sk ? ` data-skscope="${esc(sk)}"` : ""} aria-current="${pg === page && (pg !== "lib" || sk === scope) ? "true" : "false"}"><span>${esc(label)}</span>${todo ? `<i class="todo" title="${todo} more for Set up" aria-label="${todo} more to set up">+${todo}</i>` : ""}<small aria-label="${n} on">${n}</small></button>`;
    const opts = [["run", "", "Skills you can run"], ["core", "", "Core skills"], ...sc.map(x => ["lib", x.key, x.label + (x.todo ? ` (+${x.todo} to set up)` : "")])];
    const pick = `<label class="skpick"><span class="sr">Show</span><select data-skselect aria-label="Show">${opts.map(([pg, sk, lb]) => `<option value="${pg}|${esc(sk)}"${pg === page && (pg !== "lib" || sk === scope) ? " selected" : ""}>${esc(lb)}</option>`).join("")}</select></label>`;
    rail.innerHTML = pick + `<h4>Pyrex</h4>${item("run", "", "Skills you can run", S.skills.length)}${item("core", "", "Core skills", coreList.length)}
      <h4>Skills library${L ? ` <small>${L.count} sets</small>` : ""}</h4><p class="skhelp">Turned on for one business at a time.</p>${sc.map(x => item("lib", x.key, x.label, x.count + x.viaRepo, x.todo)).join("")}`;
  };
  const head = (title, meta, tools = "") => `<header class="skhead"><div><h3>${esc(title)}</h3><p class="dim">${meta}</p></div><div class="tools"><input class="search" id="sfilter" placeholder="Filter…" aria-label="Filter this list" value="${esc(q)}" autocomplete="off">${tools}</div></header>`;
  const drawRun = () => { pane.innerHTML = head("Skills you can run", `${S.skills.length} skills. T0–T1 run straight away; T2 waits for your Approve (in Guarded mode); T3 (send, post, spend, sign up, deploy, delete) is never run by Pyrex.`) +
    `<div class="skbody"><div class="skills-list" id="slist">${S.skills.map(skillCard).join("")}</div><p class="skfoot"><button type="button" class="btn" data-openlib>Open the whole skills library</button> <span class="dim">every approved skill, the inbox, and which business uses which. Skills live in <code>.claude/skills/</code>.</span></p></div>`; };
  const drawCore = () => { pane.innerHTML = head("Core skills", "Always installed in every Pyrex. Switch any off and Claude never picks it up by itself.") +
    `<div class="skbody"><div class="corelist">${coreList.map(c => `<label class="corerow"><span><b>${esc(c.name)}</b><small>${esc(c.description)}</small></span><span class="tog"><input type="checkbox" data-core="${esc(c.name)}" ${c.on ? "checked" : ""}><i></i></span></label>`).join("")}</div></div>`; };
  const drawLib = () => {
    const sets = L.sets || [], on = sets.filter(x => x.on).length, viaR = sets.filter(x => x.viaRepo).length, pr = L.profile || { add: [], off: [] };
    const cur = (L.scopes || []).find(x => x.key === scope) || { label: scope }, addTodo = pr.add.filter(a => a.state === "todo"), offAll = pr.off || [], offTodo = offAll.filter(a => a.state === "todo"), todo = addTodo.length + offTodo.length;
    const mark = (st) => st === "have" ? ["✓", "is on"] : st === "todo" ? ["○", "will be turned on"] : ["–", "is not in your library"];
    const setup = pr.add.length || offAll.length ? `<section class="setup ${todo ? "todo" : "done"}" aria-label="Set up ${esc(cur.label)}">
      <div class="setuptop">${todo ? `<button type="button" class="btn yes" data-setupscope>Set up ${esc(cur.label)}</button><span>${[addTodo.length ? `turn on ${addTodo.length}` : "", offTodo.length ? `turn off ${offTodo.length}` : ""].filter(Boolean).join(", ")}. Each one is checked first.</span>` : `<b>✓ ${esc(cur.label)} is set up</b><span class="dim">everything on its list is in place</span><button type="button" class="mini" data-setupscope>Check again</button>`}</div>
      ${pr.add.length ? `<details class="setupdet"${matchMedia("(max-width: 760px)").matches ? "" : " open"}><summary>What's on its list <small class="dim">${pr.add.length}${addTodo.length ? ` · ${addTodo.length} to do` : ""}</small></summary><ul class="setuplist">${pr.add.map(a => { const [g, t] = mark(a.state); return `<li class="${a.state}" title="${esc((a.why || "") + (a.limits ? " Limits: " + a.limits : ""))}"><span aria-hidden="true">${g}</span> ${esc(a.set)}<span class="sr"> ${t}</span></li>`; }).join("")}</ul></details>` : ""}
      ${offAll.length ? `<p class="dim"><b>To turn off here</b> (more than this business needs; each can be turned back on): ${offAll.map(a => `${esc(a.set)} (${a.state === "done" ? "off" : "to do"})`).join(" · ")}. Only on this PC; the repo's settings aren't edited.</p>` : ""}</section>` : "";
    pane.innerHTML = head(cur.label, `${on} turned on here${viaR ? `, ${viaR} more by its repo's own settings` : ""}. ${esc(pr.note || "")}`, `<button type="button" class="btn yes" data-addskill>Add skill</button>`) +
      `<div class="skbody">${note ? `<div class="${note.bad ? "fix" : "ok"}" role="status"><p>${esc(note.text)}</p>${(note.held || []).length ? `<p class="heldrow"><b>Held by the check:</b> ${note.held.map(n => `<button type="button" class="mini" data-readcheck="${esc(n)}">Read the check: ${esc(n)}</button>`).join(" ")} <span class="dim">Nothing is turned on until you read what it found and press Turn it on anyway.</span></p>` : ""}</div>` : ""}${setup}<div id="liblist">${libGroups(L, scope, cur.label)}</div>
      ${(L.added || []).length ? `<h4 class="skadded">Added from a link</h4><div class="corelist">${L.added.map(x => `<div class="corerow lib added"><span><b>${esc(x.name)}</b><small>Added from ${esc(x.source || "a link")}: ${esc((x.skills || []).join(", "))}</small></span><button type="button" class="mini" data-libremove="${esc(x.name)}">Remove</button></div>`).join("")}</div>` : ""}
      <details class="skhow"><summary>How turning a set on works</summary><p class="dim">Turning a set on runs Pyrex's quick check on it first, then copies its skills into the chosen business's folder, where Claude Code finds them when you open a terminal there. The Claude tab on the main page loads none of them. Its hooks and MCP servers are never turned on here. For a deeper check, run the skill-inspector skill in a terminal.</p></details></div>`;
  };
  const applyFilter = () => {
    const t = q.trim().toLowerCase();
    pane.querySelectorAll("[data-libname], .corerow:not([data-libname]), .skill").forEach(r => { r.hidden = !!t && !r.textContent.toLowerCase().includes(t); });
    pane.querySelectorAll("details.libgrp").forEach(d => { const hit = [...d.querySelectorAll("[data-libname]")].some(r => !r.hidden); d.hidden = !!t && !hit; if (t) d.open = hit; });
  };
  const draw = () => {
    const k = keyOf(document.activeElement), top = pane.scrollTop;
    drawRail();
    if (page === "run") drawRun(); else if (page === "core") drawCore(); else if (L) drawLib(); else pane.innerHTML = '<p class="dim skbody">The skills library isn\'t here yet.</p>';
    applyFilter(); pane.scrollTop = top;
    const f = k && box.querySelector(k); if (f) { f.focus({ preventScroll: true }); if (f.id === "sfilter") f.setSelectionRange(q.length, q.length); }
  };
  const loadLib = async (n) => { try { L = await jget("/api/shelf?scope=" + encodeURIComponent(scope)); note = n || null; } catch { L = null; } draw(); note = null; };
  Promise.all([jget("/api/core").then(c => { coreList = c.list || []; }).catch(() => {}), loadLib()]);
  // turn a set on or off; a set the check holds shows what it found and waits for the owner's press (the library's reviews list each one's limits)
  const setSet = async (name, on) => {
    let r = await jpost("/api/shelf/set", { name, on, scope }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
    if (r.needsOverride) {
      const lim = ((L && L.profile && L.profile.add) || []).find(a => a.set === name);
      const yes = await askForm(`Check before turning on ${name}`, `<p class="fix">${esc(r.scan.summary)}</p><ul>${r.scan.high.map(h => `<li><b>${esc(h.file)}</b>: ${esc(h.why)}</li>`).join("")}</ul>${lim && lim.limits ? `<p><b>Limits from the library's review:</b> ${esc(lim.limits)}</p>` : ""}<p>Turn it on only if you've read these and trust it.</p>`, "Turn it on anyway");
      if (yes !== null) r = await jpost("/api/shelf/set", { name, on: true, override: true, scope }); else r = { ok: false, error: "Left off." };
    }
    return loadLib({ text: r.ok ? (r.note || "Done.") : r.error, bad: !r.ok });
  };
  const go = (pg, sk) => { page = pg; q = ""; pane.scrollTop = 0; if (pg === "lib" && sk !== scope) { scope = sk; window.__skillScope = scope; L = null; draw(); return loadLib(); } draw(); };
  box.addEventListener("input", (e) => { if (e.target.id !== "sfilter") return; q = e.target.value; if (q.trim()) applyFilter(); else draw(); });
  box.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.dataset.skselect !== undefined) { const [pg, sk] = t.value.split("|"); return go(pg, sk); }
    if (t.dataset.core) { const r = await jpost("/api/core/toggle", { name: t.dataset.core, on: t.checked }).catch(() => ({ ok: false })); if (r.ok) coreList = r.skills; else t.checked = !t.checked; return draw(); }
    if (t.dataset.libmove) { const r = await jpost("/api/shelf/category", { name: t.dataset.libmove, home: t.value }).catch(() => ({ ok: false })); return loadLib({ text: r.ok ? `Moved ${t.dataset.libmove} under ${t.options[t.selectedIndex].text}.` : "That didn't save.", bad: !r.ok }); }
    if (!t.dataset.libset) return; t.disabled = true; t.closest(".corerow").classList.add("busy");
    return setSet(t.dataset.libset, t.checked);
  });
  box.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.skpage) return go(b.dataset.skpage, b.dataset.skscope);
    if (b.dataset.setupscope !== undefined) { b.disabled = true; b.textContent = "Checking and turning on…"; const r = await jpost("/api/shelf/profile", { scope }).catch(() => ({ ok: false, error: "The bridge didn't answer." })); return loadLib({ text: r.ok ? `${r.note}${(r.missing || []).length ? " Not turned on: " + r.missing.map(h => h.set + " (" + h.why + ")").join("; ") : ""}` : r.error, bad: !r.ok, held: r.ok ? (r.held || []).map(h => h.set) : [] }); }
    if (b.dataset.readcheck) { b.disabled = true; return setSet(b.dataset.readcheck, true); }
    if (b.dataset.libremove) { await jpost("/api/shelf/remove", { name: b.dataset.libremove, scope }); return loadLib({ text: "Removed." }); }
    if (b.dataset.addskill !== undefined) addSkill();
  });
});
// Add skill: from a link (Pyrex downloads and checks it first) or described in words (typed or spoken)
async function addSkill() {
  modal("Add skill", `<div class="addskill"><p><button type="button" class="mini" data-backskills>← All skills</button></p><nav class="seg"><button type="button" data-as="link" aria-current="true">From a link</button><button type="button" data-as="say">Describe it</button></nav>
    <section data-asp="link"><p>Paste a link to a GitHub repo with skills in it (or a folder in one). Pyrex downloads it to a side folder, checks every file, and shows you what it found. Nothing is turned on until you press Add.</p>
      <div class="srow"><input id="aslink" class="search" placeholder="https://github.com/someone/their-skills" spellcheck="false"><button type="button" class="btn yes" data-ascheck>Check it</button></div><div id="asres"></div></section>
    <section data-asp="say" hidden><p>Say or type what the skill should do, when you'd use it, and what it should give you. Pyrex writes it as a safe skill (it can read and research, and writes only to its notes) and shows it to you first.</p>
      <textarea id="astext" rows="5" class="search" placeholder="e.g. Every Friday, look at my listings board and write a short summary of what moved, what's stuck, and three calls to make Monday."></textarea>
      <p><button type="button" class="btn" data-asmic>🎙 Talk</button> <button type="button" class="btn yes" data-asdraft>Write the skill</button></p><div id="asdraft"></div></section></div>`);
  let pending = null;
  $("#mbody").onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.backskills !== undefined) { $("#mbody").onclick = null; $("#browse").click(); return; }
    if (b.dataset.as) { document.querySelectorAll("[data-as]").forEach(x => x.setAttribute("aria-current", String(x === b))); document.querySelectorAll("[data-asp]").forEach(x => { x.hidden = x.dataset.asp !== b.dataset.as; }); return; }
    if (b.dataset.ascheck !== undefined) {
      const out = $("#asres"); out.innerHTML = '<p class="dim">Downloading and checking…</p>'; b.disabled = true;
      const r = await jpost("/api/shelf/link", { url: $("#aslink").value.trim() }).catch(() => ({ ok: false, error: "The bridge didn't answer." })); b.disabled = false;
      if (!r.ok) { out.innerHTML = `<p class="fix">${esc(r.error)}</p>`; return; }
      pending = r; const sc = r.scan;
      out.innerHTML = `<p><b>${esc(r.source)}</b> <span class="dim">at ${esc(r.sha)}</span>: ${r.skills.length} skill${r.skills.length > 1 ? "s" : ""} (${esc(r.skills.join(", "))})</p>
        <p class="${sc.verdict === "hold" ? "fix" : sc.verdict === "caution" ? "warn" : "ok"}">${esc(sc.summary)}</p>
        ${sc.high.length || sc.medium.length ? `<ul class="scanlist">${[...sc.high.map(h => [h, "high"]), ...sc.medium.slice(0, 12).map(h => [h, "med"])].map(([h, k]) => `<li class="${k}"><b>${esc(h.file)}</b>: ${esc(h.why)}</li>`).join("")}</ul>` : ""}
        <p><button type="button" class="btn yes" data-asadd>${sc.verdict === "hold" ? "Add anyway" : "Add"}</button> <span class="dim">Only add skills from people you trust.</span></p>`;
      return;
    }
    if (b.dataset.asadd !== undefined && pending) {
      const r = await jpost("/api/shelf/link/confirm", { token: pending.token, override: pending.scan.verdict === "hold", scope: window.__skillScope || "pyrex" });
      $("#asres").innerHTML = `<p class="${r.ok ? "ok" : "fix"}">${esc(r.ok ? r.note : r.error)}</p>`; if (r.ok) load(true); return;
    }
    if (b.dataset.asmic !== undefined) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) { $("#asdraft").innerHTML = '<p class="dim">This window can\'t take dictation; type it instead.</p>'; return; }
      const rec = new SR(); rec.lang = "en-US"; rec.interimResults = true; b.textContent = "🎙 Listening…"; const base = $("#astext").value;
      rec.onresult = (ev) => { $("#astext").value = (base ? base + " " : "") + [...ev.results].map(x => x[0].transcript).join(" "); };
      rec.onend = () => { b.textContent = "🎙 Talk"; }; rec.start(); return;
    }
    if (b.dataset.asdraft !== undefined) {
      const out = $("#asdraft"); out.innerHTML = '<p class="dim">Writing it…</p>'; b.disabled = true;
      const r = await jpost("/api/skills/describe", { text: $("#astext").value }).catch(() => ({ ok: false, error: "The bridge didn't answer." })); b.disabled = false;
      if (!r.ok) { out.innerHTML = `<p class="fix">${esc(r.error)}</p>`; return; }
      pending = r.skill;
      out.innerHTML = `<p><b>${esc(r.skill.name)}</b>: ${esc(r.skill.description)}</p><details open><summary>What it does</summary><pre class="skillpre">${esc(r.skill.body)}</pre></details>
        <p><button type="button" class="btn yes" data-ascreate>Make it a skill</button> <span class="dim">Safe by design: reads and researches, writes only to its notes in the vault.</span></p>`;
      return;
    }
    if (b.dataset.ascreate !== undefined && pending) { const r = await jpost("/api/learn/create", { skill: pending }); $("#asdraft").innerHTML = `<p class="${r.ok ? "ok" : "fix"}">${esc(r.ok ? `Made ${r.name}. Find it under Browse all skills, or say "run ${r.name}".` : r.error)}</p>`; if (r.ok) load(true); }
  };
}
window.pyrexAddSkill = addSkill;
$("#training").addEventListener("click", () => { if (needS("Training log")) return;
  const t = S.training; const days = t[0] ? t[0].days : [];
  modal("Training log", `<p>Use each skill by hand for a week. Mark a run “Needed a fix” when you had to correct it. Three clean runs earns a schedule.</p>
  <table class="train"><tr><th>Skill</th>${days.map(d => `<th>${esc(d.slice(5))}</th>`).join("")}<th>Clean</th><th></th></tr>
  ${t.map(r => `<tr><td>${esc(r.label)}</td>${r.grid.map(g => `<td class="${g}">${g === "ran" ? "●" : g === "fix" ? "✕" : "·"}</td>`).join("")}<td>${r.clean}</td>
  <td>${r.ready ? `<input type="time" value="06:45" data-time="${esc(r.skill)}" aria-label="Time"> <button class="btn" type="button" data-automate="${esc(r.skill)}">Schedule daily</button>` : `<span class="dim">${3 - Math.min(3, r.clean)} more</span>`}</td></tr>`).join("")}</table>`);
});
$("#company").addEventListener("click", () => { if (needS("Company map")) return;
  const rows = S.repos.filter(r => r.present && r.key !== "job-finder").map(r => {
    const b = S.businesses.find(x => x.key === r.key);
    const map = r.map ? `<p class="dim">${esc(r.map.title || "")}${r.map.basedOn ? "<br>Based on " + esc(r.map.basedOn) : ""}</p>${r.map.departments.map(d => `<div class="dept"><b>${esc(d.name)}</b> <span class="dim">${d.agents} agents: ${d.live} live, ${d.ready || 0} ready, ${d.agents - d.live - (d.ready || 0)} planned</span></div>`).join("")}` : '<p class="empty">No agent map in this repo yet.</p>';
    const up = r.update ? `<p class="dim">Update packet ${esc(r.update.date || "")}: ${esc(r.update.headline || r.update.next || "")}</p>` : "";
    return `<details><summary><b>${esc(r.key)}</b> <span class="dim">${r.last ? "last commit " + esc(r.last.slice(0, 10)) : ""}${r.commits7 != null ? ` · ${r.commits7} this week` : ""}${b ? " · " + esc(b.stage) : ""}</span></summary>${up}${map}</details>`;
  });
  modal("Company map", `<p>HQ at the centre; each business reports through <code>updates/latest.json</code> and its own STATUS.</p>${rows.join("")}`);
});

// ---------- customize dashboard: pick up to ten skill buttons ----------
$("#customize").addEventListener("click", () => { if (needS("Customize dashboard")) return;
  modal("Customize dashboard", `<p>Pick up to ten skills for the quick-access buttons. They show in the order you tick them.</p>
    <div class="pickset" id="pickset">${S.skills.map(s => `<label><input type="checkbox" value="${esc(s.name)}" ${s.pinned ? "checked" : ""}> ${esc(s.label)} <span class="tier ${esc(s.risk)}">${esc(s.risk)}</span></label>`).join("")}</div>
    <p><button class="btn yes" type="button" id="savepins">Save</button> <span class="dim" id="pickcount"></span></p>`);
  const order = S.skills.filter(s => s.pinned).map(s => s.name);
  const count = () => { $("#pickcount").textContent = `${order.length} of 10`; };
  $("#pickset").addEventListener("change", (e) => {
    const n = e.target.value; const i = order.indexOf(n);
    if (e.target.checked) { if (order.length >= 10) { e.target.checked = false; return; } if (i < 0) order.push(n); } else if (i >= 0) order.splice(i, 1);
    count();
  });
  count();
  $("#savepins").addEventListener("click", async () => { await jpost("/api/pinned", { skills: order }); $("#modal").close(); load(true); });
});
document.addEventListener("change", async (e) => {
  const c = e.target.closest("input[data-tick]"); if (!c) return;
  const r = await jpost("/api/directives/toggle", { i: Number(c.dataset.tick) }).catch(() => null);
  if (!r || !r.ok) { c.checked = !c.checked; addMsg("Couldn't save that tick.", "pyrex"); }
});

// ---------- doctor ----------
$("#doctor").addEventListener("click", async () => {
  modal("Doctor", '<p class="dim">Checking every part of Pyrex…</p>');
  const r = await jget("/api/doctor").catch(() => null);
  if (!r) return modal("Doctor", '<p class="fix">The bridge didn\'t answer, so it isn\'t running. Start Pyrex from its shortcut.</p>');
  const icon = { ok: "✓", warn: "!", bad: "✕" };
  modal("Doctor", `<p>${r.bad ? `<b class="fix">${r.bad} problem${r.bad > 1 ? "s" : ""}</b>` : '<b class="ran">Everything that matters works.</b>'}${r.warn ? ` · ${r.warn} note${r.warn > 1 ? "s" : ""}` : ""}</p>` +
    r.checks.map(c => `<div class="doc-row"><span class="${c.level}">${icon[c.level]}</span><div>${esc(c.name)}: ${esc(c.result)}${c.fix ? `<small>Fix: ${esc(c.fix)}</small>` : ""}</div></div>`).join(""));
});

// ---------- clicks ----------
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.pyupdate !== undefined) {
    t.disabled = true; t.textContent = "Updating…";
    const keep = t.dataset.keep === "1", r = await jpost("/api/pyrex/update", keep ? { keepEdits: true } : {}).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
    if (!r.ok) {
      t.disabled = false; t.textContent = "Update and restart";
      if (r.code === "dirty" || r.code === "untracked") { t.dataset.keep = "1"; t.textContent = "Update and keep my edits aside"; if (UPD) UPD.needsKeep = true; }   // the files named are copied to os/backups first
      const text = "Could not update Pyrex. " + (r.error || "Check the Owner folder.");
      const detail = t.closest("#ownerupdates") && $("#setmsg");
      if (detail) detail.textContent = text; else addMsg(text, "pyrex");
      return;
    }
    if (r.keptAside) addMsg(`Your ${r.keptAside.files.length} edited file(s) are kept in ${r.keptAside.dir}.`, "pyrex");
    UPD = null; t.textContent = "Restarting…"; const rr = await jpost("/api/restart").catch(() => ({}));
    if (rr && rr.ok === false) addMsg("Updated. " + (rr.error || "Restart Pyrex to load it."), "pyrex"); return;
  }
  if (t.dataset.restart !== undefined) { t.disabled = true; t.textContent = "Restarting…"; await jpost("/api/restart").catch(() => {}); return; }
  if (t.dataset.openlib !== undefined) { if ($("#modal").open) $("#modal").close(); if (window.pyrexWS) window.pyrexWS.open("library"); return; }
  if (t.dataset.open) return openFile(t.dataset.open);
  if (t.dataset.job) { const j = jobs.get(t.dataset.job); if (j) { jobModal(j); $("#modal").dataset.job = j.id; } return; }
  if (t.dataset.run) return runSkill(t.dataset.run);
  if (t.dataset.skill) {
    let repo = null;
    if (t.dataset.scope === "business") { const sel = t.parentElement.querySelector("select"); repo = sel ? sel.value : await pickBusiness(t.dataset.label || t.dataset.skill); if (!repo) return; }
    return runSkill(t.dataset.skill, repo);
  }
  if (t.dataset.approve || t.dataset.decline) { const id = t.dataset.approve || t.dataset.decline; const r = await jpost(`/api/jobs/${id}/${t.dataset.approve ? "approve" : "decline"}`); if (r.job) { jobs.set(id, r.job); jobModal(r.job); renderJobs(); } return; }
  if (t.dataset.cancel) { await jpost(`/api/jobs/${t.dataset.cancel}/cancel`); return; }
  if (t.dataset.fix) { const id = t.dataset.fix; const note = await askForm("Needed a fix", `<p>What did you have to fix? The skill reads this before its next run.</p><textarea rows="4" class="search" aria-label="What you fixed"></textarea>`, "Save the fix"); if (note === null) return; await jpost(`/api/jobs/${id}/fix`, { note: note === true ? "" : note }); load(true); return; }
  if (t.dataset.automate) { const time = (document.querySelector(`[data-time="${t.dataset.automate}"]`) || {}).value; const r = await jpost("/api/automate", { skill: t.dataset.automate, time }); addMsg(r.ok ? `Scheduled ${t.dataset.automate} daily at ${r.time}.` : (r.manual ? "Add this to cron: " + r.manual : r.error), "pyrex"); return; }
  if (t.dataset.view === "chat") { view = "chat"; localStorageSet("pyrex.view", view); renderView(); $("#q").focus(); return; }
  if (t.dataset.engine) {
    view = "pyrex"; localStorageSet("pyrex.view", view); renderView();
    if (S && t.dataset.engine !== S.engine) { const r = await jpost("/api/engine", { engine: t.dataset.engine }); if (r.error) addMsg(r.error, "pyrex"); load(); }
    return;
  }
});
// "Which business?" as cards to click (focus first), not a box to type a repo name into
function pickBusiness(label) {
  return new Promise(resolve => {
    const keys = ["websites", "marketing", "e-commerce", "clipping", "r-d", "3d-model-house-tour", "hq"].filter(k => S.repos.some(r => r.key === k && r.present));
    keys.sort((a, b) => (b === focus) - (a === focus));
    const stage = (k) => { const b = (S.businesses || []).find(x => x.key === k); return b ? b.stage : (k === "hq" ? "every business at once" : ""); };
    modal(label, `<p>Which business?</p><div class="bizpick">${keys.map(k => `<button type="button" class="${k === focus ? "on" : ""}" data-pick="${esc(k)}"><b>${esc(bizName(k))}</b><small>${esc(stage(k) || "")}</small>${k === focus ? "<i>focus</i>" : ""}</button>`).join("")}</div>`);
    let done = false;
    const finish = (v) => { if (done) return; done = true; $("#mbody").removeEventListener("click", onClick); $("#modal").removeEventListener("close", onClose); if (v) $("#modal").close(); resolve(v); };
    const onClick = (e) => { const b = e.target.closest("[data-pick]"); if (b) { setFocus(b.dataset.pick, true); finish(b.dataset.pick); } };
    const onClose = () => finish(null);
    $("#mbody").addEventListener("click", onClick); $("#modal").addEventListener("close", onClose);
  });
}
// a small form in the modal instead of the browser's prompt()/confirm() boxes
function askForm(title, html, okLabel, cancelLabel) {
  return new Promise(resolve => {
    modal(title, html + `<p class="askacts"><button type="button" class="btn yes" data-askok>${esc(okLabel)}</button> <button type="button" class="btn" data-askno>${esc(cancelLabel || "Cancel")}</button></p>`);
    let done = false;
    const finish = (v) => { if (done) return; done = true; $("#mbody").removeEventListener("click", onClick); $("#modal").removeEventListener("close", onClose); if (v !== null) $("#modal").close(); resolve(v); };
    const onClick = (e) => { if (e.target.closest("[data-askok]")) { const f = $("#mbody").querySelector("textarea,input"); finish(f ? f.value : true); } else if (e.target.closest("[data-askno]")) { finish(null); $("#modal").close(); } };
    const onClose = () => finish(null);
    $("#mbody").addEventListener("click", onClick); $("#modal").addEventListener("close", onClose);
    const f = $("#mbody").querySelector("textarea,input"); if (f) f.focus();
  });
}
async function runSkill(name, repo = null) {
  const r = await jpost("/api/skills/run", { skill: name, repo });
  if (!r.ok) return addMsg(r.error, "pyrex", 1);
  jobs.set(r.job.id, r.job); renderJobs();
  addMsg(`${r.job.label}: ${r.job.status === "running" || r.job.status === "queued" ? "running." : r.job.note}`, "pyrex", 3);
  if (r.job.status === "waiting-approval") { jobModal(r.job); $("#modal").dataset.job = r.job.id; }
}
// ---------- terminals inside the window ----------
// Each tab is Claude Code (or Codex) running in a real terminal on this PC (bridge terms.mjs), drawn with
// xterm.js. Off until Install Pyrex has added pywinpty and the xterm files; until then "+ New terminal"
// opens Windows Terminal as before.
let termOK = { ok: false }, XT = null, activeTab = null;
const tabsUI = new Map();
async function loadXterm() {
  if (XT) return XT;
  const link = document.createElement("link"); link.rel = "stylesheet"; link.href = "/vendor/xterm/xterm.css"; document.head.append(link);
  const [a, b] = await Promise.all([import("/vendor/xterm/xterm.mjs"), import("/vendor/xterm/addon-fit.mjs")]);
  XT = { Terminal: a.Terminal, FitAddon: b.FitAddon }; return XT;
}
function drawer(show) {
  const d = $("#termdrawer"); d.hidden = !show; $("#termtoggle").setAttribute("aria-expanded", String(show));
  if (show && activeTab) { const u = tabsUI.get(activeTab); if (u) { requestAnimationFrame(() => { fitTab(u); u.term.focus(); }); } }
}
function updateTermBtn() {
  const n = [...tabsUI.values()].filter(u => !u.ended).length;
  $("#termtoggle").hidden = !tabsUI.size; $("#termtoggle").textContent = `Terminals (${n})`;
  $("#newterm").title = termOK.ok ? "Open Claude Code in a terminal inside this window" : "Opens Windows Terminal. " + (termOK.why || "");
}
function fitTab(u) {
  try { u.fit.fit(); } catch { return; }
  if (u.ended) return;
  const key = u.term.cols + "x" + u.term.rows; if (key === u.size) return; u.size = key;
  jpost(`/api/term/${u.id}/resize`, { cols: u.term.cols, rows: u.term.rows }).catch(() => {});
}
function selectTab(id) {
  activeTab = id;
  for (const [k, u] of tabsUI) { u.pane.hidden = k !== id; u.btn.setAttribute("aria-selected", String(k === id)); }
  const u = tabsUI.get(id); if (u) requestAnimationFrame(() => { fitTab(u); u.term.focus(); });
}
async function addTab(t, restore) {
  await loadXterm();
  const pane = document.createElement("div"); pane.className = "termpane"; $("#termbody").append(pane);
  const term = new XT.Terminal({ fontFamily: '"CC Mono", Consolas, monospace', fontSize: 14, cursorBlink: true, scrollback: 5000, allowProposedApi: false,
    theme: { background: "#0c0f13", foreground: "#dde2e8", cursor: "#ff5a6a", cursorAccent: "#0c0f13", selectionBackground: "rgba(126,166,201,.35)" } });
  const fit = new XT.FitAddon(); term.loadAddon(fit); term.open(pane);
  const btn = document.createElement("button"); btn.type = "button"; btn.setAttribute("role", "tab");
  btn.innerHTML = `${esc(t.title)} <span class="x" data-close="${esc(t.id)}" title="Close this terminal" aria-label="Close">✕</span>`;
  btn.addEventListener("click", (e) => { if (e.target.dataset.close) return; selectTab(t.id); });
  $("#termtabs").append(btn);
  const u = { id: t.id, term, fit, pane, btn, ended: !!t.ended, size: "", q: "", timer: 0 };
  tabsUI.set(t.id, u);
  // a picture pasted or dropped on the terminal is saved in the business's folder and its path typed in (Claude Code opens pictures by path)
  const addPics = async (files) => {
    if (u.ended || !files.length) return; const repo = t.repo || "pyrex", paths = [];
    for (const f of files.slice(0, 6)) { const r = await uploadPicture(f, repo); if (r.ok) paths.push(r.path); else { term.write(`\r\n\x1b[33m[${esc(r.error || "Couldn't save the picture")}]\x1b[0m\r\n`); } }
    if (paths.length) jpost(`/api/term/${u.id}/input`, { d: paths.join(" ") + " " }).catch(() => {});
  };
  pane.addEventListener("paste", (e) => { const f = picturesOf(e.clipboardData); if (!f.length) return; e.preventDefault(); e.stopPropagation(); addPics(f); }, true);
  pane.addEventListener("dragover", (e) => { if ([...((e.dataTransfer || {}).types || [])].includes("Files")) { e.preventDefault(); pane.classList.add("dropping"); } });
  pane.addEventListener("dragleave", () => pane.classList.remove("dropping"));
  pane.addEventListener("drop", (e) => { pane.classList.remove("dropping"); const f = picturesOf(e.dataTransfer); if (!f.length) return; e.preventDefault(); addPics(f); });
  // keystrokes go out in small batches (a paste arrives as one message)
  term.onData((d) => { if (u.ended) return; u.q += d; clearTimeout(u.timer); u.timer = setTimeout(() => { const q = u.q; u.q = ""; jpost(`/api/term/${u.id}/input`, { d: q }).catch(() => {}); }, 8); });
  if (restore) { const r = await jget(`/api/term/${t.id}/buffer`).catch(() => null); if (r && r.d) term.write(r.d); }
  if (u.ended) endTab(u, t.code);
  selectTab(t.id); updateTermBtn(); return u;
}
function endTab(u, code) { if (u.ended && u.btn.classList.contains("ended")) return; u.ended = true; u.btn.classList.add("ended"); u.term.write(`\r\n\x1b[2m[ended${code ? " · code " + code : ""}. Close the tab, or open a new terminal]\x1b[0m\r\n`); updateTermBtn(); }
async function closeTab(id) {
  const u = tabsUI.get(id); if (!u) return;
  await jpost(`/api/term/${id}/close`).catch(() => {});
  u.term.dispose(); u.pane.remove(); u.btn.remove(); tabsUI.delete(id);
  if (activeTab === id) { const next = [...tabsUI.keys()].pop(); if (next) selectTab(next); else { activeTab = null; drawer(false); } }
  updateTermBtn();
}
async function termInit() {
  const r = await jget("/api/term").catch(() => null); if (!r) return;
  termOK = r.available || { ok: false };
  if (termOK.ok) { try { await loadXterm(); for (const t of r.tabs) await addTab(t, true); } catch (e) { termOK = { ok: false, why: "The xterm files didn't load: " + e.message }; } }
  updateTermBtn();
}
async function newTerminal(client = null) {
  const repo = client === "cozy" ? client : $("#termrepo").value || "pyrex";
  if (!termOK.ok) { const r = await jpost("/api/terminal", { repo }); addMsg(r.ok ? `Opened a terminal in ${repo}.` : r.error, "pyrex"); return; }
  const r = await jpost("/api/term/open", { repo, cols: 120, rows: 30 });
  if (!r.ok) { addMsg(r.error, "pyrex"); return null; }
  drawer(true); await addTab(r.tab, false); drawer(true);
  return r.tab.id;
}
// The Forge's sessions: open Claude Code in a business's folder and type the brief into it once it's ready.
// The brief is typed, not sent: the owner reads it and presses Enter himself.
async function startSession(repo, brief) {
  const client = repo === "cozy" && S?.edition === "owner";
  setFocus(client ? "websites" : repo, true);
  const id = await newTerminal(client ? repo : null); if (!id || !brief) return id;
  const t0 = Date.now(); let seen = 0;
  await new Promise(res => { const tick = setInterval(() => { const u = tabsUI.get(id); seen = u && u.got ? (seen || Date.now()) : 0;
    if ((seen && Date.now() - seen > 2200) || Date.now() - t0 > 15000) { clearInterval(tick); res(); } }, 200); });
  await jpost(`/api/term/${id}/input`, { d: brief.replace(/\r?\n/g, " ") }).catch(() => {});
  const u = tabsUI.get(id); if (u) u.term.focus();
  return id;
}
$("#newterm").addEventListener("click", newTerminal);
$("#termtoggle").addEventListener("click", () => drawer($("#termdrawer").hidden));
$("#termhide").addEventListener("click", () => drawer(false));
$("#termrepo").addEventListener("change", (e) => setFocus(e.target.value));
// ---------- Settings: everything that can be changed, in one place (owner, Dec 4) ----------
// Pyrex's own settings live in os/config.json (changed through /api/settings, one checked value at a time);
// the look settings are this window's own (saved in the browser), so they apply at once.
const LOOK = { motion: "full", switchAnim: "full", glass: 7, wsHolo: "on", speakDefault: "off", sound: 70, talkBack: "on", sleepMin: 10, wake: "on", wakeNames: "pyrex, pirex, pyrix, pie rex, pyro, pyrexx, pyrrhic" };
const look = (k) => { const v = localStorageGet("pyrex.look." + k); return v == null ? LOOK[k] : v; };
function applyLook() {
  window.pyrexMotion = ({ full: 1, calm: .45, still: 0 })[look("motion")] ?? 1;
  document.documentElement.style.setProperty("--glassA", String(Math.max(0, Math.min(45, Number(look("glass")) || 7)) / 100));
  document.body.dataset.wsholo = look("wsHolo");
}
applyLook();
$("#settings").addEventListener("click", () => openSettings());
$("#settingstop").addEventListener("click", () => openSettings());   // the Forge's second way in, always at the top
// the floating terminal drawer sits above the bottom bar, however tall the bar is
new ResizeObserver(([e]) => document.documentElement.style.setProperty("--dockh", Math.ceil(e.target.getBoundingClientRect().height) + "px")).observe($(".dock"));
async function openSettings(tab = "pyrex") {
  if (needS("Settings")) return;
  const st = await jget("/api/settings").catch(() => null);
  if (!st || !st.engine) return modal("Settings", `<p>${NEEDS_RESTART}</p>`);
  const sel = (key, opts, cur, attrs = "") => `<select data-set="${key}" ${attrs}>${opts.map(([v, n]) => `<option value="${esc(v)}"${String(v) === String(cur) ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  const tog = (key, on, local) => `<label class="tog"><input type="checkbox" ${local ? `data-look="${key}"` : `data-set="${key}"`} ${on ? "checked" : ""}><i></i></label>`;
  const row = (label, ctl, hint) => `<div class="setrow"><span>${label}</span><div>${ctl}</div>${hint ? `<small>${hint}</small>` : ""}</div>`;
  const models = [["", "Claude Code's default"], ["haiku", "Haiku (fastest)"], ["sonnet", "Sonnet"], ["opus", "Opus (strongest)"]];
  const TABS = {
    ...(S && S.edition === "starter" ? { you: ["You", () => `<p>What Pyrex knows about you, the projects it follows, and the role that shapes its boards.</p><p><button type="button" class="btn yes" data-openyou>Open your profile and projects</button></p>`] } : {}),
    pyrex: ["Pyrex", () =>
      row("Engine", `<div class="segbtn">${[["claude", "Claude Code"], ["codex", "Codex"]].map(([v, n]) => `<button type="button" data-engine2="${v}" aria-pressed="${st.engine === v}" ${st.engines && !st.engines[v] ? "disabled" : ""}>${n}</button>`).join("")}</div>`, "Who runs terminals and skills.") +
      row("Mode", `<button type="button" class="btn" data-setmode>${st.mode === "trusted" ? "Trusted · switch to Guarded" : "Guarded · switch to Trusted"}</button>`, "Guarded: skills that change plans or repos (T2) wait for your Approve. Trusted: they run without asking. Sending, posting, spending, signing up, deploying and deleting (T3) never run in either mode.") +
      row("Focus", sel("focus", [...$("#termrepo").options].map(o => [o.value, o.textContent]), focus, 'data-local="1"'), "The business Pyrex is working on: new terminals open in its folder, and business skills start with it.")],
    voice: ["Voice", () =>
      row("Listening", esc(({ groq: "Groq Whisper", whisper: "Local Whisper" })[st.voice.sttVia] || "The browser"), "") +
      row("Speaking now", esc(({ gemini: "Gemini · " + st.geminiVoice, kokoro: "Kokoro" + (st.voicePrefs.customVoice ? " · " + st.voicePrefs.customVoice : ""), piper: "Piper · " + st.voicePrefs.customVoice, elevenlabs: "ElevenLabs · your voice" })[st.voice.ttsVia] || "A Windows voice") + ` <button type="button" class="mini" data-testv>Test</button>`, "") +
      row("Pyrex's voice", sel("vengine", [["auto", "Automatic (best one ready)"], ["gemini", "Gemini (cloud, 10 voices)"], ["elevenlabs", "ElevenLabs (your own or cloned voice)"], ["kokoro", "Kokoro (on this PC)"], ["piper", "Piper voice model (on this PC)"], ["windows", "Windows voice"]], st.voicePrefs.engine, 'data-vpref="engine"'),
        "Automatic uses ElevenLabs or Gemini when their key is saved, then a voice on this PC, then Windows.") +
      row("Gemini voice", sel("gvoice2", VOICES.map(([n, d]) => [n, `${n} · ${d}`]), st.geminiVoice, 'data-vpref="geminiVoice"'), "") +
      row("ElevenLabs voice ID", `<input type="text" data-vtext="elevenVoiceId" value="${esc(st.voicePrefs.elevenVoiceId)}" placeholder="e.g. 21m00Tcm4TlvDq8ikWAM" spellcheck="false" style="min-width:16rem">`,
        "Make or clone a voice in ElevenLabs (Voices → Add voice), copy its ID here, and save your ElevenLabs key under API keys. Pyrex then speaks in that voice.") +
      row("Voice files on this PC", `${st.voices.length ? `<ul class="vfiles">${st.voices.map(v => `<li><label><input type="radio" name="cv" data-cvoice="${esc(v.name)}" ${st.voicePrefs.customVoice === v.name ? "checked" : ""}> <b>${esc(v.name)}</b> <small>${v.kind === "kokoro" ? "Kokoro voice pack" : "Piper model"}${v.ready ? "" : " · add its .onnx.json"} · ${(v.size / 1e6).toFixed(1)} MB</small></label> <button type="button" class="mini" data-vdel="${esc(v.name)}">Delete</button></li>`).join("")}<li><label><input type="radio" name="cv" data-cvoice="" ${st.voicePrefs.customVoice ? "" : "checked"}> Kokoro's own voice</label></li></ul>` : '<span class="dim">None yet.</span>'}
        <label class="btn upl">Upload a voice file<input type="file" accept=".pt,.onnx,.json" multiple data-vupload hidden></label>`,
        "A trained voice model that runs on this PC: a Kokoro voice pack (.pt) or a Piper voice (.onnx with its .onnx.json). Kept in Pyrex's folder in AppData, never in a repo. RVC (.pth) voice-conversion models don't work for speech on their own; use ElevenLabs or train a Piper voice instead. Only use a voice you own or have the person's permission to use.") +
      row("Keys and listening", `<button type="button" class="btn" data-voiceset>Groq and Gemini keys</button>`, "") +
      row("Speak answers aloud", tog("speakDefault", speakOn, true), "The speaker button by the mic does the same.") +
      row("Talk back when I talk", tog("talkBack", look("talkBack") !== "off", true), "When you speak to Pyrex, it answers out loud even if the speaker is off.") +
      row("Wake on my voice", tog("wake", look("wake") !== "off", true), "Pyrex listens for its name anywhere in a sentence: “Pyrex, can you help me?”, “hey Pyrex”, “what's waiting, Pyrex?”. The name alone opens the mic. In Edge this listening runs on Microsoft's speech service.") +
      row("Names it answers to", `<input type="text" data-looktext="wakeNames" value="${esc(look("wakeNames"))}" style="width:100%">`, "Separate with commas. Add the ways the browser mishears it; one wrong letter is already forgiven.") +
      row("Sleep after", sel("sleepMin", [[0, "Never"], [2, "2 minutes"], [5, "5 minutes"], [10, "10 minutes"], [20, "20 minutes"], [45, "45 minutes"]], look("sleepMin"), 'data-local="1"') + ` <button type="button" class="mini" data-sleepnow>Sleep now</button>`, "With nobody at the keyboard, only the resting flame stays on screen. A mouse move, a key or its name wakes it.") +
      row("Talk hotkey", sel("hotkey", [["ctrl+alt+j", "Ctrl+Alt+J"], ["ctrl+alt+k", "Ctrl+Alt+K"], ["ctrl+alt+space", "Ctrl+Alt+Space"], ["ctrl+shift+space", "Ctrl+Shift+Space"], ["", "Off"]], st.hotkey), "Talk to Pyrex from any app. Takes effect the next time you start Pyrex.")],
    backup: ["Backup AI", () =>
      row("Backup when Claude can't be reached", tog("backupAI", st.backupAI), "Quick answers and the Claude tab fall back to Groq, then Gemini. Text only: a backup can't run skills, read files or approve anything, and its answers are labelled.") +
      row("Ready", st.backups.length ? esc(st.backups.map(b => (st.keys.providers[b] || {}).label || b).join(" then ")) : '<span class="fix">No key saved yet</span>', `Any of Groq, Gemini, Anthropic API, OpenAI or OpenRouter. Add them under <button type="button" class="link" data-settab="keys">API keys</button>.`) +
      row("When it switches", "Automatically", "When Claude Code says it can't answer (no sign-in, usage limit, payment past due, overloaded), Pyrex answers with the next backup and labels the answer.")],
    keys: ["API keys", () => {
      const K = st.keys, P = K.providers, F = K.forge || {}, on = st.forgeKey || {};
      const has = (k) => K[k] && K[k].set;
      const line = (title, small, k) => `<li><span><b>${esc(title)}</b><small>${esc(small)}</small></span>${has(k) ? `<code>••••${esc(K[k].tail)}</code>${K[k].env ? '<small class="dim">from a Windows environment variable</small>' : `<button type="button" class="mini" data-kdel="${esc(k)}">Delete</button>`}` : '<span class="dim">not set</span>'}</li>`;
      const order = ["groq", "gemini", "anthropic", "openai", "openrouter"];   // the order backup.mjs tries them
      const ready = order.filter(has);
      const O = F.other || {}, via = (e) => on.other && O.set && O.tool === e;
      const forge = (e, name, signin, from) => `<li><span><b>${esc(name)}</b><small>${via(e) ? `New sessions run on ${esc(O.name)}. It bills you.` : on[e] ? "New sessions run on your backup key. Billed per use." : `Runs on your ${esc(signin)}. No key used.`}</small></span>${via(e) ? `<span class="fix">${esc(O.name)}</span>` : on[e] ? '<span class="fix">backup key</span>' : '<span class="ok">sign-in</span>'}</li>
        <li><span><b>${esc(name)} backup</b><small>${esc(P[from].label)} key, ${esc(P[from].hint)}</small></span>${F[e] && F[e].set
          ? `<code>••••${esc(F[e].tail)}</code><button type="button" class="mini" data-kforge="${e}" data-on="${on[e] ? "0" : "1"}">${on[e] ? "Back to my sign-in" : "Use it (billed)"}</button><button type="button" class="mini" data-kdel="forge:${esc(from)}">Delete</button>`
          : `<span class="dim">not set</span>${has(from) ? `<button type="button" class="mini" data-kcopy="${e}">Use my chat key</button>` : ""}`}</li>`;
      return `<p class="dim">Keys are saved on this PC only (Pyrex's folder in AppData), never in a repo, the vault or a receipt, and this page never gets them back: it sees only the last four characters.</p>
      <h3 class="keyhead">Chat and Pyrex</h3>
      <p class="dim">None of these touch the Forge. The Claude tab itself runs on your Claude sign-in.</p>
      <h4 class="keysub">Listening and voice</h4>
      <ul class="keylist">${line(P.groq.label, "turns your speech into text", "groq")}${line(P.gemini.label, "Pyrex's voice", "gemini")}${line(P.elevenlabs.label, "your own or cloned voice", "elevenlabs")}</ul>
      <h4 class="keysub">Your other keys</h4>
      <ul class="keylist">${line(P.github.label, "for your own skills", "github")}${(K.custom || []).map(c => `<li><span><b>${esc(c.name)}</b><small>your own key</small></span><code>••••${esc(c.tail)}</code><button type="button" class="mini" data-kdel="custom:${esc(c.name)}">Delete</button></li>`).join("")}</ul>
      <h4 class="keysub">Backups for chat</h4>
      <p class="dim">${st.backupAI === false ? "Backup AI is switched off (Settings → Backup AI)." : ready.length ? `Used only when Claude can't answer, in this order: ${esc(ready.map(k => P[k].label).join(", then "))}.` : "Used only when Claude can't answer. None saved yet."}</p>
      <ul class="keylist">${order.map(k => line((ready.includes(k) ? `${ready.indexOf(k) + 1}. ` : "") + P[k].label, k === "groq" || k === "gemini" ? "also listed above" : "backup only", k)).join("")}</ul>
      <h3 class="keyhead">The Forge</h3>
      <p class="dim">Claude Code and Codex use your own sign-ins. A backup key is used only after you press "Use it", only for new sessions opened inside Pyrex's window, and it bills per use. Skill runs and Peer review never use it.</p>
      <ul class="keylist">${forge("claude", "Claude Code", "Claude sign-in", "anthropic")}${forge("codex", "Codex", "ChatGPT sign-in", "openai")}${O.set ? `<li><span><b>${esc(O.name)}</b><small>Other service, run by ${O.tool === "codex" ? "Codex" : "Claude Code"}${O.model ? ", model " + esc(O.model) : ""}<br>${esc(O.url)}${st.engine && st.engine !== O.tool ? `<br>The Forge is on ${st.engine === "codex" ? "Codex" : "Claude Code"} now, so this waits until you switch tools.` : ""}</small></span><code>••••${esc(O.tail)}</code><button type="button" class="mini" data-oon="${on.other ? "0" : "1"}">${on.other ? "Back to my sign-in" : "Use it (billed)"}</button><button type="button" class="mini" data-odel>Delete</button></li>` : ""}</ul>
      <h4 class="keysub">Other service</h4>
      <p class="dim">A different company's coding AI, for new Forge sessions. That company sees the code and files the session reads, and bills you. Claude Code needs an Anthropic-compatible address; Codex needs one that supports OpenAI's Responses API. Take both the address and the model name from the service's own instructions.</p>
      <div class="keyadd"><input id="oname" type="text" placeholder="Service name" maxlength="32" spellcheck="false" value="${esc(O.name || "")}"><input id="ourl" type="text" placeholder="https:// address" spellcheck="false" value="${esc(O.url || "")}"><input id="omodel" type="text" placeholder="Model (needed for Codex)" spellcheck="false" value="${esc(O.model || "")}">
        <select id="otool"><option value="claude">Run it with Claude Code</option><option value="codex"${O.tool === "codex" ? " selected" : ""}>Run it with Codex</option></select>
        ${(K.custom || []).length ? `<select id="ofrom"><option value="">Paste a key</option>${K.custom.map(c => `<option value="${esc(c.name)}">Use saved key: ${esc(c.name)}</option>`).join("")}</select>` : ""}
        <input id="oval" type="password" autocomplete="off" spellcheck="false" placeholder="Paste the service's key"><button type="button" class="btn yes" data-osave>Save service</button></div>
      <h3 class="keyhead">Add a key</h3>
      <div class="keyadd"><select id="knew"><optgroup label="Chat and Pyrex">${Object.entries(P).map(([k, v]) => `<option value="${esc(k)}">${esc(v.label)} (${esc(v.hint)})</option>`).join("")}<option value="custom">Another key (name it)</option></optgroup>
        <optgroup label="The Forge, backup only"><option value="forge:anthropic">Claude Code backup (${esc(P.anthropic.hint)})</option><option value="forge:openai">Codex backup (${esc(P.openai.hint)})</option></optgroup></select>
        <input id="kname" type="text" placeholder="Name, e.g. Stripe test" maxlength="32" hidden spellcheck="false"><input id="kval" type="password" autocomplete="off" spellcheck="false" placeholder="Paste the key"><button type="button" class="btn yes" data-kadd>Add key</button></div>
      <p class="dim">Don't paste keys into a chat. A key that was ever pasted anywhere else should be replaced with a fresh one.</p>`; }],
    claude: ["Claude account", () =>
      row("Status", st.claude.trouble ? `<span class="fix">${esc(st.claude.trouble)}</span>` : st.claude.at ? '<span class="ok">Answering</span>' : '<span class="dim">Not asked yet this session</span>', st.claude.trouble ? "Until this is fixed, Pyrex answers with its backup AI (Settings → Backup AI)." : "") +
      row("Switch account", `<button type="button" class="btn" data-claude="/logout">Sign out of Claude</button> <button type="button" class="btn yes" data-claude="/login">Sign in to Claude</button>`,
        "Opens Claude Code in a Pyrex terminal with the command typed in. Press Enter, then follow the sign-in in your browser. Pyrex never sees your password.")],
    build: ["Build and learn", () =>
      row("Start something new", `<button type="button" class="btn yes" data-bstart>Talk Pyrex through a new business or project</button>`, "Pyrex asks a few questions, then shows the board, the numbers, the money tab and an AI agent team for it. Nothing is set up until you press Build.") +
      ((st.edition !== "starter") ? row("New ventures", `<div id="venlist" class="dim">Loading…</div>`, "Businesses started with Pyrex. They sit beside the Bridge City businesses in the Watchfire.") : "") +
      row("Learn from my habits", `<button type="button" class="btn" data-learnnow>Look now</button>`, "Pyrex reads what you've asked over three weeks. Anything you ask for again and again (on two or more days) is offered as a new skill, once a day. You read it before it's made.") +
      row("Core skills", `<div id="corelist" class="dim">Checking…</div>`, "Always installed in every Pyrex and put back if they go missing: short answers (caveman, i-have-adhd), the smallest code change (ponytail), copy that sounds human (humanizer), checking a skill before it's added (skill-inspector), keeping Claude's setup lean, and Anthropic's security scanner.")],

    models: ["Models", () =>
      row("Quick answers", sel("quickModel", models, st.quickModel), "Tier 2: short answers and routing.") +
      row("Claude tab", sel("chatModel", models, st.chatModel), "The plain Claude conversation.") +
      row("Skill runs", sel("workModel", models, st.workModel), "Tier 3: morning page, briefs, research.") +
      row("Codex", sel("codexModel", [["", "Codex's own default"], ["gpt-6.2-sol", "gpt-6.2-sol"]], st.codexModel || ""), "Used when the engine switch is on Codex, and for the Forge peer review. The same kind of setting as the Claude models above.")],
    runs: ["Runs and vault", () =>
      row("Stop a run after", sel("jobTimeoutMin", [[10, "10 minutes"], [25, "25 minutes"], [45, "45 minutes"], [90, "90 minutes"]], st.jobTimeoutMin), "A skill run that goes longer is stopped.") +
      row("Push the vault after each run", tog("autoSyncVault", st.autoSyncVault), "Commits and pushes vault outputs to GitHub. Off: use Sync vault yourself.") +
      row("Token meter", tog("tokenMeter", st.tokenMeter), "Counts Claude Code tokens from its local logs (numbers only).")],
    look: ["Look and motion", () =>
      row("Motion", sel("motion", [["full", "Full"], ["calm", "Calm (less lean)"], ["still", "Still (no lean)"]], look("motion"), 'data-local="1"'), "How much the hologram leans toward your mouse.") +
      row("Page switch", sel("switchAnim", [["full", "Full fire"], ["quick", "Quick fire"], ["off", "Off (a fade)"]], look("switchAnim"), 'data-local="1"'), "The animation between the Hearth, the Watchfire and the Forge.") +
      row("Panel glass", `<input type="range" min="0" max="40" step="1" value="${esc(look("glass"))}" data-lookrange="glass"> <b id="glassv">${esc(look("glass"))}%</b>`, "How dark the panels are behind their text. Lower is more see-through.") +
      row("Hologram behind the Watchfire", tog("wsHolo", look("wsHolo") === "on", true), "") +
      row("Boxes", `<button type="button" class="btn" data-editboxes>Edit boxes</button> <button type="button" class="mini" data-resetboxes>Reset sizes</button>`, "Drag any box's edges to make it bigger or smaller, so less scrolling. Sizes are kept on this PC.") +
      row("Sound of the page switch", `<input type="range" min="0" max="100" step="5" value="${esc(look("sound"))}" data-lookrange="sound"> <b id="soundv">${esc(look("sound"))}%</b> <button type="button" class="mini" data-testsound>Play</button>`, "The rush of fire when you switch pages. 0 turns it off.")],
    screen: ["Window", () =>
      row("Open on screen", sel("hudScreen", [["auto", "Largest screen that isn't the main one"], ["primary", "Main screen"], ["1", "Screen 1 (left)"], ["2", "Screen 2"], ["3", "Screen 3"]], st.hudScreen), "Takes effect the next time you start Pyrex.") +
      row("Dashboard buttons", `<button type="button" class="btn" data-opencustomize>Customize the skill buttons</button>`, "") +
      row("Phone access", `<input type="text" data-set="remoteHosts" placeholder="your-pc.tailXXXX.ts.net" value="${esc((st.remoteHosts || [])[0] || "")}" spellcheck="false" style="min-width:20rem">`, "Your PC's Tailscale name, so your phone can open Pyrex through Tailscale (only your own signed-in devices can). Empty turns it off. Works as soon as it's saved. Easier: Settings → Phone does all of this for you.")],
    // Pyrex on your phone: every Pyrex can have its own (phone.mjs). Done at the PC, through Tailscale.
    phone: ["Phone", () => `<div id="phonebox" class="dim">Checking Tailscale…</div>`],
    help: ["Help", () =>
      `<div class="helphub">
        <button type="button" class="hcard" data-tour><i>◎</i><b>Take the tour</b><small>Seven short steps: each part of the Hearth lights up and says what it does. Click anywhere or Next to go on.</small></button>
        <button type="button" class="hcard" data-calib><i>⟳</i><b>Calibrate Pyrex</b><small>Six steps that set Pyrex up around you: who you are, your work, what to watch, how it talks, power-ups.</small></button>
        <button type="button" class="hcard" data-help><i>?</i><b>Help mode</b><small>A small sphere sits on every box of the page you're on; point at one to read what it's for. Press ? anywhere.</small></button>
        <button type="button" class="hcard" data-guide><i>☰</i><b>Guide</b><small>Every page and every part in one searchable list, with keyboard shortcuts. Tour any page from there.</small></button>
        ${S && S.edition === "starter" ? `<button type="button" class="hcard" data-checklist><i>✓</i><b>Getting started</b><small>Six things that make Pyrex fit you, ticked off as you do them.</small></button>
        <button type="button" class="hcard" data-library><i>⧉</i><b>Your skills library</b><small>Make a GitHub repo named skills-library so Pyrex can find, check and turn on skills for each project.</small></button>` : ""}
        <button type="button" class="hcard" data-resettours><i>↺</i><b>Show tours again</b><small>Each page's tour plays again the next time you open it.</small></button>
      </div>`],
    system: ["System", () =>
      row("Version", `page ${esc(HUD_BUILD)} · bridge ${esc(st.build || "?")}`, st.build === HUD_BUILD ? "They match." : NEEDS_RESTART) +
      row("Bridge", `127.0.0.1:${esc(String(st.port))}`, "Only this PC can reach it.") +
      row("Business repos", `<code>${esc(st.workspace)}</code>`, "") +
      row("Checks", `<button type="button" class="btn" data-dodoctor>Run Doctor</button> <button type="button" class="btn" data-restart>Restart Pyrex</button>`, "Doctor checks every part and names the fix.")],
    // a shared Pyrex: new versions from whoever shared it (update.mjs); the vault and settings are never touched
    updates: ["Updates", () => `<div id="updbox" class="dim">Loading…</div>`],
    // the owner: publish the starter edition so every shared copy can update itself (tools/make_starter.py)
    share: ["Share Pyrex", () => `<p>Your Pyrex stays yours. This builds the <b>starter edition</b>: the same Pyrex with none of your businesses, numbers, notes or keys, that adapts to whoever installs it. Publish once to an update repo and every copy (your brother's too) offers the update with one button; their profile, boards, money and notes are never touched.</p>
      <div id="sharebox" class="dim">Loading…</div>`],
  };
  if (st.edition === "starter") delete TABS.share;
  else TABS.updates = ["Updates", () => row("Edition", "Pyrex Owner", "Updates come from the private Pyrex main branch.") +
    row("Running build", esc(S.build || HUD_BUILD)) + '<div id="ownerupdates" aria-live="polite"></div>'];
  const render = (t) => {
    $("#mbody").innerHTML = `<div class="settings"><nav>${Object.entries(TABS).map(([k, [n]]) => `<button type="button" data-settab="${k}" aria-current="${k === t}">${esc(n)}</button>`).join("")}</nav>
      <section>${TABS[t][1]()}<p class="dim" id="setmsg"></p></section></div>`;
    addSaves();
  };
  // Every text field in Settings gets its own Save button and a state beside it (owner, Dec 7: pasting the phone
  // address with no Save left him unsure it was kept). Typing marks it "Not saved yet"; Save or Enter saves it.
  const TEXTSEL = 'input[type="text"][data-set], input[data-vtext], input[data-looktext], #shrepo';
  function addSaves() {
    for (const el of $("#mbody").querySelectorAll(TEXTSEL)) {
      if (el.nextElementSibling && el.nextElementSibling.classList.contains("fsave")) continue;
      el.dataset.saved = el.value;
      el.insertAdjacentHTML("afterend", `<button type="button" class="btn yes fsave" disabled>Save</button><span class="fstate" aria-live="polite"></span>`);
    }
  }
  const fieldState = (el, t, cls) => { const s = el.nextElementSibling && el.nextElementSibling.nextElementSibling; if (s && s.classList.contains("fstate")) { s.textContent = t; s.className = "fstate " + (cls || ""); } };
  async function saveField(el) {
    const btn = el.nextElementSibling; if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
    $("#setmsg").textContent = ""; $("#setmsg").className = "dim";
    await changeHandler({ target: el, viaSave: true });
    // some saves redraw the tab: find the field again by what it saves
    const sel = el.id ? "#" + el.id : el.dataset.set ? `[data-set="${el.dataset.set}"]` : el.dataset.vtext ? `[data-vtext="${el.dataset.vtext}"]` : `[data-looktext="${el.dataset.looktext}"]`;
    const now = $("#mbody").querySelector(sel) || el, nb = now.nextElementSibling, val = el.value;
    const bad = $("#setmsg") && $("#setmsg").classList.contains("fix");
    if (nb && nb.classList.contains("fsave")) nb.textContent = "Save";
    if (bad) { if (nb) nb.disabled = false; fieldState(now, "Not saved: " + $("#setmsg").textContent, "fix"); }
    else { now.dataset.saved = now.value = val; if (nb) nb.disabled = true; fieldState(now, val.trim() ? "✓ Saved" : "✓ Saved (cleared)", "ok"); }
  }
  if (!TABS[tab]) tab = "pyrex";   // a tab this edition doesn't have (e.g. Share in Starter) opens the first one
  window.pyrexSettingsTabs = Object.fromEntries(Object.entries(TABS).map(([k, [n]]) => [k, n]));
  modal("Settings", ""); render(tab); setTimeout(() => after(tab), 0);
  const msg = (t, bad) => { const m = $("#setmsg"); if (m) { m.textContent = t; m.className = bad ? "fix" : "dim"; } };
  $("#mbody").onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.ownercheck !== undefined) return ownerUpdates(true);
    if (b.dataset.settab) { render(b.dataset.settab); return after(b.dataset.settab); }
    if (b.dataset.vopen) { $("#modal").close(); if (window.pyrexWS) window.pyrexWS.open(b.dataset.vopen); return; }
    if (b.dataset.engine2) { const r = await jpost("/api/engine", { engine: b.dataset.engine2 }); if (r.error) return msg(r.error, true); st.engine = b.dataset.engine2; await load(); return render("pyrex"); }
    if (b.dataset.setmode !== undefined) { $("#modal").close(); $("#mode").click(); return; }
    if (b.dataset.voiceset !== undefined) { $("#modal").close(); $("#voiceset").click(); return; }
    if (b.dataset.opencustomize !== undefined) { $("#modal").close(); $("#customize").click(); return; }
    if (b.dataset.dodoctor !== undefined) { $("#modal").close(); $("#doctor").click(); return; }
    if (b.dataset.openyou !== undefined) { $("#modal").close(); if (window.pyrexStarter) setTimeout(() => window.pyrexStarter.open(), 50); return; }
    if (b.dataset.sleepnow !== undefined) { $("#modal").close(); setTimeout(() => window.pyrexPresence && window.pyrexPresence.sleep(), 300); return; }
    if (b.dataset.testsound !== undefined) { if (window.pyrexSfx) window.pyrexSfx.whoosh({ dur: 2.4 }); return; }
    if (b.dataset.testv !== undefined) { msg("Speaking…"); const r = await api("/api/voice/tts", { text: "Pyrex online. All systems running." }); if (r.ok) { new Audio(URL.createObjectURL(await r.blob())).play(); msg("That's the voice."); } else { const j = await r.json().catch(() => ({})); msg(j.error || "No voice is ready, so Pyrex uses the Windows voice.", true); } return; }
    if (b.dataset.vdel) { const r = await jpost("/api/voice/files/delete", { name: b.dataset.vdel }); if (!r.ok) return msg(r.error, true); return reopen("voice"); }
    if (b.dataset.kforge) { const r = await jpost("/api/keys/forge", { engine: b.dataset.kforge, on: b.dataset.on === "1" }); if (!r.ok) return msg(r.error, true); load(true); return reopen("keys"); }
    if (b.dataset.oon !== undefined || b.dataset.odel !== undefined || b.dataset.osave !== undefined) {
      const body = b.dataset.odel !== undefined ? { remove: true } : b.dataset.oon !== undefined ? { on: b.dataset.oon === "1" } :
        { name: $("#oname").value, url: $("#ourl").value, model: $("#omodel").value, tool: $("#otool").value, key: $("#oval").value.trim(), copyFrom: $("#ofrom")?.value || "" };
      const r = await jpost("/api/keys/other", body).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      if (!r.ok) return msg(r.error, true); load(true); return reopen("keys", b.dataset.osave !== undefined ? "Saved. Press Use it (billed) to switch it on." : "");
    }
    if (b.dataset.kcopy) { const r = await jpost("/api/keys/forge", { engine: b.dataset.kcopy, copy: true }); if (!r.ok) return msg(r.error, true); load(true); return reopen("keys"); }
    if (b.dataset.kdel) { const r = await jpost("/api/keys", { name: b.dataset.kdel, value: "" }); if (!r.ok) return msg(r.error, true); load(true); return reopen("keys"); }
    if (b.dataset.kadd !== undefined) {
      const kind = $("#knew").value, name = kind === "custom" ? "custom:" + $("#kname").value.trim() : kind, value = $("#kval").value.trim(); $("#kval").value = "";
      if (!value) return msg("Paste the key first.", true);
      const r = await jpost("/api/keys", { name, value }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      if (!r.ok) return msg(r.error, true); load(true); return reopen("keys", "Saved.");
    }
    if (b.dataset.claude) { $("#modal").close(); addMsg(`Opening Claude Code with ${b.dataset.claude} typed in. Press Enter in the terminal${b.dataset.claude === "/login" ? ", then finish signing in in your browser" : ""}.`, "pyrex"); startSession("pyrex", b.dataset.claude); return; }
    if (b.dataset.bstart !== undefined) { $("#modal").close(); if (window.pyrexBuild) window.pyrexBuild.start(); return; }
    if (b.dataset.learnnow !== undefined) { $("#modal").close(); if (window.pyrexBuild) window.pyrexBuild.habits(true); return; }
    if (b.dataset.phcheck !== undefined) { drawPhone(await jget("/api/phone").catch(() => null)); return; }
    if (b.dataset.phconnect !== undefined) {
      b.disabled = true; b.textContent = "Connecting…"; const r = await jpost("/api/phone/connect").catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      if (r.enableUrl) { window.open(r.enableUrl, "_blank", "noopener"); drawPhone(await jget("/api/phone").catch(() => null), { text: "Tailscale opened a page in your browser: click Enable for Serve there. Pyrex finishes by itself; press Check again in a moment." }); return; }
      if (!r.ok) { drawPhone(await jget("/api/phone").catch(() => null), { text: r.error || "That didn't work.", bad: true }); return; }
      drawPhone(await jget("/api/phone").catch(() => null), { text: "Done. Now steps 3 and 4 on your phone." }); load(true); return;
    }
    if (b.dataset.phstop !== undefined) { const r = await jpost("/api/phone/stop"); drawPhone(await jget("/api/phone").catch(() => null), { text: r.note || "Off." }); load(true); return; }
    if (b.dataset.updcheck !== undefined) { msg("Checking…"); drawUpdates(await jpost("/api/update/check")); return msg(""); }
    if (b.dataset.updapply !== undefined) {
      b.disabled = true; b.textContent = "Updating…"; const r = await jpost("/api/update/apply").catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      if (!r.ok) { b.disabled = false; b.textContent = "Update now"; return msg(r.error, true); }
      localStorageSet("pyrex.updated", JSON.stringify({ from: HUD_BUILD, to: r.version, at: Date.now() }));
      msg(`Updated to ${r.version} (${r.changed} files${r.backups.length ? `; your own changes to ${r.backups.length} file${r.backups.length > 1 ? "s" : ""} are kept in ${r.backupDir}` : ""}). Restarting…`);
      const rr = await jpost("/api/restart").catch(() => ({ ok: false }));
      if (!rr.ok) msg(`Updated to ${r.version}. Close Pyrex and double-click it on the Desktop to finish.`); else setTimeout(() => location.reload(), 9000);
      return;
    }
    if (b.dataset.shpublish !== undefined || b.dataset.shbuild !== undefined) {
      const pub = b.dataset.shpublish !== undefined, out = $("#shout"); b.disabled = true; const label = b.textContent; b.textContent = pub ? "Publishing…" : "Building…";
      const r = await jpost(pub ? "/api/starter/publish" : "/api/starter/build", { repo: $("#shrepo").value.trim(), notes: $("#shnotes").value.split("\n").map(x => x.trim()).filter(Boolean) }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      b.disabled = false; b.textContent = label; out.hidden = false; out.textContent = r.output || r.error || "";
      if (!r.ok) return msg(r.error || "That didn't work.", true);
      msg(pub ? "Published. Every starter that checks for updates will offer it." : "Built: dist\\Pyrex-Starter.zip in your Pyrex folder."); return;
    }
    if (b.dataset.vremove) { const r = await jpost("/api/profile", { action: "removeProject", key: b.dataset.vremove }); if (!r.ok) return msg(r.error, true); await load(true); if (window.pyrexWS && window.pyrexWS.reload) window.pyrexWS.reload(); return reopen("build", "Removed. Its board and money records stay in the vault."); }
    if (b.dataset.editboxes !== undefined) { $("#modal").close(); if (window.pyrexBoxes) window.pyrexBoxes.edit(true); return; }
    if (b.dataset.resetboxes !== undefined) { if (window.pyrexBoxes) window.pyrexBoxes.reset(); return msg("Box sizes reset."); }
    if (b.dataset.tour !== undefined) { $("#modal").close(); if (window.pyrexTour) window.pyrexTour.start("main", true); return; }
    if (b.dataset.checklist !== undefined) { $("#modal").close(); if (window.pyrexTour) setTimeout(() => window.pyrexTour.checklist(), 50); return; }
    if (b.dataset.library !== undefined) { $("#modal").close(); if (window.pyrexTour) setTimeout(() => window.pyrexTour.library(), 50); return; }
    if (b.dataset.calib !== undefined) { $("#modal").close(); if (window.pyrexCalibrate) setTimeout(() => window.pyrexCalibrate.open(), 50); return; }
    if (b.dataset.guide !== undefined) { $("#modal").close(); if (window.pyrexTour) setTimeout(() => window.pyrexTour.guide(), 50); return; }
    if (b.dataset.resettours !== undefined) { for (const p of ["main", "ws", "forge", "amaterasu", "lantern"]) localStorageSet("pyrex.tour." + p, ""); return msg("Done. Each page's tour plays the next time you open it."); }
    if (b.dataset.help !== undefined) { $("#modal").close(); if (window.pyrexTour) window.pyrexTour.help(true); return; }
  };
  const fmtDate = (d) => d ? new Date(d).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const drawPhone = (s, note) => { const box = $("#phonebox"); if (!box) return; if (!s) { box.textContent = "The bridge didn't answer."; return; }
    const step = (n, done, title, body) => `<li class="pstep ${done ? "done" : ""}"><i>${done ? "✓" : n}</i><div><b>${title}</b>${body}</div></li>`;
    const ready = s.serving && s.accepted && s.url;
    box.className = ""; box.innerHTML = `<p>Your own Pyrex on your phone: talk to it, hear what's waiting, confirm what it proposes. It goes through <b>Tailscale</b>, a free private network, so your phone reaches only <b>this</b> PC and nobody else's phone can (each person signs in with their own Tailscale account). Nothing is opened to the internet.</p>
      ${note ? `<p class="${note.bad ? "fix" : "ok"}">${esc(note.text)}</p>` : ""}
      ${s.funnel ? `<p class="fix">Tailscale Funnel (the public internet) is on for this PC. Pyrex refuses anything that comes through it, but switch it off: in a terminal, <code>tailscale funnel reset</code>.</p>` : ""}
      <ol class="psteps">
        ${step(1, s.installed && s.signedIn, "Tailscale on this PC", s.installed ? (s.signedIn ? `<small>Signed in${s.account ? " as " + esc(s.account) : ""}. This PC is <code>${esc(s.name)}</code>.</small>` : `<small>Installed, not signed in: open Tailscale from the taskbar and sign in (Google, Microsoft or GitHub is fine).</small>`)
          : `<small>Download it from <a href="https://tailscale.com/download" target="_blank" rel="noopener">tailscale.com/download</a>, install, and sign in. Free for personal use. Then press Check again.</small>`)}
        ${step(2, ready, "Let your phone reach Pyrex", ready ? `<small>On. Pyrex answers at <code>${esc(s.url)}</code> for ${s.logins && s.logins.length ? "devices signed in to Tailscale as <b>" + esc(s.logins.join(", ")) + "</b>" : "your devices"} only.</small>`
          : `<small>One button: Pyrex asks Tailscale to pass your phone's requests to it. The first time, Tailscale opens a page asking you to switch on "Serve"; click Enable there.</small><div><button type="button" class="btn yes" data-phconnect ${s.installed && s.signedIn ? "" : "disabled"}>Connect my phone</button></div>`)}
        ${step(3, false, "Tailscale on your phone", `<small>Install the Tailscale app (App Store or Google Play) and sign in with the <b>same account</b> as this PC${s.account ? ` (${esc(s.account)})` : ""}. Turn it on.</small>`)}
        ${step(4, false, "Open Pyrex on your phone", ready ? `<div class="pqr">${s.qr || ""}<div><small>Point your phone's camera at this code, or type <code>${esc(s.url)}</code>. Then add it to your home screen: on iPhone, Share → Add to Home Screen; on Android, ⋮ → Add to Home screen. Allow the microphone when it asks.</small></div></div>` : `<small>Once step 2 is done, a code to scan appears here.</small>`)}
      </ol>
      ${row("What the phone may do", `<label class="tog"><input type="checkbox" data-phfull ${s.full ? "checked" : ""}><i></i></label> <span class="dim">${s.full ? "Everything, like the PC" : "Read, talk, and confirm cards (recommended)"}</span>`, "Off: the phone can't open terminals, change settings or keys, install updates or skills, or restart Pyrex. Those stay at the PC, so a lost phone can't take over this computer.")}
      <p><button type="button" class="btn" data-phcheck>Check again</button> ${s.serving || s.accepted ? `<button type="button" class="btn" data-phstop>Turn phone access off</button>` : ""}</p>
      <p class="dim">Needs this PC on and awake. Your phone and someone else's Pyrex never connect: each Pyrex only answers devices on its own person's Tailscale.</p>`; };
  // Both Owner entry points use the same behind check and data-pyupdate handler.
  async function ownerUpdates(fresh) {
    const box = $("#ownerupdates");
    if (!box || st.edition !== "owner") return;
    box.textContent = "Checking the Owner checkout...";
    await checkUpd(fresh);
    if (!box.isConnected) return;
    const u = UPD;
    const check = '<button type="button" class="btn" data-ownercheck>Check now</button>';
    if (!u?.ok || u.skipped || !Number.isInteger(u.behind)) {
      box.innerHTML = row("Status", check, "Could not verify the Owner checkout. Check GitHub access and the project folder.");
      return;
    }
    const summary = u.behind ? u.behind + " incoming changes" : "No incoming changes";
    const info = summary + (u.ahead ? " | " + u.ahead + " local commits" : "");
    const aside = u.dirty || u.needsKeep, names = u.files || [];
    const action = !u.behind ? "" : aside ? ' <button type="button" class="btn yes" data-pyupdate data-keep="1">Update and keep my edits aside</button>' : ' <button type="button" class="btn yes" data-pyupdate>Update and restart</button>';
    const edited = names.length ? row("Edited on this PC", `<small>${names.map(esc).join("<br>")}${names.length === 40 ? "<br>…and maybe more" : ""}</small>`, "These changes aren't saved to GitHub. Ask Claude Code or Codex to commit and push them if you want to keep using them.") : "";
    box.innerHTML = row("Status", esc(info)) + edited + row("Updates", check + action,
      aside && u.behind ? "The update copies your edited files to os/backups, then installs GitHub's versions. Your edits will not be in the app afterwards until they are added back." :
      aside ? "Nothing to install. The next update will have to set these edits aside." :
      "Save drafts and finish active jobs before restarting.");
  }
  const drawUpdates = (u) => { const box = $("#updbox"); if (!box) return; if (!u) { box.textContent = "The bridge didn't answer."; return; }
    if (!u.source) { box.innerHTML = '<p>This copy of Pyrex wasn\'t set up for updates. Ask whoever shared it for the newest version.</p>'; return; }
    box.className = ""; box.innerHTML = row("This version", `${esc(u.current.version || "first install")}${u.current.published ? ` <span class="dim">· ${esc(fmtDate(u.current.published))}</span>` : ""}`, "") +
      row("Updates", `<button type="button" class="btn" data-updcheck>Check now</button>${u.checkedAt ? ` <span class="dim">checked ${esc(fmtDate(u.checkedAt))}</span>` : ""}`, "Pyrex checks once a day by itself and asks before installing anything.") +
      (u.error ? `<p class="fix">${esc(u.error)}</p>` : "") +
      (u.available ? `<div class="updnew"><b>New: Pyrex ${esc(u.available.version)}</b> <span class="dim">${esc(fmtDate(u.available.published))}</span><ul>${u.available.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>
        <button type="button" class="btn yes" data-updapply>Update now</button> <span class="dim">Your profile, boards, money, notes, keys and settings stay exactly as they are. Pyrex restarts by itself.</span></div>` : u.checkedAt && !u.error ? '<p class="ok">You have the newest version.</p>' : ""); };
  const drawShare = (s) => { const box = $("#sharebox"); if (!box) return; if (!s) { box.textContent = "The bridge didn't answer."; return; }
    box.className = ""; box.innerHTML =
      row("Update repo", `<input type="text" id="shrepo" value="${esc(s.repo)}" placeholder="https://github.com/bridgecitysites/pyrex-starter" spellcheck="false" style="min-width:26rem">`,
        "Once: on github.com make a new, empty repo (for example pyrex-starter; public is simplest, since the starter holds nothing of yours). Paste its address here. Never your own Pyrex's repo.") +
      row("Last published", s.last ? `Pyrex ${esc(s.last.version)} <span class="dim">· ${esc(fmtDate(s.last.published))}</span>` : '<span class="dim">Nothing yet</span>', s.last ? `Your Pyrex is on ${esc(s.build)}.` : "") +
      row("What's new", `<textarea id="shnotes" rows="6" style="width:100%;min-width:26rem" placeholder="One line per change. Leave empty to use your recent changes.">${esc((s.draft || []).join("\n"))}</textarea>`, "This is what the update shows before they press Update. Pick what fits them: delete lines they don't need to hear about.") +
      row("Send it", `<button type="button" class="btn yes" data-shpublish>Publish update</button> <button type="button" class="btn" data-shbuild>Only build the zip</button>`,
        "Publish builds the starter from your Pyrex as it is now, checks it for anything personal (it stops if it finds any), and pushes it to the update repo. A new person still starts from the zip: send it once, then updates arrive by themselves.") +
      `<pre id="shout" class="skillpre" hidden></pre>`; addSaves(); };
  const reopen = async (t, note) => { const n = await jget("/api/settings").catch(() => null); if (n && n.engine) Object.assign(st, n); render(t); after(t); if (note) msg(note); };
  const after = async (t) => {
    if (t === "build") {
      jget("/api/core").then(c => { const el = $("#corelist"); if (el) el.innerHTML = `${c.skills.map(esc).join(", ")}${c.plugins.map(p => ` · ${esc(p.name.split("@")[0])} ${p.declared ? "declared" : '<span class="fix">not declared</span>'}`).join("")}${c.restored.length ? ` · put back: ${c.restored.map(esc).join(", ")}` : ""}`; }).catch(() => {});
      if (st.edition !== "starter") jget("/api/profile").then(r => { const el = $("#venlist"); if (!el) return; const L = (r.profile && r.profile.projects) || [];
        el.innerHTML = L.length ? `<ul class="keylist">${L.map(x => `<li><span><b>${esc(x.name)}</b><small>${esc((r.templates[x.template] || {}).label || "")}</small></span><button type="button" class="mini" data-vopen="${esc(x.key)}">Open</button><button type="button" class="mini" data-vremove="${esc(x.key)}">Remove</button></li>`).join("")}</ul>` : "None yet."; }).catch(() => {});
    }
    if (t === "keys") { const k = $("#knew"); if (k) k.onchange = () => { $("#kname").hidden = k.value !== "custom"; }; }
    if (t === "phone") drawPhone(await jget("/api/phone").catch(() => null));
    if (t === "updates") {
      if (st.edition === "owner") await ownerUpdates(false);
      else drawUpdates(await jget("/api/update").catch(() => null));
    }
    if (t === "share") drawShare(await jget("/api/starter").catch(() => null));
  };
  const changeHandler = async (e) => {
    const el = e.target;
    if (el.matches && el.matches(TEXTSEL) && !e.viaSave) return;   // text fields save with their Save button
    if (el.id === "shrepo") { const r = await jpost("/api/starter/repo", { repo: el.value.trim() }).catch(() => ({ ok: false, error: "The bridge didn't answer." })); return r.ok ? msg("Saved.") : msg(r.error, true); }
    if (el.dataset.vpref || el.dataset.vtext || el.dataset.cvoice !== undefined) {
      const body = el.dataset.vpref ? { [el.dataset.vpref]: el.value } : el.dataset.vtext ? { [el.dataset.vtext]: el.value.trim() } : { customVoice: el.dataset.cvoice, ...(el.dataset.cvoice && /\.onnx$/i.test(el.dataset.cvoice) ? { engine: "piper" } : el.dataset.cvoice ? { engine: "kokoro" } : {}) };
      const r = await jpost("/api/voice/prefs", body).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      if (!r.ok) return msg(r.error, true); load(true); return reopen("voice", "Saved.");
    }
    if (el.dataset.phfull !== undefined) { const r = await jpost("/api/phone/full", { on: el.checked }); if (!r.ok) { el.checked = !el.checked; return msg(r.error, true); } drawPhone(await jget("/api/phone").catch(() => null)); return msg("Saved."); }
    if (el.dataset.vupload !== undefined) {
      for (const f of el.files) {
        if (f.size > 150e6) { msg(`${f.name} is too big.`, true); continue; }
        msg(`Uploading ${f.name}…`);
        const r = await fetch("/api/voice/files", { method: "POST", headers: { "x-pyrex-token": TOKEN, "x-file-name": encodeURIComponent(f.name), "content-type": "application/octet-stream" }, body: f }).then(x => x.json()).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
        if (!r.ok) return msg(r.error, true);
      }
      return reopen("voice", "Uploaded. Pick it below to use it.");
    }
    if (el.dataset.look) {   // local toggles
      if (el.dataset.look === "speakDefault") { if (el.checked !== speakOn) $("#speak").click(); return; }
      localStorageSet("pyrex.look." + el.dataset.look, el.checked ? "on" : "off"); applyLook();
      if (el.dataset.look === "wake" && window.pyrexPresence) el.checked ? window.pyrexPresence.startWake() : window.pyrexPresence.stopWake();
      return msg("Saved.");
    }
    if (el.dataset.lookrange) return;
    if (el.dataset.looktext) { localStorageSet("pyrex.look." + el.dataset.looktext, el.value.slice(0, 400)); return msg("Saved."); }
    if (el.dataset.local) {
      if (el.dataset.set === "focus") { setFocus(el.value); return msg("Saved."); }
      localStorageSet("pyrex.look." + el.dataset.set, el.value); applyLook(); return msg("Saved.");
    }
    if (el.dataset.set) {
      const value = el.type === "checkbox" ? el.checked : (el.dataset.set === "jobTimeoutMin" ? Number(el.value) : el.value);
      const r = await jpost("/api/settings", { key: el.dataset.set, value }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
      if (!r.ok) { msg(r.error, true); return; }
      msg(r.restart ? "Saved. It takes effect the next time you start Pyrex." : "Saved."); load(true);
    }
  };
  $("#mbody").onchange = changeHandler;
  $("#mbody").addEventListener("input", (e) => { const el = e.target; if (!el.matches || !el.matches(TEXTSEL)) return; const btn = el.nextElementSibling; const dirty = el.value !== el.dataset.saved;
    if (btn && btn.classList.contains("fsave")) btn.disabled = !dirty; fieldState(el, dirty ? "Not saved yet" : "", dirty ? "warn" : ""); });
  $("#mbody").addEventListener("keydown", (e) => { const el = e.target; if (e.key === "Enter" && el.matches && el.matches(TEXTSEL)) { e.preventDefault(); if (el.value !== el.dataset.saved) saveField(el); } });
  $("#mbody").addEventListener("click", (e) => { const b = e.target.closest(".fsave"); if (b) { e.stopPropagation(); saveField(b.previousElementSibling); } }, true);
  $("#mbody").oninput = (e) => { const el = e.target; if (el.dataset.lookrange) { localStorageSet("pyrex.look." + el.dataset.lookrange, el.value); const out = $("#" + el.dataset.lookrange + "v"); if (out) out.textContent = el.value + "%"; applyLook(); } };
}
window.pyrexSettings = openSettings;

// ---------- voice settings: the owner's own Groq and Gemini keys, typed here, kept on this PC only ----------
const VOICES = [["Charon", "informative, low"], ["Orus", "firm"], ["Iapetus", "clear"], ["Algenib", "gravelly"], ["Fenrir", "excitable"], ["Kore", "firm, higher"], ["Puck", "upbeat"], ["Zephyr", "bright"], ["Aoede", "breezy"], ["Enceladus", "breathy"]];
$("#voiceset").addEventListener("click", async () => {
  if (needS("Voice settings")) return;
  const k = await jget("/api/keys").catch(() => null);
  if (!k || !k.groq || !k.gemini) return modal("Voice settings", '<p class="fix">The bridge didn\'t answer.</p>');
  const v = S.voice || {}, cur = (S.config && S.config.geminiVoice) || "Charon";
  const field = (name, label, ph, hint) => `<label class="keyrow"><span>${label}</span><input type="password" autocomplete="off" spellcheck="false" data-key="${name}" placeholder="${k[name].set ? "saved · ends in " + esc(k[name].tail) + " · paste a new one to replace" : ph}">
    ${k[name].set ? `<button type="button" class="mini" data-clearkey="${name}">Remove</button>` : ""}</label><small class="dim">${hint}</small>`;
  modal("Voice settings", `<p>Pyrex listens with <b>${esc(({ groq: "Groq Whisper", whisper: "local Whisper" })[v.sttVia] || "the browser")}</b> and speaks with <b>${esc(({ gemini: "Gemini", kokoro: "Kokoro" })[v.ttsVia] || "a Windows voice")}</b>.</p>
    ${field("groq", "Groq key (listening)", "gsk_…", "While set, what you say to Pyrex is sent to Groq to be written down (Whisper large v3 turbo). Make one at console.groq.com.")}
    ${field("gemini", "Gemini key (speaking)", "paste your Google AI Studio key", "While set, Pyrex's spoken replies are sent to Google as text to be read aloud. Make one at aistudio.google.com.")}
    <label class="keyrow"><span>Pyrex's voice</span><select id="gvoice">${VOICES.map(([n, d]) => `<option value="${n}"${n === cur ? " selected" : ""}>${n} · ${d}</option>`).join("")}</select></label>
    <p class="dim">Keys are saved on this PC only (Pyrex's own folder in AppData), never in a repo, the vault or a receipt, and the page never gets them back. Don't paste keys into a chat: a key that was pasted anywhere else should be replaced with a fresh one.</p>
    <p class="askacts"><button type="button" class="btn yes" id="savekeys">Save</button> <button type="button" class="btn" id="testvoice">Test the voice</button> <span class="dim" id="keymsg"></span></p>`);
  const msg = (t, bad) => { const m = $("#keymsg"); m.textContent = t; m.className = bad ? "fix" : "dim"; };
  $("#mbody").onclick = async (e) => {
    const c = e.target.closest("[data-clearkey]");
    if (c) { const r = await jpost("/api/keys", { name: c.dataset.clearkey, value: "" }); msg(r.ok ? "Removed." : r.error, !r.ok); load(true); return; }
    if (e.target.id === "savekeys") {
      for (const inp of $("#mbody").querySelectorAll("input[data-key]")) {
        if (!inp.value.trim()) continue;
        const r = await jpost("/api/keys", { name: inp.dataset.key, value: inp.value.trim() }).catch(() => ({ ok: false, error: "The bridge didn't answer." }));
        inp.value = "";
        if (!r.ok) return msg(r.error, true);
      }
      await jpost("/api/voice/prefs", { geminiVoice: $("#gvoice").value });
      msg("Saved."); load(true); return;
    }
    if (e.target.id === "testvoice") {
      msg("Speaking…");
      await jpost("/api/voice/prefs", { geminiVoice: $("#gvoice").value });
      const r = await api("/api/voice/tts", { text: "Pyrex online. All systems running." });
      if (r.ok) { const a = new Audio(URL.createObjectURL(await r.blob())); a.play(); msg("That's the voice."); }
      else { const j = await r.json().catch(() => ({})); msg(j.error || "No cloud or local voice is set up, so Pyrex uses the Windows voice.", true); }
    }
  };
});
$("#termext").addEventListener("click", async () => { const repo = $("#termrepo").value || "pyrex"; const r = await jpost("/api/terminal", { repo }); addMsg(r.ok ? `Opened Windows Terminal in ${repo}.` : r.error, "pyrex"); });
$("#termtabs").addEventListener("click", (e) => { const c = e.target.closest("[data-close]"); if (c) { e.stopPropagation(); closeTab(c.dataset.close); } });
window.addEventListener("resize", () => { const u = tabsUI.get(activeTab); if (u && !$("#termdrawer").hidden) fitTab(u); });
$("#pull").addEventListener("click", async () => { const r = await jpost("/api/repos/pull"); addMsg("Pulled: " + Object.entries(r.out || {}).map(([k, ok]) => `${k} ${ok ? "✓" : "✕ (" + ((r.why || {})[k] || "didn't pull") + ")"}`).join(", "), "pyrex"); checkUpd(true); load(true); });
$("#sync").addEventListener("click", async () => { const r = await jpost("/api/vault/sync"); addMsg(r.ok ? (r.note || "Vault pushed to GitHub.") : "Sync failed: " + r.error, "pyrex"); });
$("#mode").addEventListener("click", async () => {
  if (needS("Mode")) return;
  const next = S.mode === "trusted" ? "guarded" : "trusted";
  if (next === "trusted" && (await askForm("Switch to Trusted?", "<p>Trusted mode runs T2 skills (ones that change plans or repos) without asking each time. T3 skills (send, post, spend, sign up, deploy, delete) still never run.</p>", "Switch to Trusted", "Stay Guarded")) === null) return;
  await jpost("/api/mode", { mode: next }); load();
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
$("#voicehint").textContent = "Ctrl+Alt+J (anywhere) or Ctrl+Space to talk · pause to send · Esc cancels";
// for the Watchfire (ws.js)
// Pictures for a Claude Code session (Dec 11): saved in that business's folder by the bridge (uploads.mjs); resolves { ok, path } or { ok:false, error }
async function uploadPicture(file, repo) {
  if (!file || !/^image\/(png|jpe?g|gif|webp)$/i.test(file.type || "")) return { ok: false, error: "Only PNG, JPEG, GIF or WebP pictures work here." };
  if (file.size > 12 * 1024 * 1024) return { ok: false, error: "That picture is over 12 MB. Make it smaller and try again." };
  try { const r = await fetch(`/api/upload?repo=${encodeURIComponent(repo)}`, { method: "POST", headers: { "x-pyrex-token": TOKEN, "x-file-name": encodeURIComponent(file.name || "picture.png"), "content-type": "application/octet-stream" }, body: file });
    return await r.json(); } catch { return { ok: false, error: "Couldn't save the picture. Is Pyrex running?" }; }
}
const picturesOf = (dt) => [...((dt && dt.files) || [])].filter(f => /^image\//i.test(f.type || ""));
window.pyrexHUD = { upload: uploadPicture, pictures: picturesOf, jobs: () => [...jobs.values()], startSession, drawer: (v) => drawer(v), fit: () => { const u = tabsUI.get(activeTab); if (u) fitTab(u); }, focusOf: () => focus, bizName: (k) => bizName(k), state: () => S, setFocus: (k) => setFocus(k, true), focus: () => focus,
  newTerminal: (repo) => { setFocus(repo, true); newTerminal(); },
  activeTerminal: () => activeTab, terminalReady: id => !!tabsUI.get(id)?.got,
  selectTab: (id) => { if (tabsUI.has(id)) selectTab(id); }, tabs: () => [...tabsUI.values()].map(u => ({ id: u.id, ended: u.ended })),
  note: (text) => addMsg(text, "pyrex"),
  ask: (text, via) => ask(text, via), listen: () => startListening(),
  modal: (t, h) => modal(t, h), addMsg: (t, w) => addMsg(t, w), reload: () => load(true), talk: () => talk.slice(), md: (t) => md(t), esc: (t) => esc(t), speak: (t) => speak(t), isSpeaking: () => speakOn,
  showDoc: (title, text) => modal(title, text == null ? '<p class="empty">That document isn\'t available.</p>' : md(text)),
};
// panel codes in each header, like the film panels' station tags (labels only, no figures)
document.querySelectorAll("main .panel > h2").forEach((h, i) => {
  const name = (h.firstChild && h.firstChild.textContent || "").trim().replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "PNL";
  const code = document.createElement("span"); code.className = "pcode"; code.setAttribute("aria-hidden", "true");
  code.innerHTML = `${name}<i>·</i>${String(i + 1).padStart(2, "0")}`;
  const btn = h.querySelector(".mini"); h.insertBefore(code, btn || null);
});
const t0 = Date.now();   // session time, bottom right
setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $("#uptime").textContent = [s / 3600, (s / 60) % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, "0")).join(":"); }, 1000);
connect(); load(); termInit(); if (muted()) setMute(true);
setTimeout(() => document.body.classList.remove("booting"), 2200);
setInterval(() => load(), 60000);
