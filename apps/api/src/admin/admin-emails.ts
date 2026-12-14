import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Почты админов из переменной ADMIN_EMAILS (через запятую).
 * Такой аккаунт получает роль admin при регистрации и при каждом запуске API,
 * чтобы не править роль руками через SQL.
 */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return adminEmails().includes(email.trim().toLowerCase());
}

@Injectable()
export class AdminEmailsBootstrap implements OnApplicationBootstrap {
  private readonly log = new Logger(AdminEmailsBootstrap.name);

  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async onApplicationBootstrap() {
    const emails = adminEmails();
    if (!emails.length) return;
    const res = await this.db.user.updateMany({
      where: { email: { in: emails }, role: { not: 'admin' }, deletedAt: null },
      data: { role: 'admin' },
    });
    this.log.log(
      `ADMIN_EMAILS: ${emails.length} в списке, повышено до admin: ${res.count}`,
    );
  }
}
