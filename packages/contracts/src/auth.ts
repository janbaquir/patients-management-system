import { z } from "zod";
import { ROLES } from "./permissions.js";

export const LoginInput = z.strictObject({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email("Enter a valid email")),
  password: z.string().min(1, "Required").max(200),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const SessionUser = z.object({ email: z.string(), role: z.enum(ROLES) });
export type SessionUser = z.infer<typeof SessionUser>;

export const LoginResponse = z.object({ token: z.string(), user: SessionUser });
export type LoginResponse = z.infer<typeof LoginResponse>;
