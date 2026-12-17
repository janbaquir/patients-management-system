import { HttpStatus } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  ErrorCode,
  HttpHeader,
  type ListPatientsQuery,
  Role,
  SortField,
  SortOrder,
} from '@pms/contracts';
import type { Actor } from '../auth/decorators.js';
import { mapError, RetryAfterSeconds } from '../common/error-mapping.js';
import { MS_PER_SECOND } from '../config/env.js';
import { CircuitOpenError, InjectedFailureError } from '../common/resilience-errors.js';
import { PrismaErrorCode } from '../database/database-errors.js';
import { Prisma } from '../generated/prisma/client.js';
import { ChaosPatientsRepository } from './chaos-patients.repository.js';
import type { PatientsRepository } from './patients.repository.js';
import { ResilientPatientsRepository } from './resilient-patients.repository.js';

const actor: Actor = { id: 'u1', email: 'a@example.com', role: Role.Admin };
const query: ListPatientsQuery = {
  page: 1,
  limit: 10,
  sortBy: SortField.LastName,
  sortOrder: SortOrder.Asc,
};
const noLatency = { latencyMinMs: 0, latencyMaxMs: 0, spikeRate: 0, spikeMs: 0 };

function fakeRepo(list: PatientsRepository['list']): PatientsRepository {
  return {
    list: vi.fn(list),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
}
const ok = () => Promise.resolve({ rows: [], total: 0 });
const errorOf = (work: Promise<unknown>) =>
  work.then(
    () => undefined,
    (e: unknown) => e,
  );

describe('ChaosPatientsRepository', () => {
  it('a scripted failure never calls the inner repository', async () => {
    const inner = fakeRepo(ok);
    const chaos = new ChaosPatientsRepository(inner, { ...noLatency, failureRate: 1 });
    expect(await errorOf(chaos.list(actor, query))).toBeInstanceOf(InjectedFailureError);
    expect(inner.list).not.toHaveBeenCalled();
  });

  it('passes through when no failure is drawn', async () => {
    const inner = fakeRepo(ok);
    const chaos = new ChaosPatientsRepository(inner, { ...noLatency, failureRate: 0 });
    await expect(chaos.list(actor, query)).resolves.toEqual({ rows: [], total: 0 });
    expect(inner.list).toHaveBeenCalledTimes(1);
  });

  it('the same CHAOS_SEED gives the same sequence of failures', async () => {
    const outcomes = async () => {
      const chaos = new ChaosPatientsRepository(fakeRepo(ok), {
        ...noLatency,
        failureRate: 0.5,
        seed: 'demo',
      });
      const results: boolean[] = [];
      for (let i = 0; i < 20; i++)
        results.push((await errorOf(chaos.list(actor, query))) === undefined);
      return results;
    };
    expect(await outcomes()).toEqual(await outcomes());
  });
});

describe('ResilientPatientsRepository', () => {
  const options = { timeoutMs: 50, breakerFailures: 3, halfOpenMs: 10_000 };

  it('a slow call times out and maps to 503 dependency_timeout', async () => {
    // The chaos spike honors the policy's abort signal, so the timeout really stops the wait.
    const inner = fakeRepo(ok);
    const SPIKE_MS = 200; // longer than the 50 ms timeout, short enough to wait out below
    const slow = new ChaosPatientsRepository(inner, {
      ...noLatency,
      spikeRate: 1,
      spikeMs: SPIKE_MS,
      failureRate: 0,
    });
    const resilient = new ResilientPatientsRepository(slow, options);
    const started = Date.now();
    const error = await errorOf(resilient.list(actor, query));
    expect(Date.now() - started).toBeLessThan(SPIKE_MS);
    // Had the abort been ignored, the spike would end and the database would still be called.
    await sleep(SPIKE_MS * 2);
    expect(inner.list).not.toHaveBeenCalled();
    expect(mapError(error)).toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      errorCode: ErrorCode.DependencyTimeout,
      headers: { [HttpHeader.RetryAfter]: String(RetryAfterSeconds.DependencyTimeout) },
    });
  });

  it('opens after N consecutive transient failures, then fails fast without calling the database', async () => {
    const inner = fakeRepo(() => Promise.reject(new InjectedFailureError()));
    const resilient = new ResilientPatientsRepository(inner, options);
    for (let i = 0; i < options.breakerFailures; i++)
      expect(await errorOf(resilient.list(actor, query))).toBeInstanceOf(InjectedFailureError);
    const error = await errorOf(resilient.list(actor, query));
    expect(error).toBeInstanceOf(CircuitOpenError);
    expect(inner.list).toHaveBeenCalledTimes(options.breakerFailures);
    expect(mapError(error)).toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      errorCode: ErrorCode.DependencyUnavailable,
      headers: { [HttpHeader.RetryAfter]: String(options.halfOpenMs / MS_PER_SECOND) },
    });
  });

  it('ignores domain errors such as a duplicate email (P2002)', async () => {
    const duplicate = new Prisma.PrismaClientKnownRequestError('dup', {
      code: PrismaErrorCode.UniqueConstraintFailed,
      clientVersion: '7.10.1',
    });
    const inner = fakeRepo(() => Promise.reject(duplicate));
    const resilient = new ResilientPatientsRepository(inner, options);
    const attempts = options.breakerFailures + 2; // past the threshold, and still never open
    for (let i = 0; i < attempts; i++) {
      expect(await errorOf(resilient.list(actor, query))).toBe(duplicate);
    }
    expect(inner.list).toHaveBeenCalledTimes(attempts);
  });

  it('a fast call passes straight through', async () => {
    const resilient = new ResilientPatientsRepository(
      fakeRepo(async () => {
        await sleep(1);
        return { rows: [], total: 7 };
      }),
      options,
    );
    await expect(resilient.list(actor, query)).resolves.toEqual({ rows: [], total: 7 });
  });
});
