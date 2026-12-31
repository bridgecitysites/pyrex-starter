// Sound for the page switches (owner, Dec 4): a door opening onto a fire. A burst of wind and roar that swells
// fast, fire crackle on top, a low rumble under it, then it dies down. Going into the Forge, steam hisses out at
// the end. Everything is made on the spot with Web Audio (no sound files). Settings → Look and motion: Sound.
(function () {
  let ctx = null, noise = null;
  const vol = () => { try { const v = localStorage.getItem("pyrex.look.sound"); return v == null ? .7 : Number(v) / 100; } catch { return .7; } };
  function ac() {
    if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    if (!noise) {   // two seconds of brown-ish noise: the body of a roaring fire
      const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); let last = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + .04 * w) / 1.04; d[i] = last * 3.2 + w * .12; }
      noise = b;
    }
    return ctx;
  }
  function src(c, t, dur) { const s = c.createBufferSource(); s.buffer = noise; s.loop = true; s.start(t, Math.random() * 1.5); s.stop(t + dur + .1); return s; }

  function whoosh(opts = {}) {
    const v = vol(); if (v <= 0) return;
    const c = ac(); if (!c) return;
    const t = c.currentTime + .02, dur = opts.dur || 2.2, master = c.createGain(); master.gain.value = v; master.connect(c.destination);
    // 1. the roar: noise through a band that opens as the door swings, then closes as the fire settles
    const roar = src(c, t, dur), bp = c.createBiquadFilter(), g = c.createGain();
    bp.type = "bandpass"; bp.Q.value = .7;
    bp.frequency.setValueAtTime(180, t); bp.frequency.exponentialRampToValueAtTime(1400, t + .35); bp.frequency.exponentialRampToValueAtTime(420, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(1.1, t + .22); g.gain.exponentialRampToValueAtTime(.35, t + dur * .55); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    roar.connect(bp).connect(g).connect(master);
    // 2. the wind: a breathier, higher layer with a slow flutter
    const wind = src(c, t, dur), hp = c.createBiquadFilter(), wg = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    hp.type = "highpass"; hp.frequency.value = 900; lfo.frequency.value = 5.5; lg.gain.value = .12; lfo.connect(lg).connect(wg.gain); lfo.start(t); lfo.stop(t + dur);
    wg.gain.setValueAtTime(.0001, t); wg.gain.exponentialRampToValueAtTime(.32, t + .18); wg.gain.exponentialRampToValueAtTime(.0001, t + dur * .8);
    wind.connect(hp).connect(wg).connect(master);
    // 3. the rumble: a low thump as the fire catches
    const o = c.createOscillator(), og = c.createGain(); o.type = "sine"; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + .9);
    og.gain.setValueAtTime(.0001, t); og.gain.exponentialRampToValueAtTime(.5, t + .06); og.gain.exponentialRampToValueAtTime(.0001, t + 1.1);
    o.connect(og).connect(master); o.start(t); o.stop(t + 1.2);
    // 4. crackle: short bright clicks scattered through the burn
    for (let i = 0; i < 26; i++) {
      const at = t + .12 + Math.random() * dur * .85, b = c.createBufferSource(), f = c.createBiquadFilter(), cg = c.createGain();
      b.buffer = noise; f.type = "highpass"; f.frequency.value = 2500 + Math.random() * 3000;
      cg.gain.setValueAtTime(.0001, at); cg.gain.exponentialRampToValueAtTime(.18 + Math.random() * .3, at + .004); cg.gain.exponentialRampToValueAtTime(.0001, at + .03 + Math.random() * .04);
      b.connect(f).connect(cg).connect(master); b.start(at, Math.random() * 1.8); b.stop(at + .1);
    }
    // 5. steam (the Forge): a long hiss as the tornado burns out
    if (opts.steam) {
      const at = t + (opts.steamAt || 1.6), s = src(c, at, 2.2), sf = c.createBiquadFilter(), sg = c.createGain();
      sf.type = "highpass"; sf.frequency.value = 3500;
      sg.gain.setValueAtTime(.0001, at); sg.gain.exponentialRampToValueAtTime(.45, at + .35); sg.gain.exponentialRampToValueAtTime(.0001, at + 2.1);
      s.connect(sf).connect(sg).connect(master);
    }
  }
  window.pyrexSfx = { whoosh };
})();
