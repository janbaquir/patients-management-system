import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
        // The pg adapter has no connect timeout by default; a dead database must fail fast.
        connectionTimeoutMillis: 2000,
        // Postgres cancels a slow statement (57014) before the API's own timeout gives up.
        statement_timeout: config.get('DB_STATEMENT_TIMEOUT_MS', { infer: true }),
        max: 10,
      }),
      transactionOptions: { maxWait: 2000 },
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
