'use client';

import { useT, fmtDate } from '../../../lib/i18n';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import {
  MAX_COMMENT_LENGTH,
  type CommentLikeState,
  type CommentView,
  type PostStats,
  type PostView,
  type ReactionValue,
} from '@crevo/shared';
import { api, errorText, getToken } from '../../../lib/api';
import { Avatar } from './Avatar';
import { ReportButton } from './ReportButton';
import s from './post.module.css';

type CommentsPage = { items: CommentView[]; nextCursor: string | null };

const timeText = (iso: string) =>
  fmtDate(new Date(iso), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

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
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    style={down ? { transform: 'rotate(180deg)' } : undefined}
  >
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
  const t = useT();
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
      setStats(
        await api<PostStats>(`/posts/${post.id}/reaction`, {
          method: 'PUT',
          body: { value: next },
          auth: true,
        }),
      );
    } catch (err) {
      setStats(before);
      setError(errorText(err));
    }
  }

  return (
    <div className={s.reactWrap}>
      <div className={s.pill} title={post.locked ? t(lockedHint) : undefined}>
        <button
          type="button"
          className={`${s.pillBtn} ${stats.myReaction === 'like' ? s.pillOn : ''}`}
          onClick={() => void react('like')}
          disabled={post.locked}
          aria-pressed={stats.myReaction === 'like'}
          aria-label={t('Нравится: {0}', stats.likes)}
          title={post.locked ? t(lockedHint) : t('Нравится')}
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
          aria-label={t('Не нравится: {0}', stats.dislikes)}
          title={post.locked ? t(lockedHint) : t('Не нравится')}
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
  const t = useT();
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
      const page = await api<CommentsPage>(`/posts/${post.id}/comments${q}`, {
        auth: true,
      });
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
      const created = await api<CommentView>(`/posts/${post.id}/comments`, {
        body: { body },
        auth: true,
      });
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

  return (
    <section className={s.comments} aria-label={t('Комментарии')}>
      <h2 className={s.commentsTitle}>
        {count} {t(plural(count))}
      </h2>
      {post.locked ? (
        <p className={s.commentsNote}>{t(lockedHint)}.</p>
      ) : loggedIn ? (
        <form className={s.commentForm} onSubmit={(e) => void send(e)}>
          <textarea
            className={s.commentInput}
            placeholder={t('Введите комментарий')}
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
                {t('Отмена')}
              </button>
              <button
                type="submit"
                className={s.commentSend}
                disabled={busy || !draft.trim()}
              >
                {t('Оставить комментарий')}
              </button>
            </div>
          )}
        </form>
      ) : (
        <p className={s.commentsNote}>
          <Link href={`/login?next=${encodeURIComponent(pathname)}`}>
            {t('Войдите')}
          </Link>
          {t(', чтобы оставить комментарий.')}
        </p>
      )}
      {error && <div className={s.actionError}>{error}</div>}
      {!post.locked &&
        (comments === null && !error ? (
          <p className={s.commentsNote}>{t('Загрузка…')}</p>
        ) : comments && comments.length === 0 ? (
          <p className={s.commentsNote}>
            {t('Пока нет комментариев. Напишите первым!')}
          </p>
        ) : (
          comments?.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              postId={post.id}
              loggedIn={loggedIn}
              onDeleted={() =>
                setComments(
                  (prev) => prev?.filter((x) => x.id !== c.id) ?? null,
                )
              }
              onCount={(delta) => setCount((n) => Math.max(0, n + delta))}
              onReplied={() => undefined}
            />
          ))
        ))}
      {cursor && (
        <button
          type="button"
          className={s.commentsMore}
          onClick={() => void load(cursor)}
        >
          {t('Показать ещё')}
        </button>
      )}
    </section>
  );
}

/**
 * Комментарий с лайком, кнопкой «Ответить» и веткой ответов (один уровень, как на YouTube).
 * Ответ на ответ уходит в ту же ветку, в начале текста подставляется @имя.
 */
