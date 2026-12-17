import { z } from 'zod';
import { ValidationMessage } from './errors.js';
import { Email } from './patients.js';
import { Role } from './permissions.js';

/** bcrypt only uses the first 72 bytes; 200 characters bounds the work without rejecting passphrases. */
export const PASSWORD_MAX_LENGTH = 200;

export const LoginInput = z.strictObject({
  email: Email,
  password: z.string().min(1, ValidationMessage.Required).max(PASSWORD_MAX_LENGTH),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const SessionUser = z.object({ email: z.string(), role: z.enum(Role) });
export type SessionUser = z.infer<typeof SessionUser>;

export const LoginResponse = z.object({ token: z.string(), user: SessionUser });
export type LoginResponse = z.infer<typeof LoginResponse>;
