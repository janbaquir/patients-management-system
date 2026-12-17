import { type DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
import { loggingModule } from './common/logging.js';
import { ProblemFilter } from './common/problem.filter.js';
import { type Env, validateEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { PatientsModule } from './patients/patients.module.js';

@Module({})
export class AppModule {
  /**
   * The app with an explicit, already-validated environment. main.ts passes process.env (validated,
   * so a bad deploy fails fast); the integration tests pass their own, e.g. with chaos forced on.
   */
  static forRoot(env: Env = validateEnv(process.env)): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [() => env],
        }),
        loggingModule(),
        DatabaseModule,
        HealthModule,
        AuthModule,
        PatientsModule,
      ],
      providers: [{ provide: APP_FILTER, useClass: ProblemFilter }],
    };
  }
}
