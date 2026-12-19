import { t, fmtDate } from '../../../lib/i18n';
import type { PostView } from '@crevo/shared';
import { plural } from '../_watch/format';

export const visibilityLabels = {
  public: 'Открыт всем',
  subscribers: 'Для подписчиков',
  tier: 'Тариф',
} as const;

export function formatDate(iso: string) {
  return fmtDate(new Date(iso), {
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
  if (c.video || c.embed) parts.push(t('{0} видео', c.video + c.embed));
  if (c.audio) parts.push(t('{0} аудио', c.audio));
  if (c.file)
    parts.push(
      `${c.file} ${plural(c.file, t('файл'), t('файла'), t('файлов'))}`,
    );
  if (c.link)
    parts.push(
      `${c.link} ${plural(c.link, t('ссылка'), t('ссылки'), t('ссылок'))}`,
    );
  return parts.join(', ');
}
