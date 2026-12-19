import { Image } from 'expo-image';
import type { EmbedView, MediaView, PostView } from '@crevo/shared';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Focusable, TvButton } from '../components/Focusable';
import { QrCode } from '../components/QrCode';
import { Avatar, Loading, Message } from '../components/ui';
import { api, ApiRequestError, errorText, type CreatorRef } from '../lib/api';
import {
  audienceText,
  dateText,
  formatDuration,
  mediaSummary,
  resumeFrom,
} from '../lib/format';
import { useIsActive, useNav } from '../lib/nav';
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
  /** Видео YouTube или ссылка, выбранная пультом: показываем QR для телефона. */
  const [qr, setQr] = useState<EmbedView | null>(null);

  const active = useIsActive();
  const opened = useRef(false);

  // Грузим при открытии и заново после плеера: позиция просмотра могла измениться.
  useEffect(() => {
    if (!active) return;
    api<FullPost>(`/posts/${encodeURIComponent(id)}`)
      .then((p) => {
        setPost(p);
        // Открытый пост попадает в историю (позицию видео не трогаем), как на сайте и в телефоне.
        if (!opened.current && !p.locked) {
          opened.current = true;
          void api(`/posts/${encodeURIComponent(p.id)}/progress`, {
            method: 'PUT',
            body: { positionSec: p.stats?.myProgress?.positionSec ?? 0 },
          }).catch(() => undefined);
        }
      })
      .catch(setError);
  }, [id, active]);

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

  // Позицию «продолжить» API хранит для поста: это его первое видео.
  const mainVideo = post.locked
    ? undefined
    : post.media.find((m) => m.kind === 'video' && m.status === 'ready');
  const resumeAt = mainVideo ? resumeFrom(post) : 0;
  const play = (m: MediaView, startAt = 0) =>
    push({
      name: 'player',
      media: m,
      title: post.title,
      startAt,
      progressPostId: m.id === mainVideo?.id ? post.id : undefined,
    });
  const photos = post.media
    .filter((m) => m.kind === 'image' && m.status === 'ready' && m.url)
    .map((m) => m.url!);
  const slideshow = post.imageLayout === 'slideshow' && photos.length > 1;
  const open = (m: MediaView) =>
    m.kind === 'video' || m.kind === 'audio'
      ? play(m, m.id === mainVideo?.id ? resumeAt : 0)
      : m.url &&
        push({
          name: 'photo',
          url: m.url,
          ...(slideshow ? { slides: photos, slideSec: post.slideSec } : {}),
        });
  // Файлы на ТВ не скачать: только упоминаем их.
  const tiles = post.media.filter((m) => m.kind !== 'file');
  const files = post.media.filter((m) => m.kind === 'file');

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
            autoFocus={
              post.locked || (tiles.length === 0 && post.embeds.length === 0)
            }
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
          {mainVideo && resumeAt > 0 ? (
            <View style={styles.resumeRow}>
              <TvButton
                title={`▶ Продолжить с ${formatDuration(resumeAt)}`}
                onPress={() => play(mainVideo, resumeAt)}
                autoFocus
              />
              <TvButton
                title="Смотреть сначала"
                variant="secondary"
                onPress={() => play(mainVideo, 0)}
              />
            </View>
          ) : null}
          {slideshow && resumeAt === 0 ? (
            <View style={styles.resumeRow}>
              <TvButton
                title="▶ Смотреть слайд-шоу"
                onPress={() =>
                  push({
                    name: 'photo',
                    url: photos[0],
                    slides: photos,
                    slideSec: post.slideSec,
                  })
                }
              />
            </View>
          ) : null}
          {(tiles.length > 0 || post.embeds.length > 0) && (
            <ScrollView
              horizontal
              style={{ marginHorizontal: -12 }}
              contentContainerStyle={styles.media}
              showsHorizontalScrollIndicator={false}
            >
              {tiles.map((m, i) => (
                <MediaTile
                  key={m.id}
                  media={m}
                  autoFocus={i === 0 && resumeAt === 0}
                  onPress={() => open(m)}
                />
              ))}
              {post.embeds.map((e, i) => (
                <EmbedTile
                  key={e.id}
                  embed={e}
                  autoFocus={tiles.length === 0 && i === 0}
                  onPress={() => setQr(e)}
                />
              ))}
            </ScrollView>
          )}
          {qr ? (
            <View style={styles.qr}>
              <View style={styles.qrCode}>
                <QrCode value={qr.url} size={200} />
              </View>
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={styles.lockedTitle}>
                  {qr.playerUrl
                    ? 'Это видео играет на сайте площадки'
                    : qr.title || 'Ссылка от автора'}
                </Text>
                <Text style={styles.meta}>
                  Наведите камеру телефона на QR-код, чтобы открыть: {qr.url}
                </Text>
              </View>
            </View>
          ) : null}
          {files.length > 0 ? (
            <Text style={styles.meta}>
              📎 Файлы для скачивания ({files.length}):{' '}
              {files.map((f) => f.fileName).join(', ')}. Скачать их можно на
              сайте или в приложении на телефоне.
            </Text>
          ) : null}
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
      label={
        media.kind === 'video'
          ? 'Смотреть видео'
          : media.kind === 'audio'
            ? 'Слушать'
            : 'Открыть фото'
      }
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
        ) : media.kind === 'audio' ? (
          <View style={{ alignItems: 'center', gap: 10 }}>
            <View style={styles.play}>
              <Text style={{ color: '#fff', fontSize: 30 }}>♪</Text>
            </View>
            <Text style={styles.tileNote} numberOfLines={2}>
              {media.fileName.replace(/\.[a-z0-9]{1,5}$/i, '')}
              {media.durationSec
                ? ` · ${formatDuration(media.durationSec)}`
                : ''}
            </Text>
          </View>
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

const PROVIDER: Record<string, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  rutube: 'Rutube',
  link: 'Ссылка',
};

/** Видео YouTube и ссылки: на ТВ встроенного плеера площадки нет, по нажатию показываем QR. */
function EmbedTile({
  embed,
  onPress,
  autoFocus,
}: {
  embed: EmbedView;
  onPress: () => void;
  autoFocus?: boolean;
}) {
  return (
    <Focusable
      onPress={onPress}
      autoFocus={autoFocus}
      label={embed.title || PROVIDER[embed.provider]}
      style={styles.tile}
    >
      {embed.thumbnailUrl ? (
        <Image
          source={embed.thumbnailUrl}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      ) : null}
      <View style={styles.tileInner}>
        <View
          style={[
            styles.play,
            embed.provider === 'youtube' && { backgroundColor: '#ff0033' },
          ]}
        >
          <Text style={{ color: '#fff', fontSize: 28 }}>
            {embed.playerUrl ? '▶' : '🔗'}
          </Text>
        </View>
        <Text style={[styles.tileNote, { color: '#fff' }]} numberOfLines={2}>
          {embed.title || PROVIDER[embed.provider]}
        </Text>
      </View>
    </Focusable>
  );
}

const styles = StyleSheet.create({
  qr: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    padding: 20,
    borderRadius: 18,
    backgroundColor: c.surfaceAlt,
    maxWidth: 820,
  },
  qrCode: { padding: 12, backgroundColor: '#fff', borderRadius: 12 },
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
  resumeRow: { flexDirection: 'row', gap: 16 },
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
