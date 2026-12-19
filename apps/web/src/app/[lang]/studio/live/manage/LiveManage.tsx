'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  PostVisibility,
  StudioLiveView,
  Translate,
} from '@crevo/shared';
import { api, errorText } from '../../../../../lib/api';
import { intlLocale, useT } from '../../../../../lib/i18n';
import f from '../../../_auth/form.module.css';
import { useMe } from '../../../_auth/useMe';
import { LiveChat } from '../../../_live/LiveChat';
import { LivePlayer } from '../../../_live/LivePlayer';
import { liveWhen, viewersText } from '../../../_live/format';
import s from '../../studio.module.css';

type Tier = {
  id: string;
  title: string;
  level: number;
  priceMonthlyTiyin: number;
};

const som = (tiyin: number, t: Translate) =>
  t('{0} сум/мес', (tiyin / 100).toLocaleString(intlLocale()));

function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

/** Создание эфира и пульт: ключ для OBS, статус, превью, чат, «Завершить». */
export function LiveManage() {
  const t = useT();
  const router = useRouter();
  const id = useSearchParams().get('id');
  const { me, error: meError } = useMe('/studio/live');
  const handle = me?.creatorProfile?.handle;

  const [live, setLive] = useState<StudioLiveView | null>(null);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<PostVisibility>('subscribers');
  const [minTierId, setMinTierId] = useState('');
  const [schedule, setSchedule] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');
  const [saveRecording, setSaveRecording] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState('');
  const [viewers, setViewers] = useState<number | null>(null);

  const fill = useCallback((l: StudioLiveView) => {
    setLive(l);
    setTitle(l.title);
    setDescription(l.description);
    setVisibility(l.visibility);
    setMinTierId(l.minTier?.id ?? '');
    setSchedule(Boolean(l.scheduledAt));
    setScheduledAt(l.scheduledAt ? toLocalInput(l.scheduledAt) : '');
    setSaveRecording(l.saveRecording);
  }, []);

  useEffect(() => {
    if (!handle) return;
    api<{ tiers: Tier[] }>(`/creators/${handle}`)
      .then((p) => {
        setTiers(p.tiers);
        setMinTierId((cur) => cur || p.tiers[0]?.id || '');
      })
      .catch(() => setTiers([]));
  }, [handle]);

  // Пульт обновляется сам: эфир начинается, когда OBS подключился (вебхук Mux).
  useEffect(() => {
    if (!id || !handle) return;
    let cancelled = false;
    let first = true;
    const load = () =>
      api<StudioLiveView>(`/creators/me/live/${id}`, { auth: true })
        .then((l) => {
          if (cancelled) return;
          if (first) fill(l);
          else
            setLive((prev) =>
              prev ? { ...l, playback: prev.playback ?? l.playback } : l,
            );
          first = false;
        })
        .catch((err: unknown) => !cancelled && setError(errorText(err)));
    void load();
    const timer = setInterval(() => void load(), 10_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [id, handle, fill]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError(t('Введите название эфира.'));
    if (visibility === 'tier' && !minTierId)
      return setError(t('Выберите тариф.'));
    setBusy(true);
    setError('');
    const body = {
      title: title.trim(),
      description: description.trim(),
      visibility,
      minTierId: visibility === 'tier' ? minTierId : null,
      scheduledAt:
        schedule && scheduledAt ? new Date(scheduledAt).toISOString() : null,
      saveRecording,
    };
    try {
      if (live) {
        fill(
          await api<StudioLiveView>(`/creators/me/live/${live.id}`, {
            method: 'PATCH',
            auth: true,
            body,
          }),
        );
      } else {
        const created = await api<StudioLiveView>('/creators/me/live', {
          method: 'POST',
          auth: true,
          body,
        });
        router.replace(`/studio/live/manage?id=${created.id}`);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function action(path: string, confirmText?: string) {
    if (!live) return;
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError('');
    try {
      fill(
        await api<StudioLiveView>(`/creators/me/live/${live.id}/${path}`, {
          method: 'POST',
          auth: true,
        }),
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (
      !live ||
      !window.confirm(
        t('Удалить эфир? Запись, если она есть, останется постом.'),
      )
    )
      return;
    setBusy(true);
    try {
      await api(`/creators/me/live/${live.id}`, {
        method: 'DELETE',
        auth: true,
      });
      router.push('/studio/live');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  function copy(label: string, value: string) {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(''), 1500);
    });
  }

  if (meError) return <div className={f.error}>{errorText(meError)}</div>;
  if (!me || (id && !live && !error))
    return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile) {
    return (
      <div className={s.empty}>
        <strong>{t('Эфиры доступны авторам')}</strong>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );
  }

  const ended = live?.status === 'ended';
  const choices: {
    value: PostVisibility;
    title: string;
    hint: string;
    disabled?: boolean;
  }[] = [
    { value: 'public', title: t('Всем'), hint: t('Видят даже гости') },
    { value: 'subscribers', title: t('Подписчикам'), hint: t('Любой тариф') },
    {
      value: 'tier',
      title: t('Тарифу и выше'),
      hint: tiers.length
        ? t('Например, только VIP')
        : t('Сначала создайте тарифы'),
      disabled: !tiers.length,
    },
  ];

  return (
    <>
      <div className={s.head}>
        <h1 className={f.title}>{live ? live.title : t('Новый эфир')}</h1>
        <Link href="/studio/live" className={f.muted}>
          {t('← Все эфиры')}
        </Link>
      </div>

      {live && (
        <div className={s.liveLayout}>
          <div className={s.statusBar}>
            <span className={live.status === 'live' ? s.badgeLive : s.badge}>
              {live.status === 'live'
                ? t('В эфире')
                : ended
                  ? t('Закончился')
                  : t('Ждём сигнал')}
            </span>
            <span>{liveWhen(live)}</span>
            {live.status === 'live' && (
              <span className={f.muted}>
                {viewersText(viewers ?? live.viewers)}
              </span>
            )}
            <Link
              href={`/live/${live.id}`}
              className={f.muted}
              style={{ marginLeft: 'auto' }}
            >
              {t('Страница эфира →')}
            </Link>
          </div>

          {live.status === 'live' && live.playback && (
            <div className={s.preview}>
              <LivePlayer
                streamUrl={live.playback.streamUrl}
                posterUrl={live.playback.posterUrl}
              />
            </div>
          )}

          {live.ingest && (
            <section className={s.section} style={{ marginTop: 0 }}>
              <h2 className={s.sectionTitle}>{t('Подключение трансляции')}</h2>
              {live.ingest.testMode && (
                <div className={s.notice}>
                  {t(
                    'Тестовый режим: ключи Mux ещё не подключены, настоящий сигнал из OBS не примется. Нажмите «Начать тестовый эфир», зрители увидят демо-видео.',
                  )}
                </div>
              )}
              <div className={s.ingest}>
                <label className={f.field}>
                  <span className={f.label}>{t('Сервер (URL)')}</span>
                  <div className={s.copyRow}>
                    <input
                      className={f.input}
                      readOnly
                      value={live.ingest.serverUrl}
                    />
                    <button
                      type="button"
                      className={s.ghost}
                      onClick={() => copy('server', live.ingest!.serverUrl)}
                    >
                      {copied === 'server' ? t('Скопировано') : t('Копировать')}
                    </button>
                  </div>
                  <span className={f.hint}>
                    {t(
                      'Если приложение не принимает rtmps://, используйте {0}',
                      live.ingest.rtmpUrl,
                    )}
                  </span>
                </label>
                <label className={f.field}>
                  <span className={f.label}>{t('Ключ трансляции')}</span>
                  <div className={s.copyRow}>
                    <input
                      className={f.input}
                      readOnly
                      type={showKey ? 'text' : 'password'}
                      value={live.ingest.streamKey}
                    />
                    <button
                      type="button"
                      className={s.ghost}
                      onClick={() => setShowKey((v) => !v)}
                    >
                      {showKey ? t('Скрыть') : t('Показать')}
                    </button>
                    <button
                      type="button"
                      className={s.ghost}
                      onClick={() => copy('key', live.ingest!.streamKey)}
                    >
                      {copied === 'key' ? t('Скопировано') : t('Копировать')}
                    </button>
                  </div>
                  <span className={f.hint}>
                    {t(
                      'Никому не показывайте ключ: с ним можно вести эфир от вашего имени.',
                    )}{' '}
                    <button
                      type="button"
                      className={s.textLink}
                      disabled={busy}
                      onClick={() =>
                        void action(
                          'reset-key',
                          t('Сменить ключ? Старый перестанет работать.'),
                        )
                      }
                    >
                      {t('Сменить ключ')}
                    </button>
                  </span>
                </label>
                <ol className={s.steps}>
                  <li>
                    {t(
                      'Компьютер: OBS Studio → Настройки → Трансляция → Сервис «Настраиваемый», вставьте сервер и ключ → «Начать трансляцию».',
                    )}
                  </li>
                  <li>
                    {t(
                      'Телефон: приложение Larix Broadcaster (iOS и Android) → Connections → New, URL = сервер + «/» + ключ.',
                    )}
                  </li>
                  <li>
                    {t(
                      'Эфир начнётся сам, как только придёт сигнал, и подписчики получат уведомление. Если сигнал пропадёт больше чем на минуту, эфир завершится.',
                    )}
                  </li>
                </ol>
              </div>
            </section>
          )}

          <div className={s.footer} style={{ marginTop: 0 }}>
            {live.status === 'scheduled' && live.testMode && (
              <button
                type="button"
                className={s.btn}
                disabled={busy}
                onClick={() => void action('start')}
              >
                {t('Начать тестовый эфир')}
              </button>
            )}
            {!ended && (
              <button
                type="button"
                className={s.danger}
                disabled={busy}
                onClick={() =>
                  void action(
                    'end',
                    t('Завершить эфир? Продолжить его будет нельзя.'),
                  )
                }
              >
                {t('Завершить эфир')}
              </button>
            )}
            {ended && live.recordingPostId && (
              <Link
                href={`/studio/post?id=${live.recordingPostId}`}
                className={s.btn}
              >
                {t('Запись эфира →')}
              </Link>
            )}
            {ended &&
              !live.recordingPostId &&
              live.saveRecording &&
              !live.testMode && (
                <span className={f.muted}>
                  {t('Запись появится среди постов через несколько минут.')}
                </span>
              )}
            {live.status !== 'live' && (
              <button
                type="button"
                className={s.ghost}
                disabled={busy}
                onClick={() => void remove()}
              >
                {t('Удалить')}
              </button>
            )}
          </div>

          {live.status !== 'scheduled' && (
            <LiveChat
              liveId={live.id}
              status={live.status}
              myUserId={me.user.id}
              moderator
              onViewers={setViewers}
            />
          )}
        </div>
      )}

      {!ended && (
        <form onSubmit={(e) => void save(e)}>
          <div className={f.form} style={{ marginTop: 24 }}>
            <label className={f.field}>
              <span className={f.label}>{t('Название эфира')}</span>
              <input
                className={f.input}
                value={title}
                maxLength={120}
                placeholder={t('Например: отвечаю на вопросы подписчиков')}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className={f.field}>
              <span className={f.label}>{t('Описание')}</span>
              <textarea
                className={f.textarea}
                value={description}
                maxLength={2000}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </div>

          <section className={s.section}>
            <h2 className={s.sectionTitle}>{t('Кто сможет смотреть')}</h2>
            <div className={s.choices}>
              {choices.map((c) => (
                <label
                  key={c.value}
                  className={
                    c.disabled
                      ? s.choiceOff
                      : visibility === c.value
                        ? s.choiceOn
                        : s.choice
                  }
                >
                  <input
                    type="radio"
                    name="visibility"
                    value={c.value}
                    checked={visibility === c.value}
                    disabled={c.disabled}
                    onChange={() => setVisibility(c.value)}
                  />
                  <strong>{c.title}</strong>
                  <span>{c.hint}</span>
                </label>
              ))}
            </div>
            {visibility === 'tier' && (
              <select
                className={s.select}
                value={minTierId}
                onChange={(e) => setMinTierId(e.target.value)}
              >
                {tiers.map((tier) => (
                  <option key={tier.id} value={tier.id}>
                    {t(
                      '{0} ({1}) и выше',
                      tier.title,
                      som(tier.priceMonthlyTiyin, t),
                    )}
                  </option>
                ))}
              </select>
            )}
            <span className={f.hint}>
              {t(
                'Без доступа видны только название и описание эфира, видео и чат закрыты.',
              )}
            </span>
          </section>

          <section className={s.section}>
            <label className={f.check}>
              <input
                type="checkbox"
                checked={schedule}
                onChange={(e) => setSchedule(e.target.checked)}
              />
              {t('Анонсировать время начала')}
            </label>
            {schedule && (
              <input
                type="datetime-local"
                className={f.input}
                style={{ maxWidth: 280 }}
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            )}
            <label className={f.check}>
              <input
                type="checkbox"
                checked={saveRecording}
                onChange={(e) => setSaveRecording(e.target.checked)}
              />
              {t('Сохранить запись постом после эфира (с тем же доступом)')}
            </label>
          </section>

          {error && (
            <div className={f.error} style={{ marginTop: 20 }}>
              {error}
            </div>
          )}
          <div className={s.footer}>
            <button type="submit" className={s.btn} disabled={busy}>
              {live ? t('Сохранить') : t('Создать эфир')}
            </button>
          </div>
        </form>
      )}
      {ended && error && (
        <div className={f.error} style={{ marginTop: 20 }}>
          {error}
        </div>
      )}
    </>
  );
}
