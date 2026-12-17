import { HttpStatus } from '@nestjs/common';
import {
  ErrorCode,
  type ListPatientsQuery,
  type PatientInput,
  Role,
  SortField,
  SortOrder,
} from '@pms/contracts';
import type { Actor } from '../auth/decorators.js';
import { ProblemException } from '../common/problem.js';
import type { PatientRow, PatientsRepository } from './patients.repository.js';
import { PatientsService } from './patients.service.js';

const row: PatientRow = {
  id: '22222222-2222-4222-8222-222222222222',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  phoneNumber: '+14155550101',
  dob: new Date('1990-12-10T00:00:00.000Z'),
  version: 1,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  createdById: 'a',
  updatedById: 'a',
};
const input: PatientInput = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  phoneNumber: '+14155550101',
  dob: '1990-12-10',
};
const query: ListPatientsQuery = {
  page: 2,
  limit: 5,
  sortBy: SortField.Dob,
  sortOrder: SortOrder.Desc,
  search: 'ada',
};
const actor = (role: string): Actor => ({ id: 'u1', email: 'x@example.com', role: role as Role });

function fakeRepo(overrides: Partial<PatientsRepository> = {}) {
  return {
    list: vi.fn().mockResolvedValue({ rows: [row], total: 1 }),
    findById: vi.fn().mockResolvedValue(row),
    create: vi.fn().mockResolvedValue(row),
    update: vi.fn().mockResolvedValue(row),
    delete: vi.fn().mockResolvedValue(true),
    ...overrides,
  } satisfies PatientsRepository;
}

async function expectProblem(work: Promise<unknown>, status: number, errorCode: string) {
  const error = await work.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ProblemException);
  expect((error as ProblemException).getStatus()).toBe(status);
  expect(error).toMatchObject({ errorCode });
}

describe('PatientsService', () => {
  it.each([
    ['create', (s: PatientsService) => s.create(actor(Role.User), input)],
    ['update', (s: PatientsService) => s.update(actor(Role.User), row.id, input)],
    ['delete', (s: PatientsService) => s.delete(actor(Role.User), row.id)],
  ] as const)('a user actor cannot %s, and the repository is never called', async (_name, call) => {
    const repo = fakeRepo();
    await expectProblem(call(new PatientsService(repo)), HttpStatus.FORBIDDEN, ErrorCode.Forbidden);
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('list checks the read permission before touching the repository', async () => {
    const repo = fakeRepo();
    await expectProblem(
      new PatientsService(repo).list(actor('guest'), query),
      HttpStatus.FORBIDDEN,
      ErrorCode.Forbidden,
    );
    expect(repo.list).not.toHaveBeenCalled();
  });

  it('list passes the actor and the parsed query, and maps the rows', async () => {
    const repo = fakeRepo();
    const admin = actor(Role.Admin);
    const result = await new PatientsService(repo).list(admin, query);
    expect(repo.list).toHaveBeenCalledWith(admin, query);
    expect(result).toEqual({
      data: [expect.objectContaining({ id: row.id, dob: '1990-12-10' }) as unknown],
      page: 2,
      limit: 5,
      total: 1,
    });
    expect(result.data[0]).not.toHaveProperty('createdById');
  });

  it('an empty conditional write means 404', async () => {
    const repo = fakeRepo({
      update: vi.fn().mockResolvedValue(null),
      delete: vi.fn().mockResolvedValue(false),
    });
    const service = new PatientsService(repo);
    await expectProblem(
      service.update(actor(Role.Admin), row.id, input),
      HttpStatus.NOT_FOUND,
      ErrorCode.NotFound,
    );
    await expectProblem(
      service.delete(actor(Role.Admin), row.id),
      HttpStatus.NOT_FOUND,
      ErrorCode.NotFound,
    );
  });

  it('a missing patient on read is 404', async () => {
    const repo = fakeRepo({ findById: vi.fn().mockResolvedValue(null) });
    await expectProblem(
      new PatientsService(repo).get(actor(Role.User), row.id),
      HttpStatus.NOT_FOUND,
      ErrorCode.NotFound,
    );
  });
});
