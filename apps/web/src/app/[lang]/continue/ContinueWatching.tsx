'use client';

import { useT } from '../../../lib/i18n';
import { errorText } from '../../../lib/api';
import { ResumeIcon } from '../_watch/icons';
import { Empty, SkeletonGrid } from '../_watch/Lists';
import { useSignedIn } from '../_watch/session';
import { SignInPrompt } from '../_watch/SignInPrompt';
import { usePaged } from '../_watch/usePaged';
import { VideoCard } from '../_watch/VideoCard';
import c from '../_watch/cards.module.css';
import p from '../_watch/page.module.css';

/** Недосмотренные видео: открываются с того места, где зритель остановился. */
export function ContinueWatching() {
  const t = useT();
  const signedIn = useSignedIn();
  const list = usePaged(signedIn ? '/me/continue?limit=50' : null);

  return (
    <div className={p.page}>
      <div className={p.heading}>
        <span className={p.headingIcon}>
          <ResumeIcon size={22} />
        </span>
        <h1>{t('Продолжить просмотр')}</h1>
      </div>
      {signedIn === false ? (
        <SignInPrompt
          icon={<ResumeIcon size={40} />}
          title={t('Досматривайте с того же места')}
          text={t(
            'Войдите, и Crevo запомнит, где вы остановились, на сайте, в приложении и на телевизоре.',
          )}
        />
      ) : list.error ? (
        <div className={p.error}>{errorText(list.error)}</div>
      ) : list.items === null ? (
        <SkeletonGrid className={c.grid} />
      ) : list.items.length === 0 ? (
        <Empty
          icon={<ResumeIcon size={40} />}
          title={t('Всё досмотрено')}
          action={{ href: '/browse', label: t('Найти что посмотреть') }}
        >
          {t('Здесь появятся видео, которые вы начали, но не досмотрели.')}
        </Empty>
      ) : (
        <div className={c.grid}>
          {list.items.map((post) => (
            <VideoCard key={post.id} post={post} />
          ))}
        </div>
      )}
    </div>
  );
}
