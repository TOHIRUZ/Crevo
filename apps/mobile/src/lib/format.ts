import type { PostView } from '@crevo/shared';

export function dateText(iso: string) {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function mediaSummary(c: PostView['mediaCount']) {
  const parts: string[] = [];
  if (c.image) parts.push(`${c.image} фото`);
  if (c.video) parts.push(`${c.video} видео`);
  return parts.join(', ');
}

export function audienceText(post: PostView) {
  if (post.visibility === 'public') return 'Открыт всем';
  if (post.visibility === 'tier')
    return `Тариф «${post.minTier?.title ?? ''}» и выше`;
  return 'Для подписчиков';
}

/** Подписка даёт доступ: не истекла и период не закончился. */
export function isEntitled(sub: { status: string; currentPeriodEnd: string }) {
  return (
    sub.status !== 'expired' && new Date(sub.currentPeriodEnd) > new Date()
  );
}

export function subscriptionStatusText(sub: {
  status: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd?: boolean;
}) {
  const until = dateText(sub.currentPeriodEnd);
  switch (sub.status) {
    case 'active':
      return sub.cancelAtPeriodEnd
        ? `Действует до ${until}, не продлится`
        : `Активна, продлится ${until}`;
    case 'past_due':
      return 'Не удалось списать оплату, доступ пока открыт';
    case 'canceled':
      return `Отменена, доступ до ${until}`;
    default:
      return 'Закончилась';
  }
}
