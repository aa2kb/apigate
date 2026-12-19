#!/bin/sh
# Installs the APIGate CLI: downloads one file to ~/.local/bin/apigate (needs Node 24 or newer).
# Usage: curl -fsSL https://apigate.dev/cli/install.sh | sh
set -eu
base="${APIGATE_URL:-https://apigate.dev}"
dir="${APIGATE_INSTALL_DIR:-$HOME/.local/bin}"
command -v node >/dev/null 2>&1 || { echo "apigate needs Node 24 or newer (https://nodejs.org)." >&2; exit 1; }
mkdir -p "$dir"
curl -fsSL "$base/cli/apigate.mjs" -o "$dir/apigate"
chmod +x "$dir/apigate"
echo "Installed $dir/apigate"
case ":$PATH:" in *":$dir:"*) ;; *) echo "Add $dir to your PATH." ;; esac
echo "Next: create an API token in the console (Profile, API tokens), then run: apigate login --token apt_…"
