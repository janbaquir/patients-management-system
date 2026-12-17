import { Logger } from '@nestjs/common';
import type { ListPatientsQuery, PatientInput } from '@pms/contracts';
import {
  BrokenCircuitError,
  CircuitState,
  ConsecutiveBreaker,
  circuitBreaker,
  handleWhen,
  type IPolicy,
  TimeoutStrategy,
  timeout,
  wrap,
} from 'cockatiel';
import type { Actor } from '../auth/decorators.js';
import { transientKind } from '../common/error-mapping.js';
import { CircuitOpenError } from '../common/resilience-errors.js';
import type { PatientsRepository } from './patients.repository.js';
import { MS_PER_SECOND } from '../config/env.js';

export interface ResilienceOptions {
  timeoutMs: number;
  breakerFailures: number;
  halfOpenMs: number;
}

/**
 * Wraps every patient call in: circuit breaker → timeout. The timeout (aggressive) gives up after
 * timeoutMs and aborts the chaos delay; the breaker opens after N consecutive transient failures
 * (timeouts, injected failures, database outages) and fails fast until a half-open probe succeeds.
 * Domain errors (duplicate email, not found, validation) never count.
 */
export class ResilientPatientsRepository implements PatientsRepository {
  private readonly logger = new Logger(ResilientPatientsRepository.name);
  private readonly policy: IPolicy;

  constructor(
    private readonly inner: PatientsRepository,
    private readonly options: ResilienceOptions,
  ) {
    const breaker = circuitBreaker(
      handleWhen((err) => transientKind(err) !== undefined),
      {
        halfOpenAfter: options.halfOpenMs,
        breaker: new ConsecutiveBreaker(options.breakerFailures),
      },
    );
    breaker.onStateChange((state) =>
      this.logger.warn({ breaker: CircuitState[state] }, 'circuit breaker state changed'),
    );
    this.policy = wrap(breaker, timeout(options.timeoutMs, TimeoutStrategy.Aggressive));
  }

  private async run<T>(call: (signal: AbortSignal) => Promise<T>): Promise<T> {
    try {
      return await this.policy.execute(({ signal }) => call(signal));
    } catch (err) {
      if (err instanceof BrokenCircuitError) {
        throw new CircuitOpenError(Math.ceil(this.options.halfOpenMs / MS_PER_SECOND));
      }
      throw err;
    }
  }

  list(actor: Actor, query: ListPatientsQuery) {
    return this.run((signal) => this.inner.list(actor, query, signal));
  }

  findById(actor: Actor, id: string) {
    return this.run((signal) => this.inner.findById(actor, id, signal));
  }

  create(actor: Actor, input: PatientInput) {
    return this.run((signal) => this.inner.create(actor, input, signal));
  }

  update(actor: Actor, id: string, input: PatientInput) {
    return this.run((signal) => this.inner.update(actor, id, input, signal));
  }

  delete(actor: Actor, id: string) {
    return this.run((signal) => this.inner.delete(actor, id, signal));
  }
}
