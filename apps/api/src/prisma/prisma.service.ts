import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export const DEFAULT_DATABASE_URL =
  'postgresql://crevo:crevo@localhost:5432/crevo';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
      }),
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
