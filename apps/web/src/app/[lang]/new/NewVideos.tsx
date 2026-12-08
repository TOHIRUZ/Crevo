'use client';

import { useT } from '../../../lib/i18n';
import { errorText } from '../../../lib/api';
import { SparkIcon } from '../_watch/icons';
import { Empty, LoadMore, SkeletonGrid } from '../_watch/Lists';
import { useSignedIn } from '../_watch/session';
import { SignInPrompt } from '../_watch/SignInPrompt';
import { usePaged } from '../_watch/usePaged';
import { VideoCard } from '../_watch/VideoCard';
import c from '../_watch/cards.module.css';
import p from '../_watch/page.module.css';

/** «Новое»: свежие видео авторов из подписок, которые зритель ещё не смотрел. */
export function NewVideos() {
  const t = useT();
  const signedIn = useSignedIn();
  const list = usePaged(signedIn ? '/me/new' : null);

  return (
    <div className={p.page}>
      <div className={p.heading}>
        <span className={p.headingIcon}>
          <SparkIcon size={22} />
        </span>
        <h1>{t('Новые видео')}</h1>
      </div>
      {signedIn && (
        <p className={p.sub}>
          {t(
            'Свежие видео ваших авторов за последние две недели, которые вы ещё не открывали.',
          )}
        </p>
      )}
      {signedIn === false ? (
        <SignInPrompt
          icon={<SparkIcon size={40} />}
          title={t('Не пропускайте новые видео')}
          text={t(
            'Войдите, и здесь будут собираться свежие видео авторов, на которых вы подписаны.',
          )}
        />
      ) : list.error ? (
        <div className={p.error}>{errorText(list.error)}</div>
      ) : list.items === null ? (
        <SkeletonGrid className={c.grid} />
      ) : list.items.length === 0 ? (
        <Empty
          icon={<SparkIcon size={40} />}
          title={t('Вы всё посмотрели')}
          action={{ href: '/browse', label: t('На главную') }}
        >
          {t('Как только ваши авторы выложат новое видео, оно появится здесь.')}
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
