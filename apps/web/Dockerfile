# Образ сайта для Railway. Собирается из корня репозитория:
#   docker build -f apps/web/Dockerfile .
FROM node:22-slim
RUN corepack enable
WORKDIR /app
COPY . .
# Адрес API вшивается в клиентский код на этапе сборки
ARG NEXT_PUBLIC_API_URL
# SEO: главный адрес сайта (по умолчанию https://crevo.uz) и коды подтверждения
# Google Search Console / Яндекс Вебмастера (если подтверждать мета-тегом, а не DNS)
ARG NEXT_PUBLIC_SITE_URL
ARG GOOGLE_SITE_VERIFICATION
ARG YANDEX_VERIFICATION
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1 \
  NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
  GOOGLE_SITE_VERIFICATION=$GOOGLE_SITE_VERIFICATION \
  YANDEX_VERIFICATION=$YANDEX_VERIFICATION
RUN pnpm install --frozen-lockfile --filter "@crevo/web..." \
  && pnpm --filter "@crevo/web..." run build
ENV NODE_ENV=production
WORKDIR /app/apps/web
CMD ["sh", "-c", "exec pnpm exec next start -H 0.0.0.0 -p ${PORT:-3000}"]
