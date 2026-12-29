'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import type { MailState, MailThreadRow } from '@crevo/shared';
import { api, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Chips, Head, Search, dateTime, num } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { useList } from '../_ui/useList';
import m from './mail.module.css';

const REFRESH_MS = 30_000;

/** Письма на адрес поддержки: одна строка на переписку, новые сверху. */
export function MailList() {
  const t = useT();
  const { data, error, filters, set, setPage, reload, setError } =
    useList<MailThreadRow>('/admin/mail/threads', { folder: 'open' });
  const [state, setState] = useState<MailState | null>(null);
  const [composing, setComposing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<string | null>(null);

  useEffect(() => {
    api<MailState>('/admin/mail/state', { auth: true })
      .then(setState)
      .catch(() => undefined);
    // Письма приходят, пока страница открыта.
    const timer = setInterval(() => !document.hidden && reload(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  async function check() {
    setChecking(true);
    setChecked(null);
    try {
      const r = await api<{ added: number; failed: number }>('/admin/mail/sync', {
        method: 'POST',
        auth: true,
      });
      setChecked(
        r.failed
          ? t('Новых писем: {0}. Не удалось загрузить: {1}.', r.added, r.failed)
          : r.added
            ? t('Новых писем: {0}.', r.added)
            : t('Новых писем нет.'),
      );
      reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <Head
        title={t('Почта')}
        lead={
          state
            ? t('Письма на {0}. Ответы уходят с этого же адреса.', state.address)
            : undefined
        }
        right={
          state?.configured && (
            <span className={a.actions}>
              <button type="button" className={a.btnGhost} disabled={checking} onClick={() => void check()}>
                {checking ? t('Проверяем…') : t('Проверить почту')}
              </button>
              <button type="button" className={a.btn} aria-expanded={composing} onClick={() => setComposing((v) => !v)}>
                {t('Написать письмо')}
              </button>
            </span>
          )
        }
      />
      {state && !state.configured && (
        <div className={m.notice}>
          {t('Почта ещё не подключена: письма не приходят и не отправляются. Добавьте ключ Resend в переменную RESEND_API_KEY на сервере.')}
        </div>
      )}
      {state?.configured && !state.webhook && (
        <div className={m.notice}>
          {t('Письма пока не приходят сами: не удалось настроить вебхук Resend. Нажмите «Проверить почту», чтобы забрать их вручную.')}
        </div>
      )}
      {checked && (
        <div className={m.notice} role="status">
          {checked}
        </div>
      )}
      {composing && state && <Compose from={state.address} onCancel={() => setComposing(false)} />}
      <div className={a.toolbar}>
        <Chips
          label={t('Папка')}
          value={filters.folder}
          onChange={(v) => set('folder', v)}
          options={[
            { value: 'open', label: 'Входящие' },
            { value: 'closed', label: 'Закрытые' },
            { value: 'spam', label: 'Спам' },
            { value: 'all', label: 'Все' },
          ]}
        />
        <Search
          value={filters.q ?? ''}
          onChange={(v) => set('q', v)}
          placeholder={t('Адрес, имя, тема или текст письма')}
        />
      </div>
      {error && <div className={a.error}>{error}</div>}
      <section className={a.panel}>
        {!data ? (
          <p className={a.empty}>{t('Загрузка…')}</p>
        ) : data.items.length === 0 ? (
          <p className={a.empty}>{filters.q ? t('Ничего не найдено.') : t('Писем нет.')}</p>
        ) : (
          data.items.map((x) => (
            <Link key={x.id} href={`/admin/mail/${x.id}`} className={`${m.row} ${x.unread ? m.unread : ''}`}>
              <span className={m.who}>
                {x.contactName || x.contactEmail}
                {x.messages > 1 && <span className={m.count}> {x.messages}</span>}
              </span>
              <span className={m.line}>
                <span className={m.subject}>{x.subject || t('Без темы')}</span>
                <span className={m.preview}>
                  {' · '}
                  {x.lastDirection === 'outbound' && `${t('Вы:')} `}
                  {x.preview}
                </span>
              </span>
              <span className={m.when}>{dateTime(x.lastMessageAt)}</span>
            </Link>
          ))
        )}
        {data && data.pages > 1 && (
          <div className={a.pager}>
            <span>
              {t('Всего: {0}', num(data.total))} · {t('страница {0} из {1}', data.page, data.pages)}
            </span>
            <span className={a.actions}>
              <button type="button" className={a.btnGhost} disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
                {t('← Назад')}
              </button>
              <button type="button" className={a.btnGhost} disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>
                {t('Дальше →')}
              </button>
            </span>
          </div>
        )}
      </section>
    </>
  );
}

function Compose({ from, onCancel }: { from: string; onCancel: () => void }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>('/admin/mail/threads', {
        body: { to: f.get('to'), subject: f.get('subject'), text: f.get('text') },
        auth: true,
      });
      router.push(`/admin/mail/${r.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form className={m.form} onSubmit={(e) => void submit(e)}>
      <label>
        {t('Кому')}
        <input className={m.input} name="to" type="email" required maxLength={254} autoFocus />
      </label>
      <label>
        {t('Тема')}
        <input className={m.input} name="subject" required maxLength={300} />
      </label>
      <label>
        {t('Текст письма')}
        <textarea className={m.input} name="text" required maxLength={50000} />
      </label>
      {error && <div className={a.error}>{error}</div>}
      <div className={m.foot}>
        <button type="submit" className={a.btn} disabled={busy}>
          {busy ? t('Отправляем…') : t('Отправить')}
        </button>
        <button type="button" className={a.btnGhost} onClick={onCancel}>
          {t('Отмена')}
        </button>
        <span className={a.sub}>{t('Письмо уйдёт с адреса {0}', from)}</span>
      </div>
    </form>
  );
}
