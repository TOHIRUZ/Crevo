import type { ConversationView, DirectMessageView } from '@crevo/shared';
import { fmtDate, t } from '../../../lib/i18n';
import { dayLabel } from '../_watch/format';
import { mediaSummary } from '../studio/format';

/** «2 фото, 1 видео» для сообщения. */
export const filesText = (c: DirectMessageView['mediaCount']) =>
  mediaSummary({ ...c, embed: 0, link: 0 });

export const timeText = (iso: string) =>
  fmtDate(iso, { hour: '2-digit', minute: '2-digit' });

/** Время в списке: сегодня часы, иначе день. */
export function listTime(iso: string) {
  const label = dayLabel(iso);
  return label === t('Сегодня') ? timeText(iso) : label;
}

/** Последнее сообщение одной строкой. */
export function previewText(last: ConversationView['last']) {
  if (!last) return '';
  const body =
    last.text ||
    (last.locked ? t('Закрытое сообщение') : filesText(last.mediaCount));
  return `${last.locked ? '🔒 ' : ''}${last.mine ? `${t('Вы')}: ` : ''}${body}`;
}
