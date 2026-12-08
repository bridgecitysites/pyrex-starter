# Third-party code

Code in this repo that came from, or was adapted from, outside it.

## Agentic OS V2 starter (Chase AI): the structure of Pyrex's core

- **Used in:** `os/hud/core.js`. The layer structure (a rim-lit particle shell with latitude bands, a Kepler-shear accretion ring, an icosahedron wireframe, far dust), the shader maths for those layers, the camera framing and the per-state palette idea were adapted from `jarvis-v2/components/EmberCore.tsx`. Ours is rewritten in raw WebGL without Three.js, uses its own colours, draws its glow on the GPU instead of with UnrealBloom, and puts Pyrex's particle flame at the heart.
- **Source:** https://github.com/ctskool/agentic-os-starter-v2 at commit `756c883` (2026-11-27)
- **Licence:** MIT

```
MIT License

Copyright (c) 2026 Chase AI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 3D simplex noise (Ashima Arts / Stefan Gustavson)

- **Used in:** `os/hud/core.js` (the `SIMPLEX` GLSL block), as it appears in the source above.
- **Source:** https://github.com/ashima/webgl-noise
- **Licence:** MIT. Copyright (C) 2011 Ashima Arts, Stefan Gustavson.

## Core skills (os/core-skills/, copied into .claude/skills/ by the bridge)

| Folder | Source | Commit or version | Licence |
|---|---|---|---|
| skill-inspector | NVIDIA SkillSpector guide, via bridgecitysites/skills-library `plugins/skillspector` | library copy, Dec 4 2026 | Apache-2.0 (LICENSE in folder) |
| caveman | via skills library `plugins/caveman` | library copy, Dec 4 2026 | Apache-2.0 (LICENSE, NOTICE in folder) |
| i-have-adhd | Ayoub Ghriss, via skills library `plugins/i-have-adhd` | library copy, Dec 4 2026 | MIT (LICENSE in folder) |
| ponytail | DietrichGebert, via skills library `plugins/ponytail` | library copy, Dec 4 2026 | MIT (LICENSE in folder) |
| humanizer | github.com/blader/humanizer | 8c307f367c91bd974002f10f2be2965d642c13df | MIT (LICENSE in folder) |
| claude-md-improver | github.com/anthropics/claude-plugins-official `plugins/claude-md-management` | 5f07a0a7df167885abcea9e612a338d33dc6992f | Apache-2.0 (LICENSE in folder) |
| claude-automation-recommender | github.com/anthropics/claude-plugins-official `plugins/claude-code-setup` | 5f07a0a7df167885abcea9e612a338d33dc6992f | Apache-2.0 (LICENSE in folder) |

## QR code generator (Kazuhiko Arase, via qrcode-terminal)

- **Used in:** `os/bridge/vendor/qrcode/` (loaded by `os/bridge/qr.mjs` to draw the phone-link QR code in Settings → Phone).
- **Source:** npm `qrcode-terminal` 0.12.0 (https://github.com/gtanner/qrcode-terminal), `vendor/QRCode/`, which carries Kazuhiko Arase's QR Code generator.
- **Licence:** the QR generator is MIT (Copyright (c) 2009 Kazuhiko Arase); qrcode-terminal is Apache-2.0. The licence text is in `os/bridge/vendor/qrcode/LICENSE-qrcode-terminal`; the MIT notice is in the header of `index.js`.

## Skills library bundle (starter only, os/library/)

- The starter edition ships a copy of the owner's approved skills library sets (built by `tools/make_starter.py`, minus `librarian`, `rnd` and `exec-team`). Each set keeps its own LICENSE and NOTICE files; `os/library/catalog.json` names where each came from. Nothing in it is switched on until the user turns it on in Browse all skills, after the scan.
