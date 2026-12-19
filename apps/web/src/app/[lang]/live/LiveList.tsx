'use client';

import { useT } from '../../../lib/i18n';
import { LiveCard, useLiveLists } from '../_live/LiveCards';
import { useSignedIn } from '../_watch/session';
import s from '../_live/live.module.css';

/** Раздел «Эфиры»: идущие сейчас у всех авторов и анонсы авторов, на которых подписан зритель. */
export function LiveList() {
  const t = useT();
  const signedIn = useSignedIn();
  const lists = useLiveLists(undefined, signedIn !== null);
  if (!lists) return <div className={s.page} />;
  return (
    <div className={s.page}>
      <h1 className={s.pageTitle}>{t('Прямые эфиры')}</h1>
      <h2 className={s.rowTitle}>
        <span className={s.dot} /> {t('Сейчас в эфире')}
      </h2>
      {lists.live.length ? (
        <div className={s.cards}>
          {lists.live.map((l) => (
            <LiveCard key={l.id} live={l} />
          ))}
        </div>
      ) : (
        <p className={s.muted}>
          {t('Сейчас никто не в эфире. Загляните позже.')}
        </p>
      )}
      {signedIn && (
        <>
          <h2 className={s.rowTitle}>{t('Анонсы ваших авторов')}</h2>
          {lists.upcoming.length ? (
            <div className={s.cards}>
              {lists.upcoming.map((l) => (
                <LiveCard key={l.id} live={l} />
              ))}
            </div>
          ) : (
            <p className={s.muted}>
              {t(
                'Авторы, на которых вы подписаны, пока не анонсировали эфиров.',
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
