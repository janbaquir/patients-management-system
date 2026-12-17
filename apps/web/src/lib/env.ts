import 'server-only';
import { z } from 'zod';

/** What /api/health reports for a build without a GIT_SHA (local dev). */
const DEV_BUILD_SHA = 'dev';

/** Server-only settings, validated once. API_URL never reaches the browser. */
const WebEnvSchema = z.object({
  API_URL: z.url(),
  APP_ORIGIN: z.url(),
  COOKIE_SECURE: z.stringbool().default(true),
  FAULTS_BADGE: z.stringbool().default(false),
  /** How long the BFF waits for the API before answering 504 upstream_timeout. */
  UPSTREAM_TIMEOUT_MS: z.coerce.number().int().min(1).default(8000),
  /** How long the login action waits for the API. */
  LOGIN_TIMEOUT_MS: z.coerce.number().int().min(1).default(5000),
  /** The commit the image was built from (a Docker build arg); the deploy checks it in /api/health. */
  GIT_SHA: z.string().min(1).default(DEV_BUILD_SHA),
});
export type WebEnv = z.infer<typeof WebEnvSchema>;

let cached: WebEnv | undefined;

export function env(): WebEnv {
  if (!cached) {
    const result = WebEnvSchema.safeParse(process.env);
    if (!result.success) {
      throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
    }
    cached = result.data;
  }
  return cached;
}
