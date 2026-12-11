#!/bin/bash
# Temporary OCT-994 probe: cold starts until the system tree misses the address screen while the page shows it.
APP=io.github.mastekator.opencalorietracker
out=~/.maestro/tests/diag; mkdir -p $out
caught=0
for i in $(seq 1 ${LOOPS:-25}); do
  adb shell am force-stop $APP; adb shell pm clear $APP >/dev/null
  adb shell monkey -p $APP -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  seen=
  for t in $(seq 1 25); do
    adb exec-out uiautomator dump /dev/tty > $out/u.xml 2>/dev/null
    if grep -q 'Connect your server' $out/u.xml; then seen=$t; break; fi
  done
  if [ -n "$seen" ]; then echo "start $i: tree ok after $seen dumps"; continue; fi
  caught=$((caught+1)); echo "start $i: SYSTEM TREE MISSES THE SCREEN"
  pid=$(adb shell pidof $APP); adb forward tcp:9222 localabstract:webview_devtools_remote_$pid >/dev/null
  node diag/cdp.mjs 2>&1 | tee $out/page-$i.txt
  adb exec-out screencap -p > $out/screen-$i.png
  adb exec-out uiautomator dump /dev/tty > $out/after-$i.xml 2>/dev/null
  echo "system tree texts at the same moment: $(grep -o 'text="[^"]*"' $out/after-$i.xml | sort -u | tr '\n' ' ')"
  adb forward --remove tcp:9222
  [ $caught -ge 2 ] && break
done
echo "caught $caught"
