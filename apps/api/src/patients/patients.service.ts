import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type ListPatientsQuery,
  type DeletePatientResponse,
  type ListPatientsResponse,
  type Patient,
  type PatientInput,
  Permission,
} from '@pms/contracts';
import { assertCan } from '../auth/assert-can.js';
import type { Actor } from '../auth/decorators.js';
import { ProblemException } from '../common/problem.js';
import { toPatient } from './patients.mapper.js';
import { PATIENTS_REPOSITORY, type PatientsRepository } from './patients.repository.js';

const notFound = () =>
  new ProblemException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Patient not found.');

@Injectable()
export class PatientsService {
  constructor(@Inject(PATIENTS_REPOSITORY) private readonly repo: PatientsRepository) {}

  async list(actor: Actor, query: ListPatientsQuery): Promise<ListPatientsResponse> {
    assertCan(actor, Permission.PatientsRead);
    const { rows, total } = await this.repo.list(actor, query);
    return { data: rows.map(toPatient), page: query.page, limit: query.limit, total };
  }

  async get(actor: Actor, id: string): Promise<Patient> {
    assertCan(actor, Permission.PatientsRead);
    const row = await this.repo.findById(actor, id);
    if (!row) throw notFound();
    return toPatient(row);
  }

  async create(actor: Actor, input: PatientInput): Promise<Patient> {
    assertCan(actor, Permission.PatientsCreate);
    return toPatient(await this.repo.create(actor, input));
  }

  async update(actor: Actor, id: string, input: PatientInput): Promise<Patient> {
    assertCan(actor, Permission.PatientsUpdate);
    const row = await this.repo.update(actor, id, input);
    if (!row) throw notFound();
    return toPatient(row);
  }

  async delete(actor: Actor, id: string): Promise<DeletePatientResponse> {
    assertCan(actor, Permission.PatientsDelete);
    if (!(await this.repo.delete(actor, id))) throw notFound();
    return { ok: true };
  }
}
