import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MAX_COMMENT_LENGTH, type CommentView } from '@crevo/shared';
import { api, errorText, type Page } from '../lib/api';
import { useColors } from '../lib/theme';

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', {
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

/** Комментарии под открытым постом: список, «показать ещё», поле ввода. */
export function Comments({ postId, onCountChange }: Props) {
  const c = useColors();
  const [items, setItems] = useState<CommentView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        { body: { body } },
      );
      setItems((prev) => [...(prev ?? []), created]);
      onCountChange(1);
      setDraft('');
    } catch (err) {
      Alert.alert('Комментарий не отправлен', errorText(err));
    } finally {
      setSending(false);
    }
  }

  function remove(comment: CommentView) {
    Alert.alert('Удалить комментарий?', comment.body.slice(0, 120), [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/comments/${comment.id}`, { method: 'DELETE' });
            setItems(
              (prev) => prev?.filter((x) => x.id !== comment.id) ?? null,
            );
            onCountChange(-1);
          } catch (err) {
            Alert.alert('Не удалось удалить', errorText(err));
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.wrap}>
      <Text style={[styles.heading, { color: c.text }]}>Комментарии</Text>
      {error ? (
        <Text style={{ color: c.danger }}>{error}</Text>
      ) : items === null ? (
        <ActivityIndicator color={c.brand} />
      ) : items.length === 0 ? (
        <Text style={{ color: c.muted, fontSize: 15 }}>
          Пока нет комментариев. Напишите первым!
        </Text>
      ) : (
        items.map((item) => (
          <View key={item.id} style={styles.comment}>
            <View style={styles.head}>
              <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                {item.author.displayName}
              </Text>
              {item.author.isPostAuthor && (
                <View style={[styles.tag, { backgroundColor: c.brand }]}>
                  <Text style={styles.tagText}>автор</Text>
                </View>
              )}
              <Text style={{ color: c.muted, fontSize: 12 }}>
                {timeText(item.createdAt)}
              </Text>
              {item.canDelete && (
                <Pressable
                  onPress={() => remove(item)}
                  hitSlop={8}
                  accessibilityLabel="Удалить комментарий"
                  style={{ marginLeft: 'auto' }}
                >
                  <Ionicons name="trash-outline" size={16} color={c.muted} />
                </Pressable>
              )}
            </View>
            <Text style={[styles.body, { color: c.text }]} selectable>
              {item.body}
            </Text>
          </View>
        ))
      )}
      {cursor && (
        <Pressable onPress={() => void load(cursor)} hitSlop={6}>
          <Text style={{ color: c.brand, fontWeight: '600' }}>
            Показать ещё
          </Text>
        </Pressable>
      )}
      <View style={styles.form}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Написать комментарий…"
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
          accessibilityLabel="Отправить"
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

const styles = StyleSheet.create({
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
