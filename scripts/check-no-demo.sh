#!/bin/sh
# Fails if the normal web build carries demo code (ADR-0043 §2): the demo server's database name and the sample picker's CSS class are the markers.
# Usage: scripts/check-no-demo.sh [dist dir, default apps/web/dist]
set -eu
dir=${1:-apps/web/dist}
[ -d "$dir" ] || { echo "no build at $dir" >&2; exit 2; }
if grep -rlE 'oct-demo-server|\.demo-samples' "$dir"; then
  echo "demo code found in $dir" >&2
  exit 1
fi
echo "no demo code in $dir"
