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
  if (i >= 1) { $("#swipehint").classList.add("gone"); try { localStorage.setItem("pyrex.m.swiped", "1"); } catch {} }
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
  forgeInit();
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

// ---------- the Forge page (Dec 11, owner): watch a business's Claude Code session, tell it what to do, look at the site ----------
const FNAMES = { websites: "Website creation", marketing: "Marketing agency", "e-commerce": "E-commerce", clipping: "Clipping", "r-d": "R&D", "3d-model-house-tour": "3D House Tours", hq: "HQ", pyrex: "Pyrex itself", cozy: "Cozy Party" };
let fkey = ""; try { fkey = localStorage.getItem("pyrex.m.forge") || ""; } catch {}
let fpics = [], fsites = [], fpk = "", fsiteAt = 0;
const onForge = () => Math.round(pages.scrollLeft / Math.max(1, pages.clientWidth)) === 2;
function forgeInit() {
  const sel = $("#fbiz"); if (!sel || !S) return;
  const keys = (S.repos || []).filter(r => r.present !== false && r.key !== "job-finder" && r.key !== "skills-library").map(r => r.key);
  if (!keys.length) { sel.innerHTML = '<option value="">No folders on this PC yet</option>'; return; }
  if (!keys.includes(fkey)) fkey = keys.includes("websites") ? "websites" : keys[0];
  const name = (k) => ((S.profile && S.profile.projects) || []).find(p => p.key === k)?.name || FNAMES[k] || k;
  sel.innerHTML = keys.map(k => `<option value="${esc(k)}" ${k === fkey ? "selected" : ""}>${esc(name(k))}</option>`).join("");
}
// which AI works on the PC's terminals (Claude Code or Codex): the same switch as the PC's, and the work carries over (bridge: handoff.mjs)
const ENG = () => (S && S.engine === "codex" ? "Codex" : "Claude Code");
function forgeEngine() {
  const e = S && S.engine === "codex" ? "codex" : "claude";
  document.querySelectorAll("#feng button").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.eng === e)); b.disabled = !!(S && S.engines && !S.engines[b.dataset.eng]); b.title = b.disabled ? "Not installed on your PC" : ""; });
  $("#fsesst").textContent = "From " + ENG(); $("#fgo").textContent = "Send to " + ENG(); $("#fmsg").setAttribute("aria-label", "Message to the " + ENG() + " session");
}
async function forgeHand() {
  const r = await jget("/api/handoff").catch(() => null), h = $("#fhand"); if (!r || !r.ok) { h.hidden = true; return; }
  const n = (r.notes || []).find((x) => x.repo === fkey && !x.delivered && !x.stale && x.from !== r.engine);
  h.hidden = !n; if (n && n.reason === "usage limit") h.textContent = `${n.from === "codex" ? "Codex" : "Claude Code"} hit its usage limit here. Its last screen is kept: switch to ${n.from === "codex" ? "Claude Code" : "Codex"} above and send your message to carry on.`; else if (n) h.textContent = `Notes from the last ${n.from === "codex" ? "Codex" : "Claude Code"} session here are waiting. They go along with your next message.`;
}
document.querySelectorAll("#feng button").forEach((b) => b.addEventListener("click", async () => {
  if (!S || b.disabled || (S.engine === "codex" ? "codex" : "claude") === b.dataset.eng) return;
  $("#fstate").textContent = "Switching to " + (b.dataset.eng === "codex" ? "Codex" : "Claude Code") + "…";
  const r = await jpost("/api/engine", { engine: b.dataset.eng }).catch(() => ({ error: "Can't reach your PC." }));
  if (r.error) { $("#fstate").textContent = r.error; return; }
  await load(); forgeEngine(); forgeLive(); forgeHand();
}));
async function forgeLive() {
  forgeEngine(); forgeHand();
  if (!fkey) return; const k = fkey;
  const r = await jget(`/api/forge/live?repo=${encodeURIComponent(k)}`).catch(() => null);
  if (k !== fkey) return; if (!r || !r.ok) { $("#fstate").textContent = "Can't reach your PC."; return; }
  const st = $("#fstate"), box = $("#fsess");
  if (!r.tab) { st.className = "fstate"; st.textContent = `No ${ENG()} session is running here. Sending a message starts one.`; box.textContent = "Nothing yet."; return; }
  const live = !r.tab.ended; st.className = "fstate" + (live ? " on" : "");
  st.textContent = live ? `${r.engine === "codex" ? "Codex" : "Claude Code"} is running here (since ${new Date(r.tab.started).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}).` : `The last ${r.engine === "codex" ? "Codex" : "Claude Code"} session has ended. Sending a message starts a new one.`;
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 60; box.textContent = r.text || "(quiet)"; if (near) box.scrollTop = box.scrollHeight;
}
async function forgeSites(force) {
  if (!fkey || (!force && Date.now() - fsiteAt < 30000)) return; fsiteAt = Date.now(); const k = fkey;
  const d = await jget(`/api/studio/${encodeURIComponent(k)}${force ? "?fresh=1" : ""}`).catch(() => null); if (!d || !d.ok || k !== fkey) return;
  fpk = d.pk; fsites = [...d.sites.map(x => ({ ...x, biz: k })), ...(d.others || [])].sort((a, b) => b.mtime - a.mtime).slice(0, 24);
  const sel = $("#fsite"), was = sel.value;
  sel.innerHTML = fsites.length ? fsites.map((x, i) => `<option value="${i}">${esc((x.biz !== k ? (x.bizName || x.biz) + " · " : "") + (x.dir || "(main page)"))}</option>`).join("") : '<option value="">No website drafts here</option>';
  sel.value = was && fsites[+was] ? was : "0";
  showSite();
}
function showSite() {
  const x = fsites[+$("#fsite").value], fr = $("#fpreview"); if (!x) { fr.removeAttribute("src"); $("#fopen").hidden = true; return; }
  const url = `/preview/${fpk}/${x.biz}/${x.index.split("/").map(encodeURIComponent).join("/")}`;
  if (fr.getAttribute("src") !== url) fr.src = url; $("#fopen").href = url; $("#fopen").hidden = false;
}
function fchips() { $("#fchips").innerHTML = fpics.map((p, i) => `<span class="st-chip"><img src="${p.url}" alt="picture ${i + 1}"><button type="button" data-fx="${i}" aria-label="Remove picture ${i + 1}">✕</button></span>`).join(""); }
$("#fbiz").addEventListener("change", (e) => { fkey = e.target.value; try { localStorage.setItem("pyrex.m.forge", fkey); } catch {} fsiteAt = 0; $("#fsess").textContent = "…"; forgeLive(); forgeSites(true); });
$("#fsite").addEventListener("change", showSite);
$("#freload").addEventListener("click", () => { const fr = $("#fpreview"), u = fr.getAttribute("src"); if (u) { fr.src = "about:blank"; setTimeout(() => { fr.src = u; }, 60); } forgeSites(true); forgeLive(); });
$("#fpic").addEventListener("click", () => $("#ffile").click());
$("#ffile").addEventListener("change", async (e) => {
  for (const f of [...e.target.files].slice(0, 6 - fpics.length)) { try { const p = await shrink(f); fpics.push({ ...p, name: f.name }); } catch { $("#fstate").textContent = `${f.name} isn't a picture this phone can open.`; } }
  e.target.value = ""; fchips();
});
$("#fchips").addEventListener("click", (e) => { const i = e.target.dataset && e.target.dataset.fx; if (i === undefined) return; URL.revokeObjectURL(fpics[+i].url); fpics.splice(+i, 1); fchips(); });
$("#fgo").addEventListener("click", async () => {
  const btn = $("#fgo"), box = $("#fmsg"), text = box.value.trim(); if (!fkey || (!text && !fpics.length)) return;
  btn.disabled = true; $("#fstate").textContent = "Sending…";
  const paths = [];
  for (const p of fpics) {   // pictures go into that business's folder first (the PC's own rules: pictures only, kept out of git)
    const blob = p.blob;   // kept from shrink (a blob: address can't be fetched under the page's rules)
    const r = await api(`/api/upload?repo=${encodeURIComponent(fkey)}`, blob, "application/octet-stream").then(x => x.json()).catch(() => ({ ok: false }));
    if (!r.ok) { $("#fstate").textContent = r.error || "Couldn't save a picture."; btn.disabled = false; return; } paths.push(r.path);
  }
  const msg = `${text || `Look at ${paths.length > 1 ? "these pictures" : "this picture"} and wait for what I want done.`}${paths.length ? ` (${paths.length > 1 ? "Pictures are" : "Picture is"} saved at ${paths.join(", ")}: open ${paths.length > 1 ? "them" : "it"} first.)` : ""}`;
  const r = await jpost("/api/forge/send", { repo: fkey, text: msg, via: "phone Forge page" }).catch(() => ({ ok: false, error: "Can't reach your PC." }));
  btn.disabled = false;
  if (r.ok) { box.value = ""; fpics.forEach(p => URL.revokeObjectURL(p.url)); fpics = []; fchips(); $("#fstate").textContent = r.started ? `Started a new ${ENG()} session and sent it. Watch it above.` : "Sent to the running session. Watch it above."; setTimeout(forgeLive, 2500); }
  else $("#fstate").textContent = r.error || "That didn't send.";
});
setInterval(() => { if (!document.hidden && onForge()) { forgeLive(); forgeSites(false); } }, 4000);
pages.addEventListener("scroll", () => { if (onForge()) { forgeInit(); forgeLive(); forgeSites(false); } }, { passive: true });

