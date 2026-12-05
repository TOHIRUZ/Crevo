// setupFiles для e2e: приложение в тестах работает с тестовой базой.
import { TEST_DATABASE_URL } from './db-setup.js';

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'test-secret';
// Файлы тестов в отдельной временной папке (LocalStorage вместо S3).
process.env.MEDIA_LOCAL_DIR = `${process.env.TMPDIR ?? '/tmp'}/crevo-media-test`;
process.env.PUBLIC_API_URL = 'http://api.test';
for (const k of ['S3_BUCKET', 'MUX_TOKEN_ID']) delete process.env[k];
