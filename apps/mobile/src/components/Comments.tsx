import { t, fmtDate } from '../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import {
  MAX_COMMENT_LENGTH,
  type CommentLikeState,
  type CommentView,
} from '@crevo/shared';
import { api, errorText, type Page } from '../lib/api';
import { useColors } from '../lib/theme';
import { ReportSheet, type ReportTarget } from './ReportSheet';

const timeText = (iso: string) =>
  fmtDate(new Date(iso), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

type Props = {
  postId: string;
  /** Сообщает экрану поста, на сколько изменилось число комментариев. */
  onCountChange: (delta: number) => void;
};

/** Ветка ответов под комментарием: загружается по нажатию «N ответов». */
type Thread = { items: CommentView[]; cursor: string | null; open: boolean };
/** Кому отвечаем: ответ всегда уходит в ветку комментария верхнего уровня. */
type ReplyTarget = { parentId: string; name: string };

const pluralReplies = (n: number) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return t('ответ');
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return t('ответа');
  return t('ответов');
};

/**
 * Комментарии под открытым постом: список, лайки, ответы одного уровня (как на YouTube),
 * «показать ещё», поле ввода. «Ответить» переключает поле ввода на ответ в ветку.
 */
export function Comments({ postId, onCountChange }: Props) {
  const c = useColors();
  const [items, setItems] = useState<CommentView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [threads, setThreads] = useState<Record<string, Thread>>({});
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<TextInputInstance>(null);

  /** Поменять один комментарий (лайк, число ответов) где бы он ни был: в списке или в ветке. */
  function patch(id: string, fn: (x: CommentView) => CommentView) {
    setItems((prev) => prev?.map((x) => (x.id === id ? fn(x) : x)) ?? null);
    setThreads((prev) => {
      const next = { ...prev };
      for (const [k, t] of Object.entries(prev)) {
        if (t.items.some((x) => x.id === id))
          next[k] = {
            ...t,
            items: t.items.map((x) => (x.id === id ? fn(x) : x)),
          };
      }
      return next;
    });
  }

  async function loadThread(parentId: string, after: string | null) {
    try {
      const q = after ? `?cursor=${encodeURIComponent(after)}` : '';
      const page = await api<Page<CommentView>>(
        `/comments/${encodeURIComponent(parentId)}/replies${q}`,
      );
      setThreads((prev) => ({
        ...prev,
        [parentId]: {
          items: [
            ...(after ? (prev[parentId]?.items ?? []) : []),
            ...page.items,
          ],
          cursor: page.nextCursor,
          open: true,
        },
      }));
    } catch (err) {
      Alert.alert(t('Не удалось загрузить ответы'), errorText(err));
    }
  }

  function toggleThread(parentId: string) {
    const t = threads[parentId];
    if (!t) return void loadThread(parentId, null);
    setThreads((prev) => ({ ...prev, [parentId]: { ...t, open: !t.open } }));
  }

  async function toggleLike(item: CommentView) {
    const liked = !item.likedByMe;
    patch(item.id, (x) => ({
      ...x,
      likedByMe: liked,
      likes: x.likes + (liked ? 1 : -1),
    }));
    try {
      const state = await api<CommentLikeState>(`/comments/${item.id}/like`, {
        method: 'PUT',
        body: { liked },
      });
      patch(item.id, (x) => ({ ...x, ...state }));
    } catch (err) {
      patch(item.id, (x) => ({
        ...x,
        likedByMe: item.likedByMe,
        likes: item.likes,
      }));
      Alert.alert(t('Не получилось'), errorText(err));
    }
  }

  function startReply(item: CommentView) {
    const parentId = item.parentId ?? item.id;
    setReplyTo({ parentId, name: item.author.displayName });
    // Ответ на ответ: упоминаем, кому отвечаем.
    if (item.parentId) setDraft(`@${item.author.displayName} `);
    input.current?.focus();
  }

  async function load(after: string | null) {
    try {
      const q = after ? `?cursor=${encodeURIComponent(after)}` : '';
      const page = await api<Page<CommentView>>(
        `/posts/${encodeURIComponent(postId)}/comments${q}`,
      );
      setItems((prev) => [...(after ? (prev ?? []) : []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(errorText(err));
    }
  }

  useEffect(() => {
    void load(null);
  }, [postId]);

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const created = await api<CommentView>(
        `/posts/${encodeURIComponent(postId)}/comments`,
        { body: replyTo ? { body, parentId: replyTo.parentId } : { body } },
      );
      if (created.parentId) {
        const parentId = created.parentId;
        patch(parentId, (x) => ({ ...x, replyCount: x.replyCount + 1 }));
        setThreads((prev) => ({
          ...prev,
          [parentId]: {
            items: [...(prev[parentId]?.items ?? []), created],
            cursor: prev[parentId]?.cursor ?? null,
            open: true,
          },
        }));
      } else {
        setItems((prev) => [...(prev ?? []), created]);
      }
      onCountChange(1);
      setDraft('');
      setReplyTo(null);
    } catch (err) {
      Alert.alert(t('Комментарий не отправлен'), errorText(err));
    } finally {
      setSending(false);
    }
  }

  function remove(comment: CommentView) {
    Alert.alert(t('Удалить комментарий?'), comment.body.slice(0, 120), [
      { text: t('Отмена'), style: 'cancel' },
      {
        text: t('Удалить'),
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/comments/${comment.id}`, { method: 'DELETE' });
            if (comment.parentId) {
              const parentId = comment.parentId;
              setThreads((prev) => ({
                ...prev,
                [parentId]: {
                  ...prev[parentId],
                  items: prev[parentId].items.filter(
                    (x) => x.id !== comment.id,
                  ),
                },
              }));
              patch(parentId, (x) => ({
                ...x,
                replyCount: Math.max(0, x.replyCount - 1),
              }));
              onCountChange(-1);
            } else {
              setItems(
                (prev) => prev?.filter((x) => x.id !== comment.id) ?? null,
              );
              // Ответы удаляются вместе с комментарием.
              onCountChange(-(1 + comment.replyCount));
            }
          } catch (err) {
            Alert.alert(t('Не удалось удалить'), errorText(err));
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.wrap}>
      <ReportSheet target={report} onClose={() => setReport(null)} />
      <Text style={[styles.heading, { color: c.text }]}>
        {t('Комментарии')}
      </Text>
      {error ? (
        <Text style={{ color: c.danger }}>{error}</Text>
      ) : items === null ? (
        <ActivityIndicator color={c.brand} />
      ) : items.length === 0 ? (
        <Text style={{ color: c.muted, fontSize: 15 }}>
          {t('Пока нет комментариев. Напишите первым!')}
        </Text>
      ) : (
        items.map((item) => {
          const thread = threads[item.id];
          return (
            <View key={item.id} style={{ gap: 8 }}>
              <CommentRow
                item={item}
                onLike={() => void toggleLike(item)}
                onReply={() => startReply(item)}
                onDelete={() => remove(item)}
                onReport={() => setReport({ commentId: item.id })}
              />
              {item.replyCount > 0 && (
                <Pressable
                  onPress={() => toggleThread(item.id)}
                  hitSlop={6}
                  style={styles.indent}
                  accessibilityRole="button"
                >
                  <Text style={{ color: c.brand, fontWeight: '600' }}>
                    {thread?.open ? '▲' : '▼'} {item.replyCount}{' '}
                    {pluralReplies(item.replyCount)}
                  </Text>
                </Pressable>
              )}
              {thread?.open && (
                <View style={[styles.indent, { gap: 10 }]}>
                  {thread.items.map((r) => (
                    <CommentRow
                      key={r.id}
                      item={r}
                      small
                      onLike={() => void toggleLike(r)}
                      onReply={() => startReply(r)}
                      onDelete={() => remove(r)}
                      onReport={() => setReport({ commentId: r.id })}
                    />
                  ))}
                  {thread.cursor && (
                    <Pressable
                      onPress={() => void loadThread(item.id, thread.cursor)}
                      hitSlop={6}
                    >
                      <Text style={{ color: c.brand, fontWeight: '600' }}>
                        {t('Показать ещё ответы')}
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          );
        })
      )}
      {cursor && (
        <Pressable onPress={() => void load(cursor)} hitSlop={6}>
          <Text style={{ color: c.brand, fontWeight: '600' }}>
            {t('Показать ещё')}
          </Text>
        </Pressable>
      )}
      {replyTo && (
        <View style={[styles.replyBar, { backgroundColor: c.surfaceAlt }]}>
          <Text style={{ color: c.muted, flex: 1 }} numberOfLines={1}>
            {t('Ответ для {0}', replyTo.name)}
          </Text>
          <Pressable
            onPress={() => {
              setReplyTo(null);
              setDraft('');
            }}
            hitSlop={8}
            accessibilityLabel={t('Отменить ответ')}
          >
            <Ionicons name="close" size={18} color={c.muted} />
          </Pressable>
        </View>
      )}
      <View style={styles.form}>
        <TextInput
          ref={input}
          value={draft}
          onChangeText={setDraft}
          placeholder={
            replyTo ? t('Написать ответ…') : t('Написать комментарий…')
          }
          placeholderTextColor={c.muted}
          multiline
          maxLength={MAX_COMMENT_LENGTH}
          style={[
            styles.input,
            {
              color: c.text,
              borderColor: c.lineStrong,
              backgroundColor: c.surface,
            },
          ]}
        />
        <Pressable
          onPress={() => void send()}
          disabled={!draft.trim() || sending}
          accessibilityRole="button"
          accessibilityLabel={t('Отправить')}
          style={[
            styles.send,
            {
              backgroundColor: c.brand,
              opacity: !draft.trim() || sending ? 0.5 : 1,
            },
          ]}
        >
          {sending ? (
            <ActivityIndicator color={c.onBrand} />
          ) : (
            <Ionicons name="arrow-up" size={20} color={c.onBrand} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

function CommentRow({
  item,
  small,
  onLike,
  onReply,
  onDelete,
  onReport,
}: {
  item: CommentView;
  small?: boolean;
  onLike: () => void;
  onReply: () => void;
  onDelete: () => void;
  onReport: () => void;
}) {
  const c = useColors();
  return (
    <View style={styles.comment}>
      <View style={styles.head}>
        <Text
          style={[styles.name, { color: c.text, fontSize: small ? 13 : 14 }]}
          numberOfLines={1}
        >
          {item.author.displayName}
        </Text>
        {item.author.isPostAuthor && (
          <View style={[styles.tag, { backgroundColor: c.brand }]}>
            <Text style={styles.tagText}>{t('автор')}</Text>
          </View>
        )}
        <Text style={{ color: c.muted, fontSize: 12 }}>
          {timeText(item.createdAt)}
        </Text>
        {item.canDelete ? (
          <Pressable
            onPress={onDelete}
            hitSlop={8}
            accessibilityLabel={t('Удалить комментарий')}
            style={{ marginLeft: 'auto' }}
          >
            <Ionicons name="trash-outline" size={16} color={c.muted} />
          </Pressable>
        ) : (
          <Pressable
            onPress={onReport}
            hitSlop={8}
            accessibilityLabel={t('Пожаловаться')}
            style={{ marginLeft: 'auto' }}
          >
            <Ionicons name="flag-outline" size={15} color={c.muted} />
          </Pressable>
        )}
      </View>
      <Text style={[styles.body, { color: c.text }]} selectable>
        {item.body}
      </Text>
      <View style={styles.tools}>
        <Pressable
          onPress={onLike}
          hitSlop={8}
          style={styles.tool}
          accessibilityRole="button"
          accessibilityState={{ selected: item.likedByMe }}
          accessibilityLabel={t('Нравится: {0}', item.likes)}
        >
          <Ionicons
            name={item.likedByMe ? 'thumbs-up' : 'thumbs-up-outline'}
            size={16}
            color={item.likedByMe ? c.brand : c.muted}
          />
          {item.likes > 0 && (
            <Text style={{ color: c.muted, fontSize: 13 }}>{item.likes}</Text>
          )}
        </Pressable>
        {item.likedByPostAuthor && (
          <Text style={{ color: c.brand2, fontSize: 12, fontWeight: '700' }}>
            {t('♥ автору')}
          </Text>
        )}
        <Pressable onPress={onReply} hitSlop={8} accessibilityRole="button">
          <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
            {t('Ответить')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 2 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  indent: { marginLeft: 16 },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  wrap: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
  heading: { fontSize: 18, fontWeight: '700' },
  comment: { gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  tag: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 },
  tagText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
  form: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 4 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 15,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
