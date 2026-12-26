#!/bin/zsh
# Double-click to play: starts the dev server and opens the game in the browser.
# If it is already running, this only opens the browser. Closing the window stops it.
cd "${0:A:h}/.." || exit 1
url=http://localhost:5173

running() { curl -fs --max-time 2 "$url" 2>/dev/null | grep -q '<title>mode7b' }

if running; then
  echo "Trax is already running. Opening $url"
  open "$url"
  exit 0
fi

# Terminal normally sets Node up through .zshrc; this covers a shell that did not.
if ! command -v pnpm >/dev/null && [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  source "$HOME/.nvm/nvm.sh"
fi
if ! command -v pnpm >/dev/null; then
  echo "Could not find pnpm. Install Node and pnpm, then try again."
  exit 1
fi

[[ -d node_modules ]] || pnpm install || exit 1

echo "Starting Trax. Close this window or press Ctrl+C to stop it."
(
  for _ in {1..60}; do
    if running; then
      open "$url"
      exit 0
    fi
    sleep 0.5
  done
) &
exec pnpm dev
