import { Controller, Get, Header, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiPath, CacheDirective, ErrorCode, HealthStatus, HttpHeader } from '@pms/contracts';
import { Public } from '../auth/decorators.js';
import { RetryAfterSeconds } from '../common/error-mapping.js';
import { ProblemException } from '../common/problem.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../database/prisma.service.js';

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`readiness check timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Liveness has no dependencies; readiness proves the database answers within HEALTH_READY_TIMEOUT_MS. */
@Public()
@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get(ApiPath.HealthLive)
  @Header(HttpHeader.CacheControl, CacheDirective.NoStore)
  live() {
    return { status: HealthStatus.Ok };
  }

  @Get(ApiPath.HealthReady)
  @Header(HttpHeader.CacheControl, CacheDirective.NoStore)
  async ready() {
    try {
      await withTimeout(
        this.prisma.$queryRaw`SELECT 1`,
        this.config.get('HEALTH_READY_TIMEOUT_MS', { infer: true }),
      );
    } catch {
      throw new ProblemException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.DependencyUnavailable,
        'The database is not ready.',
        { [HttpHeader.RetryAfter]: String(RetryAfterSeconds.DependencyUnavailable) },
      );
    }
    return { status: HealthStatus.Ok };
  }
}
