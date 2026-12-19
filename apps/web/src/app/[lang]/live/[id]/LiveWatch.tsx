'use client';

import Link from 'next/link';
import { use, useState } from 'react';
import { ApiRequestError, creatorPath, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Avatar } from '../../_site/Avatar';
import { LiveChat } from '../../_live/LiveChat';
import { LivePlayer } from '../../_live/LivePlayer';
import { liveAudience, liveWhen, viewersText } from '../../_live/format';
import { useLive } from '../../_live/useLive';
import { gradientFor } from '../../_watch/format';
import { useSession } from '../../_watch/session';
import s from '../../_live/live.module.css';

/** Страница эфира: плеер, автор, описание и чат. Без доступа: экран «Оформите подписку». */
export function LiveWatch({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const { live, error } = useLive(id);
  const { session } = useSession();
  const [viewers, setViewers] = useState<number | null>(null);

  if (error && !live) {
    const missing = error instanceof ApiRequestError && error.status === 404;
    return (
      <div className={s.page}>
        <div className={s.notice}>
          {missing ? t('Эфир не найден или удалён.') : errorText(error)}
        </div>
      </div>
    );
  }
  if (!live) return <div className={s.page} />;

  const me = session?.me;
  const isOwner = Boolean(
    me?.creatorProfile && me.creatorProfile.id === live.creator.id,
  );
  const count = viewers ?? live.viewers;

  let screen;
  if (live.locked) {
    screen = (
      <div
        className={s.lockScreen}
        style={{ background: gradientFor(live.id) }}
      >
        <span className={s.lockIcon}>🔒</span>
        <strong>
          {live.accessReason === 'higher_tier_required'
            ? t('Эфир для тарифа «{0}» и выше', live.minTier?.title ?? '')
            : t('Закрытый эфир для подписчиков')}
        </strong>
        <span>
          {live.accessReason === 'login_required'
            ? t('Войдите и оформите подписку на автора, чтобы смотреть.')
            : t(
                'Оформите подписку на автора, чтобы смотреть эфир и писать в чат.',
              )}
        </span>
        <div className={s.lockActions}>
          {live.accessReason === 'login_required' && (
            <Link
              href={`/login?next=${encodeURIComponent(`/live/${live.id}`)}`}
              className={s.ghostBtn}
            >
              {t('Войти')}
            </Link>
          )}
          <Link href={creatorPath(live.creator.handle)} className={s.btn}>
            {t('Оформить подписку')}
          </Link>
        </div>
      </div>
    );
  } else if (live.status === 'live' && live.playback) {
    screen = (
      <LivePlayer
        className={s.video}
        streamUrl={live.playback.streamUrl}
        posterUrl={live.playback.posterUrl}
      />
    );
  } else {
    screen = (
      <div
        className={s.lockScreen}
        style={{ background: gradientFor(live.id) }}
      >
        <span className={s.lockIcon}>
          {live.status === 'ended' ? '■' : '◷'}
        </span>
        <strong>
          {live.status === 'ended'
            ? t('Эфир закончился')
            : t('Эфир ещё не начался')}
        </strong>
        <span>{liveWhen(live)}</span>
        {live.status === 'scheduled' && (
          <span>
            {t('Страница обновится сама, когда автор выйдет в эфир.')}
          </span>
        )}
        {live.status === 'ended' && live.recordingPostId && (
          <Link href={`/p/${live.recordingPostId}`} className={s.btn}>
            {t('Смотреть запись')}
          </Link>
        )}
        {live.status === 'ended' &&
          !live.recordingPostId &&
          live.saveRecording && (
            <span>
              {t('Запись появится среди постов автора через несколько минут.')}
            </span>
          )}
      </div>
    );
  }

  return (
    <div className={s.page}>
      <div className={s.layout}>
        <div className={s.mainCol}>
          <div className={s.screen}>
            {screen}
            {live.status === 'live' && (
              <span className={s.liveBadge}>
                <i /> {t('В ЭФИРЕ')}
              </span>
            )}
          </div>
          {live.testMode && live.status === 'live' && !live.locked && (
            <p className={s.testNote}>
              {t(
                'Тестовый режим: ключи Mux не подключены, вместо сигнала автора показывается демо-видео.',
              )}
            </p>
          )}
          <h1 className={s.title}>{live.title}</h1>
          <div className={s.metaRow}>
            <Link href={creatorPath(live.creator.handle)} className={s.author}>
              <Avatar
                name={live.creator.displayName}
                url={live.creator.avatarUrl}
                size={40}
              />
              <span>
                <strong>{live.creator.displayName}</strong>
                <small>@{live.creator.handle}</small>
              </span>
            </Link>
            <div className={s.chips}>
              {live.status === 'live' && (
                <span className={s.chip}>{viewersText(count)}</span>
              )}
              <span className={s.chip}>{liveAudience(live)}</span>
              {isOwner && (
                <Link
                  href={`/studio/live/manage?id=${live.id}`}
                  className={s.chip}
                >
                  {t('Управление эфиром →')}
                </Link>
              )}
            </div>
          </div>
          <div className={s.desc}>
            <div className={s.descWhen}>{liveWhen(live)}</div>
            {live.description && <p>{live.description}</p>}
          </div>
        </div>
        {!live.locked && (
          <LiveChat
            liveId={live.id}
            status={live.status}
            myUserId={me?.user.id ?? null}
            moderator={isOwner || me?.user.role === 'admin'}
            onViewers={setViewers}
          />
        )}
      </div>
    </div>
  );
}
