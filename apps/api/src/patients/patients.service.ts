import { Inject, Injectable } from '@nestjs/common';
import type { ListPatientsQuery, ListPatientsResponse, Patient } from '@pms/contracts';
import { assertCan } from '../auth/assert-can.js';
import type { Actor } from '../auth/decorators.js';
import { ProblemException } from '../common/problem.js';
import { toPatient } from './patients.mapper.js';
import { PATIENTS_REPOSITORY, type PatientsRepository } from './patients.repository.js';

const notFound = () => new ProblemException(404, 'not_found', 'Patient not found.');

@Injectable()
export class PatientsService {
  constructor(@Inject(PATIENTS_REPOSITORY) private readonly repo: PatientsRepository) {}

  async list(actor: Actor, query: ListPatientsQuery): Promise<ListPatientsResponse> {
    assertCan(actor, 'patients:read');
    const { rows, total } = await this.repo.list(actor, query);
    return { data: rows.map(toPatient), page: query.page, limit: query.limit, total };
  }

  async get(actor: Actor, id: string): Promise<Patient> {
    assertCan(actor, 'patients:read');
    const row = await this.repo.findById(actor, id);
    if (!row) throw notFound();
    return toPatient(row);
  }
}
