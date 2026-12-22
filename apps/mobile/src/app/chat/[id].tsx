import Ionicons from '@expo/vector-icons/Ionicons';
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  MAX_MESSAGE_TEXT,
  refreshMessages,
  type ConversationView,
  type DirectMessageView,
  type MessagesPage,
  type WriteBlock,
} from '@crevo/shared';
import { PostMedia } from '../../components/PostMedia';
import { ReportSheet, type ReportTarget } from '../../components/ReportSheet';
import { Loading, Message } from '../../components/ui';
import { api, errorText } from '../../lib/api';
import { t } from '../../lib/i18n';
import {
  dayText,
  filesText,
  messagesChanged,
  timeText,
} from '../../lib/messages';
import { useColors } from '../../lib/theme';

const POLL_MS = 4000;

const BLOCK_TEXT: Record<WriteBlock, string> = {
  subscription_required:
    'Подписка закончилась. Переписка и купленные сообщения остаются, а писать можно с действующей подпиской.',
  messages_closed: 'Автор сейчас не принимает сообщения.',
  blocked_by_me: 'Вы заблокировали собеседника.',
  blocked: 'Собеседник ограничил переписку.',
  unavailable: 'Аккаунт собеседника недоступен.',
};

/** Новые сверху: так нужен порядок перевёрнутому списку. Повторы убираем. */
function merge(prev: DirectMessageView[], next: DirectMessageView[]) {
  const have = new Set(prev.map((m) => m.id));
  return [...prev, ...next.filter((m) => !have.has(m.id))].sort(
    (a, b) =>
      b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  );
}

/**
 * Переписка автора и подписчика. Платные сообщения в приложении не открываются: ни цены,
 * ни ссылки на оплату (правила App Store и Google Play). Купленное на сайте видно сразу.
 * Файлы и платные сообщения автор отправляет с сайта, здесь только текст.
 */
