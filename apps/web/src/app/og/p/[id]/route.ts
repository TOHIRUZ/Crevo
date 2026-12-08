import { absoluteMediaUrl, getPostSeo, SITE_URL } from '../../../../lib/seo';

/**
 * Картинка поста для превью в Telegram, соцсетях и поиске: постоянный адрес, который
 * перенаправляет на свежую подписанную ссылку обложки (подпись живёт несколько часов).
 * Берём данные как гость: у закрытого поста это только обложка от автора, кадры
 * и фото из самого поста сюда не попадают. Нет обложки: аватар автора или логотип.
 */
export async function GET(
  _req: Request,
  { params }: RouteContext<'/og/p/[id]'>,
) {
  const { id } = await params;
  const post = await getPostSeo(id);
  const target =
    absoluteMediaUrl(post?.cover?.url) ??
    absoluteMediaUrl(post?.creator.avatarUrl) ??
    `${SITE_URL}/og.jpg`;
  return new Response(null, {
    status: 302,
    headers: { Location: target, 'Cache-Control': 'public, max-age=600' },
  });
}
