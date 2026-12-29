// Почта поддержки: письма на support@crevo.uz складываются в переписки, админы отвечают с того же адреса.
import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type {
  MailComposeInput,
  MailState,
  MailThreadDetail,
  MailUpdateInput,
} from '@crevo/shared';
import { ApiError, conflict, forbidden, notFound } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import { Prisma } from '../generated/prisma/client.js';
import { publicApiUrl } from '../media/media.config.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../media/storage.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  baseSubject,
  clean,
  header,
  htmlToText,
  isReplySubject,
  messageIds,
  parseAddress,
  preview,
  textToHtml,
} from './parse.js';
import {
  type InboundEmail,
  MAIL_PROVIDER,
  MailRejectedError,
  type MailProvider,
  verifyResendWebhook,
} from './resend.js';

export interface ResendEvent {
  type?: string;
  data?: {
    email_id?: string;
    message_id?: string;
    bounce?: { message?: string };
    failed?: { reason?: string };
    suppressed?: { message?: string };
  };
}

const PAGE_SIZE = 50;
/** Сколько последних писем проверяет кнопка «Проверить почту». */
const SYNC_LIMIT = 100;
/** HTML больше этого не храним: останется текст письма. */
const MAX_HTML = 5_000_000;
const MAX_TEXT = 500_000;
/** Ответ без заголовков переписки приклеиваем по теме, только если она свежая. */
const SUBJECT_MATCH_DAYS = 30;
/** «Отправляется» дольше минуты: процесс прервался, можно повторить. */
const STUCK_MS = 60_000;
const ATTACHMENT_URL_TTL_SEC = 10 * 60;

