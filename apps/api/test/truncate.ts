// Очистка таблиц перед тестом. Запросы прошлого теста, которые не ждут ответа
// (например, отметка активности пользователя), могут ещё писать в базу, и тогда
// TRUNCATE ловит deadlock (40P01). В этом случае повторяем очистку.
import type { PrismaService } from '../src/prisma/prisma.service.js';

function isDeadlock(e: unknown) {
  const text =
    e instanceof Error ? `${e.message} ${JSON.stringify(e)}` : String(e);
  return text.includes('40P01') || text.includes('deadlock detected');
}

export async function truncate(db: PrismaService, sql: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      await db.$executeRawUnsafe(sql);
      return;
    } catch (e) {
      if (attempt >= 5 || !isDeadlock(e)) throw e;
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }
}
