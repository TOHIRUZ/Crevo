import { Image } from 'expo-image';
import type { MediaView, PostView } from '@crevo/shared';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Focusable } from '../components/Focusable';
import { Avatar, Loading, Message } from '../components/ui';
import { api, ApiRequestError, errorText, type CreatorRef } from '../lib/api';
import { audienceText, dateText, mediaSummary } from '../lib/format';
import { useNav } from '../lib/nav';
import { c, SAFE } from '../lib/theme';

type FullPost = PostView & { creator?: CreatorRef };

/**
 * Пост: видео и фото плитками (выбор открывает на весь экран), под ними текст.
 * Подписанные ссылки на медиа живут несколько часов, поэтому пост грузим заново при каждом открытии.
 */
export function PostScreen({ id }: { id: string }) {
  const { push } = useNav();
  const [post, setPost] = useState<FullPost | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api<FullPost>(`/posts/${encodeURIComponent(id)}`)
      .then(setPost)
      .catch(setError);
  }, [id]);

  if (error instanceof ApiRequestError && error.status === 404)
    return (
      <Message
        title="Пост не найден"
        text="Его удалили или ещё не опубликовали."
      />
    );
  if (error)
    return <Message title="Не удалось открыть пост" text={errorText(error)} />;
  if (!post) return <Loading />;

  const open = (m: MediaView) =>
    m.kind === 'video'
      ? push({ name: 'player', media: m, title: post.title })
      : m.url && push({ name: 'photo', url: m.url });

  // Абзацы можно выбрать пультом: иначе длинный текст на ТВ не прокрутить.
  const paragraphs = (post.body ?? '').split(/\n{2,}/).filter((p) => p.trim());

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.wrap}
    >
      <View style={styles.head}>
        {post.creator ? (
          <Focusable
            onPress={() =>
              push({ name: 'creator', handle: post.creator!.handle })
            }
            style={styles.by}
            radius={30}
            autoFocus={post.locked || post.media.length === 0}
          >
            <Avatar
              name={post.creator.displayName}
              url={post.creator.avatarUrl}
              size={44}
            />
            <View>
              <Text style={{ color: c.text, fontWeight: '600', fontSize: 17 }}>
                {post.creator.displayName}
              </Text>
              <Text style={{ color: c.muted, fontSize: 14 }}>
                {dateText(post.publishedAt)}
              </Text>
            </View>
          </Focusable>
        ) : null}
        <Text style={styles.title}>{post.title}</Text>
        <Text style={styles.meta}>{audienceText(post)}</Text>
        {post.teaser ? <Text style={styles.text}>{post.teaser}</Text> : null}
      </View>

      {post.locked ? (
        <View style={styles.locked}>
          <Text style={{ fontSize: 40 }}>🔒</Text>
          <Text style={styles.lockedTitle}>
            {post.accessReason === 'higher_tier_required' ||
            post.visibility === 'tier'
              ? `Доступно на тарифе «${post.minTier?.title ?? ''}» и выше`
              : 'Доступно подписчикам автора'}
          </Text>
          {mediaSummary(post.mediaCount) ? (
            <Text style={styles.meta}>
              Внутри: {mediaSummary(post.mediaCount)}
            </Text>
          ) : null}
        </View>
      ) : (
        <>
          {post.media.length > 0 && (
            <ScrollView
              horizontal
              style={{ marginHorizontal: -12 }}
              contentContainerStyle={styles.media}
              showsHorizontalScrollIndicator={false}
            >
              {post.media.map((m, i) => (
                <MediaTile
                  key={m.id}
                  media={m}
                  autoFocus={i === 0}
                  onPress={() => open(m)}
                />
              ))}
            </ScrollView>
          )}
          {paragraphs.map((p, i) => (
            <Focusable key={i} style={styles.paragraph} scale={1} radius={10}>
              <Text style={styles.text}>{p}</Text>
            </Focusable>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function MediaTile({
  media,
  onPress,
  autoFocus,
}: {
  media: MediaView;
  onPress: () => void;
  autoFocus?: boolean;
}) {
  const ready = media.status === 'ready';
  const image = media.kind === 'image' ? media.url : media.posterUrl;
  return (
    <Focusable
      onPress={ready ? onPress : undefined}
      autoFocus={autoFocus}
      label={media.kind === 'video' ? 'Смотреть видео' : 'Открыть фото'}
      style={styles.tile}
    >
      {image && ready ? (
        <Image
          source={image}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      ) : null}
      <View style={styles.tileInner}>
        {!ready ? (
          <Text style={styles.tileNote}>
            {media.status === 'errored'
              ? 'Файл не удалось обработать'
              : 'Видео обрабатывается, загляните чуть позже'}
          </Text>
        ) : media.kind === 'video' ? (
          <View style={styles.play}>
            <Text style={{ color: '#fff', fontSize: 30, marginLeft: 5 }}>
              ▶
            </Text>
          </View>
        ) : null}
      </View>
    </Focusable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: SAFE, gap: 14 },
  head: { gap: 10, maxWidth: 820 },
  by: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    alignSelf: 'flex-start',
    padding: 6,
    paddingRight: 18,
  },
  title: { color: c.text, fontSize: 34, fontWeight: '800', lineHeight: 42 },
  meta: { color: c.muted, fontSize: 16 },
  text: { color: c.text, fontSize: 19, lineHeight: 29, maxWidth: 820 },
  paragraph: { padding: 8, marginHorizontal: -8, alignSelf: 'flex-start' },
  // Запас по краям, чтобы рамка фокуса и увеличение плитки не обрезались.
  media: { gap: 20, padding: 12 },
  tile: {
    width: 400,
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  tileInner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tileNote: { color: c.muted, fontSize: 15, textAlign: 'center', padding: 16 },
  play: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locked: {
    alignItems: 'center',
    gap: 10,
    padding: 40,
    borderRadius: 18,
    backgroundColor: c.surfaceAlt,
    maxWidth: 820,
  },
  lockedTitle: {
    color: c.text,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
});