export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const [conv, setConv] = useState<ConversationView | null>(null);
  const [messages, setMessages] = useState<DirectMessageView[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [peerReadAt, setPeerReadAt] = useState<string | null>(null);
  const [writeBlock, setWriteBlock] = useState<WriteBlock | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const readId = useRef<string | null>(null);
  const loadingOld = useRef(false);
  const shown = useRef<DirectMessageView[]>([]);
  useEffect(() => {
    shown.current = messages ?? [];
  }, [messages]);

  // При каждом возвращении на экран (в том числе с сайта после оплаты) последние сообщения
  // берём заново: закрытое могло открыться.
  useFocusEffect(
    useCallback(() => {
      let stopped = false;
      let timer: ReturnType<typeof setTimeout>;
      let lastId: string | null = null;
      const poll = async () => {
        clearTimeout(timer);
        if (AppState.currentState !== 'background') {
          try {
            const page = await api<MessagesPage>(
              `/conversations/${id}/messages${lastId ? `?after=${lastId}` : ''}`,
            );
            if (stopped) return;
            const gone = new Set(page.deletedIds);
            const alive = (list: DirectMessageView[]) =>
              list.filter((m) => !gone.has(m.id));
            if (lastId)
              setMessages((prev) => alive(merge(prev ?? [], page.messages)));
            else {
              // На экране новые сверху, в ответе снизу.
              const next = refreshMessages(
                [...shown.current].reverse(),
                page.messages,
              );
              setMessages(alive(next.messages).reverse());
              if (next.reset) setHasMore(page.hasMore);
            }
            setPeerReadAt(page.peerReadAt);
            setWriteBlock(page.writeBlock);
            const last = page.messages.at(-1);
            if (last) lastId = last.id;
            if (last && !last.mine && readId.current !== last.id) {
              readId.current = last.id;
              await api(`/conversations/${id}/read`, {
                body: { messageId: last.id },
              });
              messagesChanged();
            }
          } catch {
            // Сеть моргнула: попробуем снова.
          }
        }
        if (!stopped) timer = setTimeout(() => void poll(), POLL_MS);
      };
      api<ConversationView>(`/conversations/${id}`)
        .then((x) => {
          if (stopped) return;
          setConv(x);
          void poll();
        })
        .catch((err: unknown) => !stopped && setFailure(err));
      const sub = AppState.addEventListener('change', (state) => {
        if (state !== 'active') return;
        lastId = null;
      });
      return () => {
        stopped = true;
        clearTimeout(timer);
        sub.remove();
      };
    }, [id]),
  );

  async function loadOld() {
    const oldest = messages?.at(-1);
    if (!hasMore || !oldest || loadingOld.current) return;
    loadingOld.current = true;
    try {
      const page = await api<MessagesPage>(
        `/conversations/${id}/messages?before=${oldest.id}`,
      );
      setMessages((prev) => merge(prev ?? [], page.messages));
      setHasMore(page.hasMore);
    } catch (err) {
      setError(errorText(err));
    } finally {
      loadingOld.current = false;
    }
  }

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const m = await api<DirectMessageView>(`/conversations/${id}/messages`, {
        body: { text: body },
      });
      setText('');
      setMessages((prev) => merge(prev ?? [], [m]));
      messagesChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  async function update(body: { blocked?: boolean; muted?: boolean }) {
    try {
      const x = await api<ConversationView>(`/conversations/${id}`, {
        method: 'PATCH',
        body,
      });
      setConv(x);
      setWriteBlock(x.writeBlock);
    } catch (err) {
      setError(errorText(err));
    }
  }

  function menu() {
    if (!conv) return;
    Alert.alert(conv.peer.name, undefined, [
      {
        text: conv.muted
          ? t('Включить уведомления')
          : t('Выключить уведомления'),
        onPress: () => void update({ muted: !conv.muted }),
      },
      {
        text: conv.blockedByMe ? t('Разблокировать') : t('Заблокировать'),
        style: conv.blockedByMe ? 'default' : 'destructive',
        onPress: () => void update({ blocked: !conv.blockedByMe }),
      },
      { text: t('Отмена'), style: 'cancel' },
    ]);
  }

  /** Долгое нажатие: своё можно удалить, на чужое пожаловаться. */
  function actions(m: DirectMessageView) {
    if (!m.mine) {
      setReport({ messageId: m.id });
      return;
    }
    if (m.purchased) return;
    Alert.alert(t('Удалить сообщение у вас и у собеседника?'), undefined, [
      {
        text: t('Удалить'),
        style: 'destructive',
        onPress: () => {
          api(`/conversations/${id}/messages/${m.id}`, { method: 'DELETE' })
            .then(() => {
              setMessages((p) => p?.filter((x) => x.id !== m.id) ?? null);
              messagesChanged();
            })
            .catch((err: unknown) => setError(errorText(err)));
        },
      },
      { text: t('Отмена'), style: 'cancel' },
    ]);
  }

  if (failure)
    return (
      <Message
        title={t('Не удалось открыть переписку')}
        text={errorText(failure)}
      />
    );
  if (!conv || !messages) return <Loading />;

  const lastMine = messages.find((m) => m.mine);
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <Stack.Screen
        options={{
          title: conv.peer.name,
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 16 }}>
              {conv.peer.handle && (
                <Pressable
                  hitSlop={10}
                  accessibilityLabel={t('Страница автора')}
                  onPress={() => router.push(`/c/${conv.peer.handle}`)}
                >
                  <Ionicons
                    name="person-circle-outline"
                    size={24}
                    color={c.text}
                  />
                </Pressable>
              )}
              <Pressable
                hitSlop={10}
                accessibilityLabel={t('Действия')}
                onPress={menu}
              >
                <Ionicons name="ellipsis-horizontal" size={24} color={c.text} />
              </Pressable>
            </View>
          ),
        }}
      />
      {messages.length === 0 ? (
        <Message
          title={
            conv.side === 'creator'
              ? t('Напишите подписчику первым.')
              : t('Напишите автору: переписку видите только вы двое.')
          }
        />
      ) : (
        <FlatList
          inverted
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          onEndReached={() => void loadOld()}
          onEndReachedThreshold={0.5}
          renderItem={({ item: m, index }) => {
            const day = dayText(m.createdAt);
            const older = messages[index + 1];
            return (
              <View>
                {(!older || dayText(older.createdAt) !== day) && (
                  <Text style={[styles.day, { color: c.muted }]}>{day}</Text>
                )}
                <Bubble
                  m={m}
                  isCreator={conv.side === 'creator'}
                  onLongPress={() => actions(m)}
                />
                {m === lastMine && peerReadAt && peerReadAt >= m.createdAt && (
                  <Text style={[styles.seen, { color: c.muted }]}>
                    {t('Прочитано')}
                  </Text>
                )}
              </View>
            );
          }}
        />
      )}
      {error && <Text style={[styles.note, { color: c.danger }]}>{error}</Text>}
      <SafeAreaView
        edges={['bottom']}
        style={{ borderTopWidth: 1, borderTopColor: c.line }}
      >
        {writeBlock ? (
          <Text style={[styles.note, { color: c.muted }]}>
            {t(BLOCK_TEXT[writeBlock])}
          </Text>
        ) : (
          <View style={styles.form}>
            <TextInput
              style={[
                styles.input,
                { color: c.text, borderColor: c.lineStrong },
              ]}
              value={text}
              onChangeText={setText}
              placeholder={t('Сообщение')}
              placeholderTextColor={c.muted}
              maxLength={MAX_MESSAGE_TEXT}
              multiline
            />
            <Pressable
              onPress={() => void send()}
              disabled={!text.trim() || sending}
              accessibilityRole="button"
              accessibilityLabel={t('Отправить')}
              style={[
                styles.send,
                {
                  backgroundColor: c.brand,
                  opacity: !text.trim() || sending ? 0.45 : 1,
                },
              ]}
            >
              <Ionicons name="arrow-up" size={22} color={c.onBrand} />
            </Pressable>
          </View>
        )}
      </SafeAreaView>
      <ReportSheet target={report} onClose={() => setReport(null)} />
    </KeyboardAvoidingView>
  );
}

