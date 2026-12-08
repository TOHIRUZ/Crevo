// История подписок для аналитики автора: кто пришёл и кто ушёл, по дням.
import type { Prisma } from '../generated/prisma/client.js';

type Db = Prisma.TransactionClient;

/** Записать события «пришёл» или «ушёл» в той же транзакции, что и смену статуса подписки. */
export async function recordSubscriptionEvents(
  db: Db,
  subs: { creatorId: string; subscriberId: string }[],
  kind: 'started' | 'ended',
  at: Date,
) {
  if (subs.length === 0) return;
  await db.subscriptionEvent.createMany({
    data: subs.map((s) => ({
      creatorId: s.creatorId,
      subscriberId: s.subscriberId,
      kind,
      at,
    })),
  });
}
