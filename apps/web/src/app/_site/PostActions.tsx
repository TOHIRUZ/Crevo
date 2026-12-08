'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { MAX_COMMENT_LENGTH, type CommentView, type PostStats, type PostView, type ReactionValue } from '@crevo/shared';
import { api, errorText, getToken } from '../../lib/api';
import { Avatar } from './Avatar';
import s from './post.module.css';

type CommentsPage = { items: CommentView[]; nextCursor: string | null };

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const lockedHint = 'Оценки и комментарии доступны тем, кому открыт пост';

/** Счётчик после смены оценки зрителя: до ответа сервера показываем результат сразу. */
function optimistic(stats: PostStats, value: ReactionValue | null): PostStats {
  const next = { ...stats, myReaction: value };
  if (stats.myReaction === 'like') next.likes -= 1;
  if (stats.myReaction === 'dislike') next.dislikes -= 1;
  if (value === 'like') next.likes += 1;
  if (value === 'dislike') next.dislikes += 1;
  return next;
}

const ThumbIcon = ({ down }: { down?: boolean }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={down ? { transform: 'rotate(180deg)' } : undefined}>
    <path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Zm0 0 4-7a2.5 2.5 0 0 1 2.5 2.5V9h5.2a2 2 0 0 1 2 2.3l-1.3 8A2 2 0 0 1 17.4 21H7" />
  </svg>
);

function useLoginRedirect() {
  const router = useRouter();
  const pathname = usePathname();
  return () => router.push(`/login?next=${encodeURIComponent(pathname)}`);
}

/** Лайк и дизлайк одной «таблеткой». У закрытого поста счётчики видны, но оценить нельзя. */
export function Reactions({ post }: { post: PostView }) {
  const toLogin = useLoginRedirect();
  const [stats, setStats] = useState(post.stats);
  const [error, setError] = useState<string | null>(null);

  async function react(value: ReactionValue) {
    if (!getToken()) return toLogin();
    const next = stats.myReaction === value ? null : value;
    const before = stats;
    setStats(optimistic(stats, next));
    setError(null);
    try {
      setStats(await api<PostStats>(`/posts/${post.id}/reaction`, { method: 'PUT', body: { value: next }, auth: true }));
    } catch (err) {
      setStats(before);
      setError(errorText(err));
    }
  }

  return (
    <div className={s.reactWrap}>
      <div className={s.pill} title={post.locked ? lockedHint : undefined}>
        <button
          type="button"
          className={`${s.pillBtn} ${stats.myReaction === 'like' ? s.pillOn : ''}`}
          onClick={() => void react('like')}
          disabled={post.locked}
          aria-pressed={stats.myReaction === 'like'}
          aria-label={`Нравится: ${stats.likes}`}
          title={post.locked ? lockedHint : 'Нравится'}
        >
          <ThumbIcon /> {stats.likes}
        </button>
        <span className={s.pillSep} />
        <button
          type="button"
          className={`${s.pillBtn} ${stats.myReaction === 'dislike' ? s.pillOnBad : ''}`}
          onClick={() => void react('dislike')}
          disabled={post.locked}
          aria-pressed={stats.myReaction === 'dislike'}
          aria-label={`Не нравится: ${stats.dislikes}`}
          title={post.locked ? lockedHint : 'Не нравится'}
        >
          <ThumbIcon down /> {stats.dislikes || ''}
        </button>
      </div>
      {error && <div className={s.actionError}>{error}</div>}
    </div>
  );
}

/** Комментарии под постом: форма сверху, список, «Показать ещё». */
export function Comments({ post }: { post: PostView }) {
  const pathname = usePathname();
  const [count, setCount] = useState(post.stats.comments);
  const [comments, setComments] = useState<CommentView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loggedIn] = useState(() => Boolean(getToken()));

  async function load(after: string | null) {
    try {
      const q = after ? `?cursor=${encodeURIComponent(after)}` : '';
      const page = await api<CommentsPage>(`/posts/${post.id}/comments${q}`, { auth: true });
      setComments((prev) => [...(after ? (prev ?? []) : []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(errorText(err));
    }
  }

  useEffect(() => {
    if (post.locked) return;
    let cancelled = false;
    api<CommentsPage>(`/posts/${post.id}/comments`, { auth: true })
      .then((page) => {
        if (cancelled) return;
        setComments(page.items);
        setCursor(page.nextCursor);
      })
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [post.id, post.locked]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api<CommentView>(`/posts/${post.id}/comments`, { body: { body }, auth: true });
      setComments((prev) => [...(prev ?? []), created]);
      setCount((n) => n + 1);
      setDraft('');
      setFocused(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await api(`/comments/${id}`, { method: 'DELETE', auth: true });
      setComments((prev) => prev?.filter((c) => c.id !== id) ?? null);
      setCount((n) => Math.max(0, n - 1));
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section className={s.comments} aria-label="Комментарии">
      <h2 className={s.commentsTitle}>
        {count} {plural(count)}
      </h2>
      {post.locked ? (
        <p className={s.commentsNote}>{lockedHint}.</p>
      ) : loggedIn ? (
        <form className={s.commentForm} onSubmit={(e) => void send(e)}>
          <textarea
            className={s.commentInput}
            placeholder="Введите комментарий"
            value={draft}
            maxLength={MAX_COMMENT_LENGTH}
            rows={focused || draft ? 2 : 1}
            onFocus={() => setFocused(true)}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {(focused || draft) && (
            <div className={s.commentButtons}>
              <button
                type="button"
                className={s.commentCancel}
                onClick={() => {
                  setDraft('');
                  setFocused(false);
                }}
              >
                Отмена
              </button>
              <button type="submit" className={s.commentSend} disabled={busy || !draft.trim()}>
                Оставить комментарий
              </button>
            </div>
          )}
        </form>
      ) : (
        <p className={s.commentsNote}>
          <Link href={`/login?next=${encodeURIComponent(pathname)}`}>Войдите</Link>, чтобы оставить комментарий.
        </p>
      )}
      {error && <div className={s.actionError}>{error}</div>}
      {!post.locked &&
        (comments === null && !error ? (
          <p className={s.commentsNote}>Загрузка…</p>
        ) : comments && comments.length === 0 ? (
          <p className={s.commentsNote}>Пока нет комментариев. Напишите первым!</p>
        ) : (
          comments?.map((c) => (
            <div key={c.id} className={s.comment}>
              <Avatar name={c.author.displayName} url={null} size={36} />
              <div className={s.commentMain}>
                <div className={s.commentHead}>
                  <strong>{c.author.displayName}</strong>
                  {c.author.isPostAuthor && <span className={s.authorTag}>автор</span>}
                  <span className={s.commentTime}>{timeText(c.createdAt)}</span>
                  {c.canDelete && (
                    <button type="button" className={s.commentDelete} onClick={() => void remove(c.id)}>
                      Удалить
                    </button>
                  )}
                </div>
                <div className={s.commentBody}>{c.body}</div>
              </div>
            </div>
          ))
        ))}
      {cursor && (
        <button type="button" className={s.commentsMore} onClick={() => void load(cursor)}>
          Показать ещё
        </button>
      )}
    </section>
  );
}

function plural(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'комментарий';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'комментария';
  return 'комментариев';
}
