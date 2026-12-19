'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, errorText } from '../../../lib/api';
import type { WatchItem } from '../_watch/format';
import { HomeIcon, ResumeIcon, SearchIcon, SparkIcon } from '../_watch/icons';
import { LiveRow, useLiveLists } from '../_live/LiveCards';
import { Empty, LoadMore, SkeletonGrid } from '../_watch/Lists';
import { useSignedIn } from '../_watch/session';
import { usePaged } from '../_watch/usePaged';
import { VideoCard } from '../_watch/VideoCard';
import c from '../_watch/cards.module.css';
import p from '../_watch/page.module.css';

const KINDS = [
  { id: '', label: 'Все' },
  { id: 'video', label: 'Видео' },
  { id: 'photo', label: 'Фото' },
  { id: 'audio', label: 'Аудио' },
  { id: 'text', label: 'Тексты' },
] as const;

/** Главная: «Продолжить просмотр» и новые публикации всех авторов; поиск ?q=. */
export function Browse() {
  const t = useT();
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get('q')?.trim() ?? '';
  const kind = params.get('kind') ?? '';
  const signedIn = useSignedIn();

  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (kind) query.set('kind', kind);
  const qs = query.toString();
  // Ждём, пока станет известен вход: иначе первая страница придёт без доступа подписчика.
  const list = usePaged(
    signedIn === null ? null : `/explore${qs ? `?${qs}` : ''}`,
  );

  // Идущие эфиры сверху главной (без поиска и фильтра).
  const lives = useLiveLists(undefined, signedIn !== null && !q && !kind);

  const [resume, setResume] = useState<WatchItem[]>([]);
  const [fresh, setFresh] = useState<WatchItem[]>([]);
  const showResume = signedIn === true && !q && !kind;
  useEffect(() => {
    if (!showResume) return;
    let cancelled = false;
    api<{ items: WatchItem[] }>('/me/continue?limit=4', { auth: true })
      .then((r) => !cancelled && setResume(r.items))
      .catch(() => undefined);
    api<{ items: WatchItem[] }>('/me/new?limit=4', { auth: true })
      .then((r) => !cancelled && setFresh(r.items))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [showResume]);

  function setKind(id: string) {
    const next = new URLSearchParams(params.toString());
    if (id) next.set('kind', id);
    else next.delete('kind');
    const s = next.toString();
    router.replace(s ? `/browse?${s}` : '/browse', { scroll: false });
  }

  return (
    <div className={p.page}>
      <div className={p.chips} role="tablist" aria-label={t('Тип публикаций')}>
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            aria-selected={kind === k.id}
            className={`${p.chip} ${kind === k.id ? p.chipOn : ''}`}
            onClick={() => setKind(k.id)}
          >
            {t(k.label)}
          </button>
        ))}
      </div>

      {q && (
        <div className={p.heading}>
          <h1>{t('Результаты по запросу «{0}»', q)}</h1>
        </div>
      )}

      {!q && !kind && <LiveRow lists={lives} title={t('Сейчас в эфире')} />}

      {showResume && fresh.length > 0 && (
        <section className={p.shelf}>
          <div className={p.heading}>
            <span className={p.headingIcon}>
              <SparkIcon size={22} />
            </span>
            <h2>{t('Новые видео от ваших авторов')}</h2>
            <Link href="/new">{t('Все')}</Link>
          </div>
          <div className={c.shelfGrid}>
            {fresh.map((post) => (
              <VideoCard key={post.id} post={post} />
            ))}
          </div>
        </section>
      )}

      {showResume && resume.length > 0 && (
        <section className={p.shelf}>
          <div className={p.heading}>
            <span className={p.headingIcon}>
              <ResumeIcon size={22} />
            </span>
            <h2>{t('Продолжить просмотр')}</h2>
            <Link href="/continue">{t('Все')}</Link>
          </div>
          <div className={c.shelfGrid}>
            {resume.map((post) => (
              <VideoCard key={post.id} post={post} />
            ))}
          </div>
        </section>
      )}

      {list.error ? (
        <div className={p.error}>{errorText(list.error)}</div>
      ) : list.items === null ? (
        <SkeletonGrid className={c.grid} count={12} />
      ) : list.items.length === 0 ? (
        q ? (
          <Empty icon={<SearchIcon size={40} />} title={t('Ничего не нашлось')}>
            {t('Попробуйте другие слова или имя автора.')}
          </Empty>
        ) : (
          <Empty icon={<HomeIcon size={40} />} title={t('Здесь пока пусто')}>
            {t(
              'Как только авторы что-нибудь опубликуют, это появится на главной.',
            )}
          </Empty>
        )
      ) : q ? (
        <div className={p.list}>
          {list.items.map((post) => (
            <VideoCard key={post.id} post={post} layout="row" />
          ))}
        </div>
      ) : (
        <div className={c.grid}>
          {list.items.map((post) => (
            <VideoCard key={post.id} post={post} />
          ))}
        </div>
      )}
      {list.hasMore && (
        <LoadMore onMore={() => void list.more()} loading={list.loading} />
      )}
    </div>
  );
}