@Injectable()
export class MailService implements OnApplicationBootstrap {
  private readonly log = new Logger(MailService.name);
  private readonly address =
    process.env.MAIL_FROM?.trim().toLowerCase() || 'support@crevo.uz';
  private secret = process.env.RESEND_WEBHOOK_SECRET?.trim() || null;
  private secretLoading: Promise<void> | null = null;

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(MAIL_PROVIDER) private readonly provider: MailProvider | null,
  ) {}

  /** Не ждём: недоступный Resend не должен задерживать запуск API. */
  onApplicationBootstrap() {
    void this.loadSecret();
  }

  /** Секрет вебхука из переменной, иначе создаём вебхук сами и берём его секрет. */
  private loadSecret() {
    const { provider } = this;
    const base = publicApiUrl();
    if (this.secret || !provider || !base.startsWith('https://')) {
      return Promise.resolve();
    }
    this.secretLoading ??= provider
      .ensureWebhook(`${base}/webhooks/resend`)
      .then((secret) => {
        this.secret = secret;
      })
      .catch((err: unknown) =>
        this.log.warn(`Вебхук Resend не настроен: ${String(err)}`),
      )
      .finally(() => {
        this.secretLoading = null;
      });
    return this.secretLoading;
  }

  private need() {
    if (!this.provider) {
      throw new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'mail_not_configured');
    }
    return this.provider;
  }

  async state(): Promise<MailState> {
    return {
      address: this.address,
      configured: this.provider !== null,
      webhook: this.secret !== null,
      unread: await this.db.mailThread.count({
        where: { unread: true, status: 'open' },
      }),
    };
  }

  // ---------- Приём ----------

  async checkWebhook(
    rawBody: Buffer | undefined,
    headers: { id?: string; timestamp?: string; signature?: string },
  ) {
    if (!this.provider) throw notFound('Вебхук');
    if (!this.secret) await this.loadSecret();
    if (
      !this.secret ||
      !rawBody ||
      !verifyResendWebhook(this.secret, rawBody, headers)
    ) {
      throw forbidden('bad_signature');
    }
  }

  /** Ошибка здесь вернёт 500, и Resend пришлёт событие ещё раз. */
  async handleEvent(event: ResendEvent) {
    const id = event.data?.email_id;
    if (!id) return;
    const d = event.data;
    switch (event.type) {
      case 'email.received':
        await this.receive(id);
        return;
      case 'email.delivered':
        // Поздняя «доставка» не должна затирать возврат.
        await this.db.mailMessage.updateMany({
          where: { providerId: id, status: { in: ['sending', 'sent'] } },
          data: { status: 'delivered', error: null },
        });
        break;
      case 'email.bounced':
        await this.markFailed(id, 'bounced', d?.bounce?.message);
        break;
      case 'email.failed':
        await this.markFailed(id, 'failed', d?.failed?.reason);
        break;
      case 'email.suppressed':
        await this.markFailed(id, 'bounced', d?.suppressed?.message);
        break;
      default:
        return;
    }
    // Настоящий Message-ID исходящего знает только почтовый сервер: по нему найдём ответ.
    if (d?.message_id) {
      await this.db.mailMessage.updateMany({
        where: { providerId: id, direction: 'outbound' },
        data: { messageId: d.message_id },
      });
    }
  }

  /** Письмо не дошло: отмечаем переписку непрочитанной, чтобы это заметили. */
  private async markFailed(
    providerId: string,
    status: 'failed' | 'bounced',
    error?: string,
  ) {
    const where = { providerId, direction: 'outbound' as const };
    await this.db.$transaction([
      this.db.mailMessage.updateMany({
        where,
        data: { status, error: clean(error).slice(0, 500) || null },
      }),
      this.db.mailThread.updateMany({
        where: { messages: { some: where } },
        data: { unread: true },
      }),
    ]);
  }

  /** Кнопка «Проверить почту»: забирает последние письма, которых ещё нет в базе. */
  async sync() {
    const provider = this.need();
    if (!this.secret) await this.loadSecret();
    let ids: string[];
    try {
      ids = (await provider.listInbound(SYNC_LIMIT)).map((m) => m.id);
    } catch (err) {
      this.log.warn(`Проверка почты: ${String(err)}`);
      throw new ApiError(HttpStatus.BAD_GATEWAY, 'mail_provider_error');
    }
    const known = await this.knownIds(ids);
    let added = 0;
    let failed = 0;
    // От старых к новым, чтобы ответы легли в уже созданные переписки.
    for (const id of ids.reverse()) {
      if (known.has(id)) continue;
      try {
        if (await this.receive(id)) added++;
      } catch (err) {
        failed++;
        this.log.warn(`Письмо ${id} не загружено: ${String(err)}`);
      }
    }
    return { added, failed };
  }

  private async knownIds(ids: string[]) {
    const where = { providerId: { in: ids } };
    const [have, deleted] = await Promise.all([
      this.db.mailMessage.findMany({ where, select: { providerId: true } }),
      this.db.mailDeleted.findMany({ where }),
    ]);
    return new Set([...have, ...deleted].map((m) => m.providerId));
  }

  /** Сохраняет письмо. false: оно уже есть или удалено админом. */
  private async receive(providerId: string): Promise<boolean> {
    const provider = this.need();
    if ((await this.knownIds([providerId])).size) return false;
    const mail = await provider.getInbound(providerId);
    let messageId: string;
    try {
      messageId = await this.save(providerId, mail);
    } catch (err) {
      // Вебхук и «Проверить почту» принесли одно письмо одновременно.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        return false;
      }
      throw err;
    }
    // Файлы не задерживают ответ вебхуку; не скопированные скачаем при открытии.
    void this.copyAttachments(messageId);
    return true;
  }

  private async save(providerId: string, mail: InboundEmail) {
    // Resend отдаёт в from только адрес; имя отправителя остаётся в заголовке.
    const bare = parseAddress(mail.from);
    const full = parseAddress(header(mail.headers, 'from') ?? mail.from);
    const from = {
      email: bare.email,
      name: bare.name ?? (full.email === bare.email ? full.name : null),
    };
    const subject = clean(mail.subject)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);
    const rawHtml = clean(mail.html);
    const html = rawHtml && rawHtml.length <= MAX_HTML ? rawHtml : null;
    const text = (clean(mail.text).trim() || htmlToText(rawHtml)).slice(
      0,
      MAX_TEXT,
    );
    const replyTo = mail.reply_to?.[0]
      ? parseAddress(mail.reply_to[0]).email
      : null;
    const received = new Date(mail.created_at);
    const at = Number.isNaN(received.getTime()) ? new Date() : received;
    const threadId = await this.findThread(from.email, subject, mail);

    return this.db.$transaction(async (tx) => {
      const summary = {
        preview: preview(text),
        lastDirection: 'inbound' as const,
        lastMessageAt: at,
      };
      let thread = threadId
        ? await tx.mailThread.findUnique({ where: { id: threadId } })
        : null;
      if (thread) {
        await tx.mailThread.update({
          where: { id: thread.id },
          data: {
            unread: true,
            ...(from.name ? { contactName: from.name } : {}),
            // Новое письмо возвращает закрытую переписку во входящие, спам остаётся спамом.
            ...(thread.status === 'closed' ? { status: 'open' } : {}),
            ...(at >= thread.lastMessageAt ? summary : {}),
          },
        });
      } else {
        thread = await tx.mailThread.create({
          data: {
            subject,
            contactEmail: from.email,
            contactName: from.name,
            unread: true,
            ...summary,
          },
        });
      }
      const message = await tx.mailMessage.create({
        data: {
          threadId: thread.id,
          direction: 'inbound',
          status: 'received',
          providerId,
          messageId: clean(mail.message_id).trim() || null,
          fromEmail: from.email,
          fromName: from.name,
          replyTo: replyTo && replyTo !== from.email ? replyTo : null,
          to: mail.to.map((x) => parseAddress(x).email),
          cc: (mail.cc ?? []).map((x) => parseAddress(x).email),
          subject,
          text,
          html,
          suspicious: mail.authentication?.dmarc === 'fail',
          createdAt: at,
          attachments: {
            create: (mail.attachments ?? []).map((f) => ({
              providerId: f.id,
              fileName: clean(f.filename).slice(0, 200) || 'file',
              contentType: clean(f.content_type) || 'application/octet-stream',
              sizeBytes: f.size ?? 0,
            })),
          },
        },
      });
      return message.id;
    });
  }

  /**
   * Переписка для входящего письма: по Message-ID из заголовков, иначе по теме с «Re:».
   * Адрес обязан совпасть, чтобы посторонний не попал в чужую переписку.
   */
  private async findThread(
    contactEmail: string,
    subject: string,
    mail: InboundEmail,
  ) {
    const ids = messageIds(
      header(mail.headers, 'in-reply-to'),
      header(mail.headers, 'references'),
    );
    if (ids.length) {
      const m = await this.db.mailMessage.findFirst({
        where: {
          messageId: { in: ids },
          thread: {
            OR: [
              { contactEmail },
              // Ответ с адреса из Reply-To, на который мы писали.
              {
                messages: {
                  some: { direction: 'outbound', to: { has: contactEmail } },
                },
              },
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        select: { threadId: true },
      });
      if (m) return m.threadId;
    }
    if (!isReplySubject(subject)) return null;
    const recent = await this.db.mailThread.findMany({
      where: {
        contactEmail,
        lastMessageAt: {
          gte: new Date(Date.now() - SUBJECT_MATCH_DAYS * 86_400_000),
        },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 50,
      select: { id: true, subject: true },
    });
    const base = baseSubject(subject).toLowerCase();
    return (
      recent.find((t) => baseSubject(t.subject).toLowerCase() === base)?.id ??
      null
    );
  }

  // ---------- Вложения ----------

  private async copyAttachments(messageId: string) {
    try {
      const files = await this.db.mailAttachment.findMany({
        where: { messageId, storageKey: null },
        select: { id: true },
      });
      for (const f of files) await this.copyAttachment(f.id);
    } catch (err) {
      this.log.warn(`Вложения письма ${messageId}: ${String(err)}`);
    }
  }

  private async copyAttachment(id: string) {
    const file = await this.db.mailAttachment.findUnique({
      where: { id },
      include: { message: { select: { providerId: true } } },
    });
    if (!file) throw notFound('Файл');
    if (file.storageKey) return file.storageKey;
    const body = await this.need().downloadAttachment(
      file.message.providerId ?? '',
      file.providerId,
    );
    const key = `mail/${file.messageId}/${file.id}`;
    await this.storage.put(key, body, 'application/octet-stream');
    const { count } = await this.db.mailAttachment.updateMany({
      where: { id },
      data: { storageKey: key, sizeBytes: body.length },
    });
    // Переписку удалили, пока файл качался.
    if (!count) await this.storage.delete(key);
    return key;
  }

  /** Ссылка на скачивание: файл всегда скачивается, а не открывается в браузере. */
  async attachmentUrl(id: string) {
    const file = await this.db.mailAttachment.findUnique({ where: { id } });
    if (!file) throw notFound('Файл');
    let key = file.storageKey;
    if (!key) {
      try {
        key = await this.copyAttachment(id);
      } catch (err) {
        this.log.warn(`Вложение ${id}: ${String(err)}`);
        throw new ApiError(HttpStatus.BAD_GATEWAY, 'mail_attachment_failed');
      }
    }
    return {
      url: await this.storage.presignGet(
        key,
        ATTACHMENT_URL_TTL_SEC,
        file.fileName,
      ),
    };
  }

  // ---------- Список и переписка ----------

  async threads(f: { q?: string; folder?: string; page?: string }) {
    const page = Math.max(Math.floor(Number(f.page)) || 1, 1);
    const q = f.q?.trim().slice(0, 100);
    const has = (s: string) => ({ contains: s, mode: 'insensitive' as const });
    const where: Prisma.MailThreadWhereInput = {
      ...(f.folder === 'closed' || f.folder === 'spam'
        ? { status: f.folder }
        : f.folder === 'all'
          ? {}
          : { status: 'open' }),
      ...(q
        ? {
            OR: [
              { subject: has(q) },
              { contactEmail: has(q) },
              { contactName: has(q) },
              { messages: { some: { text: has(q) } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.mailThread.findMany({
        where,
        orderBy: { lastMessageAt: 'desc' },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: { _count: { select: { messages: true } } },
      }),
      this.db.mailThread.count({ where }),
    ]);
    return {
      items: rows.map(({ _count, ...t }) => ({
        ...t,
        messages: _count.messages,
      })),
      total,
      page,
      pageSize: PAGE_SIZE,
      pages: Math.max(Math.ceil(total / PAGE_SIZE), 1),
    };
  }

  async thread(id: string) {
    const t = await this.db.mailThread.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            sentBy: { select: { displayName: true, email: true } },
            attachments: {
              select: {
                id: true,
                fileName: true,
                contentType: true,
                sizeBytes: true,
              },
            },
          },
        },
      },
    });
    if (!t) throw notFound('Переписка');
    const user = await this.db.user.findFirst({
      where: { email: t.contactEmail, deletedAt: null },
      select: { id: true, displayName: true },
    });
    const view = {
      id: t.id,
      subject: t.subject,
      contactEmail: t.contactEmail,
      contactName: t.contactName,
      status: t.status,
      unread: t.unread,
      lastMessageAt: t.lastMessageAt,
      replyTo: this.replyAddress(t),
      user,
      messages: t.messages.map((m) => ({
        id: m.id,
        direction: m.direction,
        status: m.status,
        fromEmail: m.fromEmail,
        fromName: m.fromName,
        to: m.to,
        cc: m.cc,
        subject: m.subject,
        text: m.text,
        html: m.html,
        suspicious: m.suspicious,
        error: m.error,
        sentBy: m.sentBy ? m.sentBy.displayName || m.sentBy.email : null,
        createdAt: m.createdAt,
        attachments: m.attachments,
      })),
    };
    // Даты уходят в JSON строками, как описано в MailThreadDetail.
    return view satisfies Dated<MailThreadDetail>;
  }

  private replyAddress(t: {
    contactEmail: string;
    messages: { direction: string; replyTo: string | null }[];
  }) {
    const last = t.messages.findLast((m) => m.direction === 'inbound');
    return last?.replyTo ?? t.contactEmail;
  }

  async update(id: string, body: MailUpdateInput) {
    const { count } = await this.db.mailThread.updateMany({
      where: { id },
      data: { status: body.status, unread: body.unread },
    });
    if (!count) throw notFound('Переписка');
    return { ok: true };
  }

  async remove(viewer: Viewer, id: string) {
    const t = await this.db.mailThread.findUnique({
      where: { id },
      include: {
        messages: {
          select: {
            direction: true,
            providerId: true,
            attachments: { select: { storageKey: true } },
          },
        },
      },
    });
    if (!t) throw notFound('Переписка');
    await this.db.$transaction([
      this.db.mailDeleted.createMany({
        data: t.messages.flatMap((m) =>
          m.direction === 'inbound' && m.providerId
            ? [{ providerId: m.providerId }]
            : [],
        ),
        skipDuplicates: true,
      }),
      this.db.mailThread.delete({ where: { id } }),
      this.logAction(viewer, 'delete_mail', id, t.contactEmail),
    ]);
    for (const { storageKey } of t.messages.flatMap((m) => m.attachments)) {
      if (!storageKey) continue;
      await this.storage
        .delete(storageKey)
        .catch((err: unknown) =>
          this.log.warn(`Файл ${storageKey} не удалён: ${String(err)}`),
        );
    }
    return { ok: true };
  }

  private logAction(
    viewer: Viewer,
    action: string,
    threadId: string,
    note: string,
  ) {
    return this.db.adminAction.create({
      data: {
        adminId: viewer.userId,
        action,
        targetType: 'mail',
        targetId: threadId,
        note,
      },
    });
  }

  // ---------- Отправка ----------

  async compose(viewer: Viewer, input: MailComposeInput) {
    this.need();
    const thread = await this.db.mailThread.create({
      data: {
        subject: input.subject,
        contactEmail: input.to,
        preview: preview(input.text),
        lastDirection: 'outbound',
        lastMessageAt: new Date(),
      },
    });
    await this.deliver(viewer, thread.id, input.to, input.subject, input.text);
    return { id: thread.id };
  }

  async reply(viewer: Viewer, threadId: string, text: string) {
    this.need();
    const t = await this.db.mailThread.findUnique({
      where: { id: threadId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          select: { direction: true, replyTo: true },
        },
      },
    });
    if (!t) throw notFound('Переписка');
    const base = baseSubject(t.subject);
    await this.deliver(viewer, t.id, this.replyAddress(t), `Re: ${base}`, text);
    return { id: t.id };
  }

  private async deliver(
    viewer: Viewer,
    threadId: string,
    to: string,
    subject: string,
    text: string,
  ) {
    const now = new Date();
    const [message] = await this.db.$transaction([
      this.db.mailMessage.create({
        data: {
          threadId,
          direction: 'outbound',
          status: 'sending',
          fromEmail: this.address,
          to: [to],
          subject,
          text,
          sentById: viewer.userId,
          createdAt: now,
        },
      }),
      this.db.mailThread.update({
        where: { id: threadId },
        data: {
          unread: false,
          preview: preview(text),
          lastDirection: 'outbound',
          lastMessageAt: now,
        },
      }),
      this.logAction(viewer, 'send_mail', threadId, to),
    ]);
    await this.send(message.id);
  }

  async retry(id: string) {
    this.need();
    // Условие в самом UPDATE: два нажатия подряд не запустят две отправки.
    const { count } = await this.db.mailMessage.updateMany({
      where: {
        id,
        direction: 'outbound',
        providerId: null,
        OR: [
          { status: 'failed' },
          {
            status: 'sending',
            updatedAt: { lt: new Date(Date.now() - STUCK_MS) },
          },
        ],
      },
      data: { status: 'sending', error: null },
    });
    if (!count) throw conflict('mail_not_retryable');
    const m = await this.send(id);
    return { id: m.threadId };
  }

  /**
   * Отправка сохранённого письма. Ошибка не бросается: письмо остаётся в переписке
   * со статусом failed и кнопкой «Повторить», текст не теряется.
   */
  private async send(id: string) {
    const m = await this.db.mailMessage.findUniqueOrThrow({
      where: { id },
      include: {
        thread: {
          include: {
            messages: {
              where: { messageId: { not: null } },
              orderBy: { createdAt: 'asc' },
              select: { messageId: true, direction: true, createdAt: true },
            },
          },
        },
      },
    });
    // Только письма до этого: при повторе содержимое должно совпасть с первой попыткой.
    const earlier = m.thread.messages.filter((x) => x.createdAt < m.createdAt);
    const refs = earlier.flatMap((x) => messageIds(x.messageId ?? ''));
    const parent = earlier.findLast(
      (x) => x.direction === 'inbound',
    )?.messageId;
    const parentId = messageIds(parent ?? '')[0] ?? refs.at(-1);
    try {
      const sent = await this.need().send(
        {
          from: `Crevo <${this.address}>`,
          to: m.to[0],
          subject: m.subject,
          text: m.text,
          html: textToHtml(m.text),
          headers: parentId
            ? { 'In-Reply-To': parentId, References: refs.slice(-20).join(' ') }
            : {},
        },
        `crevo-mail-${m.id}`,
      );
      return await this.db.mailMessage.update({
        where: { id },
        data: { status: 'sent', providerId: sent.id, error: null },
      });
    } catch (err) {
      this.log.warn(`Письмо ${id} не отправлено: ${String(err)}`);
      return this.db.mailMessage.update({
        where: { id },
        data: {
          status: 'failed',
          error:
            err instanceof MailRejectedError ? err.message.slice(0, 500) : null,
        },
      });
    }
  }
}

/** Тот же тип, но даты ещё объекты Date (до превращения в JSON). */
type Dated<T> = {
  [K in keyof T]: K extends 'createdAt' | 'lastMessageAt'
    ? Date
    : T[K] extends (infer U)[]
      ? U extends object
        ? Dated<U>[]
        : T[K]
      : T[K];
};
