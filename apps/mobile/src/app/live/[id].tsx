import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  MAX_LIVE_CHAT_MESSAGE,
  type LiveChatMessage,
  type LiveChatPage,
  type LiveView,
} from '@crevo/shared';
import { Avatar } from '../../components/Avatar';
import { LIVE_RED } from '../../components/LiveCard';
import { ErrorBox, Loading } from '../../components/ui';
import { api, errorText } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { t } from '../../lib/i18n';
import { liveWhen, useLive, viewersText } from '../../lib/live';
import { useColors } from '../../lib/theme';

/**
 * Прямой эфир: плеер, автор, описание и чат.
 * Без доступа только надпись «для подписчиков»: оплаты и ссылок на оплату в приложении нет
 * (правила App Store и Google Play), подписка оформляется на сайте.
 */
export default function LiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const { me } = useAuth();
  const { live, error } = useLive(id);
  const chat = useChat(
    id,
    live?.status === 'live' || live?.status === 'ended',
    !live?.locked,
  );
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  if (error && !live) return <ErrorBox text={errorText(error)} />;
  if (!live) return <Loading />;

  const isOwner = me?.creatorProfile?.id === live.creator.id;
  const canModerate = isOwner || me?.user.role === 'admin';

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError('');
    try {
      const m = await api<LiveChatMessage>(`/live/${id}/chat`, {
        method: 'POST',
        body: { body },
      });
      setText('');
      chat.add(m);
    } catch (err) {
      setSendError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  const header = (
    <View>
      <Screen live={live} />
      <View style={styles.info}>
        <Text style={[styles.title, { color: c.text }]}>{live.title}</Text>
        <Pressable
          onPress={() => router.push(`/c/${live.creator.handle}`)}
          style={styles.author}
        >
          <Avatar
            name={live.creator.displayName}
            url={live.creator.avatarUrl}
            size={36}
          />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '700' }}>
              {live.creator.displayName}
            </Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>
              {liveWhen(live)}
              {live.status === 'live'
                ? ` · ${viewersText(chat.viewers ?? live.viewers)}`
                : ''}
            </Text>
          </View>
        </Pressable>
        {live.description ? (
          <Text style={{ color: c.text, lineHeight: 21 }}>
            {live.description}
          </Text>
        ) : null}
        {live.status === 'ended' && live.recordingPostId && (
          <Pressable
            onPress={() => router.push(`/post/${live.recordingPostId}`)}
            style={[styles.recBtn, { backgroundColor: c.brand }]}
          >
            <Text style={{ color: c.onBrand, fontWeight: '700' }}>
              {t('Смотреть запись')}
            </Text>
          </Pressable>
        )}
      </View>
      {!live.locked && live.status !== 'scheduled' && (
        <Text
          style={[styles.chatHead, { color: c.text, borderTopColor: c.line }]}
        >
          {t('Чат эфира')}
        </Text>
      )}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <Stack.Screen options={{ title: t('Прямой эфир') }} />
      <FlatList
        data={live.locked ? [] : chat.messages}
        keyExtractor={(m) => m.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        renderItem={({ item: m }) => (
          <Pressable
            style={styles.msg}
            onLongPress={
              canModerate || m.userId === me?.user.id
                ? () => void chat.remove(m.id)
                : undefined
            }
          >
            <Avatar name={m.name} url={m.avatarUrl} size={26} />
            <Text style={{ color: c.text, flex: 1, lineHeight: 20 }}>
              <Text
                style={{
                  color: m.isAuthor ? c.brand : c.muted,
                  fontWeight: '700',
                }}
              >
                {m.name}
              </Text>{' '}
              {m.body}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={
          !live.locked && live.status === 'live' ? (
            <Text style={[styles.note, { color: c.muted }]}>
              {t('Напишите первым, автор видит чат во время эфира.')}
            </Text>
          ) : undefined
        }
      />
      {!live.locked && live.status === 'live' && (
        <View
          style={[
            styles.form,
            { borderTopColor: c.line, backgroundColor: c.bg },
          ]}
        >
          <TextInput
            style={[styles.input, { color: c.text, borderColor: c.lineStrong }]}
            value={text}
            onChangeText={setText}
            placeholder={t('Сообщение')}
            placeholderTextColor={c.muted}
            maxLength={MAX_LIVE_CHAT_MESSAGE}
            returnKeyType="send"
            onSubmitEditing={() => void send()}
          />
          <Pressable
            onPress={() => void send()}
            disabled={!text.trim() || sending}
            style={[
              styles.send,
              {
                backgroundColor: c.brand,
                opacity: !text.trim() || sending ? 0.5 : 1,
              },
            ]}
          >
            <Text style={{ color: c.onBrand, fontWeight: '700' }}>
              {t('Отправить')}
            </Text>
          </Pressable>
        </View>
      )}
      {sendError ? (
        <Text style={[styles.note, { color: c.danger }]}>{sendError}</Text>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Экран над описанием: плеер, замок или «ещё не начался / закончился». */
function Screen({ live }: { live: LiveView }) {
  const c = useColors();
  if (!live.locked && live.status === 'live' && live.playback) {
    return <LivePlayer uri={live.playback.streamUrl} />;
  }
  let icon = '◷';
  let title = t('Эфир ещё не начался');
  let text = liveWhen(live);
  if (live.locked) {
    icon = '🔒';
    title =
      live.accessReason === 'higher_tier_required'
        ? t('Эфир для тарифа «{0}» и выше', live.minTier?.title ?? '')
        : t('Закрытый эфир для подписчиков');
    text = t('Смотреть могут подписчики автора.');
  } else if (live.status === 'ended') {
    icon = '■';
    title = t('Эфир закончился');
  }
  return (
    <View style={[styles.screen, { backgroundColor: c.brand }]}>
      <Text style={{ fontSize: 30 }}>{icon}</Text>
      <Text style={styles.screenTitle}>{title}</Text>
      <Text style={styles.screenText}>{text}</Text>
      {live.status === 'live' && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>● {t('В ЭФИРЕ')}</Text>
        </View>
      )}
    </View>
  );
}

function LivePlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.play();
  });
  return (
    <View>
      <VideoView
        player={player}
        nativeControls
        fullscreenOptions={{ enable: true }}
        allowsPictureInPicture
        contentFit="contain"
        style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' }}
      />
      <View style={styles.badge} pointerEvents="none">
        <Text style={styles.badgeText}>● {t('В ЭФИРЕ')}</Text>
      </View>
    </View>
  );
}

/** Чат: новые сообщения раз в 3 секунды, удалённые убираются. */
function useChat(id: string, active: boolean, allowed: boolean) {
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [viewers, setViewers] = useState<number | null>(null);
  const lastId = useRef<string | null>(null);

  useEffect(() => {
    if (!active || !allowed) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const q = lastId.current
          ? `?after=${encodeURIComponent(lastId.current)}`
          : '';
        const page = await api<LiveChatPage>(`/live/${id}/chat${q}`);
        if (cancelled) return;
        if (page.messages.length)
          lastId.current = page.messages[page.messages.length - 1].id;
        const gone = new Set(page.deletedIds);
        setMessages((prev) =>
          [...prev, ...page.messages]
            .filter(
              (m, i, all) =>
                !gone.has(m.id) && all.findIndex((x) => x.id === m.id) === i,
            )
            .slice(-300),
        );
        setViewers(page.viewers);
      } catch {
        // сеть моргнула: попробуем снова
      }
      if (!cancelled) timer = setTimeout(() => void poll(), 3000);
    };
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, active, allowed]);

  return {
    messages,
    viewers,
    add: (m: LiveChatMessage) =>
      setMessages((prev) =>
        prev.some((x) => x.id === m.id) ? prev : [...prev, m],
      ),
    remove: async (messageId: string) => {
      await api(`/live/${id}/chat/${messageId}`, { method: 'DELETE' }).catch(
        () => undefined,
      );
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    },
  };
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 16,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  screen: {
    aspectRatio: 16 / 9,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 20,
  },
  screenTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  screenText: { color: 'rgba(255,255,255,0.9)', textAlign: 'center' },
  badge: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: LIVE_RED,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  info: { padding: 14, gap: 12 },
  title: { fontSize: 19, fontWeight: '800' },
  author: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recBtn: {
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatHead: {
    fontWeight: '800',
    fontSize: 16,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 8,
    borderTopWidth: 1,
  },
  msg: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 5,
    alignItems: 'flex-start',
  },
  note: { paddingHorizontal: 14, paddingVertical: 8, fontSize: 14 },
  form: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    height: 42,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  send: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    justifyContent: 'center',
  },
});
