# Образ API для Railway. Собирается из корня репозитория:
#   docker build -f apps/api/Dockerfile .
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl \
  && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /app
# Страна и регион зрителей для аналитики: бесплатная база DB-IP «IP to City Lite» (CC BY 4.0,
# https://db-ip.com). Выходит раз в месяц; берём текущую или прошлую. Не скачалась: сборка
# продолжается, география будет «не определено».
RUN mkdir -p /geo && for m in "$(date +%Y-%m)" "$(date -d '-1 month' +%Y-%m)"; do \
      curl -fsSL "https://download.db-ip.com/free/dbip-city-lite-$m.mmdb.gz" | gunzip > /geo/dbip-city-lite.mmdb \
      && [ -s /geo/dbip-city-lite.mmdb ] && echo "DB-IP $m" && break; \
      rm -f /geo/dbip-city-lite.mmdb; \
    done; true
ENV GEOIP_DB_PATH=/geo/dbip-city-lite.mmdb
COPY . .
RUN pnpm install --frozen-lockfile --filter "@crevo/api..." \
  && pnpm --filter "@crevo/api..." run build
ENV NODE_ENV=production
WORKDIR /app/apps/api
# Миграции запускаются отдельной командой перед деплоем (pre-deploy на Railway):
#   pnpm exec prisma migrate deploy
CMD ["node", "dist/main.js"]
