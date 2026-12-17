import { Body, Controller, Header, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { LoginInput, type LoginResponse } from '@pms/contracts';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** 5 attempts per minute per client IP; this is the only throttled route. */
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseGuards(ThrottlerGuard)
  login(@Body({ schema: LoginInput }) body: LoginInput): Promise<LoginResponse> {
    return this.auth.login(body);
  }
}
