import { t, intlLocale } from '../../../lib/i18n';
import type { PostView } from '@crevo/shared';

export const visibilityLabels = {
  public: 'Открыт всем',
  subscribers: 'Для подписчиков',
  tier: 'Тариф',
} as const;

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString(intlLocale(), {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function postStatus(p: Pick<PostView, 'draft' | 'publishedAt'>) {
  if (p.draft) return t('Черновик');
  return new Date(p.publishedAt) > new Date()
    ? t('Выйдет {0}', formatDate(p.publishedAt))
    : t('Опубликован {0}', formatDate(p.publishedAt));
}

export function mediaSummary(c: PostView['mediaCount']) {
  const parts = [];
  if (c.image) parts.push(t('{0} фото', c.image));
  if (c.video) parts.push(t('{0} видео', c.video));
  return parts.join(', ');
}
