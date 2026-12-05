import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Нужен PostgreSQL: docker compose -f infra/docker-compose.yml up -d
    globalSetup: ['./test/db-setup.ts'],
    setupFiles: ['./test/env-setup.ts'],
    // Все e2e работают с одной тестовой базой, поэтому файлы по очереди.
    fileParallelism: false,
  },
});