function Bubble({
  m,
  isCreator,
  onLongPress,
}: {
  m: DirectMessageView;
  isCreator: boolean;
  onLongPress: () => void;
}) {
  const c = useColors();
  const files = filesText(m.mediaCount);
  return (
    <Pressable
      onLongPress={onLongPress}
      style={[
        styles.bubble,
        m.mine
          ? { alignSelf: 'flex-end', backgroundColor: c.brand }
          : { alignSelf: 'flex-start', backgroundColor: c.surfaceAlt },
        m.media.length > 0 && { width: '84%' },
      ]}
    >
      {m.locked ? (
        <View style={styles.locked}>
          <Ionicons name="lock-closed" size={24} color={c.brand} />
          <Text style={[styles.lockedTitle, { color: c.text }]}>
            {m.teaser || t('Закрытое сообщение')}
          </Text>
          <Text style={{ color: c.muted, fontSize: 14 }}>
            {t('Внутри: {0}', files || t('Текст'))}
          </Text>
        </View>
      ) : (
        <>
          {m.media.length > 0 && <PostMedia media={m.media} />}
          {m.text ? (
            <Text
              style={{
                color: m.mine ? c.onBrand : c.text,
                fontSize: 16,
                lineHeight: 22,
              }}
            >
              {m.text}
            </Text>
          ) : null}
        </>
      )}
      <Text
        style={[
          styles.time,
          { color: m.mine ? 'rgba(255,255,255,0.85)' : c.muted },
        ]}
      >
        {isCreator && m.priceTiyin !== null
          ? `${m.purchased ? t('Куплено') : t('Ещё не куплено')} · `
          : ''}
        {timeText(m.createdAt)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: {
    padding: 12,
    gap: 6,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  day: {
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  bubble: {
    maxWidth: '84%',
    gap: 6,
    paddingHorizontal: 13,
    paddingTop: 9,
    paddingBottom: 7,
    borderRadius: 18,
    overflow: 'hidden',
  },
  locked: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  lockedTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  time: { alignSelf: 'flex-end', fontSize: 12 },
  seen: { alignSelf: 'flex-end', marginTop: 3, marginRight: 6, fontSize: 12 },
  note: { padding: 14, fontSize: 14.5, lineHeight: 20 },
  form: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 16,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
