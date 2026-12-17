import { Injectable } from '@nestjs/common';
import type { ListPatientsQuery, PatientInput, SortField } from '@pms/contracts';
import type { Actor } from '../auth/decorators.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PatientRow, PatientsRepository } from './patients.repository.js';

/**
 * Row-level scope for an actor, added to every WHERE. Today every role sees every patient;
 * department or clinic scoping would go here, and the writes below already honor it.
 */
export function scopeFor(_actor: Actor): Prisma.PatientWhereInput {
  return {};
}

/** Prisma sends `contains` as ILIKE '%…%' unescaped, so %, _ and \ must be escaped to match literally. */
const literal = (s: string) => s.replace(/[\\%_]/g, '\\$&');

/** Every term must match (AND); each may match a name or the email, or (3+ digits) the phone. */
export function searchWhere(search: string | undefined): Prisma.PatientWhereInput[] {
  const terms = search?.split(/\s+/).filter(Boolean) ?? [];
  return terms.map((term) => {
    const contains = { contains: literal(term), mode: 'insensitive' as const };
    const anyOf: Prisma.PatientWhereInput[] = [
      { firstName: contains },
      { lastName: contains },
      { email: contains },
    ];
    const digits = term.replace(/\D/g, '');
    if (digits.length >= 3) anyOf.push({ phoneNumber: { contains: digits } });
    return { OR: anyOf };
  });
}

/** Whitelisted sorts, each matching an index and ending in id so pages never overlap. */
export function orderFor(
  sortBy: SortField,
  order: Prisma.SortOrder,
): Prisma.PatientOrderByWithRelationInput[] {
  switch (sortBy) {
    case 'lastName':
      return [{ lastName: order }, { firstName: order }, { id: order }];
    case 'firstName':
      return [{ firstName: order }, { lastName: order }, { id: order }];
    case 'dob':
      return [{ dob: order }, { id: order }];
    case 'createdAt':
      return [{ createdAt: order }, { id: order }];
  }
}

const toDate = (isoDate: string) => new Date(`${isoDate}T00:00:00.000Z`);

@Injectable()
export class PrismaPatientsRepository implements PatientsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: Actor, query: ListPatientsQuery) {
    const where: Prisma.PatientWhereInput = { ...scopeFor(actor), AND: searchWhere(query.search) };
    // One snapshot for both statements, so total and rows agree even during concurrent writes.
    const [total, rows] = await this.prisma.$transaction(
      [
        this.prisma.patient.count({ where }),
        this.prisma.patient.findMany({
          where,
          orderBy: orderFor(query.sortBy, query.sortOrder),
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { rows, total };
  }

  findById(actor: Actor, id: string): Promise<PatientRow | null> {
    return this.prisma.patient.findFirst({ where: { id, ...scopeFor(actor) } });
  }

  create(actor: Actor, input: PatientInput): Promise<PatientRow> {
    return this.prisma.patient.create({
      data: { ...input, dob: toDate(input.dob), createdById: actor.id, updatedById: actor.id },
    });
  }

  /** One conditional statement: no gap between the scope check and the write. */
  async update(actor: Actor, id: string, input: PatientInput): Promise<PatientRow | null> {
    const rows = await this.prisma.patient.updateManyAndReturn({
      where: { id, ...scopeFor(actor) },
      data: { ...input, dob: toDate(input.dob), updatedById: actor.id, version: { increment: 1 } },
    });
    return rows[0] ?? null;
  }

  async delete(actor: Actor, id: string): Promise<boolean> {
    const { count } = await this.prisma.patient.deleteMany({ where: { id, ...scopeFor(actor) } });
    return count > 0;
  }
}
