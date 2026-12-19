import { absoluteMediaUrl, getCourseSeo, SITE_URL } from '../../../../lib/seo';

/**
 * Обложка курса для превью в Telegram, соцсетях и поиске: постоянный адрес, который
 * перенаправляет на свежую подписанную ссылку (подпись живёт несколько часов).
 * Нет обложки: аватар автора или логотип.
 */
export async function GET(
  _req: Request,
  { params }: RouteContext<'/og/c/[id]'>,
) {
  const { id } = await params;
  const course = await getCourseSeo(id);
  const target =
    absoluteMediaUrl(course?.cover?.url) ??
    absoluteMediaUrl(course?.creator.avatarUrl) ??
    `${SITE_URL}/og.jpg`;
  return new Response(null, {
    status: 302,
    headers: { Location: target, 'Cache-Control': 'public, max-age=600' },
  });
}
