'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, use, useCallback, useEffect, useState } from 'react';
import type { MailMessageView, MailStatusName, MailThreadDetail, MailUpdateInput } from '@crevo/shared';
import { api, errorText } from '../../../../../lib/api';
import { useT } from '../../../../../lib/i18n';
import { ADMIN_COUNTS_EVENT } from '../../_ui/AdminShell';
import { Tag, dateTime } from '../../_ui/Parts';
import a from '../../_ui/admin.module.css';
import m from '../mail.module.css';
import { LetterHtml } from './LetterHtml';

const STATUS: Record<MailStatusName, { label: string; tone: 'good' | 'bad' | 'info' | 'none' }> = {
  received: { label: 'Получено', tone: 'none' },
  sending: { label: 'Отправляется', tone: 'info' },
  sent: { label: 'Отправлено', tone: 'info' },
  delivered: { label: 'Доставлено', tone: 'good' },
  failed: { label: 'Не отправлено', tone: 'bad' },
  bounced: { label: 'Не доставлено', tone: 'bad' },
};

const size = (bytes: number) =>
  bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Переписка с одним человеком: письма по порядку и форма ответа внизу. */
export function MailThread({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const router = useRouter();
  const [thread, setThread] = useState<MailThreadDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const patch = useCallback(
    async (body: MailUpdateInput) => {
      await api(`/admin/mail/threads/${id}`, { method: 'PATCH', body, auth: true });
      window.dispatchEvent(new Event(ADMIN_COUNTS_EVENT));
    },
    [id],
  );
  const load = useCallback(
    () =>
      api<MailThreadDetail>(`/admin/mail/threads/${id}`, { auth: true }).then((d) => {
        setThread(d);
        return d.unread ? patch({ unread: false }) : undefined;
      }),
    [id, patch],
  );

  useEffect(() => {
    load().catch((err: unknown) => setError(errorText(err)));
  }, [load]);

  /** Действие над перепиской: ошибка показывается сверху, кнопки на это время выключены. */
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!thread)
    return error ? <div className={a.error}>{error}</div> : <p className={a.muted}>{t('Загрузка…')}</p>;

  const leave = async (body: MailUpdateInput) => {
    await patch(body);
    router.push('/admin/mail');
  };

  function send(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api(`/admin/mail/threads/${id}/reply`, { body: { text }, auth: true });
      setText('');
      await load();
    });
  }

  return (
    <>
      <p className={a.muted}>
        <Link href="/admin/mail">{t('← Все письма')}</Link>
      </p>
      <div className={a.head} style={{ marginTop: 10 }}>
        <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <h1 className={a.title}>{thread.subject || t('Без темы')}</h1>
          <p className={a.lead}>
            {thread.contactName && `${thread.contactName} · `}
            {thread.contactEmail}
            {thread.user && (
              <>
                {' · '}
                <Link href={`/admin/users/${thread.user.id}`} style={{ textDecoration: 'underline' }}>
                  {t('Аккаунт на Crevo')}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className={a.actions}>
          <button type="button" className={a.btnGhost} disabled={busy} onClick={() => void run(() => leave({ unread: true }))}>
            {t('Не прочитано')}
          </button>
          {thread.status === 'open' ? (
            <>
              <button type="button" className={a.btnGhost} disabled={busy} onClick={() => void run(() => leave({ status: 'spam' }))}>
                {t('В спам')}
              </button>
              <button type="button" className={a.btnGhost} disabled={busy} onClick={() => void run(() => leave({ status: 'closed' }))}>
                {t('Закрыть')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={a.btnGhost}
              disabled={busy}
              onClick={() => void run(async () => { await patch({ status: 'open' }); await load(); })}
            >
              {t('Вернуть во входящие')}
            </button>
          )}
          <button
            type="button"
            className={a.btnDanger}
            disabled={busy}
            onClick={() => {
              if (!window.confirm(t('Удалить переписку навсегда?'))) return;
              void run(async () => {
                await api(`/admin/mail/threads/${id}`, { method: 'DELETE', auth: true });
                router.push('/admin/mail');
              });
            }}
          >
            {t('Удалить')}
          </button>
        </div>
      </div>
      {thread.messages.map((x) => (
        <Letter
          key={x.id}
          letter={x}
          busy={busy}
          onRetry={() =>
            void run(async () => {
              await api(`/admin/mail/messages/${x.id}/retry`, { method: 'POST', auth: true });
              await load();
            })
          }
          onFile={(fileId) =>
            void run(async () => {
              const { url } = await api<{ url: string }>(`/admin/mail/attachments/${fileId}`, { auth: true });
              window.location.assign(url);
            })
          }
        />
      ))}
      {error && <div className={a.error}>{error}</div>}
      <form className={m.form} onSubmit={send}>
        <label>
          {t('Ответ на {0}', thread.replyTo)}
          <textarea
            className={m.input}
            value={text}
            required
            maxLength={50000}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className={m.foot}>
          <button type="submit" className={a.btn} disabled={busy || !text.trim()}>
            {t('Отправить ответ')}
          </button>
        </div>
      </form>
    </>
  );
}

function Letter({
  letter: x,
  busy,
  onRetry,
  onFile,
}: {
  letter: MailMessageView;
  busy: boolean;
  onRetry: () => void;
  onFile: (id: string) => void;
}) {
  const t = useT();
  const mine = x.direction === 'outbound';
  return (
    <article className={`${m.letter} ${mine ? m.mine : ''}`}>
      <div className={m.letterHead}>
        <span>
          <b>{mine ? x.sentBy || 'Crevo' : x.fromName || x.fromEmail}</b>
          <span className={a.sub}>
            {mine || !x.fromName ? '' : `${x.fromEmail} · `}
            {t('Кому: {0}', [...x.to, ...x.cc].join(', '))}
          </span>
        </span>
        <span className={m.when}>
          {mine && <Tag tone={STATUS[x.status].tone}>{t(STATUS[x.status].label)}</Tag>} {dateTime(x.createdAt)}
        </span>
      </div>
      {x.suspicious && (
        <p className={m.warn}>{t('Осторожно: проверка отправителя не прошла, адрес мог быть подделан.')}</p>
      )}
      {(x.status === 'failed' || x.status === 'bounced' || x.status === 'sending') && (
        <p className={m.warn}>
          {x.error ?? t('Почтовый сервис не ответил.')}{' '}
          {x.status !== 'bounced' && (
            <button type="button" className={a.btnGhost} disabled={busy} onClick={onRetry}>
              {t('Повторить отправку')}
            </button>
          )}
        </p>
      )}
      <div className={m.body}>
        {x.html ? <LetterHtml html={x.html} /> : <div className={m.text}>{x.text || t('Пустое письмо')}</div>}
        {x.attachments.length > 0 && (
          <div className={m.files}>
            {x.attachments.map((f) => (
              <button key={f.id} type="button" className={a.btnGhost} disabled={busy} onClick={() => onFile(f.id)}>
                {f.fileName}
                {f.sizeBytes > 0 && <span className={a.muted}>{size(f.sizeBytes)}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
