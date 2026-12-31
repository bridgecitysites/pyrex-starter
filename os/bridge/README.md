# bridge

The local server every front door talks to. Node.js only (20+), no packages.

| File | Does |
|---|---|
| `server.mjs` | HTTP on 127.0.0.1: serves the HUD, the API, live events (SSE); checks host, origin and token; writes receipts; logs to `os/logs/bridge.log` |
| `config.mjs` | Reads and writes `os/config.json` (port, workspace, engine, models, mode, voice, token) |
| `engine.mjs` | Finds Claude Code / Codex / Git; tier 2 quick answers; tier 3 headless runs with per-tier tool permissions; opens real terminals |
| `router.mjs` | Tier 1 rules, then tier 2 (answer or route), then tier 3 |
| `selfupdate.mjs` | Brings Pyrex's own folder up to GitHub (`pyrex update-self`, Start Pyrex, the Update button): vault committed first, other edits named, lock files and half-done rebases handled, nothing discarded; plain-words git failures (`whyText`) |
| `jobs.mjs` | Skill runs: risk gates, approvals, reports into `vault/outputs/`, receipts, "needed a fix", vault sync |
| `state.mjs` | What the HUD shows, read fresh from the repos and the vault: vitals with 7-day series, today's top-3 directives and your ticks, the intel wire, pinned skills; the training grid |
| `usage.mjs` | The token meter: Claude Code tokens (last 5 h, 7 days, per day) counted from the usage numbers in Claude Code's local logs. No message text kept, no sign-in token read |
| `terms.mjs` | Terminals inside the window: one tab per Claude Code / Codex session through `os/term/pty_host.py`, output to the HUD on the event stream, keystrokes in through the API; off until Install Pyrex adds pywinpty and xterm.js |
| `business.mjs` | The Workstation's data: each business read from its own repo (status, scoreboard, safe lead fields only, money files, agent map, enabled skills, git activity) and the map pins; cached 30 s |
| `library.mjs` | The whole skills library for the Workstation's Skills library page: every section of `CATALOG.md`, the unreviewed index, and which business enables which skill |
| `lantern.mjs` | The Lantern's reads and the owner's presses: shelf search over every library section (parked skills with their business, stage and when to wake them), quick search of Anthropic's plugin directory, skills.sh, the official MCP Registry and GitHub, deep hunts (starts `skill-hunt`, reads `vault/finder/hunts/`), picks signed with the token (`vault/finder/decisions.jsonl`), rounds (`data/rounds.json` with next runs worked out from each schedule, and `\Pyrex\` Windows scheduled tasks). Installs nothing |
| `endeavours.mjs` | The Lantern's view of our work (Dec 26): reads `data/endeavours.json` and tags each skill with the businesses it could serve (their own words plus the words in their agent maps), the planned gap or next action it answers, and which of our rules (`data/floor.json`) it will meet. It labels and nudges the order a little; it never filters, so a skill that fits nothing shows as "outside our current work". No data file or a starter edition gives no view |
| `keys.mjs` | API keys (Groq, Gemini, Anthropic, OpenAI, OpenRouter, ElevenLabs, GitHub, and named ones of your own), added and deleted in Settings → API keys, kept in Pyrex's AppData folder only; the page only ever sees "set" and the last four characters |
| `backup.mjs` | Backup brains: when Claude can't answer (signed out, usage limit, payment past due, overloaded), quick answers, the builder and the Claude tab fall back to Groq, Gemini, Anthropic API, OpenAI or OpenRouter. Text only, labelled; skill runs never fall back |
| `forge.mjs` | The Forge's reads: each repo's git status, branch and recent commits, one file's diff (only files git lists as changed), and the owner's work orders in `vault/forge/orders.json`. Job-finder never opens here |
| `profile.mjs` | The starter edition only: the person's profile and linked projects (`vault/profile.json`), linking a repo, folder or Obsidian vault, and their Workstation records |
| `templates.mjs` | The starter edition's role templates: each role's board, money, tabs, milestones and intel focus |
| `brain.mjs` | Amaterasu's map: one node per business, folder, note, skill, agent and memory page across the repos, with what holds what, Markdown links and cross-repo links. Names only; client and lead names become "client 1", "site 2"; secrets files and job-finder are never read |
| `ledger.mjs` | The books: each business's CRM and money in `vault/books/<business>.json`, changed only by the owner's buttons; business names only (emails and phone numbers are refused) |
| `doctor.mjs` | Checks Node, Claude Code, Git, the bridge, settings, repos, skills, vault, voice, token meter and recent log errors, and names the fix (HUD Doctor button, `pyrex doctor`) |
| `voice.mjs` | Listening and speaking: Groq Whisper and Gemini voice when the owner's keys are set, else the local Python worker (Whisper and Kokoro), else the browser |
| `builder.mjs` | The builder (both editions): a short interview, then a blueprint (template or a drafted one, an agent team, first steps) shown as a card; Build writes it through the same checked actions as the forms |
| `blueprints.mjs` | Agent org charts per kind of business, after SkillTree by Altari's maps; Pyrex suggests one after you describe a business |
| `learn.mjs` | Learning from habits: similar requests on two or more days become a skill offer; created skills are always T1 with no tool grants |
| `update.mjs` | Updates for a shared Pyrex: checks the update repo named in `os/edition.json` (a shallow git copy in AppData), shows what's new, and on the person's Update copies only files on the release's list, never the vault, config or logs; hand-changed files are backed up to `os/backups/` first. Releases must be signed with the key the copy was built with, and newer than what's installed |
| `core.mjs` | The core skills every Pyrex always has (`os/core-skills/`), put back into `.claude/skills` at start if missing or changed |
| `sign.mjs` | Release signing for starter updates: an Ed25519 key in the owner's AppData; `node os/bridge/sign.mjs pub` prints the public key, `sign <file>` a signature; `verify()` is what starters use |
| `shelf.mjs` | The skill shelf: every set in the skills library (the owner's clone, or a starter's `os/library/`), off until switched on, scanned first; Add skill from a GitHub, GitLab or Codeberg link (scanned, added on the person's OK, pinned to that commit); state in `vault/skill-shelf.json` |
| `skillscan.mjs` | The quick check run on any skill before it's switched on: clean, caution or hold, with what it found (download-and-run, encoded payloads, credential paths, permission bypasses, hidden Unicode, prompt-steering phrases, binaries, symlinks; scripts, network, hooks, MCP servers) |
| `phone.mjs` | Pyrex on the phone through Tailscale Serve: status (signed in, this PC's name and account, serving, Funnel), connect (`tailscale serve --bg`), stop. See `docs/rebuild/phone.md` |
| `qr.mjs` | The phone link as a QR code (SVG), from the vendored MIT generator in `vendor/qrcode/` |

Run by hand: `node os/bridge/server.mjs` from the Pyrex folder.
