'use server';

import { ApiPath, HttpHeader, LoginInput, LoginResponse, MediaType } from '@pms/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { env } from '@/lib/env';
import { HttpStatus } from '@/lib/http-status';
import { requestIdFrom } from '@/lib/request-id';
import { AppRoute } from '@/lib/routes';
import { safeNext } from '@/lib/safe-next';
import { clearSessionCookie, decodeSession, setSessionCookie } from '@/lib/session';

export interface LoginState {
  message?: string;
  fieldErrors?: Partial<Record<keyof LoginInput, string>>;
  email?: string;
}

enum LoginMessage {
  Invalid = 'Invalid email or password.',
  Unavailable = 'Sign-in service unavailable. Please try again shortly.',
}

/** The first address in X-Forwarded-For (NGINX sets it), so the API rate-limits per client. */
async function clientIp(): Promise<string | undefined> {
  const forwarded = (await headers()).get(HttpHeader.ForwardedFor);
  return forwarded?.split(',')[0]?.trim() || undefined;
}

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '');
  const parsed = LoginInput.safeParse({ email, password: form.get('password') });
  if (!parsed.success) {
    const { fieldErrors } = z.flattenError(parsed.error);
    return {
      email,
      fieldErrors: { email: fieldErrors.email?.[0], password: fieldErrors.password?.[0] },
    };
  }

  let token: string;
  try {
    const ip = await clientIp();
    const res = await fetch(`${env().API_URL}${ApiPath.Login}`, {
      method: 'POST',
      headers: {
        [HttpHeader.ContentType]: MediaType.Json,
        [HttpHeader.RequestId]: requestIdFrom((await headers()).get(HttpHeader.RequestId)),
        ...(ip ? { [HttpHeader.ForwardedFor]: ip } : {}),
      },
      body: JSON.stringify(parsed.data),
      signal: AbortSignal.timeout(env().LOGIN_TIMEOUT_MS),
      cache: 'no-store',
      redirect: 'error',
    });
    if (res.status === (HttpStatus.Unauthorized as number))
      return { email, message: LoginMessage.Invalid };
    if (res.status === (HttpStatus.TooManyRequests as number)) {
      const seconds = Number(res.headers.get(HttpHeader.RetryAfter)) || undefined;
      return {
        email,
        message: seconds
          ? `Too many attempts. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`
          : 'Too many attempts. Try again shortly.',
      };
    }
    if (!res.ok) return { email, message: LoginMessage.Unavailable };
    token = LoginResponse.parse(await res.json()).token;
  } catch {
    return { email, message: LoginMessage.Unavailable };
  }

  const decoded = decodeSession(token);
  if (!('session' in decoded)) return { email, message: LoginMessage.Unavailable };
  await setSessionCookie(decoded.session);
  // Outside try/catch: redirect() works by throwing.
  redirect(safeNext(form.get('next')));
}

export async function logout(): Promise<void> {
  await clearSessionCookie();
  redirect(AppRoute.Login);
}
