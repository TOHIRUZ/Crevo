import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  type Lang,
  isLang,
  translate,
  type NotificationSettings,
  type PostPushData,
  type PushPlatform,
  type LivePushData,
  type ReplyPushData,
  type HomeworkPushData,
  type MessagePushData,
} from '@crevo/shared';
import { notFound } from '../common/errors.js';
import {
  DAY_MS,
  type Viewer,
  isSubscriptionEntitled,
} from '../domain/access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  PUSH_SENDER,
  type PushMessage,
  type PushSender,
} from './push.sender.js';

/** Посты старше суток (например, опубликованные задним числом) не рассылаем. */
const STALE_MS = DAY_MS;
/** Как часто проверять отложенные посты, у которых наступило время публикации. */
const TICK_MS = 60 * 1000;
/** Заголовок пуша длиннее не нужен: телефон всё равно обрежет. */
const MAX_TEXT = 140;

export type DispatchResult = {
  postId: string;
  status: 'sent' | 'skipped';
  /** Сколько устройств приняли пуш. */
  push: number;
};

const asLang = (x: string): Lang => (isLang(x) ? x : 'ru');

const cut = (text: string) =>
  text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;

/**
 * Пуш-уведомления о новых постах в приложении (Expo Push -> APNs / FCM).
 *
 * Кому: подписчикам с действующей подпиской на автора, у которых включён колокольчик у этой
 * подписки (Subscription.notify) и общий выключатель (User.notifyPush), на все их устройства.
 * Когда: сразу после публикации; для отложенных постов, когда наступило publishedAt
 * (проверка раз в минуту). Post.notifiedAt не даёт разослать один пост дважды.
 * В пуше только имя автора и заголовок: их и так видно без подписки.
 */
