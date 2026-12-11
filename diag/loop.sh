#!/bin/bash
# Temporary OCT-994 probe: Maestro cold starts until it misses the address screen, then the page and the system tree.
APP=io.github.mastekator.opencalorietracker
out=~/.maestro/tests/diag; mkdir -p $out
caught=0
for i in $(seq 1 ${LOOPS:-15}); do
  if maestro test diag/cold.yaml > $out/run-$i.txt 2>&1; then echo "run $i: ok"; continue; fi
  caught=$((caught+1)); echo "run $i: MAESTRO MISSED THE SCREEN: $(grep -o '\[Failed\].*' $out/run-$i.txt)"
  pid=$(adb shell pidof $APP); adb forward tcp:9222 localabstract:webview_devtools_remote_$pid >/dev/null
  node diag/cdp.mjs 2>&1 | tee $out/page-$i.txt
  adb exec-out screencap -p > $out/screen-$i.png
  adb exec-out uiautomator dump /dev/tty > $out/after-$i.xml 2>/dev/null
  echo "system tree texts right after: $(grep -o 'text="[^"]*"' $out/after-$i.xml | sort -u | tr '\n' ' ')"
  echo "webview nodes: $(grep -o 'class="android.webkit.WebView"' $out/after-$i.xml | wc -l), all nodes: $(grep -o '<node ' $out/after-$i.xml | wc -l)"
  adb forward --remove tcp:9222
  [ $caught -ge 2 ] && break
done
echo "caught $caught"
