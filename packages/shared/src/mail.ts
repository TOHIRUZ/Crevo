import { z } from 'zod';

// Почта поддержки (support@crevo.uz) в админке.

export const MAIL_FOLDERS = ['open', 'closed', 'spam', 'all'] as const;
export type MailFolder = (typeof MAIL_FOLDERS)[number];

export type MailThreadStatusName = 'open' | 'closed' | 'spam';
export type MailDirectionName = 'inbound' | 'outbound';
export type MailStatusName =
  'received' | 'sending' | 'sent' | 'delivered' | 'failed' | 'bounced';

const mailText = z.string().trim().min(1).max(50_000);

export const mailReplySchema = z.object({ text: mailText });
export type MailReplyInput = z.infer<typeof mailReplySchema>;

export const mailComposeSchema = z.object({
  to: z.email().trim().toLowerCase().max(254),
  // Перевод строки в теме ломает заголовки письма.
  subject: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .regex(/^[^\r\n]*$/),
  text: mailText,
});
export type MailComposeInput = z.infer<typeof mailComposeSchema>;

export const mailUpdateSchema = z
  .object({
    status: z.enum(['open', 'closed', 'spam']).optional(),
    unread: z.boolean().optional(),
  })
  .refine((v) => v.status !== undefined || v.unread !== undefined, {
    message: 'Нечего менять',
  });
export type MailUpdateInput = z.infer<typeof mailUpdateSchema>;

export interface MailThreadRow {
  id: string;
  subject: string;
  contactEmail: string;
  contactName: string | null;
  status: MailThreadStatusName;
  unread: boolean;
  preview: string;
  lastDirection: MailDirectionName;
  lastMessageAt: string;
  messages: number;
}

export interface MailMessageView {
  id: string;
  direction: MailDirectionName;
  status: MailStatusName;
  fromEmail: string;
  fromName: string | null;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  html: string | null;
  /** Проверка отправителя не прошла: адрес мог быть подделан. */
  suspicious: boolean;
  error: string | null;
  sentBy: string | null;
  createdAt: string;
  attachments: {
    id: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
  }[];
}

export interface MailThreadDetail extends Omit<
  MailThreadRow,
  'messages' | 'preview' | 'lastDirection'
> {
  /** На какой адрес уйдёт ответ. */
  replyTo: string;
  /** Аккаунт Crevo с таким же адресом, если есть. */
  user: { id: string; displayName: string } | null;
  messages: MailMessageView[];
}

/** Подключена ли почта: без ключа Resend раздел только показывает сохранённое. */
export interface MailState {
  address: string;
  configured: boolean;
  /** Письма приходят сами (вебхук настроен). */
  webhook: boolean;
  unread: number;
}
