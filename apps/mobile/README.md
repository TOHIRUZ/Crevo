# Crevo: мобильное приложение (iOS и Android)

Expo SDK 58 + Expo Router. Приложение для зрителя: вход, лента, страница автора, просмотр фото и видео, мои подписки.

## Оплаты в приложении нет

Подписку зритель оформляет на сайте через Payme или Click (карты Uzcard и Humo). В приложении нет кнопок, цен и
ссылок на оплату: App Store (правило 3.1.3(a), «reader»-приложения) и Google Play отклоняют приложения, которые ведут
к оплате цифровой подписки в обход их биллинга. Закрытый пост показывает только замок и что внутри.
Подписки, оформленные на сайте, видны в приложении сразу: аккаунт общий.

## Запуск

```bash
pnpm install
pnpm --filter @crevo/shared build
cd apps/mobile
pnpm start            # QR-код для Expo Go на телефоне
```

Все модули (expo-video, expo-image, expo-secure-store) есть в Expo Go, отдельная сборка для разработки не нужна.

API по умолчанию: тестовый сервер `https://crevo-api.up.railway.app`. Свой адрес задаётся в `EXPO_PUBLIC_API_URL`
(корневой `.env`). Для API на своём компьютере укажите IP компьютера в сети, а не `localhost`: телефон до него
не достучится.

## Открыть на телефоне без компьютера (Expo Go)

При каждом изменении приложения в `main` GitHub Actions (`.github/workflows/expo-update.yml`) публикует его как
EAS Update в канал `preview` (API `https://api.crevo.uz`). Ссылка и QR-код постоянные, они есть в сводке запуска
(Actions → Expo Go → последний запуск → Summary). Запустить вручную: Actions → Expo Go → Run workflow.

- Нужен секрет репозитория `EXPO_TOKEN` (expo.dev → Account settings → Access tokens).
- В Expo Go нужно войти под тем же аккаунтом Expo: чужие проекты Expo Go не открывает.
- `runtimeVersion` с политикой `sdkVersion` даёт `exposdk:58.0.0`: такие обновления принимает Expo Go для SDK 58.

## Экраны

| Путь | Что |
| --- | --- |
| `src/app/login.tsx`, `signup.tsx` | вход и регистрация (токен в Keychain / Keystore через expo-secure-store) |
| `src/app/(tabs)/index.tsx` | лента: посты авторов, на которых подписан, кружки авторов сверху |
| `src/app/(tabs)/subscriptions.tsx` | мои подписки: тариф и статус, только просмотр |
| `src/app/(tabs)/messages.tsx`, `chat/[id].tsx` | личные сообщения; платные видны закрытыми, без цены и ссылки на оплату |
| `src/app/(tabs)/account.tsx` | профиль и выход |
| `src/app/c/[handle].tsx` | страница автора: шапка, статус подписки, посты |
| `src/app/post/[id].tsx` | пост целиком: текст, фото, видео (expo-video, HLS от Mux или файл в тестовом режиме) |
| `src/app/photo.tsx` | фото на весь экран |

## Установить на Android (APK) и Google Play

GitHub → Actions → **Android build** → Run workflow → приложение `phone`, профиль `preview`.
Сборка идёт в облаке EAS (Expo), ссылка на APK и страница сборки с QR-кодом будут в сводке запуска.
Откройте ссылку на телефоне и разрешите установку из этого источника.

- `preview`: APK для установки напрямую, API `https://api.crevo.uz`.
- `production`: AAB для Google Play (номер сборки растёт сам).
- Ключ подписи EAS создал и хранит в аккаунте Expo (expo.dev → проект crevo → Credentials). Тот же ключ нужен для
  всех обновлений в Google Play, его нельзя удалять.
- В собранном APK обновления по воздуху (EAS Update) пока выключены: новая версия приложения = новая сборка.
  Expo Go продолжает получать обновления как раньше.

Идентификатор приложения: `uz.crevo.app`. Приложение для Android TV отдельное: apps/tv.
