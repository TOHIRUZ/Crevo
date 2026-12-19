import {
  type EmbedInput,
  type EmbedView,
  embedPlayerUrl,
  embedThumbnailUrl,
  parseEmbedUrl,
} from '@crevo/shared';
import { badRequest } from '../common/errors.js';
import type { PostEmbed, Prisma } from '../generated/prisma/client.js';

/** Ссылки в ответе API: адрес плеера считаем на лету, чтобы его можно было поменять без миграции. */
export function embedView(e: PostEmbed): EmbedView {
  return {
    id: e.id,
    provider: e.provider,
    url: e.url,
    externalId: e.externalId,
    startSec: e.startSec,
    title: e.title,
    playerUrl: embedPlayerUrl(e),
    thumbnailUrl: embedThumbnailUrl(e),
  };
}

/** Проверяет ссылки автора заранее, чтобы ошибка пришла до записи поста. */
export function parseEmbeds(input: EmbedInput[]) {
  return input.map((e, i) => {
    const parsed = parseEmbedUrl(e.url);
    if (!parsed) {
      throw badRequest(
        'invalid_embed',
        `embeds[${i}]: это не ссылка http(s): ${e.url.slice(0, 100)}`,
      );
    }
    return { ...parsed, title: e.title ?? '' };
  });
}

/** Заменяет ссылки поста целиком, в заданном порядке. */
export async function replaceEmbeds(
  tx: Prisma.TransactionClient,
  postId: string,
  embeds: ReturnType<typeof parseEmbeds>,
) {
  await tx.postEmbed.deleteMany({ where: { postId } });
  if (embeds.length) {
    await tx.postEmbed.createMany({
      data: embeds.map((e, position) => ({ ...e, postId, position })),
    });
  }
}
