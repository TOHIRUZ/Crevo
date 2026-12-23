'use client';

import { useT } from '../../../../lib/i18n';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PostView } from '@crevo/shared';
import { api, creatorPath, errorText } from '../../../../lib/api';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { mediaSummary, postStatus, visibilityLabels } from '../format';
import s from '../studio.module.css';

type Page = { items: PostView[]; nextCursor: string | null };

/** Список своих постов: черновики, отложенные и опубликованные. */
export function StudioPosts() {
  const t = useT();
  const { me, error: meError } = useMe('/studio/posts');
  const [posts, setPosts] = useState<PostView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const handle = me?.creatorProfile?.handle;

  function load(after: string | null) {
    const q = after ? `?cursor=${encodeURIComponent(after)}` : '';
    return api<Page>(`/creators/${handle}/posts${q}`, { auth: true })
      .then((page) => {
        setPosts((prev) =>
          after && prev ? [...prev, ...page.items] : page.items,
        );
        setCursor(page.nextCursor);
      })
      .catch(setError);
  }

  useEffect(() => {
    if (!handle) return;
    let cancelled = false;
    api<Page>(`/creators/${handle}/posts`, { auth: true })
      .then((page) => {
        if (cancelled) return;
        setPosts(page.items);
        setCursor(page.nextCursor);
      })
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [handle]);

  if (meError || error)
    return <div className={f.error}>{errorText(meError ?? error)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile) {
    return (
      <div className={s.empty}>
        <strong>{t('Публикации доступны авторам')}</strong>
        <span>{t('Создайте страницу автора, чтобы выкладывать посты.')}</span>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className={s.head}>
        <div>
          <h1 className={f.title}>{t('Публикации')}</h1>
          <p className={f.lead}>
            <Link href={creatorPath(me.creatorProfile.handle)}>
              crevo.uz/@{me.creatorProfile.handle} →
            </Link>
          </p>
        </div>
        <Link href="/studio/post" className={s.btn}>
          {t('+ Новый пост')}
        </Link>
      </div>

      {posts === null ? (
        <p className={f.muted} style={{ marginTop: 24 }}>
          {t('Загрузка…')}
        </p>
      ) : posts.length === 0 ? (
        <div className={s.empty}>
          <strong>{t('Пока нет ни одного поста')}</strong>
          <span>
            {t('Добавьте текст, фото или видео и выберите, кому они доступны.')}
          </span>
          <Link href="/studio/post" className={s.btn}>
            {t('Написать первый пост')}
          </Link>
        </div>
      ) : (
        <div className={s.list}>
          {posts.map((p) => {
            const cover = p.media.find((m) =>
              m.kind === 'image' ? m.url : m.posterUrl,
            );
            const coverUrl = cover
              ? cover.kind === 'image'
                ? cover.url
                : cover.posterUrl
              : null;
            return (
              <Link
                key={p.id}
                href={`/studio/post?id=${p.id}`}
                className={s.row}
              >
                {coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={coverUrl} alt="" className={s.thumb} />
                ) : (
                  <span className={s.thumb}>
                    {p.mediaCount.video ? '▶' : '✎'}
                  </span>
                )}
                <div>
                  <div className={s.rowTitle}>{p.title}</div>
                  <div className={s.meta}>
                    <span className={p.draft ? s.badgeDraft : s.badge}>
                      {postStatus(p)}
                    </span>
                    <span className={s.badge}>
                      {p.visibility === 'tier'
                        ? t('Тариф «{0}» и выше', p.minTier?.title)
                        : t(visibilityLabels[p.visibility])}
                    </span>
                    {mediaSummary(p.mediaCount) && (
                      <span className={s.badge}>
                        {mediaSummary(p.mediaCount)}
                      </span>
                    )}
                  </div>
                </div>
                <span className={f.muted}>{t('Изменить →')}</span>
              </Link>
            );
          })}
          {cursor && (
            <button
              type="button"
              className={s.ghost}
              onClick={() => void load(cursor)}
            >
              {t('Показать ещё')}
            </button>
          )}
        </div>
      )}
    </>
  );
}
