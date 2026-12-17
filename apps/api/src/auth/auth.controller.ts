import { Body, Controller, Header, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  ApiPath,
  CacheDirective,
  HttpHeader,
  LoginInput,
  type LoginResponse,
} from '@pms/contracts';
import { AuthService } from './auth.service.js';
import { Public } from './decorators.js';

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** LOGIN_RATE_LIMIT attempts per LOGIN_RATE_WINDOW_MS per client IP; the only throttled route. */
  @Post(ApiPath.Login)
  @Public()
  @HttpCode(HttpStatus.OK)
  @Header(HttpHeader.CacheControl, CacheDirective.NoStore)
  @UseGuards(ThrottlerGuard)
  login(@Body({ schema: LoginInput }) body: LoginInput): Promise<LoginResponse> {
    return this.auth.login(body);
  }
}
