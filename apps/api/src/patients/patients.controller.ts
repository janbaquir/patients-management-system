import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  ListPatientsQuery,
  type ListPatientsResponse,
  type Patient,
  PatientId,
} from '@pms/contracts';
import { type Actor, CurrentUser, RequirePermission } from '../auth/decorators.js';
import { PatientsService } from './patients.service.js';

@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @RequirePermission('patients:read')
  @Header('Cache-Control', 'no-store')
  list(
    @CurrentUser() actor: Actor,
    @Query({ schema: ListPatientsQuery }) query: ListPatientsQuery,
  ): Promise<ListPatientsResponse> {
    return this.patients.list(actor, query);
  }

  @Get(':id')
  @RequirePermission('patients:read')
  @Header('Cache-Control', 'no-store')
  get(
    @CurrentUser() actor: Actor,
    @Param('id', { schema: PatientId }) id: string,
  ): Promise<Patient> {
    return this.patients.get(actor, id);
  }
}
