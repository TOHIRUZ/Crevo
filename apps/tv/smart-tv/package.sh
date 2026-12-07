#!/usr/bin/env bash
# Собирает веб-версию приложения для телевизоров Samsung (Tizen) и LG (webOS) в smart-tv/out/:
#   out/tizen/  папка для Tizen Studio / `tizen package -t wgt -s <профиль сертификата>`
#   out/webos/  папка для webOS CLI / `ares-package out/webos`
# Подписать .wgt для Samsung можно только сертификатом из аккаунта Samsung (Tizen Certificate Manager),
# поэтому подпись и загрузка в магазин делаются на компьютере разработчика, см. README.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${EXPO_PUBLIC_API_URL:=https://api.crevo.uz}"
export EXPO_PUBLIC_API_URL EXPO_PUBLIC_TV_WEB=1
rm -rf dist-web smart-tv/out
npx expo export --platform web --output-dir dist-web

# Внутри пакета ТВ страница открывается как файл, поэтому абсолютные пути /_expo/... делаем относительными.
sed -i.bak -e 's#\(src\|href\)="/#\1="./#g' dist-web/index.html && rm dist-web/index.html.bak

for target in tizen webos; do
  mkdir -p "smart-tv/out/$target"
  cp -R dist-web/. "smart-tv/out/$target/"
  cp "smart-tv/$target/"* "smart-tv/out/$target/"
done
echo "Готово: smart-tv/out/tizen и smart-tv/out/webos"
