import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { ProblemException } from '../common/problem.js';
import { PrismaService } from '../database/prisma.service.js';

const READY_TIMEOUT_MS = 1000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`readiness check timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Liveness has no dependencies; readiness proves the database answers within a second. */
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready() {
    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, READY_TIMEOUT_MS);
    } catch {
      throw new ProblemException(503, 'dependency_unavailable', 'The database is not ready.', {
        'Retry-After': '2',
      });
    }
    return { status: 'ok' };
  }
}
