// A QR code as an SVG, for Settings → Phone: scan it with the phone's camera to open that Pyrex's own phone page.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const QRCode = require("./vendor/qrcode/index.js"), L = require("./vendor/qrcode/QRErrorCorrectLevel.js");
export function qrSvg(text, { dark = "#ece6d6", light = "transparent", margin = 2 } = {}) {
  const q = new QRCode(-1, L.M); q.addData(String(text)); q.make();
  const n = q.getModuleCount(), s = n + margin * 2; let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + margin} ${r + margin}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}
