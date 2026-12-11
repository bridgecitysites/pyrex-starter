# hud

The Pyrex window. The bridge serves it at `http://127.0.0.1:7777/`; `Start Pyrex` opens it as its own app window (Edge or Chrome `--app`), so it stays put whatever you do in Claude.

| File | Is |
|---|---|
| `index.html` | Layout: tabs (Claude, Claude Code, Codex), vitals, directives, waiting on you, Pyrex core and ask bar, skills, morning page, vault, runs dock |
| `hud.css` | Styles in rem; the root size grows with the window, so text and panels scale on big screens |
| `core.js` | Pyrex's core in raw WebGL, no libraries: a rim-lit particle shell, a Kepler ring (inner particles orbit faster), a faint icosahedron skeleton, slow dust, and Pyrex's flame made of rising particles. Glow is a second, faint, large-point pass on the GPU. Colour and motion follow the state (listening turns steel blue); the voice level makes it pulse; the view leans toward the mouse. Paused when hidden; still under reduced motion. Structure adapted from Chase AI's Agentic OS V2 (MIT), see `THIRD_PARTY.md` |
| `core-rings.js` | The instrument rings around the core (degree scale, segmented arcs, voice bars, lettering ring, Mark VII brackets, emblem circle) and four readouts with real values; see `docs/hud-design.md` |
| `hud-tech.css` | The high-tech layer on both pages: near-transparent glass, cut corners, corner brackets, HUD headings, a screen frame with rulers and readouts |
| `ws.js`, `ws.css` | The Watchfire: overview (globe, company pulse, fold-away businesses) and a deep dive per business, laid out like the apps in its niche, with animated pipelines, the skills library page, and the switch between pages: fire, a fire tornado, the Pyrex emblem, all in particles |
| `cc-map.js`, `geo/` | The control centre's globe and its map data (OpenStreetMap contributors through OpenMapTiles and OpenFreeMap, and Natural Earth) |
| `agentnet.js` | The agent network on every business page: Claude at the centre, departments, and each agent lit by its status from the business's agent map; a real Pyrex run for that business turns the centre amber |
| `forge.js`, `forge.css` | The Forge: pick a business, write or pick a brief, and start a real Claude Code session in its folder (Pyrex types the brief, you press Enter); live git changes with per-file diffs; work orders; the steam switch |
| `books.js` | Each business's CRM board and money ledger in the Watchfire (clients and pipeline, projects, products and suppliers, campaigns, experiments), with KPIs worked out from what the owner records. E-commerce has a store filter over every tab and a by-store table, so each shop's numbers stay separate |
| `fold.js` | The fold switch on every panel and card; folded boxes stay folded |
| `brain.js` | Amaterasu: the galaxy of every business, folder, note, skill, agent and memory page and the links between them (from `/api/brain`); hover, click to follow links, drag, zoom, search. Shows links only, opens nothing. The black-fire switch |
| `lantern.js`, `lantern.css` | The Lantern, the skill finder (owner, Dec 8): one search over our shelf (the whole skills library, its index, Pyrex's skills) and four places with open search, deep hunts (the `skill-hunt` run) with trust badges, the owner's signed picks, Rounds (Claude's scheduled tasks with their next run, and Windows rounds on this PC) and Make (a Pyrex skill, a library skill or a mod, briefed into the Forge). Its switch is lantern light; its sign a hanging lantern; Ctrl+Shift+L |
| `holosign.js` | The page buttons as hologram signs in Pyrex's particles: the anvil with Pyrex's flame (The Forge), a globe (Watchfire), the black flame (Amaterasu), Pyrex's orb (Main page) |
| `starter.js` | The starter edition only: dresses the page for its person, the first-run welcome, Settings → You (profile and projects), and Pyrex's suggestions as cards |
| `build.js` | The builder's cards (both editions): a new business or project as one card (board, numbers, money tab, AI agent team, first steps) with Build; skills learned from habits, offered once a day |
| `tour.js` | First-run tours per page: a lock-on frame snaps to each part, a line of light joins it to a card whose words type in, pips show progress; Next, Back, Skip, or click anywhere to go on. Help mode (`?`: a sphere on every box), page captions, the searchable Guide, and the starter's getting-started list and skills-library setup |
| `calibrate.js` | Calibration, the onboarding: comes up after the main tour (done or skipped) and from Settings → Help. Six steps on a full-screen HUD (who you are, your work, what to watch, how Pyrex talks, power-ups, review); Calibrate writes it all through the usual endpoints and hands the first project to the builder |
| `boxes.js` | Edit boxes (Settings → Look and motion): drag a box's bottom edge or a side column's edge to resize; sizes kept in the browser. Also the scroll tick that replaces scrollbars |
| `m.html`, `m.css`, `m.js`, `m.webmanifest` | Pyrex on the phone (`/m`): the main page only, voice first. The flame opens big and moves into place; talking takes over the screen with a glowing edge; Brief me, quick asks, confirm cards. Reached through Tailscale (`docs/phone-access.md`) |
| `presence.js` | Sleep (after the idle time in Settings only the resting flame stays; it bursts back up on wake) and the wake word (Pyrex's name anywhere in a sentence, from an editable list; near misses forgiven) |
| `sfx.js` | The fire sound of the page switches (and steam into the Forge), made with Web Audio; volume in Settings |
| `core2d.js` | The 2D canvas version, used only if WebGL isn't available |
| `hud.js` | Talks to the bridge; vitals with sparklines and week-on-week change, the token tile, directive checkboxes, the intel wire, documents with ages, Customize dashboard (up to ten skill buttons), Doctor, the boot reveal, the terminals drawer; the Claude tab (a normal Claude chat through `/api/chat`, web search only, no file access); voice in and out with a level meter for the core, auto-send on a pause, Esc to cancel, and the global hotkey (Ctrl+Alt+J); skills browser, training log, company map, report modal |
| `vendor/xterm/` | xterm.js 6.0.0 and its fit addon, for the terminals drawer. Downloaded and checksum-checked by Install Pyrex (step 4b); not in git |
| `fonts.css` | Oxanium and Share Tech Mono (SIL OFL), embedded |
| `manifest.webmanifest`, `sw.js` | Make it installable as an app and show a "start the bridge" page when it's off |
| `icons/` | Pyrex emblem (SVG), app icons (PNG) and the Windows shortcut icon (ICO) |
