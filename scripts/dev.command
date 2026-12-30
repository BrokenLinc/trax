#!/bin/zsh
# Double-click to play: starts the dev server and opens the game in the browser.
# If it is already running, this only opens the browser. Closing the window stops it,
# and stopping it closes the window. With --if-running it never starts anything.
cd "${0:A:h}/.." || exit 1
url=http://localhost:5173

running() { curl -fs --max-time 2 "$url" 2>/dev/null | grep -q '<title>mode7b' }

# Terminal keeps the window of a script that has ended. It is closed by its id, from
# outside this shell, since Terminal asks first about a window with something running.
close_window() {
  [[ "$TERM_PROGRAM" == Apple_Terminal ]] || return
  local id
  id=$(osascript 2>/dev/null <<END
tell application "Terminal"
  repeat with w in windows
    try -- closed windows stay in the list, with no tabs to ask about
      if (count of tabs of w) is 1 and tty of tab 1 of w is "$TTY" then return id of w
    end try
  end repeat
end tell
END
  )
  [[ -n "$id" ]] || return
  (sleep 1; osascript -e "tell application \"Terminal\" to close window id $id") </dev/null &>/dev/null &!
}

if running; then
  echo "Trax is already running. Opening $url"
  open "$url"
  [[ "$1" == --if-running ]] || close_window
  exit 0
fi
[[ "$1" == --if-running ]] && exit 1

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

# Stopped by hand, the window has done its job. Stopped by a fault, it says why.
trap 'stopped=1' INT
pnpm dev
code=$?
[[ -n "$stopped" ]] && close_window
exit $code