@Injectable()
export class NotificationsService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly log = new Logger(NotificationsService.name);
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PUSH_SENDER) private readonly push: PushSender,
  ) {}

  onApplicationBootstrap() {
    // В тестах и в разовых задачах (cron) фоновой проверки нет: её запускают явно.
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.NOTIFY_SCHEDULER === 'off'
    )
      return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.sendDue();
    } catch (err) {
      this.log.error(`Рассылка: ${String(err)}`);
    } finally {
      this.ticking = false;
    }
  }

  // ---------- Рассылка ----------

  /** После сохранения поста: если он уже опубликован, разослать, не задерживая ответ автору. */
  dispatchSoon(postId: string) {
    void this.dispatch(postId).catch((err: unknown) =>
      this.log.error(`Рассылка поста ${postId}: ${String(err)}`),
    );
  }

  /** Опубликованные, но ещё не разосланные посты (в том числе отложенные, чьё время пришло). */
  async sendDue(now = new Date()) {
    const due = await this.db.post.findMany({
      where: {
        notifiedAt: null,
        draft: false,
        hiddenAt: null,
        publishedAt: { lte: now },
      },
      select: { id: true },
      orderBy: { publishedAt: 'asc' },
      take: 50,
    });
    const results: DispatchResult[] = [];
    for (const { id } of due) {
      const r = await this.dispatch(id, now);
      if (r) results.push(r);
    }
    return results;
  }

  async dispatch(
    postId: string,
    now = new Date(),
  ): Promise<DispatchResult | null> {
    const post = await this.db.post.findUnique({
      where: { id: postId },
      include: { creator: true },
    });
    if (
      !post ||
      post.draft ||
      post.hiddenAt ||
      post.notifiedAt ||
      post.publishedAt > now
    )
      return null;
    // Забираем пост себе: параллельный вызов (таймер, второй экземпляр API) получит count 0.
    const claimed = await this.db.post.updateMany({
      where: { id: post.id, notifiedAt: null },
      data: { notifiedAt: now },
    });
    if (claimed.count === 0) return null;
    const skipped: DispatchResult = { postId, status: 'skipped', push: 0 };
    if (post.creator.deletedAt) return skipped;
    if (now.getTime() - post.publishedAt.getTime() > STALE_MS) return skipped;

    const subs = await this.db.subscription.findMany({
      where: {
        creatorId: post.creatorId,
        notify: true,
        status: { not: 'expired' },
        subscriber: {
          deletedAt: null,
          notifyPush: true,
          id: { not: post.creator.userId },
        },
      },
      include: {
        subscriber: {
          select: { pushDevices: { select: { token: true, lang: true } } },
        },
      },
    });
    const data: PostPushData = { type: 'new_post', postId: post.id };
    const messages: PushMessage[] = subs
      .filter((s) => isSubscriptionEntitled({ ...s, tierLevel: 0 }, now))
      .flatMap((s) =>
        s.subscriber.pushDevices.map((d) => ({
          to: d.token,
          title: cut(post.creator.displayName),
          body: cut(
            translate(
              asLang(d.lang),
              'Новый пост: {0}',
              post.title || translate(asLang(d.lang), 'без названия'),
            ),
          ),
          data,
          sound: 'default' as const,
          channelId: 'new-posts',
        })),
      );
    const pushed = await this.sendAll(messages);
    return { postId, status: 'sent', push: pushed };
  }

  /**
   * Автор вышел в эфир: пуш тем же подписчикам, что и о новых постах (колокольчик + общий выключатель).
   * LiveStream.notifiedAt не даёт разослать дважды (переподключение OBS, второй экземпляр API).
   */
  async dispatchLive(liveId: string, now = new Date()) {
    const claimed = await this.db.liveStream.updateMany({
      where: { id: liveId, notifiedAt: null, status: 'live', hiddenAt: null },
      data: { notifiedAt: now },
    });
    if (claimed.count === 0) return 0;
    const live = await this.db.liveStream.findUniqueOrThrow({
      where: { id: liveId },
      include: { creator: true },
    });
    if (live.creator.deletedAt) return 0;
    const subs = await this.db.subscription.findMany({
      where: {
        creatorId: live.creatorId,
        notify: true,
        status: { not: 'expired' },
        subscriber: {
          deletedAt: null,
          notifyPush: true,
          id: { not: live.creator.userId },
        },
      },
      include: {
        subscriber: {
          select: { pushDevices: { select: { token: true, lang: true } } },
        },
      },
    });
    const data: LivePushData = { type: 'live', liveId };
    return this.sendAll(
      subs
        .filter((s) => isSubscriptionEntitled({ ...s, tierLevel: 0 }, now))
        .flatMap((s) =>
          s.subscriber.pushDevices.map((d) => ({
            to: d.token,
            title: cut(
              translate(
                asLang(d.lang),
                '{0} в прямом эфире',
                live.creator.displayName,
              ),
            ),
            body: cut(live.title),
            data,
            sound: 'default' as const,
            channelId: 'new-posts',
          })),
        ),
    );
  }

  liveSoon(liveId: string) {
    void this.dispatchLive(liveId).catch((err: unknown) =>
      this.log.error(`Пуш об эфире ${liveId}: ${String(err)}`),
    );
  }

  /** Пуш тому, кому ответили на комментарий. Колокольчики авторов тут ни при чём, только общий выключатель. */
  replySoon(reply: {
    toUserId: string;
    fromName: string;
    postId: string;
    commentId: string;
    body: string;
  }) {
    void this.sendReply(reply).catch((err: unknown) =>
      this.log.error(`Пуш об ответе: ${String(err)}`),
    );
  }

  async sendReply(reply: {
    toUserId: string;
    fromName: string;
    postId: string;
    commentId: string;
    body: string;
  }) {
    const user = await this.db.user.findUnique({
      where: { id: reply.toUserId },
      select: {
        notifyPush: true,
        deletedAt: true,
        pushDevices: { select: { token: true, lang: true } },
      },
    });
    if (!user || user.deletedAt || !user.notifyPush) return 0;
    const data: ReplyPushData = {
      type: 'comment_reply',
      postId: reply.postId,
      commentId: reply.commentId,
    };
    return this.sendAll(
      user.pushDevices.map((d) => ({
        to: d.token,
        title: cut(
          translate(
            asLang(d.lang),
            '{0} ответил(а) на ваш комментарий',
            reply.fromName,
          ),
        ),
        body: cut(reply.body),
        data,
        sound: 'default' as const,
        channelId: 'new-posts',
      })),
    );
  }

  /** Пуш ученику: автор проверил домашнее задание. Ошибка не мешает проверке. */
  homeworkReviewedSoon(review: {
    toUserId: string;
    lessonId: string;
    lessonTitle: string;
    status: 'accepted' | 'returned';
  }) {
    void this.sendHomeworkReviewed(review).catch((err: unknown) =>
      this.log.error(`Пуш о проверке ДЗ: ${String(err)}`),
    );
  }

  async sendHomeworkReviewed(review: {
    toUserId: string;
    lessonId: string;
    lessonTitle: string;
    status: 'accepted' | 'returned';
  }) {
    const user = await this.db.user.findUnique({
      where: { id: review.toUserId },
      select: {
        notifyPush: true,
        deletedAt: true,
        pushDevices: { select: { token: true, lang: true } },
      },
    });
    if (!user || user.deletedAt || !user.notifyPush) return 0;
    const data: HomeworkPushData = {
      type: 'homework_reviewed',
      lessonId: review.lessonId,
      status: review.status,
    };
    return this.sendAll(
      user.pushDevices.map((d) => ({
        to: d.token,
        title: cut(
          translate(
            asLang(d.lang),
            review.status === 'accepted'
              ? 'Домашнее задание принято'
              : 'Домашнее задание вернули на доработку',
          ),
        ),
        body: cut(review.lessonTitle),
        data,
        sound: 'default' as const,
        channelId: 'new-posts',
      })),
    );
  }

  /** Пуш о личном сообщении или рассылке (contentId). Отправитель ответа не ждёт. */
  messageSoon(contentId: string) {
    void this.sendMessage(contentId).catch((err: unknown) =>
      this.log.error(`Пуш о сообщении ${contentId}: ${String(err)}`),
    );
  }

  /**
   * Всем получателям сообщения, кроме отключивших пуши в переписке или совсем. Рассылка
   * учитывает ещё и колокольчик у подписки. Текст платного сообщения в пуш не попадает.
   */
  async sendMessage(contentId: string) {
    const content = await this.db.messageContent.findUnique({
      where: { id: contentId },
      include: {
        creator: true,
        sender: { select: { displayName: true } },
        messages: {
          where: { deletedAt: null },
          select: {
            conversation: {
              include: { creator: { select: { userId: true } } },
            },
          },
        },
      },
    });
    if (!content) return 0;
    const fromCreator = Boolean(content.creatorId);
    const conversationByUser = new Map<string, string>();
    for (const { conversation: c } of content.messages) {
      if (fromCreator ? c.userMuted : c.creatorMuted) continue;
      conversationByUser.set(fromCreator ? c.userId : c.creator.userId, c.id);
    }
    const quiet = content.isBroadcast
      ? await this.db.subscription.findMany({
          where: { creatorId: content.creatorId!, notify: false },
          select: { subscriberId: true },
        })
      : [];
    for (const s of quiet) conversationByUser.delete(s.subscriberId);
    if (conversationByUser.size === 0) return 0;

    const devices = await this.db.pushDevice.findMany({
      where: {
        user: {
          notifyPush: true,
          deletedAt: null,
          blockedAt: null,
          // Получателей рассылки могут быть тысячи: отбираем по переписке, не списком id.
          ...(content.isBroadcast
            ? { conversations: { some: { creatorId: content.creatorId! } } }
            : { id: { in: [...conversationByUser.keys()] } }),
        },
      },
      select: { token: true, lang: true, userId: true },
    });
    const title = content.creator?.displayName ?? content.sender.displayName;
    return this.sendAll(
      devices.flatMap((d) => {
        const conversationId = conversationByUser.get(d.userId);
        if (!conversationId) return [];
        const lang = asLang(d.lang);
        const data: MessagePushData = { type: 'message', conversationId };
        const text = content.priceTiyin
          ? content.teaser || translate(lang, 'Закрытое сообщение')
          : content.text || translate(lang, 'Прислал(а) файл');
        return [
          {
            to: d.token,
            title: cut(title),
            body: cut(text),
            data,
            sound: 'default' as const,
            channelId: 'new-posts',
          },
        ];
      }),
    );
  }

  /** Отправить и убрать токены удалённых приложений. Возвращает, сколько устройств приняли. */
  private async sendAll(messages: PushMessage[]) {
    if (messages.length === 0) return 0;
    const tickets = await this.push.send(messages);
    let pushed = 0;
    const dead: string[] = [];
    tickets.forEach((t, i) => {
      if (t.status === 'ok') pushed++;
      else if (t.details?.error === 'DeviceNotRegistered')
        dead.push(messages[i].to);
      else this.log.warn(`Пуш: ${t.message ?? 'ошибка'}`);
    });
    // Приложение удалили или запретили уведомления: токен больше не нужен.
    if (dead.length)
      await this.db.pushDevice.deleteMany({ where: { token: { in: dead } } });
    return pushed;
  }

  // ---------- Настройки ----------

  async settings(
    viewer: Viewer,
    now = new Date(),
  ): Promise<NotificationSettings> {
    const [user, subs] = await Promise.all([
      this.db.user.findUniqueOrThrow({
        where: { id: viewer.userId },
        select: { notifyPush: true, _count: { select: { pushDevices: true } } },
      }),
      this.db.subscription.findMany({
        where: {
          subscriberId: viewer.userId,
          status: { not: 'expired' },
          creator: { deletedAt: null },
        },
        include: {
          creator: {
            select: {
              id: true,
              handle: true,
              displayName: true,
              avatarUrl: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      push: { enabled: user.notifyPush, devices: user._count.pushDevices },
      creators: subs
        .filter((s) => isSubscriptionEntitled({ ...s, tierLevel: 0 }, now))
        .map((s) => ({
          creatorId: s.creator.id,
          handle: s.creator.handle,
          displayName: s.creator.displayName,
          avatarUrl: s.creator.avatarUrl,
          enabled: s.notify,
        })),
    };
  }

  async update(viewer: Viewer, push: boolean) {
    await this.db.user.update({
      where: { id: viewer.userId },
      data: { notifyPush: push },
    });
    return this.settings(viewer);
  }

  async setCreatorNotify(viewer: Viewer, creatorId: string, enabled: boolean) {
    const res = await this.db.subscription.updateMany({
      where: { subscriberId: viewer.userId, creatorId },
      data: { notify: enabled },
    });
    if (res.count === 0) throw notFound('Подписка');
    return { creatorId, enabled };
  }

  // ---------- Устройства ----------

  /** Токен мог принадлежать другому аккаунту на этом телефоне: переносим на текущего. */
  async registerDevice(
    viewer: Viewer,
    token: string,
    platform: PushPlatform,
    lang: Lang = 'ru',
  ) {
    await this.db.pushDevice.upsert({
      where: { token },
      create: { token, platform, lang, userId: viewer.userId },
      update: {
        userId: viewer.userId,
        platform,
        lang,
        lastSeenAt: new Date(),
      },
    });
    return { ok: true };
  }

  async unregisterDevice(viewer: Viewer, token: string) {
    await this.db.pushDevice.deleteMany({
      where: { token, userId: viewer.userId },
    });
    return { ok: true };
  }
}
