import { Controller, Get, Header, Inject } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/** Сколько адресов отдаём сайту для sitemap.xml (лимит одного файла sitemap 50 000). */
const MAX_URLS = 20_000;

/**
 * Публичный список страниц для поисковиков: авторы, опубликованные посты, курсы,
 * их пробные уроки (открыты всем) и эфиры, которые идут сейчас или анонсированы.
 * Только то, что и так видно гостю: адреса, id и даты. Без текста и медиа.
 */
@Controller()
export class SeoController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  @Get('seo/sitemap')
  @Header('Cache-Control', 'public, max-age=600')
  async sitemap() {
    const now = new Date();
    const activeCreator = { deletedAt: null, user: { blockedAt: null } };
    const publishedCourse = {
      draft: false,
      hiddenAt: null,
      creator: activeCreator,
    };
    const [creators, posts, courses, lessons, lives] = await Promise.all([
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
      this.db.course.findMany({
        where: publishedCourse,
        select: { id: true, updatedAt: true },
        orderBy: { publishedAt: 'desc' },
        take: MAX_URLS,
      }),
      // Закрытый урок гость видит только по названию: в sitemap только открытые
      // всем (пробные и уроки бесплатных курсов).
      this.db.courseLesson.findMany({
        where: {
          course: publishedCourse,
          OR: [{ isPreview: true }, { course: { access: 'free' } }],
        },
        select: { id: true, updatedAt: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_URLS,
      }),
      // Закончившийся эфир не индексируем: его запись становится обычным постом.
      this.db.liveStream.findMany({
        where: {
          status: { in: ['live', 'scheduled'] },
          hiddenAt: null,
          creator: activeCreator,
        },
        select: { id: true, updatedAt: true },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
    ]);
    const dated = (r: { id: string; updatedAt: Date }) => ({
      id: r.id,
      updatedAt: r.updatedAt.toISOString(),
    });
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
      courses: courses.map(dated),
      lessons: lessons.map(dated),
      lives: lives.map(dated),
    };
  }
}
