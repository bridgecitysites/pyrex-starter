# Pyrex

Your own agentic OS: a holographic HUD on your PC, run by Claude Code, that learns what you do and builds
itself around it.

It starts empty on purpose. Tell it what you do, or link what you work on, and it fills in:

- **Main page:** your morning page, today's top three, what waits on you, the news that matters to your field,
  and Pyrex itself: talk to it, by voice or typing.
- **Workstation:** one page per project with its own board (deals for a realtor, requests for a data analyst,
  work items for an engineer, content for a creator, and more), its activity, notes and documents.
- **The Forge:** real Claude Code sessions in any linked repo, with the changes shown as diffs.
- **Amaterasu:** a galaxy of everything Pyrex knows: your notes, folders, skills and the links between them.

## Install (Windows)

1. Put this folder where you want to keep it (for example `Documents\Pyrex`).
2. Install [Claude Code](https://claude.com/claude-code) and sign in to it once. Pyrex runs on it.
3. Double-click `os\setup\Install Pyrex.cmd`. It checks Node.js and Git (and offers to install them),
   asks before every change, and makes a Pyrex shortcut on your Desktop.
4. Double-click **Pyrex** on the Desktop.

## Install (Mac)

Needs macOS 13 or newer. Pyrex is not signed with a paid Apple developer certificate, so macOS blocks the first
open; this one-time step gets round that for this folder only:

1. Unzip `Pyrex-Starter-Mac.zip` and put the `Pyrex` folder where you want to keep it (for example `Documents`).
2. Open **Terminal** (Spotlight, then "Terminal") and run this, with the right path (you can drag the folder into
   the Terminal window to type it): `xattr -dr com.apple.quarantine ~/Documents/Pyrex`
3. Double-click **Install Pyrex.command**. It checks Node.js, Git and Claude Code (and offers to install them),
   asks before every change, and sets Pyrex up. If you skip step 2, macOS 15 sends you to System Settings, then
   Privacy & Security, then **Open Anyway**.
4. Type `claude` in Terminal once and sign in (Pyrex runs on Claude Code), then double-click **Pyrex.app**.
   Drag it to the Dock to keep it close.

The Mac version has no global talk hotkey (that needs a macOS permission); use the microphone button in Pyrex.

## Make it yours

When Pyrex opens the first time it offers three ways in, and you can use all of them:

- **Talk to it.** "I'm a data analyst at a fintech. I'm rebuilding our churn model and moving our dashboards
  to a new BI tool." It asks a few questions, then suggests a setup as cards you confirm.
- **Link a project** (Settings, then You): paste a GitHub repo address (Pyrex clones it), pick a folder or an
  Obsidian vault on your PC (Pyrex can find them for you), or add one by name only.
- **Pick your role** (Settings, then You): general, software engineer, data analyst, realtor, small business,
  freelancer or agency, online store, creator, student, researcher, sales. The role decides what each board
  tracks and what the numbers on it mean. Each project can have its own.

As you keep talking to it, every few exchanges Pyrex suggests how to fit you better (a new project to follow, a
change of stage, a fact to remember). Nothing changes until you press Confirm.

## Good to know

- Pyrex reads your linked folders and never changes them. Its own notes live in `vault/` (plain markdown: it
  opens in Obsidian too).
- Voice: Pyrex can listen for its name ("Pyrex, what's on today?") and sleeps when you're away. In Edge and
  Chrome, wake-word listening uses the browser's speech service; turn it off in Settings, then Voice.
- Optional keys (Groq, Gemini) for better voice and a backup brain go in Settings → API keys. They stay on this
  PC, outside this folder.
- Your phone: put your own Pyrex on your own phone with Settings → Phone (four steps, free, about ten minutes).
  The full guide is `Pyrex on your phone.md`, next to this file. It goes through Tailscale with your own account,
  so your phone reaches only this PC, and only devices signed in as you can open it.
- Skills: Browse all skills shows every skill set from the skills library this copy came with, all off until you turn
  one on (Pyrex checks it first). Add skill takes a GitHub link, or a skill you describe out loud or in words.
- Updates: Pyrex checks once a day for a new version from whoever shared it, shows what's new, and installs it only
  when you press Update (Settings → Updates). Your profile, boards, money, notes, keys and settings are never touched;
  a Pyrex file you changed by hand is copied to `os/backups/` first.
