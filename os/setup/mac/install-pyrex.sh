#!/bin/bash
# Set up Pyrex on a Mac. The Mac counterpart of Install-Pyrex.ps1: it checks the tools, asks before every change and
# is safe to run again (each step skips what is already done). Double-click "Install Pyrex.command", or run this file.
#   PYREX_ASSUME=y|n   answer every question the same way (used by the tests)
set -u
D="$(cd "$(dirname "$0")" && pwd)"
. "$D/env.sh"
pyrex_fix_path

say()  { printf '%s\n' "$*"; }
step() { printf '\n== %s\n' "$*"; }
ask() {   # ask "question"  -> yes only on y / yes
  local a
  if [ -n "${PYREX_ASSUME:-}" ]; then a="$PYREX_ASSUME"; echo "$1 [y/N] $a"
  else printf '%s [y/N] ' "$1"; read -r a </dev/tty || a="n"; fi
  case "$a" in y|Y|yes|YES|Yes) return 0 ;; *) return 1 ;; esac
}
have() { command -v "$1" >/dev/null 2>&1; }

if [ "$(uname -s)" != "Darwin" ] && [ -z "${PYREX_ALLOW_NON_MAC:-}" ]; then say "This installer is for a Mac. On Windows, use os/setup/Install Pyrex.cmd."; exit 1; fi

say "Pyrex setup for Mac"
say "Folder: $ROOT"
say "Nothing is changed without asking, and you can run this again any time."

# 1. Tools -------------------------------------------------------------------------------------------
step "1. Checking tools"
node_ok() { have node && [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 18 ]; }
if node_ok; then say "Node.js $(node -v): ok"
else
  say "Node.js 18 or newer is missing. Pyrex's bridge runs on it."
  if have brew && ask "Install Node.js with Homebrew now (brew install node)?"; then brew install node; pyrex_fix_path; hash -r
  else
    say "Install the LTS version from https://nodejs.org (the macOS installer), then run this again."
    [ -z "${PYREX_NO_OPEN:-}" ] && ask "Open that page in your browser?" && open "https://nodejs.org/en/download" 2>/dev/null
    node_ok || { say "Pyrex can't run without Node.js, so setup stops here."; exit 1; }
  fi
fi

# git is how Pyrex fetches its updates. On a Mac without it, macOS offers the free Command Line Tools.
if xcode-select -p >/dev/null 2>&1 && have git && git --version >/dev/null 2>&1; then say "Git: ok"
else
  say "Git isn't set up. Pyrex uses it to get updates. macOS can install its free Command Line Tools (about 1 GB)."
  if [ -z "${PYREX_NO_XCODE:-}" ] && ask "Start that install now (xcode-select --install)?"; then
    xcode-select --install 2>/dev/null; say "A macOS window opens. Press Install in it, wait for it to finish, then run this setup again."; exit 0
  else say "Skipped. Pyrex works, but won't be able to check for updates until Git is installed."; fi
fi

if { xcode-select -p >/dev/null 2>&1 || [ "$(command -v python3 2>/dev/null)" != /usr/bin/python3 ]; } && have python3 && python3 -c 'import pty' 2>/dev/null; then say "Python 3: ok (used for the terminals inside Pyrex)"; else say "Python 3 not found: the terminals inside Pyrex will be off. Installing the Command Line Tools above adds it."; fi

if have claude; then say "Claude Code: ok ($(claude --version 2>/dev/null | head -n 1))"
else
  say "Claude Code isn't installed. Pyrex runs on it, and you need a Claude Pro, Max, Team or Console account to sign in."
  say "Its official installer is: curl -fsSL https://claude.ai/install.sh | bash   (from Anthropic, installs into ~/.local/bin)"
  if ask "Run that installer now?"; then curl -fsSL https://claude.ai/install.sh | bash; pyrex_fix_path; hash -r; fi
  have claude || say "Not installed yet. Install it (https://code.claude.com), then type 'claude' in Terminal once and sign in."
fi
have claude && say "Next: if you haven't yet, type 'claude' in Terminal once and sign in. Pyrex uses that sign-in."

# 2. Quarantine ------------------------------------------------------------------------------------
step "2. Opening Pyrex without macOS warnings"
q="$(xattr -p com.apple.quarantine "$ROOT/Pyrex.app" 2>/dev/null || true)"
if [ -z "$q" ] && [ -z "$(xattr -p com.apple.quarantine "$D/install-pyrex.sh" 2>/dev/null || true)" ]; then say "Nothing to do."
else
  say "macOS marks everything you download with a 'quarantine' flag, and shows a warning for apps it doesn't know."
  say "Pyrex isn't signed with a paid Apple developer certificate, so without this step macOS blocks the first open (and on macOS 15 you'd need System Settings, Privacy & Security, Open Anyway)."
  if ask "Remove the download flag from this Pyrex folder only ($ROOT)?"; then xattr -dr com.apple.quarantine "$ROOT" 2>/dev/null; say "Done."; fi
fi

