'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from '@crevo/shared';
import { api, errorText, getToken } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import r from './report.module.css';

type Target = { postId: string } | { commentId: string } | { creatorId: string } | { messageId: string };

/**
 * «Пожаловаться» на пост, комментарий или автора: окно с причиной и пояснением.
 * Жалобы разбирает админ в /admin/reports.
 */
export function ReportButton({
  target,
  className,
  label,
}: {
  target: Target;
  className?: string;
  label?: string;
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open() {
    if (!getToken()) {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    setDone(false);
    setError(null);
    dialog.current?.showModal();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await api('/reports', { method: 'POST', body: { ...target, reason, details }, auth: true });
      setDone(true);
      setReason(null);
      setDetails('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className ?? r.trigger} onClick={open}>
        {label ?? t('Пожаловаться')}
      </button>
      <dialog ref={dialog} className={r.dialog} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        {done ? (
          <div className={r.body}>
            <h2 className={r.title}>{t('Спасибо, жалоба отправлена')}</h2>
            <p className={r.lead}>{t('Модераторы проверят её. Если нарушение подтвердится, контент скроют.')}</p>
            <div className={r.buttons}>
              <button type="button" className={r.primary} onClick={() => dialog.current?.close()}>
                {t('Закрыть')}
              </button>
            </div>
          </div>
        ) : (
          <form className={r.body} onSubmit={submit}>
            <h2 className={r.title}>{t('Пожаловаться')}</h2>
            <p className={r.lead}>{'messageId' in target
                ? t('Модератор увидит это сообщение. Остальная переписка останется личной.')
                : t('Что не так? Жалоба анонимна: автор не узнает, кто её отправил.')}</p>
            <div className={r.reasons} role="radiogroup">
              {REPORT_REASONS.map((x) => (
                <label key={x} className={reason === x ? r.reasonOn : r.reason}>
                  <input type="radio" name="reason" value={x} checked={reason === x} onChange={() => setReason(x)} />
                  {t(REPORT_REASON_LABELS[x])}
                </label>
              ))}
            </div>
            <textarea
              className={r.details}
              value={details}
              maxLength={1000}
              rows={3}
              placeholder={t('Подробности (необязательно)')}
              onChange={(e) => setDetails(e.target.value)}
            />
            {error && <p className={r.error}>{error}</p>}
            <div className={r.buttons}>
              <button type="button" className={r.ghost} onClick={() => dialog.current?.close()}>
                {t('Отмена')}
              </button>
              <button type="submit" className={r.primary} disabled={!reason || busy}>
                {busy ? t('Отправляем…') : t('Отправить')}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
