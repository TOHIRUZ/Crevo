# @crevo/api

REST API Crevo на NestJS: пользователи и роли, профиль автора, ежемесячные тарифы,
подписки и проверка доступа к закрытым постам. Хранилище: PostgreSQL через Prisma 7.
Схемы запросов и ответов лежат в `packages/shared`, их используют и клиенты.

## Запуск

```bash
# из корня репозитория
cp .env.example .env
docker compose -f infra/docker-compose.yml up -d   # создаёт базы crevo и crevo_test
pnpm install                                       # заодно генерирует Prisma Client
pnpm --filter @crevo/api db:migrate                # применяет миграции
pnpm --filter @crevo/api dev                       # http://localhost:4000/health
pnpm --filter @crevo/api test                      # юнит-тесты
pnpm --filter @crevo/api test:e2e                  # e2e на базе crevo_test
pnpm --filter @crevo/api jobs:renew                # продление подписок (после build), по cron
```

Ошибки приходят в виде `{ statusCode, error, message }`, где `error` это машинный код
(`subscription_required`, `payment_failed`, `already_subscribed` и т. д.).

## Модель

| Сущность         | Что это                                                                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`           | Аккаунт. Роль: `subscriber`, `creator`, `admin`. Автор тоже может подписываться на других.                                                                                    |
| `CreatorProfile` | Страница автора: `handle`, имя, био, аватар, обложка. Создаётся через `POST /creators`, роль становится `creator`.                                                            |
| `Tier`           | Ежемесячный тариф: `priceMonthlyTiyin` (цена в тийинах), `level` для иерархии. Не удаляется, а архивируется.                                                                  |
| `Subscription`   | Одна запись на пару подписчик–автор. Статусы: `active`, `past_due`, `canceled`, `expired`. Поле `provider`: payme, click, app_store, google_play.                             |
| `PaymentMethod`  | Привязанная карта (Payme или Click): токен провайдера и маска номера. Номер карты не хранится. Годится для оплаты после кода из SMS.                                          |
| `Payment`        | Каждое списание: `initial` (оформление, смена тарифа) или `renewal`; статус `pending`, `succeeded`, `failed`. История и основа выплат авторам.                                |
| `Post`           | Пост. Видимость: `public`, `subscribers` (любая подписка), `tier` (тариф `minTier` или выше). Можно отложить публикацию через `publishedAt`.                                  |
| `Media`          | Фото или видео автора. Загружается отдельно, потом прикрепляется к посту через `mediaIds` (порядок = порядок показа). Статусы: `uploading`, `processing`, `ready`, `errored`. |

## Правила доступа (`src/domain/access.ts`)

- Публичный пост видят все, включая гостей.
- Автор видит свои посты, админ видит всё.
- Остальным нужна подписка, которая даёт доступ сейчас:
  - `active` и `canceled` до конца оплаченного периода;
  - `past_due` ещё 3 дня после конца периода (льготный период);
  - `expired` никогда.
- Для `tier` уровень тарифа подписки должен быть не ниже уровня `minTier`.
- Закрытый пост всё равно приходит в ленте: с заголовком, превью (`teaser`) и `locked: true`,
  но без `body` и `media` (есть только `mediaCount`), чтобы клиент показал экран оформления подписки.
- Черновики (`draft: true`) и отложенные посты видит только автор.

## API

| Метод         | Путь                                                     | Кто                                                 |
| ------------- | -------------------------------------------------------- | --------------------------------------------------- |
| POST          | `/auth/register`, `/auth/login`                          | все                                                 |
| GET           | `/me`                                                    | вошедший                                            |
| POST          | `/creators`                                              | вошедший (стать автором)                            |
| PATCH         | `/creators/me`                                           | автор                                               |
| GET           | `/creators/:handle`                                      | все (профиль + активные тарифы + число подписчиков) |
| POST          | `/creators/me/tiers`                                     | автор                                               |
| PATCH         | `/tiers/:id`                                             | автор (имя, описание, архив)                        |
| GET           | `/tiers/:id`                                             | все (тариф и автор, для страницы оплаты)            |
| GET           | `/payments/providers`                                    | все (Payme, Click; `live: false` = тестовый режим)  |
| GET, POST     | `/me/payment-methods`                                    | вошедший (карты; POST `{provider, number, expire}`) |
| POST          | `/me/payment-methods/:id/verify`, `.../resend`           | владелец карты (код из SMS)                         |
| DELETE        | `/me/payment-methods/:id`                                | владелец карты                                      |
| POST          | `/tiers/:id/subscribe`                                   | вошедший, тело `{paymentMethodId}`                  |
| GET           | `/payments/:id`, `/me/payments`                          | плательщик (pending сверяется с провайдером)        |
| POST          | `/subscriptions/:id/payment-method`                      | владелец подписки (сменить карту)                   |
| GET           | `/me/subscriptions`                                      | вошедший                                            |
| POST          | `/subscriptions/:id/cancel`, `/subscriptions/:id/resume` | владелец подписки                                   |
| POST          | `/posts`                                                 | автор                                               |
| PATCH, DELETE | `/posts/:id`                                             | автор поста                                         |
| GET           | `/posts/:id`                                             | все (с учётом доступа)                              |
| GET           | `/creators/:handle/posts?limit=&cursor=`                 | все (лента с учётом доступа)                        |
| POST          | `/media/uploads`                                         | автор (получить ссылку для загрузки файла)          |
| POST          | `/media/:id/complete`                                    | автор (файл загружен)                               |
| GET, DELETE   | `/media/:id`                                             | автор (статус обработки видео, удаление)            |
| POST          | `/webhooks/mux`                                          | Mux (подпись `mux-signature`)                       |
| PUT, GET      | `/media/local/:key?exp=&sig=`                            | по подписанной ссылке, только без S3                |

Авторизация: заголовок `Authorization: Bearer <token>` из `/auth/register` или `/auth/login`.

## Фото и видео

Загрузка в три шага, файл идёт напрямую в хранилище, мимо API:

1. `POST /media/uploads` с `{ kind, contentType, sizeBytes, fileName }` возвращает `media` и `upload: { url, method: 'PUT', headers }`.
2. Клиент отправляет файл `PUT` на `upload.url` с этими заголовками.
3. `POST /media/:id/complete`. Фото сразу `ready`. Видео в Mux становится `processing`,
   а `ready` после вебхука `video.asset.ready` (клиент опрашивает `GET /media/:id`).

Потом `mediaIds` передаются в `POST /posts` или `PATCH /posts/:id`.

В ответе у готового файла: `url` (фото, или видео-файл в тестовом режиме), `streamUrl` (HLS из Mux
с подписанным токеном), `posterUrl` (превью видео) и `expiresAt`.

| Переменная                                                                                                 | Зачем                                                                                               |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`                                                                         | Ключ API Mux (Settings → Access Tokens, права Mux Video: Read и Write)                              |
| `MUX_SIGNING_KEY_ID`, `MUX_SIGNING_PRIVATE_KEY`                                                            | Ключ подписи воспроизведения (Settings → Signing Keys), приватный ключ в base64, как его отдаёт Mux |
| `MUX_WEBHOOK_SECRET`                                                                                       | Секрет вебхука (Settings → Webhooks, адрес `https://<api>/webhooks/mux`)                            |
| `WEB_ORIGIN`                                                                                               | Адрес сайта для CORS загрузки в Mux, например `https://crevo.uz`                                    |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, `S3_REGION`, `S3_FORCE_PATH_STYLE` | S3-совместимое хранилище для фото (Railway Bucket, Cloudflare R2, AWS S3)                           |
| `PUBLIC_API_URL`, `MEDIA_LOCAL_DIR`                                                                        | Только без S3: адрес API для подписанных ссылок и папка для файлов                                  |

