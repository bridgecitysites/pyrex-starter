// Fold any box (owner, Dec 4): every panel and card gets the fold switch the Watchfire's business rows have.
// A folded box shows only its title bar; the choice is remembered per box (in this window's own storage).
(function () {
  const KEY = "pyrex.folds";
  let folds = {}; try { folds = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { folds = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(folds)); } catch {} };
  const SEL = "main.grid .panel > h2, #ws .wcard > h3, #ws .wpulse > h3, #forge .wcard > h3";
  const idOf = (h) => {
    const box = h.parentElement, page = box.closest("#forge") ? "forge" : box.closest("#ws") ? "ws:" + (document.querySelector("#wsmain .wshead h2") || {}).textContent : "main";
    const title = (h.childNodes[0] && h.childNodes[0].textContent || h.textContent).trim().slice(0, 40);
    return (page + "|" + title).toLowerCase().replace(/\s+/g, " ");
  };
  function decorate() {
    for (const h of document.querySelectorAll(SEL)) {
      if (h.querySelector(":scope > .cfold")) continue;
      const box = h.parentElement, id = idOf(h);
      const b = document.createElement("button"); b.type = "button"; b.className = "cfold";
      const set = (on) => { box.classList.toggle("cfolded", on); b.setAttribute("aria-expanded", String(!on)); b.title = on ? "Open this box" : "Fold this box"; b.setAttribute("aria-label", b.title); };
      b.addEventListener("click", (e) => { e.stopPropagation(); const on = !box.classList.contains("cfolded"); set(on); if (on) folds[id] = 1; else delete folds[id]; save(); window.dispatchEvent(new Event("resize")); });
      h.append(b); set(!!folds[id]);
    }
  }
  let t = 0; new MutationObserver(() => { clearTimeout(t); t = setTimeout(decorate, 60); }).observe(document.body, { childList: true, subtree: true });
  decorate();
})();
