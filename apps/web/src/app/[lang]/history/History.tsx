'use client';

import { useT } from '../../../lib/i18n';
import { useState } from 'react';
import { api, errorText } from '../../../lib/api';
import { dayLabel, type WatchItem } from '../_watch/format';
import { HistoryIcon, TrashIcon } from '../_watch/icons';
import { Empty, LoadMore } from '../_watch/Lists';
import { useSignedIn } from '../_watch/session';
import { SignInPrompt } from '../_watch/SignInPrompt';
import { usePaged } from '../_watch/usePaged';
import { VideoCard } from '../_watch/VideoCard';
import p from '../_watch/page.module.css';

/** История просмотров по дням, с удалением отдельных записей и всей истории. */
export function History() {
  const t = useT();
  const signedIn = useSignedIn();
  const list = usePaged(signedIn ? '/me/history' : null);
  const [confirm, setConfirm] = useState(false);

  function remove(id: string) {
    list.setItems((prev) => prev?.filter((i) => i.id !== id) ?? null);
    void api(`/me/history/${id}`, { method: 'DELETE', auth: true }).catch(
      () => undefined,
    );
  }

  async function clearAll() {
    await api('/me/history', { method: 'DELETE', auth: true }).catch(
      () => undefined,
    );
    list.setItems(() => []);
    setConfirm(false);
  }

  const groups: { label: string; items: WatchItem[] }[] = [];
  for (const item of list.items ?? []) {
    const label = dayLabel(item.watchedAt ?? item.publishedAt);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }

  return (
    <div className={`${p.page} ${p.narrow}`}>
      <div className={p.heading}>
        <span className={p.headingIcon}>
          <HistoryIcon size={22} />
        </span>
        <h1>{t('История просмотра')}</h1>
        {signedIn && (list.items?.length ?? 0) > 0 && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            {confirm ? (
              <>
                <button
                  type="button"
                  className={p.btn}
                  onClick={() => void clearAll()}
                >
                  {t('Да, очистить')}
                </button>
                <button
                  type="button"
                  className={p.btnGhost}
                  onClick={() => setConfirm(false)}
                >
                  {t('Отмена')}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={p.btnGhost}
                onClick={() => setConfirm(true)}
              >
                <TrashIcon size={18} /> {t('Очистить историю')}
              </button>
            )}
          </div>
        )}
      </div>

      {signedIn === false ? (
        <SignInPrompt
          icon={<HistoryIcon size={40} />}
          title={t('История просмотра')}
          text={t(
            'Войдите, чтобы видеть, что вы уже смотрели, и быстро к этому возвращаться.',
          )}
        />
      ) : list.error ? (
        <div className={p.error}>{errorText(list.error)}</div>
      ) : list.items === null ? (
        <p className={p.loadingMore}>{t('Загрузка…')}</p>
      ) : list.items.length === 0 ? (
        <Empty
          icon={<HistoryIcon size={40} />}
          title={t('История пуста')}
          action={{ href: '/browse', label: t('На главную') }}
        >
          {t('Здесь появятся видео и посты, которые вы открывали.')}
        </Empty>
      ) : (
        <>
          {groups.map((g) => (
            <section key={g.label}>
              <h2 className={p.dayTitle}>{g.label}</h2>
              <div className={p.list}>
                {g.items.map((post) => (
                  <VideoCard
                    key={post.id}
                    post={post}
                    layout="row"
                    onRemove={() => remove(post.id)}
                    removeLabel={t('Удалить из истории')}
                    actions={[
                      {
                        label: t('Удалить из истории'),
                        icon: <TrashIcon size={20} />,
                        onClick: () => remove(post.id),
                      },
                    ]}
                  />
                ))}
              </div>
            </section>
          ))}
          {list.hasMore && (
            <LoadMore onMore={() => void list.more()} loading={list.loading} />
          )}
        </>
      )}
    </div>
  );
}
