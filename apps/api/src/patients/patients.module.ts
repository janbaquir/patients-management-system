import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { ChaosPatientsRepository } from './chaos-patients.repository.js';
import { PatientsController } from './patients.controller.js';
import { PATIENTS_REPOSITORY, type PatientsRepository } from './patients.repository.js';
import { PatientsService } from './patients.service.js';
import { PrismaPatientsRepository } from './prisma-patients.repository.js';
import { ResilientPatientsRepository } from './resilient-patients.repository.js';

/** Resilient → Chaos (when enabled) → Prisma. Auth, users and health are not wrapped. */
function patientsRepository(prisma: PrismaPatientsRepository, config: ConfigService<Env, true>) {
  const inner: PatientsRepository = config.get('CHAOS_ENABLED', { infer: true })
    ? new ChaosPatientsRepository(prisma, {
        failureRate: config.get('CHAOS_FAILURE_RATE', { infer: true }),
        latencyMinMs: config.get('CHAOS_LATENCY_MIN_MS', { infer: true }),
        latencyMaxMs: config.get('CHAOS_LATENCY_MAX_MS', { infer: true }),
        spikeRate: config.get('CHAOS_SPIKE_RATE', { infer: true }),
        spikeMs: config.get('CHAOS_SPIKE_MS', { infer: true }),
        seed: config.get('CHAOS_SEED', { infer: true }),
      })
    : prisma;
  return new ResilientPatientsRepository(inner, {
    timeoutMs: config.get('DB_TIMEOUT_MS', { infer: true }),
    breakerFailures: config.get('BREAKER_FAILURES', { infer: true }),
    halfOpenMs: config.get('BREAKER_HALF_OPEN_MS', { infer: true }),
  });
}

@Module({
  controllers: [PatientsController],
  providers: [
    PatientsService,
    PrismaPatientsRepository,
    {
      provide: PATIENTS_REPOSITORY,
      inject: [PrismaPatientsRepository, ConfigService],
      useFactory: patientsRepository,
    },
  ],
})
export class PatientsModule {}
