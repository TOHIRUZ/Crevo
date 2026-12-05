# Crevo

Платформа подписок на закрытый контент авторов: ежемесячная оплата, сайт, iOS, Android, позже Smart TV. Первый рынок: Узбекистан.

## Структура

```
apps/
  api/      NestJS: REST API для всех клиентов (подписки и доступ, см. apps/api/README.md)
  web/      Next.js: сайт для зрителей и кабинет автора
  mobile/   Expo (React Native): iOS и Android, позже Apple TV и Android TV
packages/
  shared/   общие типы и схемы zod (контракт API)
  config/   общие настройки TypeScript
infra/      docker-compose: PostgreSQL и Redis для локальной разработки
```

## Быстрый старт

Нужны Node.js 22+, pnpm 10 и Docker.

```bash
pnpm install
cp .env.example .env
docker compose -f infra/docker-compose.yml up -d
pnpm build          # собирает packages/shared и приложения
pnpm dev            # api на :4000, web на :3000, expo dev server
```

Проверка API: `curl localhost:4000/health`.

## Команды

| Команда | Что делает |
|---|---|
| `pnpm build` | сборка всего через Turborepo |
| `pnpm typecheck` | проверка типов |
| `pnpm lint` | линтеры (oxlint в api, eslint в web) |
| `pnpm test` | тесты (Vitest в api) |
| `pnpm --filter @crevo/api test:e2e` | e2e-тесты API |

## Решения

- Стек и причины выбора: [документ](https://claude.ai/artifact/1euZD1VEQ8eSFjJ5dyRzUm).
- Оплата: в мобильных приложениях через App Store / Google Play (планируется RevenueCat), на сайте через Payme и Click.
- Видео будет храниться и раздаваться через внешний видеосервис (Mux или Cloudflare Stream).
