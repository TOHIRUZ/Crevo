// setupFiles для e2e: приложение в тестах работает с тестовой базой.
import { TEST_DATABASE_URL } from './db-setup.js';

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'test-secret';
