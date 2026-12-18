import 'server-only';
import {
  CacheDirective,
  type ErrorCode,
  HttpHeader,
  MediaType,
  type Problem,
  ProblemType,
} from '@pms/contracts';
import { STATUS_CODES } from 'node:http';
import { NextResponse } from 'next/server';
import type { HttpStatus } from '@/lib/http-status';

/** A problem+json response raised by the BFF itself, shaped exactly like the API's. */
export function problem(
  status: HttpStatus,
  errorCode: ErrorCode,
  requestId: string,
  instance: string,
  detail?: string,
  headers?: HeadersInit,
): NextResponse<Problem> {
  const body: Problem = {
    type: ProblemType.AboutBlank,
    title: STATUS_CODES[status] ?? 'Error',
    status,
    ...(detail ? { detail } : {}),
    instance,
    errorCode,
    requestId,
  };
  const res = NextResponse.json(body, { status, headers });
  res.headers.set(HttpHeader.ContentType, MediaType.ProblemJson);
  res.headers.set(HttpHeader.CacheControl, CacheDirective.NoStore);
  return res;
}
