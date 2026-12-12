#!/bin/sh
# מעדכן את מספר הגרסה בקישורי ה-CSS/JS כדי שדפדפנים יטענו את הקבצים החדשים מיד
cd "$(dirname "$0")/.." || exit 1
V=$(date +%Y%m%d%H%M)
sed -i -E "s#(assets/[a-z-]+\.(css|js))(\?v=[0-9]+)?\"#\1?v=$V\"#g" *.html
echo "version $V"
