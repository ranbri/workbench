#!/bin/bash
# Double-click this in Finder to start Workbench in a Terminal window.
# Close the window (or Ctrl+C) to stop it. No menu bar icon — for that,
# build "Start Workbench.app" instead (see build.sh / README.md).

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js isn't installed (or isn't on PATH)."
  echo "Install it, then run this again."
  read -n 1 -s -r -p "Press any key to close..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "First run — installing dependencies..."
  npm install
fi

echo ""
echo "Starting Workbench. Leave this window open."
echo "Close the window, or press Ctrl+C, to stop it."
echo ""
node server.js
