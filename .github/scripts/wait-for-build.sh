#!/usr/bin/env bash
# Waits until a deployment serves this build from every Cloudflare edge.
#
# An upload takes some seconds to reach them all. Until it has, a page from
# this build can name files that an edge still on the last build answers
# with a 404, and the app reloads to recover: a browser check run then is
# timing that, not this build.
#
# Usage: wait-for-build.sh <base URL>, from the checkout that holds this
# build's dist/client.
set -u

base="${1%/}"
settled=0
for attempt in $(seq 1 90); do
  good=true
  # The import map's left-hand names ("/assets/x.js":) stand for files and
  # aren't files themselves; what they stand for is checked like the rest.
  files=$(curl -fsS "$base/schedule" | sed -E 's#"/assets/[^"]*":##g' | grep -aoE '/assets/[A-Za-z0-9._-]+\.js' | sort -u | shuf -n 15) || good=false
  [ -n "$files" ] || good=false
  for file in $files; do
    # The page is this build's, and the file it names is there.
    [ -f "dist/client$file" ] || { good=false; break; }
    code=$(curl -s -o /dev/null -w '%{http_code}' "$base$file") || code=000
    [ "$code" = 200 ] || { good=false; break; }
  done
  if $good; then settled=$((settled + 1)); else settled=0; fi
  if [ "$settled" -ge 8 ]; then
    echo "Every check of the last 8 found this build ($attempt checks in all)."
    exit 0
  fi
  sleep 2
done
echo "::error::$base was still serving a mix of builds after 90 checks."
exit 1
