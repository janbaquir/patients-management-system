import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ErrorCode, type LoginInput, type LoginResponse } from '@pms/contracts';
import bcrypt from 'bcrypt';
import { ProblemException } from '../common/problem.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../database/prisma.service.js';
import { roleFromDb } from '../database/roles.js';
import type { JwtClaims } from './jwt.js';

@Injectable()
export class AuthService implements OnModuleInit {
  /** Compared against when the email is unknown, so both failures take the same time. */
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await bcrypt.hash(
      randomUUID(),
      this.config.get('BCRYPT_COST', { infer: true }),
    );
  }

  async login({ email, password }: LoginInput): Promise<LoginResponse> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const matches = await bcrypt.compare(password, user?.passwordHash ?? this.dummyHash);
    if (!user || !matches) {
      // One message for both cases, so the response doesn't reveal which emails exist.
      throw new ProblemException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.InvalidCredentials,
        'Invalid email or password.',
      );
    }
    const role = roleFromDb[user.role];
    const claims: JwtClaims = { sub: user.id, email: user.email, role };
    return { token: await this.jwt.signAsync(claims), user: { email: user.email, role } };
  }
}
