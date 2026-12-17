import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiPath,
  CacheDirective,
  type DeletePatientResponse,
  HttpHeader,
  ListPatientsQuery,
  type ListPatientsResponse,
  type Patient,
  PatientId,
  PatientInput,
  patientPath,
  Permission,
} from '@pms/contracts';
import type { Response } from 'express';
import { type Actor, CurrentUser, RequirePermission } from '../auth/decorators.js';
import { PatientsService } from './patients.service.js';

const ID_PARAM = 'id';
const BY_ID = `:${ID_PARAM}`;

@Controller(ApiPath.Patients)
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @RequirePermission(Permission.PatientsRead)
  @Header(HttpHeader.CacheControl, CacheDirective.NoStore)
  list(
    @CurrentUser() actor: Actor,
    @Query({ schema: ListPatientsQuery }) query: ListPatientsQuery,
  ): Promise<ListPatientsResponse> {
    return this.patients.list(actor, query);
  }

  @Get(BY_ID)
  @RequirePermission(Permission.PatientsRead)
  @Header(HttpHeader.CacheControl, CacheDirective.NoStore)
  get(
    @CurrentUser() actor: Actor,
    @Param(ID_PARAM, { schema: PatientId }) id: string,
  ): Promise<Patient> {
    return this.patients.get(actor, id);
  }

  /** 201 with Location. Only the five editable fields are accepted; anything else is a 400. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(Permission.PatientsCreate)
  @Header(HttpHeader.CacheControl, CacheDirective.NoStore)
  async create(
    @CurrentUser() actor: Actor,
    @Body({ schema: PatientInput }) body: PatientInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Patient> {
    const patient = await this.patients.create(actor, body);
    res.setHeader(HttpHeader.Location, patientPath(patient.id));
    return patient;
  }

  /** A full replace: all five fields are required. */
  @Put(BY_ID)
  @RequirePermission(Permission.PatientsUpdate)
  @Header(HttpHeader.CacheControl, CacheDirective.NoStore)
  update(
    @CurrentUser() actor: Actor,
    @Param(ID_PARAM, { schema: PatientId }) id: string,
    @Body({ schema: PatientInput }) body: PatientInput,
  ): Promise<Patient> {
    return this.patients.update(actor, id, body);
  }

  @Delete(BY_ID)
  @RequirePermission(Permission.PatientsDelete)
  delete(
    @CurrentUser() actor: Actor,
    @Param(ID_PARAM, { schema: PatientId }) id: string,
  ): Promise<DeletePatientResponse> {
    return this.patients.delete(actor, id);
  }
}