# 3. Terminals ---------------------------------------------------------------------------------------
step "3. Terminals inside the Pyrex window"
VENDOR="$OS/hud/vendor/xterm"
if [ -f "$VENDOR/xterm.mjs" ] && [ -f "$VENDOR/addon-fit.mjs" ] && [ -f "$VENDOR/xterm.css" ]; then say "Terminals are already installed."
elif ! have npm; then say "npm isn't available (it comes with Node.js), so terminals are skipped."
else
  say "Claude Code tabs in a drawer at the bottom of Pyrex. Packages: xterm.js 6.0.0 and addon-fit 0.11.0 (npm),"
  say "each checked against its pinned SHA-512 before use (the same pins as the Windows installer). Nothing else is installed."
  if ask "Install terminals inside the window now?"; then
    TMP="$(mktemp -d "${TMPDIR:-/tmp}/pyrex-xterm.XXXXXX")"; mkdir -p "$VENDOR"; allok=1
    take() {   # take <npm spec> <file> <sha512 base64> <path in package> [<path in package> ...]
      local spec="$1" file="$2" sha="$3"; shift 3
      ( cd "$TMP" && npm pack "$spec" --silent >/dev/null 2>&1 )
      if [ ! -f "$TMP/$file" ]; then say "npm couldn't download $spec."; allok=0; return; fi
      local got; got="$(openssl dgst -sha512 -binary "$TMP/$file" | openssl base64 -A)"
      if [ "$got" != "$sha" ]; then say "$spec doesn't match its pinned checksum. Not installed."; allok=0; return; fi
      mkdir -p "$TMP/$file.x"; tar -xzf "$TMP/$file" -C "$TMP/$file.x"
      local f name
      for f in "$@"; do
        name="$(basename "$f")"; [ "$f" = "package/LICENSE" ] && name="LICENSE-xterm.txt"
        if [ -f "$TMP/$file.x/$f" ]; then cp "$TMP/$file.x/$f" "$VENDOR/$name"; else say "$f is missing from $spec."; allok=0; fi
      done
    }
    take "@xterm/xterm@6.0.0" "xterm-xterm-6.0.0.tgz" "TQwDdQGtwwDt+2cgKDLn0IRaSxYu1tSUjgKarSDkUM0ZNiSRXFpjxEsvc/Zgc5kq5omJ+V0a8/kIM2WD3sMOYg==" package/lib/xterm.mjs package/css/xterm.css package/LICENSE
    take "@xterm/addon-fit@0.11.0" "xterm-addon-fit-0.11.0.tgz" "jYcgT6xtVYhnhgxh3QgYDnnNMYTcf8ElbxxFzX0IZo+vabQqSPAjC3c1wJrKB5E19VwQei89QCiZZP86DCPF7g==" package/lib/addon-fit.mjs
    rm -rf "$TMP"
    if [ "$allok" = 1 ]; then say "Terminals installed. '+ New terminal' now opens a tab inside Pyrex."; else say "Terminals aren't complete; press Doctor in Pyrex for details."; fi
  fi
fi

# 4. Settings ------------------------------------------------------------------------------------------
step "4. Settings"
mkdir -p "$ROOT/workspace"
node "$OS/cli/pyrex.mjs" config "workspace=$ROOT/workspace"

# 5. The app -------------------------------------------------------------------------------------------
step "5. The Pyrex app"
mkdir -p "$SUPPORT"; printf '%s\n' "$ROOT" > "$SUPPORT/home"   # so Pyrex.app finds this folder even if the app is moved to the Dock or Applications
if [ -d "$ROOT/Pyrex.app" ]; then
  say "Open Pyrex by double-clicking Pyrex.app in: $ROOT"
  say "Drag it to your Dock to keep it close. (It can also be moved anywhere; it remembers this folder.)"
else say "Pyrex.app isn't in this folder. Start Pyrex from Terminal with: bash \"$D/start-pyrex.sh\""; fi
chmod +x "$D"/*.sh "$ROOT/Install Pyrex.command" "$ROOT/Pyrex.app/Contents/MacOS/"* 2>/dev/null

# 6. The pyrex command ---------------------------------------------------------------------------------
step "6. The 'pyrex' command (talk to Pyrex from any Terminal)"
BIN="$HOME/.pyrex/bin"; mkdir -p "$BIN"
printf '#!/bin/bash\nexec node "%s/cli/pyrex.mjs" "$@"\n' "$OS" > "$BIN/pyrex"; chmod +x "$BIN/pyrex"
if case ":$PATH:" in *":$BIN:"*) true ;; *) false ;; esac && grep -qs ".pyrex/bin" "$HOME/.zprofile" "$HOME/.zshrc" 2>/dev/null; then say "Already on PATH."
elif ask "Add the pyrex command to your PATH (a line in ~/.zprofile)?"; then
  printf '\n# Pyrex\nexport PATH="$HOME/.pyrex/bin:$PATH"\n' >> "$HOME/.zprofile"; say "Added. New Terminal windows will know 'pyrex'."
fi

step "Done"
say "Open Pyrex from Pyrex.app. The first time, say who you are and what you work on, and it builds itself around that."
if [ -z "${PYREX_NO_START:-}" ] && ask "Open Pyrex now?"; then bash "$D/start-pyrex.sh"; fi
exit 0
