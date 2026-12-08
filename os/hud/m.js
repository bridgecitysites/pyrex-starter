// Pyrex on the phone (owner, Dec 4): the main page only, voice first. It talks to the same bridge as the PC
// (through Tailscale, docs/phone-access.md), so everything said here updates the real Pyrex. Records only change
// when you press Confirm or Build on a card, the same as on the PC; Pyrex never approves anything.
const $ = (s) => document.querySelector(s);
const TOKEN = (document.querySelector('meta[name="pyrex-token"]') || {}).content || "";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const api = (p, body, type) => fetch(p, { method: body !== undefined ? "POST" : "GET", headers: { "x-pyrex-token": TOKEN, "content-type": type || "application/json" },
  body: body === undefined ? undefined : type ? body : JSON.stringify(body) });
const jget = (p) => api(p).then(r => r.json());
const jpost = (p, b = {}) => api(p, b).then(r => r.json());
const setState = (s) => { document.body.dataset.state = s; $("#mstate").textContent = ({ idle: "Tap me to talk", listening: "Listening", working: "Thinking", speaking: "Speaking", error: "Something went wrong" })[s] || s; };

let S = null, talk = [], convo = false, busy = false, aborted = false;

// ---------- opening: Pyrex ignites small in the centre of the screen, then settles into its place ----------
// (the orb is only ever shown at or below its real size, so the canvas stays as sharp as the screen allows)
const stage = () => $(".stage");
function intro() {
  stage().style.transition = "none";
  const r = $("#orb").getBoundingClientRect(), dy = innerHeight / 2 - (r.top + r.height / 2);
  stage().style.setProperty("--dy", dy + "px"); stage().style.setProperty("--sc", ".35");
  void stage().offsetWidth; stage().style.transition = "";
  requestAnimationFrame(() => { stage().style.setProperty("--sc", "1"); setTimeout(() => { document.body.classList.remove("intro"); stage().style.setProperty("--dy", "0px"); }, 1200); });
}
// during a conversation Pyrex rises to the top third and the words come in below it; the page behind blurs
function lift(on) {
  document.body.classList.toggle("taking", on); $("#take").hidden = !on;
  if (on) go(0);
  if (!on) { stage().style.setProperty("--dy", "0px"); stage().style.setProperty("--sc", "1"); return; }
  stage().style.setProperty("--dy", "0px"); stage().style.setProperty("--sc", "1");
  const r = $("#orb").getBoundingClientRect(), dy = innerHeight * .27 - (r.top + r.height / 2);
  stage().style.setProperty("--dy", dy + "px"); stage().style.setProperty("--sc", ".78");
}
// ---------- the two pages: swipe left for the details, right for Pyrex ----------
const pages = $("#pages"), dots = [...document.querySelectorAll(".dots [data-page]")];
function go(i) { pages.scrollTo({ left: i * pages.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
pages.addEventListener("scroll", () => {
  const i = Math.round(pages.scrollLeft / Math.max(1, pages.clientWidth));
  dots.forEach((d, j) => d.setAttribute("aria-current", String(i === j)));
  if (i === 1) { $("#swipehint").classList.add("gone"); try { localStorage.setItem("pyrex.m.swiped", "1"); } catch {} }
}, { passive: true });
dots.forEach(d => d.addEventListener("click", () => go(+d.dataset.page)));
try { if (localStorage.getItem("pyrex.m.swiped") === "1") $("#swipehint").classList.add("gone"); } catch {}

// ---------- the page ----------
async function load() {
  try { S = await jget("/api/state"); } catch { $("#mstatus").textContent = "can't reach your PC"; $("#mfoot").textContent = "Pyrex runs on your PC. Is it on, awake and running Pyrex? Is Tailscale on?"; return; }
  if (S.error) { $("#mstatus").textContent = "not allowed"; $("#mfoot").textContent = S.error; return; }
  const P = S.profile, starter = S.edition === "starter";
  $("#mbrand").textContent = starter && P && P.name ? `${P.name}'s OS` : "Pyrex OS";
  window.pyrexBrand = { ring: starter ? `PYREX OS · ${P && P.name ? P.name.toUpperCase() + "'S OS" : "YOUR OS"} · ` : "PYREX OS · BRIDGE CITY · SASKATOON · " };
  document.body.dataset.mode = S.mode || "guarded";
  $("#mstatus").textContent = `${S.engines && S.engines.claude ? "online" : "Claude Code not found"} · ${S.mode}`;
  const waits = S.openItems || [];
  $("#mwaitn").textContent = waits.length || "";
  $("#mwait").innerHTML = waits.slice(0, 6).map(w => `<li>${esc(w)}</li>`).join("") || '<li class="empty">Nothing waits on you.</li>';
  const d = (S.directives && S.directives.items) || [];
  $("#mdir").innerHTML = d.slice(0, 4).map(x => `<li class="${x.done ? "done" : ""}">${esc(x.text)}</li>`).join("") || '<li class="empty">No plan yet. Say “plan my day”.</li>';
  $("#mbizh").textContent = starter ? "Projects" : "Businesses";
  $("#mbiz").innerHTML = (S.businesses || []).slice(0, 12).map(b => `<li><b>${esc(b.name)}</b><small>${esc(String(b.stage || "").slice(0, 90))}</small>${b.next ? `<span class="nx">${esc(String(b.next).slice(0, 120))}</span>` : ""}</li>`).join("") || '<li class="empty">Nothing followed yet.</li>';
  const jobs = (S.jobs || []).slice(-4).reverse();
  $("#mlog").innerHTML = jobs.map(j => `<li><time>${esc(String(j.startedAt || j.at || "").slice(11, 16))}</time><span>${esc(j.label || j.skill)} · ${esc(j.status)}</span></li>`).join("") || '<li class="empty">No runs yet today.</li>';
  $("#mfoot").textContent = `Pyrex ${S.build} · on your PC · updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
}
setInterval(() => { if (!document.hidden && !busy) load(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
setInterval(() => { $("#mclock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }, 1000);

// a spoken rundown from what's on the page, no model needed
function rundown() {
  if (!S) return "I can't reach your PC right now.";
  const w = S.openItems || [], d = ((S.directives && S.directives.items) || []).filter(x => !x.done), run = (S.jobs || []).filter(j => j.status === "running");
  const parts = [w.length ? `${w.length} thing${w.length > 1 ? "s" : ""} wait on you. First: ${w[0]}` : "Nothing waits on you."];
  if (d.length) parts.push(`Top of today: ${d[0].text}.`);
  if (run.length) parts.push(`${run.length} run${run.length > 1 ? "s are" : " is"} going: ${run.map(j => j.label || j.skill).join(", ")}.`);
  const moving = (S.businesses || []).filter(b => b.next).slice(0, 2);
  if (moving.length) parts.push(moving.map(b => `${b.name.split(" (")[0]}: next, ${b.next}`).join(". ") + ".");
  return parts.join(" ");
}

// ---------- sound out: unlocked by the tap that starts talking, as phones require ----------
let actx = null;
function unlock() {
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch {}
  try { if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance("")); } catch {}
}
async function speak(text) {
  if (aborted || !text) return;
  setState("speaking");
  try {
    if (S && S.voice && S.voice.tts && actx) {
      const r = await api("/api/voice/tts", { text: text.slice(0, 1200) });
      if (r.ok) {
        const buf = await actx.decodeAudioData(await r.arrayBuffer()), src = actx.createBufferSource(), an = actx.createAnalyser();
        src.buffer = buf; src.connect(an); an.connect(actx.destination); an.fftSize = 512; const a = new Uint8Array(512); let on = true;
        const step = () => { if (!on) return; an.getByteTimeDomainData(a); let s = 0; for (const v of a) { const x = (v - 128) / 128; s += x * x; } window.pyrexLevel = Math.min(1, Math.sqrt(s / a.length) * 4); requestAnimationFrame(step); }; step();
        stopSound = () => { try { src.stop(); } catch {} };
        await new Promise(res => { src.onended = res; src.start(); }); on = false; window.pyrexLevel = 0; return;
      }
    }
    if ("speechSynthesis" in window) await new Promise(res => { const u = new SpeechSynthesisUtterance(text.replace(/\n/g, ". ")); u.rate = 1.05; u.onend = res; u.onerror = res; speechSynthesis.speak(u); stopSound = () => speechSynthesis.cancel(); });
  } catch {} finally { stopSound = () => {}; if (!aborted) setState("idle"); }
}
let stopSound = () => {};

// ---------- voice in ----------
let rec = null, stream = null, vad = 0, recog = null;
async function listen() {
  if (busy) return; aborted = false; unlock(); lift(true); $("#tsaid").textContent = ""; $("#tcard").hidden = true; setState("listening");
  const serverSTT = S && S.voice && S.voice.stt, SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!serverSTT && SR) {   // no Groq key or local Whisper on the PC: the phone's own speech recognition
    recog = new SR(); recog.lang = "en-US"; recog.interimResults = true;
    recog.onresult = (e) => { const t = [...e.results].map(r => r[0].transcript).join(" "); $("#tsaid").textContent = t; if (e.results[e.results.length - 1].isFinal) { recog.stop(); ask(t, "voice"); } };
    recog.onerror = () => { if (!aborted) { $("#tanswer").textContent = "I couldn't hear that. Tap the flame to try again."; setState("idle"); } };
    recog.start(); return;
  }
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { $("#tanswer").textContent = "I need the microphone. Allow it for this page in your phone's settings, or type below."; setState("idle"); return; }
  const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || "";
  const chunks = []; rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach(t => t.stop()); clearInterval(vad); window.pyrexLevel = 0;
    if (aborted || !chunks.length) return;
    setState("working"); $("#tsaid").textContent = "…";
    const blob = new Blob(chunks, { type: rec.mimeType || type || "audio/webm" });
    const r = await api("/api/voice/stt", blob, blob.type).then(x => x.json()).catch(() => ({ ok: false }));
    if (!r.ok || !String(r.text || "").trim()) { $("#tsaid").textContent = ""; $("#tanswer").textContent = r.error || "I didn't catch that. Tap the flame to try again."; setState("idle"); return; }
    ask(r.text, "voice");
  };
  rec.start(250);
  // stop on a pause: once speech is heard, 1.3 s of quiet sends it; nothing in 8 s cancels
  const an = actx.createAnalyser(); actx.createMediaStreamSource(stream).connect(an); an.fftSize = 512; const a = new Uint8Array(512);
  const t0 = Date.now(); let heard = false, quiet = 0;
  vad = setInterval(() => {
    an.getByteTimeDomainData(a); let s = 0; for (const v of a) { const x = (v - 128) / 128; s += x * x; } const lvl = Math.min(1, Math.sqrt(s / a.length) * 4); window.pyrexLevel = lvl;
    const now = Date.now(); if (lvl > .08) { heard = true; quiet = 0; } else if (heard && !quiet) quiet = now;
    if ((heard && quiet && now - quiet > 1300) || now - t0 > 45000) { clearInterval(vad); rec.state !== "inactive" && rec.stop(); }
    else if (!heard && now - t0 > 8000) { clearInterval(vad); aborted = true; rec.state !== "inactive" && rec.stop(); stream.getTracks().forEach(t => t.stop()); $("#tanswer").textContent = "I didn't hear anything."; setState("idle"); if (!convo) setTimeout(close, 1400); }
  }, 100);
}
function stopAll() { aborted = true; clearInterval(vad); try { rec && rec.state !== "inactive" && rec.stop(); } catch {} try { stream && stream.getTracks().forEach(t => t.stop()); } catch {} try { recog && recog.abort(); } catch {} stopSound(); window.pyrexLevel = 0; busy = false; setState("idle"); }
function close() { stopAll(); lift(false); load(); }

// ---------- asking ----------
async function ask(text, via = "typed") {
  text = String(text || "").trim(); if (!text) return;
  busy = true; aborted = false; unlock(); lift(true); $("#tsaid").textContent = text; $("#tanswer").textContent = ""; $("#tcard").hidden = true; setState("working");
  talk.push({ who: "you", text }); talk = talk.slice(-12);
  let r; try { r = await jpost("/api/ask", { text, via, history: talk.slice(0, -1) }); } catch { r = { text: "I can't reach your PC right now." }; }
  busy = false; if (aborted) return;
  const answer = r.text || r.error || "No answer.";
  talk.push({ who: "pyrex", text: answer });
  $("#tanswer").textContent = answer.replace(/[*_`#]/g, "");
  if (r.proposal) card(r.proposal); else if (r.blueprint) blueprint(r.blueprint);
  if (r.job) $("#tanswer").textContent += `\n\nStarted on your PC: ${r.job.label || r.job.skill}.`;
  await speak(answer.replace(/[*_`#]/g, "").replace(/\n+/g, ". ").slice(0, 900));
  if (aborted) return;
  load();
  if (convo && !r.proposal && !r.blueprint) setTimeout(() => { if (!aborted && !busy) listen(); }, 350);
}

// a record Pyrex wants to make: only Confirm writes it (the same endpoints as the PC's cards)
function card(p) {
  const c = $("#tcard"), it = p.item || {}, biz = p.biz;
  const line = p.action === "order.add" ? `Work order for ${biz}: ${it.text || ""}` : p.action === "crm.move" ? `${p.name} → ${it.stage}`
    : p.action === "money.add" ? `${biz}: ${it.dir === "out" ? "money out" : "money in"} $${Number(it.amount || 0).toLocaleString("en-CA")} · ${it.category || ""}`
    : p.action === "note.add" ? `Remember: ${p.text}` : p.action === "project.add" ? `Follow a new project: ${(p.project || {}).name || ""}` : `${biz || ""}: ${it.name || ""}${it.stage ? " · " + it.stage : ""}`;
  c.innerHTML = `<b>${esc(p.say || "Record this?")}</b><p>${esc(line)}</p><div class="row"><button type="button" class="yes" data-y>Confirm</button><button type="button" data-n>Cancel</button></div>`; c.hidden = false;
  c.querySelector("[data-n]").onclick = () => { c.innerHTML = "<p>Cancelled. Nothing was recorded.</p>"; };
  c.querySelector("[data-y]").onclick = async () => {
    const r = p.action === "order.add" ? await jpost("/api/forge/orders", { action: "add", biz, text: it.text })
      : p.action === "crm.move" ? await jpost(`/api/books/${biz}`, { kind: "crm", action: "update", id: p.id, item: it })
      : p.action === "note.add" ? await jpost("/api/profile", { action: "note", text: p.text })
      : p.action === "project.add" ? await jpost("/api/profile", { action: "addProject", project: { ...(p.project || {}), source: { type: "none" } } })
      : p.action === "project.update" ? await jpost("/api/profile", { action: "updateProject", key: p.key, project: p.project || {} })
      : p.action === "profile.set" ? await jpost("/api/profile", { action: "set", fields: p.fields || {} })
      : await jpost(`/api/books/${biz}`, { kind: p.action === "money.add" ? "money" : "crm", action: "add", item: it });
    c.innerHTML = r.ok ? "<p>Recorded. Your PC has it.</p>" : `<p>${esc(r.error || "That didn't save.")}</p>`;
    if (r.ok) { speak("Done."); load(); }
  };
}
// a whole new setup: the short version, with Build (the board, numbers and agent team appear on the PC)
function blueprint(bp) {
  const c = $("#tcard");
  c.innerHTML = `<b>Build: ${esc(bp.project.name)}</b><p>${esc(bp.label)} · ${esc(bp.board.stages.join(" › "))}${bp.agentCount ? ` · ${bp.agentCount} AI agents` : ""}${bp.firstSteps.length ? ` · first: ${esc(bp.firstSteps[0])}` : ""}</p>
    <div class="row"><button type="button" class="yes" data-y>Build it</button><button type="button" data-n>Not now</button></div>`; c.hidden = false;
  c.querySelector("[data-n]").onclick = () => { c.innerHTML = "<p>Not built. Nothing changed.</p>"; };
  c.querySelector("[data-y]").onclick = async () => { const r = await jpost("/api/build/apply", { blueprint: bp }); c.innerHTML = r.ok ? `<p>Built. ${esc(bp.project.name)} is in the Watchfire on your PC.</p>` : `<p>${esc(r.error || "That didn't build.")}</p>`; if (r.ok) speak(`${bp.project.name} is built.`); };
}

// ---------- controls ----------
$("#orb").addEventListener("click", () => { if (document.body.classList.contains("taking")) { stopAll(); return listen(); } listen(); });
$("#mmic").addEventListener("click", () => listen());
$("#tstop").addEventListener("click", close);
$("#tconvo").addEventListener("click", (e) => { convo = !convo; e.currentTarget.setAttribute("aria-pressed", String(convo)); try { localStorage.setItem("pyrex.m.convo", convo ? "1" : "0"); } catch {} });
$("#take").addEventListener("click", (e) => { if (e.target.id === "take" && !busy && document.body.dataset.state === "idle") close(); });
$("#mask").addEventListener("submit", (e) => { e.preventDefault(); const q = $("#mq"); const t = q.value; q.value = ""; q.blur(); ask(t); });
document.querySelector(".chips").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.say === "brief") { unlock(); aborted = false; lift(true); await load(); const t = rundown(); $("#tsaid").textContent = "Brief me"; $("#tanswer").textContent = t; $("#tcard").hidden = true; await speak(t); return; }
  ask(b.dataset.ask);
});
try { convo = localStorage.getItem("pyrex.m.convo") === "1"; $("#tconvo").setAttribute("aria-pressed", String(convo)); } catch {}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
setState("idle"); load().then(() => requestAnimationFrame(intro));
