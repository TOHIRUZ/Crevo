# Crevo TV: приложение для телевизоров

Одно приложение для двух видов телевизоров:

- **Android TV / Google TV** (Sony, Philips, TCL, Xiaomi Mi Box, Chromecast с Google TV и др.): нативная сборка
  Expo SDK 58 на форке [react-native-tvos](https://github.com/react-native-tvos/react-native-tvos), пакет `uz.crevo.tv`.
- **Samsung (Tizen) и LG (webOS)**: веб-сборка того же кода (react-native-web), см. «Samsung и LG» ниже.

Только просмотр: вход по коду, лента, мои авторы, страница автора, пост, видео и фото на весь экран.
Оплаты и ссылок на оплату нет (как в приложении для телефона), 18+ контента на платформе нет.

## Продолжить просмотр

Позиция видео общая с сайтом и телефоном (API `PUT /posts/:id/progress`, `GET /me/continue`).
На странице поста кнопки «Продолжить с 12:34» и «Смотреть сначала», плеер сохраняет позицию каждые 10 секунд,
на паузе, в конце и при выходе. На главной ряд «Продолжить просмотр», на обложках полоска просмотренного.
Позиция хранится для первого видео поста (так же, как на сайте и в телефоне).

## Вход по коду

Печатать пароль пультом неудобно, поэтому ТВ показывает код `ABCD-EFGH` и QR-код. Зритель открывает
`www.crevo.uz/tv` на телефоне (или сканирует QR, тогда код уже подставлен), входит в аккаунт и подтверждает код.
ТВ раз в 3 секунды спрашивает API и получает свой токен. Код живёт 10 минут, потом ТВ показывает новый.

API: `POST /auth/tv/start`, `POST /auth/tv/poll`, `POST /auth/tv/approve` (apps/api/src/auth/tv-login.service.ts).

## Пульт

- Android TV: фокусом управляет система (react-native-tvos). Элементы, которые можно выбрать, это `Focusable`
  (src/components/Focusable.tsx): в фокусе белая рамка и увеличение. «Назад» закрывает экран, на главном
  сворачивает приложение.
- Браузер ТВ: стрелки двигают фокус к ближайшему элементу (src/lib/spatial.ts), «Назад» пульта Samsung (10009)
  и LG (461) закрывает экран.
- Видео: встроенный плеер expo-video (HLS от Mux по подписанному токену, без DRM).

## Запуск для разработки

```bash
pnpm install
pnpm --filter @crevo/shared build
cd apps/tv
pnpm web                 # в браузере, управление стрелками и Enter, Esc = «Назад»
pnpm android             # на эмуляторе Android TV (нужен Android Studio с образом Android TV)
```

API по умолчанию `https://api.crevo.uz`, свой адрес задаётся в `EXPO_PUBLIC_API_URL`.

### Почему свой metro.config.js

В монорепозитории два React Native: обычный у телефона и `react-native-tvos` у ТВ (в `apps/tv/node_modules`).
Metro направляет все импорты `react-native` из ТВ-приложения в форк, иначе пакеты из корневого `node_modules`
(expo-video, expo-image) подхватили бы телефонный.

## Сборка APK для Android TV

GitHub → Actions → **Android build** → Run workflow → приложение `tv`, профиль `preview`. Сборка идёт в облаке EAS,
ссылка на APK будет в сводке запуска. Установить на ТВ: приложение Downloader (вставить ссылку), флешка или
`adb connect <ip-телевизора> && adb install crevo-tv.apk`.

Профиль `production` собирает AAB для Google Play. В Play Console приложение для ТВ проходит отдельную
проверку качества для Android TV (баннер, управление пультом, без сенсорного экрана): всё это уже настроено
плагином `@react-native-tvos/config-tv` в app.json.

## Samsung и LG

```bash
cd apps/tv
./smart-tv/package.sh    # → smart-tv/out/tizen и smart-tv/out/webos
```

- Samsung: в Tizen Studio создать сертификат (аккаунт Samsung), затем
  `tizen package -t wgt -s <профиль> -- smart-tv/out/tizen`. Проверить на ТВ в режиме разработчика,
  публикация через Samsung Seller Office.
- LG: `ares-package smart-tv/out/webos`, установка `ares-install`, публикация через LG Seller Lounge.

Веб-сборка рассчитана на телевизоры примерно с 2019 года (Tizen 5+, webOS 5+). На более старых моделях
современный JavaScript может не запуститься, это нужно проверить на реальном телевизоре.
