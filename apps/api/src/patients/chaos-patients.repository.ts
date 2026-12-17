import { setTimeout as sleep } from 'node:timers/promises';
import type { ListPatientsQuery, PatientInput } from '@pms/contracts';
import type { Actor } from '../auth/decorators.js';
import { hashSeed, mulberry32 } from '../common/random.js';
import { InjectedFailureError } from '../common/resilience-errors.js';
import type { PatientsRepository } from './patients.repository.js';

export interface ChaosOptions {
  failureRate: number;
  latencyMinMs: number;
  latencyMaxMs: number;
  spikeRate: number;
  spikeMs: number;
  seed?: string;
}

/**
 * The "flaky dependency" from the brief: every call first waits (random latency, or now and then a
 * spike longer than the timeout), then fails with probability failureRate. The failure happens
 * before the real repository is called, so a failed write never reaches the database.
 */
export class ChaosPatientsRepository implements PatientsRepository {
  private readonly random: () => number;

  constructor(
    private readonly inner: PatientsRepository,
    private readonly options: ChaosOptions,
  ) {
    this.random = options.seed ? mulberry32(hashSeed(options.seed)) : Math.random;
  }

  private async disturb(signal?: AbortSignal): Promise<void> {
    const { spikeRate, spikeMs, latencyMinMs, latencyMaxMs, failureRate } = this.options;
    const delay =
      this.random() < spikeRate
        ? spikeMs
        : latencyMinMs + this.random() * (latencyMaxMs - latencyMinMs);
    if (delay > 0) await sleep(delay, undefined, { signal });
    if (this.random() < failureRate) throw new InjectedFailureError();
  }

  async list(actor: Actor, query: ListPatientsQuery, signal?: AbortSignal) {
    await this.disturb(signal);
    return this.inner.list(actor, query);
  }

  async findById(actor: Actor, id: string, signal?: AbortSignal) {
    await this.disturb(signal);
    return this.inner.findById(actor, id);
  }

  async create(actor: Actor, input: PatientInput, signal?: AbortSignal) {
    await this.disturb(signal);
    return this.inner.create(actor, input);
  }

  async update(actor: Actor, id: string, input: PatientInput, signal?: AbortSignal) {
    await this.disturb(signal);
    return this.inner.update(actor, id, input);
  }

  async delete(actor: Actor, id: string, signal?: AbortSignal) {
    await this.disturb(signal);
    return this.inner.delete(actor, id);
  }
}
