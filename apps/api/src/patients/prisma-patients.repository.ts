import { Injectable } from '@nestjs/common';
import {
  fromIsoDate,
  LIST_LIMITS,
  type ListPatientsQuery,
  type PatientInput,
  searchTerms,
  SortField,
} from '@pms/contracts';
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

/** A term that could be (part of) a phone number: digits with optional + ( ) . - separators. */
const PHONE_LIKE = /^[+\d().-]+$/;
const NON_DIGITS = /\D/g;

/**
 * Every term must match (AND); each may match a name or the email, and a phone-like term with
 * enough digits also matches the phone (so "ada.1990" does not match on 1990 in a phone number).
 */
export function searchWhere(search: string | undefined): Prisma.PatientWhereInput[] {
  return searchTerms(search).map((term) => {
    const contains = { contains: literal(term), mode: Prisma.QueryMode.insensitive };
    const anyOf: Prisma.PatientWhereInput[] = [
      { firstName: contains },
      { lastName: contains },
      { email: contains },
    ];
    const digits = term.replace(NON_DIGITS, '');
    if (PHONE_LIKE.test(term) && digits.length >= LIST_LIMITS.phoneSearchMinDigits) {
      anyOf.push({ phoneNumber: { contains: digits } });
    }
    return { OR: anyOf };
  });
}

/** Whitelisted sorts, each matching an index and ending in id so pages never overlap. */
export function orderFor(
  sortBy: SortField,
  order: Prisma.SortOrder,
): Prisma.PatientOrderByWithRelationInput[] {
  switch (sortBy) {
    case SortField.LastName:
      return [{ lastName: order }, { firstName: order }, { id: order }];
    case SortField.FirstName:
      return [{ firstName: order }, { lastName: order }, { id: order }];
    case SortField.Dob:
      return [{ dob: order }, { id: order }];
    case SortField.CreatedAt:
      return [{ createdAt: order }, { id: order }];
  }
}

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
      data: { ...input, dob: fromIsoDate(input.dob), createdById: actor.id, updatedById: actor.id },
    });
  }

  /** One conditional statement: no gap between the scope check and the write. */
  async update(actor: Actor, id: string, input: PatientInput): Promise<PatientRow | null> {
    const rows = await this.prisma.patient.updateManyAndReturn({
      where: { id, ...scopeFor(actor) },
      data: {
        ...input,
        dob: fromIsoDate(input.dob),
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });
    return rows[0] ?? null;
  }

  async delete(actor: Actor, id: string): Promise<boolean> {
    const { count } = await this.prisma.patient.deleteMany({ where: { id, ...scopeFor(actor) } });
    return count > 0;
  }
}