function CommentItem({
  comment,
  postId,
  loggedIn,
  onDeleted,
  onCount,
  onReplied,
  isReply,
}: {
  comment: CommentView;
  postId: string;
  loggedIn: boolean;
  /** Комментарий удалён: убрать из списка. */
  onDeleted: () => void;
  /** Изменение общего счётчика комментариев поста. */
  onCount: (delta: number) => void;
  /** У ответа: новый ответ в ту же ветку (добавляет родитель). */
  onReplied: (reply: CommentView) => void;
  isReply?: boolean;
}) {
  const t = useT();
  const toLogin = useLoginRedirect();
  const [like, setLike] = useState<CommentLikeState>({
    likes: comment.likes,
    likedByMe: comment.likedByMe,
    likedByPostAuthor: comment.likedByPostAuthor,
  });
  const [replying, setReplying] = useState(false);
  const [replyCount, setReplyCount] = useState(comment.replyCount);
  const [replies, setReplies] = useState<CommentView[] | null>(null);
  const [repliesCursor, setRepliesCursor] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggleLike() {
    if (!loggedIn) return toLogin();
    const liked = !like.likedByMe;
    const before = like;
    setLike({
      ...like,
      likedByMe: liked,
      likes: like.likes + (liked ? 1 : -1),
    });
    try {
      setLike(
        await api<CommentLikeState>(`/comments/${comment.id}/like`, {
          method: 'PUT',
          body: { liked },
          auth: true,
        }),
      );
    } catch (err) {
      setLike(before);
      setError(errorText(err));
    }
  }

  async function loadReplies(after: string | null) {
    try {
      const q = after ? `?cursor=${encodeURIComponent(after)}` : '';
      const page = await api<CommentsPage>(
        `/comments/${comment.id}/replies${q}`,
        { auth: true },
      );
      setReplies((prev) => [...(after ? (prev ?? []) : []), ...page.items]);
      setRepliesCursor(page.nextCursor);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function remove() {
    try {
      await api(`/comments/${comment.id}`, { method: 'DELETE', auth: true });
      onDeleted();
      // Ответы удаляются вместе с комментарием.
      onCount(-(1 + (isReply ? 0 : replyCount)));
    } catch (err) {
      setError(errorText(err));
    }
  }

  function addReply(reply: CommentView) {
    setReplyCount((n) => n + 1);
    setReplies((prev) => [...(prev ?? []), reply]);
    setOpen(true);
    onCount(1);
  }

  return (
    <div className={`${s.comment} ${isReply ? s.reply : ''}`}>
      <Avatar
        name={comment.author.displayName}
        url={null}
        size={isReply ? 28 : 36}
      />
      <div className={s.commentMain}>
        <div className={s.commentHead}>
          <strong>{comment.author.displayName}</strong>
          {comment.author.isPostAuthor && (
            <span className={s.authorTag}>{t('автор')}</span>
          )}
          <span className={s.commentTime}>{timeText(comment.createdAt)}</span>
          {comment.canDelete ? (
            <button
              type="button"
              className={s.commentDelete}
              onClick={() => void remove()}
            >
              {t('Удалить')}
            </button>
          ) : (
            loggedIn && (
              <ReportButton
                target={{ commentId: comment.id }}
                className={s.commentDelete}
              />
            )
          )}
        </div>
        <div className={s.commentBody}>{comment.body}</div>
        <div className={s.commentTools}>
          <button
            type="button"
            className={`${s.commentLike} ${like.likedByMe ? s.commentLikeOn : ''}`}
            onClick={() => void toggleLike()}
            aria-pressed={like.likedByMe}
            aria-label={t('Нравится: {0}', like.likes)}
          >
            <ThumbIcon /> {like.likes || ''}
          </button>
          {like.likedByPostAuthor && (
            <span className={s.authorHeart} title={t('Нравится автору')}>
              {t('♥ автору')}
            </span>
          )}
          <button
            type="button"
            className={s.commentReplyBtn}
            onClick={() => (loggedIn ? setReplying(true) : toLogin())}
          >
            {t('Ответить')}
          </button>
        </div>
        {replying && (
          <ReplyForm
            postId={postId}
            parentId={comment.parentId ?? comment.id}
            mention={isReply ? comment.author.displayName : null}
            onCancel={() => setReplying(false)}
            onSent={(reply) => {
              setReplying(false);
              // Ответ на ответ: родитель (ветка) добавит его у себя.
              if (isReply) onReplied(reply);
              else addReply(reply);
            }}
          />
        )}
        {error && <div className={s.actionError}>{error}</div>}
        {!isReply && replyCount > 0 && (
          <button
            type="button"
            className={s.repliesToggle}
            onClick={() => {
              if (!open && replies === null) void loadReplies(null);
              setOpen(!open);
            }}
          >
            {open ? '▲' : '▼'} {replyCount} {t(pluralReplies(replyCount))}
          </button>
        )}
        {!isReply && open && (
          <div className={s.replies}>
            {replies?.map((r) => (
              <CommentItem
                key={r.id}
                comment={r}
                postId={postId}
                loggedIn={loggedIn}
                isReply
                onDeleted={() => {
                  setReplies(
                    (prev) => prev?.filter((x) => x.id !== r.id) ?? null,
                  );
                  setReplyCount((n) => Math.max(0, n - 1));
                }}
                onCount={onCount}
                onReplied={addReply}
              />
            ))}
            {repliesCursor && (
              <button
                type="button"
                className={s.commentsMore}
                onClick={() => void loadReplies(repliesCursor)}
              >
                {t('Показать ещё ответы')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ReplyForm({
  postId,
  parentId,
  mention,
  onCancel,
  onSent,
}: {
  postId: string;
  parentId: string;
  mention: string | null;
  onCancel: () => void;
  onSent: (reply: CommentView) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(mention ? `@${mention} ` : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      onSent(
        await api<CommentView>(`/posts/${postId}/comments`, {
          body: { body, parentId },
          auth: true,
        }),
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={s.commentForm} onSubmit={(e) => void send(e)}>
      <textarea
        className={s.commentInput}
        placeholder={t('Введите ответ')}
        value={draft}
        maxLength={MAX_COMMENT_LENGTH}
        rows={2}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
          if (e.key === 'Escape') onCancel();
        }}
      />
      <div className={s.commentButtons}>
        <button type="button" className={s.commentCancel} onClick={onCancel}>
          {t('Отмена')}
        </button>
        <button
          type="submit"
          className={s.commentSend}
          disabled={busy || !draft.trim()}
        >
          {t('Ответить')}
        </button>
      </div>
      {error && <div className={s.actionError}>{error}</div>}
    </form>
  );
}

function pluralReplies(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'ответ';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'ответа';
  return 'ответов';
}

function plural(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'комментарий';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'комментария';
  return 'комментариев';
}
