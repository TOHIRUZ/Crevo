'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { api, errorText } from '../../../lib/api';
import { plural } from '../_watch/format';
import { ClockIcon, PlayIcon, TrashIcon } from '../_watch/icons';
import { Empty, LoadMore } from '../_watch/Lists';
import { useSession } from '../_watch/session';
import { SignInPrompt } from '../_watch/SignInPrompt';
import { Thumb } from '../_watch/Thumb';
import { usePaged } from '../_watch/usePaged';
import { VideoCard, watchPath } from '../_watch/VideoCard';
import p from '../_watch/page.module.css';

/** Сохранённое на потом: обложка-плейлист слева, список справа. */
export function WatchLater() {
  const t = useT();
  const { signedIn, session } = useSession();
  const list = usePaged(signedIn ? '/me/watch-later' : null);
  const items = list.items ?? [];
  const first = items.find((i) => !i.locked) ?? items[0];

  function remove(id: string) {
    list.setItems((prev) => prev?.filter((i) => i.id !== id) ?? null);
    void api(`/me/watch-later/${id}`, { method: 'DELETE', auth: true }).catch(
      () => undefined,
    );
  }

  if (signedIn === false) {
    return (
      <div className={p.page}>
        <SignInPrompt
          icon={<ClockIcon size={40} />}
          title={t('Сохраняйте на потом')}
          text={t(
            'Войдите, чтобы откладывать видео и посты и возвращаться к ним в любое время.',
          )}
        />
      </div>
    );
  }

  return (
    <div className={`${p.page} ${p.narrow}`} style={{ paddingTop: 24 }}>
      {list.error ? (
        <div className={p.error}>{errorText(list.error)}</div>
      ) : list.items === null ? (
        <p className={p.loadingMore}>{t('Загрузка…')}</p>
      ) : items.length === 0 ? (
        <Empty
          icon={<ClockIcon size={40} />}
          title={t('Список пуст')}
          action={{ href: '/browse', label: t('На главную') }}
        >
          {t(
            'Нажмите на значок часов на обложке или «Смотреть позже» под видео, и оно появится здесь.',
          )}
        </Empty>
      ) : (
        <div className={p.split}>
          <aside className={p.hero}>
            {first && (
              <div className={p.heroThumb}>
                <Thumb post={first} />
              </div>
            )}
            <h1>{t('Смотреть позже')}</h1>
            <div className={p.heroMeta}>
              {session?.me.user.displayName}
              <br />
              {items.length}
              {list.hasMore ? '+' : ''}{' '}
              {plural(
                items.length,
                t('публикация'),
                t('публикации'),
                t('публикаций'),
              )}
            </div>
            {first && (
              <Link href={watchPath(first.id)} className={p.heroBtn}>
                <PlayIcon size={18} /> {t('Смотреть')}
              </Link>
            )}
          </aside>
          <div className={p.list}>
            {items.map((post) => (
              <VideoCard
                key={post.id}
                post={post}
                layout="row"
                onRemove={() => remove(post.id)}
                removeLabel={t('Убрать из «Смотреть позже»')}
                actions={[
                  {
                    label: t('Убрать из списка'),
                    icon: <TrashIcon size={20} />,
                    onClick: () => remove(post.id),
                  },
                ]}
              />
            ))}
            {list.hasMore && (
              <LoadMore
                onMore={() => void list.more()}
                loading={list.loading}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