// ---------- a picture (Dec 11): 📎 picks one, it is shrunk on the phone, and Pyrex looks at it with Claude (no tools) ----------
let pic = null;
function setPic(p) { pic = p; $("#mchip").hidden = !p; if (p) $("#mchipimg").src = p.url; $("#mq").placeholder = p ? "Ask about the picture…" : "Type to Pyrex…"; }
async function shrink(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.86));
  const data = await new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(",")[1]); f.readAsDataURL(blob); });
  return { url: URL.createObjectURL(blob), data, blob };
}
$("#mpic").addEventListener("click", () => $("#mfile").click());
$("#mchipx").addEventListener("click", () => { if (pic) URL.revokeObjectURL(pic.url); setPic(null); });
$("#mfile").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { setPic(await shrink(f)); $("#mq").focus(); } catch { setPic(null); $("#mstatus").textContent = "That file isn't a picture this phone can open."; }
});
async function askPicture(text) {
  const p = pic; setPic(null); text = String(text || "").trim();
  busy = true; aborted = false; unlock(); lift(true); $("#tsaid").textContent = text || "(a picture)"; $("#tanswer").textContent = ""; $("#tcard").hidden = true; setState("working");
  let r; try { r = await jpost("/api/look", { text, data: p.data }); } catch { r = { text: "I can't reach your PC right now." }; }
  busy = false; if (aborted) return;
  const answer = r.text || r.error || "No answer."; URL.revokeObjectURL(p.url);
  talk.push({ who: "you", text: (text || "(a picture)") }, { who: "pyrex", text: answer }); talk = talk.slice(-12);
  $("#tanswer").textContent = answer.replace(/[*_`#]/g, "");
  await speak(answer.replace(/[*_`#]/g, "").replace(/\n+/g, ". ").slice(0, 900));
  load();
}

// a record Pyrex wants to make: only Confirm writes it (the same endpoints as the PC's cards)
function card(p) {
  const c = $("#tcard"), it = p.item || {}, biz = p.biz;
  const line = p.action === "session.send" ? `Tell ${FNAMES[biz] || biz}'s Claude Code session: ${p.text}` : p.action === "order.add" ? `Work order for ${biz}: ${it.text || ""}` : p.action === "crm.move" ? `${p.name} → ${it.stage}`
    : p.action === "money.add" ? `${biz}: ${it.dir === "out" ? "money out" : "money in"} $${Number(it.amount || 0).toLocaleString("en-CA")} · ${it.category || ""}`
    : p.action === "note.add" ? `Remember: ${p.text}` : p.action === "project.add" ? `Follow a new project: ${(p.project || {}).name || ""}` : `${biz || ""}: ${it.name || ""}${it.stage ? " · " + it.stage : ""}`;
  c.innerHTML = `<b>${esc(p.say || (p.action === "session.send" ? "Send this to Claude Code?" : "Record this?"))}</b><p>${esc(line)}</p><div class="row"><button type="button" class="yes" data-y>Confirm</button><button type="button" data-n>Cancel</button></div>`; c.hidden = false;
  c.querySelector("[data-n]").onclick = () => { c.innerHTML = p.action === "session.send" ? "<p>Cancelled. Nothing was sent.</p>" : "<p>Cancelled. Nothing was recorded.</p>"; };
  c.querySelector("[data-y]").onclick = async () => {
    const r = p.action === "session.send" ? await jpost("/api/forge/send", { repo: biz, text: p.text, via: "phone card" })
      : p.action === "order.add" ? await jpost("/api/forge/orders", { action: "add", biz, text: it.text })
      : p.action === "crm.move" ? await jpost(`/api/books/${biz}`, { kind: "crm", action: "update", id: p.id, item: it })
      : p.action === "note.add" ? await jpost("/api/profile", { action: "note", text: p.text })
      : p.action === "project.add" ? await jpost("/api/profile", { action: "addProject", project: { ...(p.project || {}), source: { type: "none" } } })
      : p.action === "project.update" ? await jpost("/api/profile", { action: "updateProject", key: p.key, project: p.project || {} })
      : p.action === "profile.set" ? await jpost("/api/profile", { action: "set", fields: p.fields || {} })
      : await jpost(`/api/books/${biz}`, { kind: p.action === "money.add" ? "money" : "crm", action: "add", item: it });
    c.innerHTML = r.ok ? (p.action === "session.send" ? `<p>${r.started ? "Started a new Claude Code session and sent it." : "Sent to the running session."} Swipe to the Forge page to watch it.</p>` : "<p>Recorded. Your PC has it.</p>") : `<p>${esc(r.error || "That didn't save.")}</p>`;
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
$("#mask").addEventListener("submit", (e) => { e.preventDefault(); const q = $("#mq"); const t = q.value; q.value = ""; q.blur(); if (pic) askPicture(t); else ask(t); });
document.querySelector(".chips").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.say === "brief") { unlock(); aborted = false; lift(true); await load(); const t = rundown(); $("#tsaid").textContent = "Brief me"; $("#tanswer").textContent = t; $("#tcard").hidden = true; await speak(t); return; }
  ask(b.dataset.ask);
});
try { convo = localStorage.getItem("pyrex.m.convo") === "1"; $("#tconvo").setAttribute("aria-pressed", String(convo)); } catch {}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
setState("idle"); load().then(() => requestAnimationFrame(intro));
