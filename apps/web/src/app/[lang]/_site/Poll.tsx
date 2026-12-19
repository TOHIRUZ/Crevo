'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  MAX_POLL_OPTION,
  MAX_POLL_OPTIONS,
  MAX_POLL_QUESTION,
  MIN_POLL_OPTIONS,
  type PollInput,
  type PollView,
} from '@crevo/shared';
import { api, errorText, getToken } from '../../../lib/api';
import { fmtDate, useT } from '../../../lib/i18n';
import { plural } from '../_watch/format';
import s from './poll.module.css';

const closesText = (iso: string) =>
  fmtDate(new Date(iso), {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * Опрос автора: голосование, итоги, а для автора закрыть и удалить.
 * Итоги видны после голоса (или когда опрос закрыт), чтобы не голосовать за лидера.
 */
export function PollCard({
  poll: initial,
  onDeleted,
}: {
  poll: PollView;
  onDeleted?: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [poll, setPoll] = useState(initial);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const voted = poll.options.some((o) => o.mine);
  const showResults = poll.voters !== null;
  const total = poll.options.reduce((n, o) => n + (o.votes ?? 0), 0);

  async function run(fn: () => Promise<PollView | void>) {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      if (next) setPoll(next);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const vote = (optionIds: string[]) => {
    if (!getToken())
      return router.push(`/login?next=${encodeURIComponent(pathname)}`);
    void run(async () => {
      const next = await api<PollView>(`/polls/${poll.id}/vote`, {
        method: 'PUT',
        body: { optionIds },
        auth: true,
      });
      setPicked([]);
      return next;
    });
  };

  function choose(id: string) {
    if (!poll.multiple) return vote([id]);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  const status = poll.closed
    ? t('Опрос закрыт')
    : poll.closesAt
      ? t('До {0}', closesText(poll.closesAt))
      : poll.multiple
        ? t('Можно выбрать несколько')
        : t('Один ответ');

  return (
    <section className={s.poll} aria-label={t('Опрос')}>
      <div className={s.head}>
        <span className={s.badge}>{t('Опрос')}</span>
        <span className={s.status}>{status}</span>
      </div>
      <h3 className={s.question}>{poll.question}</h3>
      <div className={s.options}>
        {poll.options.map((o) => {
          const pct = total ? Math.round(((o.votes ?? 0) / total) * 100) : 0;
          if (showResults && (!poll.canVote || voted)) {
            return (
              <button
                key={o.id}
                type="button"
                className={`${s.result} ${o.mine ? s.mine : ''}`}
                disabled={!poll.canVote || busy}
                onClick={() => choose(o.id)}
                title={poll.canVote ? t('Изменить голос') : undefined}
              >
                <span className={s.bar} style={{ width: `${pct}%` }} />
                <span className={s.text}>
                  {o.mine && <span className={s.check}>✓</span>}
                  {o.text}
                </span>
                <span className={s.pct}>{pct}%</span>
              </button>
            );
          }
          const on = picked.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              className={`${s.option} ${on ? s.optionOn : ''}`}
              disabled={busy || (!poll.canVote && Boolean(getToken()))}
              aria-pressed={poll.multiple ? on : undefined}
              onClick={() => choose(o.id)}
            >
              <span
                className={`${s.mark} ${poll.multiple ? s.markBox : ''} ${on ? s.markOn : ''}`}
              />
              {o.text}
            </button>
          );
        })}
      </div>
      <div className={s.foot}>
        {showResults && (
          <span className={s.muted}>
            {poll.voters}{' '}
            {plural(poll.voters ?? 0, t('голос'), t('голоса'), t('голосов'))}
          </span>
        )}
        {poll.multiple && picked.length > 0 && (
          <button
            type="button"
            className={s.primary}
            disabled={busy}
            onClick={() => vote(picked)}
          >
            {t('Проголосовать')}
          </button>
        )}
        {voted && poll.canVote && (
          <button
            type="button"
            className={s.link}
            disabled={busy}
            onClick={() => vote([])}
          >
            {t('Отменить голос')}
          </button>
        )}
        {poll.canManage && !poll.closed && (
          <button
            type="button"
            className={s.link}
            disabled={busy}
            onClick={() =>
              void run(() =>
                api<PollView>(`/polls/${poll.id}/close`, {
                  method: 'POST',
                  auth: true,
                }),
              )
            }
          >
            {t('Закрыть опрос')}
          </button>
        )}
        {poll.canManage && onDeleted && (
          <button
            type="button"
            className={`${s.link} ${s.danger}`}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (!window.confirm(t('Удалить опрос вместе с голосами?')))
                  return;
                await api(`/polls/${poll.id}`, {
                  method: 'DELETE',
                  auth: true,
                });
                onDeleted();
              })
            }
          >
            {t('Удалить')}
          </button>
        )}
      </div>
      {!poll.canVote && !poll.closed && !poll.canManage && getToken() && (
        <p className={s.muted}>
          {t('Голосовать могут те, кому открыт пост или курс')}
        </p>
      )}
      {error && <p className={s.error}>{error}</p>}
    </section>
  );
}

export type PollDraft = {
  question: string;
  options: string[];
  multiple: boolean;
  closesAt: string;
};

export const emptyPollDraft = (): PollDraft => ({
  question: '',
  options: ['', ''],
  multiple: false,
  closesAt: '',
});

/** Черновик опроса → тело запроса. null, если вопрос или варианты не заполнены. */
export function pollDraftInput(d: PollDraft): PollInput | null {
  const options = d.options.map((o) => o.trim()).filter(Boolean);
  if (!d.question.trim() || options.length < MIN_POLL_OPTIONS) return null;
  return {
    question: d.question.trim(),
    options,
    multiple: d.multiple,
    closesAt: d.closesAt ? new Date(d.closesAt) : null,
  };
}

/** Поля опроса: вопрос, варианты (2–10), несколько ответов, время закрытия. */
export function PollFields({
  value,
  onChange,
  disabled,
}: {
  value: PollDraft;
  onChange: (next: PollDraft) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const set = (patch: Partial<PollDraft>) => onChange({ ...value, ...patch });
  const setOption = (i: number, text: string) =>
    set({ options: value.options.map((o, j) => (j === i ? text : o)) });
  return (
    <div className={s.fields}>
      <label className={s.label}>
        {t('Вопрос')}
        <input
          className={s.input}
          value={value.question}
          maxLength={MAX_POLL_QUESTION}
          placeholder={t('Например: что снять в следующем видео?')}
          onChange={(e) => set({ question: e.target.value })}
          disabled={disabled}
        />
      </label>
      <div className={s.label}>
        {t('Варианты ответа')}
        {value.options.map((o, i) => (
          <div key={i} className={s.optionRow}>
            <input
              className={s.input}
              value={o}
              maxLength={MAX_POLL_OPTION}
              placeholder={t('Вариант {0}', i + 1)}
              onChange={(e) => setOption(i, e.target.value)}
              disabled={disabled}
            />
            {value.options.length > MIN_POLL_OPTIONS && (
              <button
                type="button"
                className={s.remove}
                aria-label={t('Убрать вариант')}
                onClick={() =>
                  set({ options: value.options.filter((_, j) => j !== i) })
                }
                disabled={disabled}
              >
                ×
              </button>
            )}
          </div>
        ))}
        {value.options.length < MAX_POLL_OPTIONS && (
          <button
            type="button"
            className={s.link}
            onClick={() => set({ options: [...value.options, ''] })}
            disabled={disabled}
          >
            + {t('Добавить вариант')}
          </button>
        )}
      </div>
      <label className={s.check2}>
        <input
          type="checkbox"
          checked={value.multiple}
          onChange={(e) => set({ multiple: e.target.checked })}
          disabled={disabled}
        />
        {t('Можно выбрать несколько вариантов')}
      </label>
      <label className={s.label}>
        {t('Закрыть опрос (необязательно)')}
        <input
          type="datetime-local"
          className={s.input}
          value={value.closesAt}
          onChange={(e) => set({ closesAt: e.target.value })}
          disabled={disabled}
        />
      </label>
    </div>
  );
}

/** Новый опрос в курсе: форма в студии. */
export function NewPollForm({
  onCreate,
}: {
  onCreate: (input: PollInput) => Promise<void>;
}) {
  const t = useT();
  const [draft, setDraft] = useState(emptyPollDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = pollDraftInput(draft);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!input) return;
    setBusy(true);
    setError(null);
    try {
      await onCreate(input);
      setDraft(emptyPollDraft());
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={s.form} onSubmit={(e) => void submit(e)}>
      <PollFields value={draft} onChange={setDraft} disabled={busy} />
      {error && <p className={s.error}>{error}</p>}
      <button type="submit" className={s.primary} disabled={!input || busy}>
        {t('Опубликовать опрос')}
      </button>
    </form>
  );
}
