// Boxes (owner, Dec 4): "Edit boxes" in Settings → Look and motion. Drag the bottom edge of any box to make it
// taller or shorter, and the inside edge of the main page's side columns to make them wider, so less scrolling.
// Sizes are kept in this browser. Also: scrollbars are hidden everywhere (hud-tech.css), so a thin glowing tick on
// the right edge of whatever is scrolling shows where you are in it, and fades when you stop.
(function () {
  const KEY = "pyrex.boxes", SEL = "main .panel, .ws .wcard, .forge .wcard, .ws .wbiz";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
  const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  let editing = false;

  // a box's name: the page it's on, its title, and which one with that title it is
  function idOf(el) {
    const page = el.closest(".ws") ? "ws" : el.closest(".forge") ? "forge" : "main";
    const h = el.querySelector(":scope > h2, :scope > h3, :scope > header h3, :scope > header b");
    const title = ((h && h.firstChild && h.firstChild.textContent) || el.className).trim().replace(/\s+/g, " ").slice(0, 40);
    const same = [...document.querySelectorAll(SEL)].filter(x => x !== el && idOfShallow(x) === page + ":" + title);
    return page + ":" + title + (same.length ? ":" + [...document.querySelectorAll(SEL)].filter(x => idOfShallow(x) === page + ":" + title).indexOf(el) : "");
  }
  function idOfShallow(el) {
    const page = el.closest(".ws") ? "ws" : el.closest(".forge") ? "forge" : "main";
    const h = el.querySelector(":scope > h2, :scope > h3, :scope > header h3, :scope > header b");
    return page + ":" + ((h && h.firstChild && h.firstChild.textContent) || el.className).trim().replace(/\s+/g, " ").slice(0, 40);
  }
  function apply() {
    const v = load();
    if (v["--side"]) document.documentElement.style.setProperty("--side", v["--side"]);
    for (const el of document.querySelectorAll(SEL)) {
      const h = v[idOf(el)];
      if (h) { el.style.height = h + "px"; el.style.flex = "none"; el.style.minHeight = "0"; el.classList.add("sized"); }
      if (editing && !el.querySelector(":scope > .bxh")) addHandle(el);
    }
  }
  function addHandle(el) {
    const g = document.createElement("i"); g.className = "bxh"; g.title = "Drag to resize · double-click to reset"; el.append(g);
    g.addEventListener("pointerdown", (e) => {
      e.preventDefault(); g.setPointerCapture(e.pointerId);
      const y0 = e.clientY, h0 = el.getBoundingClientRect().height, id = idOf(el);
      const move = (m) => { const h = Math.max(48, Math.round(h0 + m.clientY - y0)); el.style.height = h + "px"; el.style.flex = "none"; el.style.minHeight = "0"; el.classList.add("sized"); };
      const up = () => { g.removeEventListener("pointermove", move); const v = load(); v[id] = Math.round(el.getBoundingClientRect().height); save(v); };
      g.addEventListener("pointermove", move); g.addEventListener("pointerup", up, { once: true });
    });
    g.addEventListener("dblclick", () => { const v = load(); delete v[idOf(el)]; save(v); el.style.height = ""; el.style.flex = ""; el.style.minHeight = ""; el.classList.remove("sized"); });
  }
  // the side columns' width: a handle on the inside edge of each
  function colHandles(on) {
    document.querySelectorAll(".bxcol").forEach(x => x.remove()); if (!on) return;
    for (const col of document.querySelectorAll("main .col")) {
      const g = document.createElement("i"); g.className = "bxcol " + (col.classList.contains("left") ? "l" : "r"); g.title = "Drag to make the side columns wider or narrower"; col.append(g);
      g.addEventListener("pointerdown", (e) => {
        e.preventDefault(); g.setPointerCapture(e.pointerId);
        const x0 = e.clientX, w0 = col.getBoundingClientRect().width, dir = col.classList.contains("left") ? 1 : -1;
        const move = (m) => document.documentElement.style.setProperty("--side", Math.max(220, Math.min(window.innerWidth * .4, w0 + dir * (m.clientX - x0))) + "px");
        const up = () => { g.removeEventListener("pointermove", move); const v = load(); v["--side"] = getComputedStyle(document.documentElement).getPropertyValue("--side").trim(); save(v); };
        g.addEventListener("pointermove", move); g.addEventListener("pointerup", up, { once: true });
      });
    }
  }
  function edit(on) {
    editing = on; document.body.classList.toggle("editboxes", on);
    document.querySelectorAll(".bxh").forEach(x => x.remove()); colHandles(on); apply();
    let bar = document.getElementById("bxbar");
    if (on && !bar) {
      bar = document.createElement("div"); bar.id = "bxbar"; bar.setAttribute("role", "status");
      bar.innerHTML = `<b>Edit boxes</b><span>Drag a box's bottom edge to resize it; drag a side column's inside edge to widen it. Double-click an edge to reset that box.</span><button type="button" class="btn" data-bxreset>Reset all</button><button type="button" class="btn yes" data-bxdone>Done</button>`;
      document.body.append(bar);
      bar.querySelector("[data-bxdone]").onclick = () => edit(false);
      bar.querySelector("[data-bxreset]").onclick = () => { reset(); edit(true); };
    } else if (!on && bar) bar.remove();
  }
  function reset() {
    save({}); document.documentElement.style.removeProperty("--side");
    for (const el of document.querySelectorAll(SEL)) { el.style.height = ""; el.style.flex = ""; el.style.minHeight = ""; el.classList.remove("sized"); }
  }
  // the Workstation and the Forge redraw their boxes: size them again when they do
  let t = 0; new MutationObserver(() => { clearTimeout(t); t = setTimeout(apply, 120); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && editing) edit(false); });

  // ---------- the scroll tick, in place of scrollbars ----------
  const tick = document.createElement("i"); tick.id = "scrolltick"; tick.setAttribute("aria-hidden", "true"); document.addEventListener("DOMContentLoaded", () => document.body.append(tick));
  let fade = 0;
  document.addEventListener("scroll", (e) => {
    const el = e.target === document ? document.scrollingElement : e.target; if (!el || !el.getBoundingClientRect) return;
    const H = el.scrollHeight, h = el.clientHeight; if (H <= h + 2) return;
    const r = el === document.scrollingElement ? { top: 0, right: window.innerWidth, height: window.innerHeight } : el.getBoundingClientRect();
    const len = Math.max(18, r.height * h / H), top = r.top + (r.height - len) * (el.scrollTop / (H - h));
    tick.style.cssText = `top:${top}px;left:${r.right - 3}px;height:${len}px`; tick.classList.add("on");
    clearTimeout(fade); fade = setTimeout(() => tick.classList.remove("on"), 900);
  }, true);

  window.pyrexBoxes = { edit, reset, apply };
  setTimeout(apply, 400);
})();
