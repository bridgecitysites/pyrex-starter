// Presence (owner, Dec 4): Pyrex sleeps when you're away and wakes when you're back or call it by name.
//
// Sleep: after the idle time in Settings (Voice → Sleep after), everything fades out but the hologram, which
// drifts to the middle of the screen and burns low and dim. Any mouse move, key or tap wakes it: the flame bursts
// up past full size, settles, and the page comes back.
//
// Wake word: while on, the browser's speech recognition listens for Pyrex's name anywhere in what you say, not a
// fixed phrase. "Pyrex, can you help me", "hey Pyrex", "what's waiting, Pyrex?" all work. Near misses count too
// (each name in the list is matched allowing one wrong letter), and the list is yours to edit in Settings.
// What comes with the name is the request; the name alone opens the mic for it. Note: in Edge and Chrome this
// recognition runs on the browser maker's speech service, so while it's on, what the room says goes there.
(function () {
  const $ = (s) => document.querySelector(s);
  const get = (k, d) => { try { const v = localStorage.getItem("pyrex.look." + k); return v == null ? d : v; } catch { return d; } };
  const HUD = () => window.pyrexHUD || {};

  // ---------- sleep ----------
  let lastActive = Date.now(), asleep = false, k = 0, kTarget = 0, raf = 0, home = null;
  const box = document.createElement("div"); box.id = "sleepbox"; box.setAttribute("aria-hidden", "true");
  box.innerHTML = '<div class="sleep-orb"></div><p>Pyrex is resting · move the mouse, press a key, or say its name</p>';
  document.body.append(box);
  function animate() {
    cancelAnimationFrame(raf);
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(100, now - last); last = now;
      k += (kTarget - k) * (1 - Math.exp(-dt / 260));   // time-based, so a slow frame rate doesn't slow the burst
      window.pyrexSleepK = k;
      const orb = document.getElementById("orb");
      if (orb) orb.style.filter = k > .01 ? `brightness(${(1 - .5 * k).toFixed(3)}) saturate(${(1 - .3 * k).toFixed(3)})` : k < -.01 ? `brightness(${(1 - .6 * k).toFixed(3)})` : "";
      if (Math.abs(kTarget - k) > .004) raf = requestAnimationFrame(step); else { k = kTarget; window.pyrexSleepK = k; }
    };
    raf = requestAnimationFrame(step);
  }
  function sleep() {
    if (asleep || document.body.dataset.state === "working" || document.body.dataset.state === "speaking" || $("#modal").open) return;
    const orb = document.getElementById("orb"); if (!orb) return;
    asleep = true; home = document.createComment("orb before sleep"); orb.before(home);
    box.querySelector(".sleep-orb").append(orb); document.body.dataset.sleep = "1";
    kTarget = 1; animate();
  }
  function wake(burst = true) {
    lastActive = Date.now();
    if (!asleep) return;
    asleep = false; document.body.dataset.sleep = "waking";
    if (window.pyrexSfx && burst) window.pyrexSfx.whoosh({ dur: 1.2 });
    kTarget = -.5; animate();                                   // the burst: past full size
    setTimeout(() => { kTarget = 0; animate(); }, 420);
    setTimeout(() => {                                          // the hologram goes home and the page comes back
      const orb = document.getElementById("orb"); if (orb && home && home.parentNode) home.after(orb); if (home) home.remove(); home = null;
      delete document.body.dataset.sleep;
    }, 900);
  }
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, () => wake(), { passive: true, capture: true });
  let lx = -1, ly = -1;
  addEventListener("pointermove", (e) => { if (lx >= 0 && Math.hypot(e.clientX - lx, e.clientY - ly) > 12) wake(); lx = e.clientX; ly = e.clientY; }, { passive: true });
  setInterval(() => {
    const min = Number(get("sleepMin", 10)); if (!min || asleep) return;
    if (document.body.dataset.state === "working" || document.body.dataset.state === "listening") { lastActive = Date.now(); return; }
    if (Date.now() - lastActive > min * 60000) sleep();
  }, 5000);

  // ---------- wake word ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, on = false, told = false, lastFire = 0;
  const names = () => get("wakeNames", "pyrex, pirex, pyrix, pie rex, pyro, pyrexx, pyrrhic").toLowerCase().split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
  const dist = (a, b) => { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
  // find the name anywhere in the words; one wrong letter is forgiven for names of five letters or more
  function findName(text) {
    const words = text.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);
    for (const nm of names()) {
      const parts = nm.split(/\s+/), L = parts.length;
      for (let i = 0; i + L <= words.length; i++) {
        const w = words.slice(i, i + L).join(" "), joined = words.slice(i, i + L).join("");
        if (w === nm || joined === nm.replace(/\s+/g, "") || (nm.length >= 5 && dist(joined, nm.replace(/\s+/g, "")) <= 1)) return { at: i, len: L, words };
      }
    }
    return null;
  }
  function start() {
    if (!SR || on || get("wake", "on") === "off" || localStorage.getItem("pyrex.muted") === "1") return;   // muted: no listening at all
    if (document.body.dataset.state === "listening" || document.body.dataset.state === "speaking") return;   // the mic button or Pyrex's own voice has the floor
    try {
      rec = new SR(); rec.continuous = true; rec.interimResults = false; rec.lang = "en-US";
      rec.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (!e.results[i].isFinal) continue;
          const text = e.results[i][0].transcript.trim(), hit = findName(text); if (!hit) continue;
          if (Date.now() - lastFire < 2500) return; lastFire = Date.now();
          const rest = [...hit.words.slice(0, hit.at), ...hit.words.slice(hit.at + hit.len)].join(" ").replace(/^(hey|hi|ok|okay|yo|so)\b\s*/, "").trim();
          wake();
          stop(); setTimeout(() => {
            if (rest.split(" ").length >= 2 && HUD().ask) HUD().ask(rest, "voice");
            else if (HUD().listen) HUD().listen();
          }, 250);
          return;
        }
      };
      rec.onend = () => { on = false; rec = null; setTimeout(start, 600); };            // keep listening
      rec.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { localStorage.setItem("pyrex.look.wake", "off"); if (HUD().note) HUD().note("Wake word is off: this window isn't allowed to use the microphone."); } };
      rec.start(); on = true;
      if (!told && HUD().note) { told = true; HUD().note("Listening for my name. Say it anywhere in a sentence. (Settings → Voice to change the names or turn this off.)"); }
    } catch { on = false; }
  }
  function stop() { if (rec) { rec.onend = null; try { rec.abort(); } catch {} } rec = null; on = false; }
  // step aside while the mic button records or Pyrex speaks, then come back
  new MutationObserver(() => { const st = document.body.dataset.state; if (st === "listening" || st === "speaking") stop(); else if (!on) setTimeout(start, 800); })
    .observe(document.body, { attributes: true, attributeFilter: ["data-state"] });
  window.pyrexPresence = { sleep, wake, startWake: start, stopWake: stop, findName, isAsleep: () => asleep };
  setTimeout(start, 3000);
})();
