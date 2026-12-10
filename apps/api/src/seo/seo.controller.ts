import { Controller, Get, Header, Inject } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/** Сколько адресов отдаём сайту для sitemap.xml (лимит одного файла sitemap 50 000). */
const MAX_URLS = 20_000;

/**
 * Публичный список страниц для поисковиков: авторы и опубликованные посты.
 * Только то, что и так видно гостю: адрес автора, id поста и даты. Без текста и медиа.
 */
@Controller()
export class SeoController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  @Get('seo/sitemap')
  @Header('Cache-Control', 'public, max-age=600')
  async sitemap() {
    const now = new Date();
    const [creators, posts] = await Promise.all([
      this.db.creatorProfile.findMany({
        where: { deletedAt: null, user: { blockedAt: null } },
        select: { handle: true, updatedAt: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_URLS,
      }),
      this.db.post.findMany({
        where: {
          draft: false,
          hiddenAt: null,
          publishedAt: { lte: now },
          creator: { deletedAt: null },
        },
        select: { id: true, publishedAt: true, updatedAt: true },
        orderBy: { publishedAt: 'desc' },
        take: MAX_URLS,
      }),
    ]);
    return {
      creators: creators.map((c) => ({
        handle: c.handle,
        updatedAt: c.updatedAt.toISOString(),
      })),
      posts: posts.map((p) => ({
        id: p.id,
        updatedAt: (p.updatedAt > p.publishedAt
          ? p.updatedAt
          : p.publishedAt
        ).toISOString(),
      })),
    };
  }
}
