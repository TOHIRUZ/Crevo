# Образ API для Railway. Собирается из корня репозитория:
#   docker build -f apps/api/Dockerfile .
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter "@crevo/api..." \
  && pnpm --filter "@crevo/api..." run build
ENV NODE_ENV=production
WORKDIR /app/apps/api
# Миграции запускаются отдельной командой перед деплоем (pre-deploy на Railway):
#   pnpm exec prisma migrate deploy
CMD ["node", "dist/main.js"]
