import type { PostView } from '@crevo/shared';

export const visibilityLabels = {
  public: 'Открыт всем',
  subscribers: 'Для подписчиков',
  tier: 'Тариф',
} as const;

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

export function postStatus(p: Pick<PostView, 'draft' | 'publishedAt'>) {
  if (p.draft) return 'Черновик';
  return new Date(p.publishedAt) > new Date() ? `Выйдет ${formatDate(p.publishedAt)}` : `Опубликован ${formatDate(p.publishedAt)}`;
}

export function mediaSummary(c: PostView['mediaCount']) {
  const parts = [];
  if (c.image) parts.push(`${c.image} фото`);
  if (c.video) parts.push(`${c.video} видео`);
  return parts.join(', ');
}
