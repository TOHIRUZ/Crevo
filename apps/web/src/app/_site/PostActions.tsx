'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { MAX_COMMENT_LENGTH, type CommentView, type PostStats, type PostView, type ReactionValue } from '@crevo/shared';
import { api, errorText, getToken } from '../../lib/api';
import s from './post.module.css';

type CommentsPage = { items: CommentView[]; nextCursor: string | null };

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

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
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={down ? { transform: 'rotate(180deg)' } : undefined}>
    <path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Zm0 0 4-7a2.5 2.5 0 0 1 2.5 2.5V9h5.2a2 2 0 0 1 2 2.3l-1.3 8A2 2 0 0 1 17.4 21H7" />
  </svg>
);
const CommentIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
  </svg>
);

/** Лайк, дизлайк и комментарии под постом. Закрытый пост показывает счётчики, но оценить его нельзя. */
export function PostActions({ post }: { post: PostView }) {
  const router = useRouter();
  const pathname = usePathname();
  const [stats, setStats] = useState(post.stats);
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<CommentView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loggedIn = Boolean(getToken());
  const lockedHint = 'Оценки и комментарии доступны тем, кому открыт пост';

  const toLogin = () => router.push(`/login?next=${encodeURIComponent(pathname)}`);

  async function react(value: ReactionValue) {
    if (!loggedIn) return toLogin();
    const next = stats.myReaction === value ? null : value;
    const before = stats;
    setStats(optimistic(stats, next));
    try {
      setStats(await api<PostStats>(`/posts/${post.id}/reaction`, { method: 'PUT', body: { value: next }, auth: true }));
    } catch (err) {
      setStats(before);
      setError(errorText(err));
    }
  }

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

  function toggle() {
    const next = !open;
    setOpen(next);
    setError(null);
    if (next && comments === null) void load(null);
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api<CommentView>(`/posts/${post.id}/comments`, { body: { body }, auth: true });
      setComments((prev) => [...(prev ?? []), created]);
      setStats((st) => ({ ...st, comments: st.comments + 1 }));
      setDraft('');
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
      setStats((st) => ({ ...st, comments: Math.max(0, st.comments - 1) }));
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div className={s.actionsWrap}>
      <div className={s.actions}>
        <button
          type="button"
          className={`${s.action} ${stats.myReaction === 'like' ? s.actionOn : ''}`}
          onClick={() => void react('like')}
          disabled={post.locked}
          title={post.locked ? lockedHint : 'Нравится'}
          aria-pressed={stats.myReaction === 'like'}
          aria-label={`Нравится: ${stats.likes}`}
        >
          <ThumbIcon /> {stats.likes}
        </button>
        <button
          type="button"
          className={`${s.action} ${stats.myReaction === 'dislike' ? s.actionOnBad : ''}`}
          onClick={() => void react('dislike')}
          disabled={post.locked}
          title={post.locked ? lockedHint : 'Не нравится'}
          aria-pressed={stats.myReaction === 'dislike'}
          aria-label={`Не нравится: ${stats.dislikes}`}
        >
          <ThumbIcon down /> {stats.dislikes}
        </button>
        <button
          type="button"
          className={`${s.action} ${open ? s.actionOn : ''}`}
          onClick={toggle}
          disabled={post.locked}
          title={post.locked ? lockedHint : 'Комментарии'}
          aria-expanded={open}
          aria-label={`Комментарии: ${stats.comments}`}
        >
          <CommentIcon /> {stats.comments}
        </button>
      </div>
      {error && !open && <div className={s.actionError}>{error}</div>}

      {open && (
        <div className={s.comments}>
          {comments === null && !error ? (
            <p className={s.commentsNote}>Загрузка…</p>
          ) : comments && comments.length === 0 ? (
            <p className={s.commentsNote}>Пока нет комментариев. Напишите первым!</p>
          ) : (
            comments?.map((c) => (
              <div key={c.id} className={s.comment}>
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
            ))
          )}
          {cursor && (
            <button type="button" className={s.commentsMore} onClick={() => void load(cursor)}>
              Показать ещё
            </button>
          )}
          {error && <div className={s.actionError}>{error}</div>}
          {loggedIn ? (
            <form className={s.commentForm} onSubmit={(e) => void send(e)}>
              <textarea
                className={s.commentInput}
                placeholder="Написать комментарий…"
                value={draft}
                maxLength={MAX_COMMENT_LENGTH}
                rows={2}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <button type="submit" className={s.commentSend} disabled={busy || !draft.trim()}>
                Отправить
              </button>
            </form>
          ) : (
            <p className={s.commentsNote}>
              <Link href={`/login?next=${encodeURIComponent(pathname)}`}>Войдите</Link>, чтобы оставить комментарий.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