Без ключей Mux видео хранится как обычный файл и отдаётся целиком (тестовый режим, вебхук выключен).
Без S3 файлы лежат на диске API: годится для разработки, на Railway без тома они пропадут при деплое.

## Допущения первой версии (нужно подтвердить)

- **Оплата на сайте: Payme Subscribe API и Click Merchant API** (`src/payments/`). Схема одна:
  карта -> токен провайдера -> код из SMS -> списания по токену с нашего сервера раз в месяц.
  Вебхуки не нужны: списание синхронное. Если ответ не пришёл (таймаут), платёж остаётся `pending`
  и сверяется через `receipts.check` (Payme) или `payment/status` (Click).
  Ключи только в переменных окружения:
  - Payme: `PAYME_MERCHANT_ID`, `PAYME_KEY`, `PAYME_TEST=true` для песочницы, `PAYME_ACCOUNT_FIELD` (по умолчанию `order_id`);
  - Click: `CLICK_SERVICE_ID`, `CLICK_MERCHANT_USER_ID`, `CLICK_SECRET_KEY`.
    Без ключей провайдер работает через тестовый шлюз (код 666666, карта на 0002 = отказ банка),
    если `PAYMENTS_ALLOW_FAKE=true` или `NODE_ENV` не `production`.
    Догадки, которые нужно сверить при подключении: у Payme оплаченный чек имеет `state = 4`;
    у Click `payment_status = 2` означает оплату, отрицательный статус означает ошибку.
- **Продление** (`jobs:renew`, по cron раз в час): списание для `past_due` повторяется не чаще раза в сутки,
  уникальный ключ (подписка + период + день) не даёт двум запускам списать дважды.
- **Номер карты проходит через наш сервер** к провайдеру и нигде не сохраняется и не логируется.
  Click требует подписи секретным ключом даже для привязки, поэтому прямой отправки из браузера нет.
- **Привязка карты**: не больше 5 попыток в час на пользователя (защита от перебора карт и SMS).
- **Валюта `UZS`**, цены в тийинах (1 сум = 100 тийинов).
- **Смена тарифа** списывает полную цену нового тарифа и начинает новый период сразу, без пересчёта остатка.
- **Цену и уровень тарифа менять нельзя**: автор создаёт новый тариф и архивирует старый.
  Текущие подписчики архивного тарифа продолжают продлеваться по его цене.
- **Льготный период** при неудачном продлении: 3 дня.
- **Ссылки на фото и видео живут 6 часов** и выдаются только тем, кому открыт пост (`canViewPost`).
- **Лимиты файлов**: фото до 20 МБ (JPG, PNG, WebP, GIF), видео до 4 ГБ (MP4, MOV, WebM, MKV), до 20 файлов в посте.
- **Удаление**: файл, убранный из поста, и файлы удалённого поста стираются из хранилища и из Mux.
  Загруженные, но так и не прикреплённые к посту файлы пока не чистятся автоматически.
- **Авторизация** по JWT на 30 дней, без refresh-токенов, подтверждения почты и сброса пароля.

## Что дальше

- App Store и Google Play (через RevenueCat) для подписок в приложениях.
- DRM для видео (Mux DRM), когда понадобится.
- Очистка неприкреплённых файлов по расписанию.
- Refresh-токены, вход через Apple/Google, вход на ТВ по коду.
- Выплаты авторам и комиссия платформы.
- Уведомления подписчику о списании и неудачном продлении (email или SMS).
