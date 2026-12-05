// Подхватываем корневой .env монорепозитория при локальном запуске. В проде переменные задаёт окружение.
import { existsSync } from 'node:fs';

const rootEnv = new URL('../../../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
