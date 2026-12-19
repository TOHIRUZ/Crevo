import type { LiveView } from '@crevo/shared';
import { fmtDate, t } from '../../../lib/i18n';
import { plural } from '../_watch/format';

export function liveWhen(
  live: Pick<LiveView, 'status' | 'scheduledAt' | 'startedAt' | 'endedAt'>,
) {
  const date = (iso: string) =>
    fmtDate(new Date(iso), {
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    });
  if (live.status === 'live')
    return live.startedAt
      ? t('В эфире с {0}', date(live.startedAt))
      : t('В эфире');
  if (live.status === 'ended')
    return live.endedAt
      ? t('Эфир был {0}', date(live.endedAt))
      : t('Эфир закончился');
  return live.scheduledAt
    ? t('Начало {0}', date(live.scheduledAt))
    : t('Скоро начнётся');
}

export function viewersText(n: number) {
  return t(
    '{0} {1}',
    n.toLocaleString('ru-RU'),
    plural(n, t('зритель'), t('зрителя'), t('зрителей')),
  );
}

export function liveAudience(live: Pick<LiveView, 'visibility' | 'minTier'>) {
  if (live.visibility === 'public') return t('Открыт всем');
  if (live.visibility === 'tier')
    return t('Тариф «{0}» и выше', live.minTier?.title ?? '');
  return t('Для подписчиков');
}
