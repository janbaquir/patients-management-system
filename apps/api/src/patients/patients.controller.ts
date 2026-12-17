import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ListPatientsQuery,
  type ListPatientsResponse,
  type Patient,
  PatientId,
  PatientInput,
} from '@pms/contracts';
import type { Response } from 'express';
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

  /** 201 with Location. Only the five editable fields are accepted; anything else is a 400. */
  @Post()
  @RequirePermission('patients:create')
  @Header('Cache-Control', 'no-store')
  async create(
    @CurrentUser() actor: Actor,
    @Body({ schema: PatientInput }) body: PatientInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Patient> {
    const patient = await this.patients.create(actor, body);
    res.setHeader('Location', `/patients/${patient.id}`);
    return patient;
  }

  /** A full replace: all five fields are required. */
  @Put(':id')
  @RequirePermission('patients:update')
  @Header('Cache-Control', 'no-store')
  update(
    @CurrentUser() actor: Actor,
    @Param('id', { schema: PatientId }) id: string,
    @Body({ schema: PatientInput }) body: PatientInput,
  ): Promise<Patient> {
    return this.patients.update(actor, id, body);
  }

  @Delete(':id')
  @RequirePermission('patients:delete')
  delete(
    @CurrentUser() actor: Actor,
    @Param('id', { schema: PatientId }) id: string,
  ): Promise<{ ok: true }> {
    return this.patients.delete(actor, id);
  }
}
