import { Module } from '@nestjs/common';
import { PatientsController } from './patients.controller.js';
import { PATIENTS_REPOSITORY } from './patients.repository.js';
import { PatientsService } from './patients.service.js';
import { PrismaPatientsRepository } from './prisma-patients.repository.js';

@Module({
  controllers: [PatientsController],
  providers: [
    PatientsService,
    { provide: PATIENTS_REPOSITORY, useClass: PrismaPatientsRepository },
  ],
})
export class PatientsModule {}
