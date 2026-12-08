'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { creatorPath, errorText } from '../../../lib/api';
import { Avatar } from '../_site/Avatar';
import { SubsIcon } from '../_watch/icons';
import { Empty, LoadMore, SkeletonGrid } from '../_watch/Lists';
import { useSession } from '../_watch/session';
import { SignInPrompt } from '../_watch/SignInPrompt';
import { usePaged } from '../_watch/usePaged';
import { VideoCard } from '../_watch/VideoCard';
import c from '../_watch/cards.module.css';
import p from '../_watch/page.module.css';
import s from './feed.module.css';

/** Подписки: новые публикации авторов, на которых зритель подписан. */
export function Feed() {
  const t = useT();
  const { signedIn, session } = useSession();
  const list = usePaged(signedIn ? '/me/feed' : null);
  const subs = session?.subs ?? [];

  if (signedIn === false) {
    return (
      <div className={p.page}>
        <SignInPrompt
          icon={<SubsIcon size={40} />}
          title={t('Новое от ваших авторов')}
          text={t(
            'Войдите, чтобы видеть свежие публикации авторов, на которых вы подписаны.',
          )}
        />
      </div>
    );
  }

  return (
    <div className={p.page}>
      {subs.length > 0 && (
        <div className={s.subs}>
          {subs.map((sub) => (
            <Link
              key={sub.id}
              href={creatorPath(sub.creator.handle)}
              className={s.subItem}
            >
              <span className={s.ring}>
                <Avatar
                  name={sub.creator.displayName}
                  url={sub.creator.avatarUrl}
                  size={64}
                />
              </span>
              <span className={s.subName}>{sub.creator.displayName}</span>
            </Link>
          ))}
        </div>
      )}
      <div className={p.heading}>
        <h1>{t('Новое в подписках')}</h1>
        <Link href="/account">{t('Управлять подписками')}</Link>
      </div>
      {list.error ? (
        <div className={p.error}>{errorText(list.error)}</div>
      ) : list.items === null ? (
        <SkeletonGrid className={c.grid} />
      ) : list.items.length === 0 ? (
        <Empty
          icon={<SubsIcon size={40} />}
          title={
            subs.length
              ? t('У ваших авторов пока нет публикаций')
              : t('Вы пока ни на кого не подписаны')
          }
          action={{
            href: '/browse',
            label: subs.length ? t('На главную') : t('Найти авторов'),
          }}
        >
          {subs.length
            ? t('Как только они что-то опубликуют, это появится здесь.')
            : t(
                'Откройте публикацию на главной и подпишитесь на автора: его новые видео и посты будут собираться здесь.',
              )}
        </Empty>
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
