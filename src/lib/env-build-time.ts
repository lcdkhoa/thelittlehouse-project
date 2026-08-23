/**
 * Build-time snapshot of the `NEXT_PUBLIC_*` vars the BROWSER reads.
 *
 * Why this file exists — the trap it makes visible:
 * Next inlines `process.env.NEXT_PUBLIC_*` into the client bundle at BUILD time.
 * Our Docker build gets no `.env*` file at all (`.dockerignore:13-15` blocks
 * them) and `Dockerfile` only declares two `ARG`s, so any other public var is
 * baked as `undefined` — even when the running container has it, because
 * `docker-compose.yml:12-13` loads `.env.local` at RUN time only.
 *
 * Reading `process.env.NEXT_PUBLIC_X` from a server module would therefore
 * report "present" while the browser still sees nothing. The literals below are
 * frozen by the bundler, so comparing them against the runtime environment is
 * what actually detects that mismatch (`checkEnv` in `env-requirements.ts`).
 *
 * Deliberately NOT `server-only`: these values are public by definition and the
 * module must stay importable from either side.
 *
 * Only list vars a CLIENT component reads. Server-only vars belong in
 * `ENV_REQUIREMENTS`, where the runtime value is the truth.
 */
export const CLIENT_BUILD_TIME_ENV: Record<string, string | undefined> = {
  // src/lib/supabase-browser.ts:18-19 — realtime notification inbox; both must
  // be baked or the client silently degrades to polling.
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  // src/components/Analytic/utils.ts — empty simply disables analytics.
  NEXT_PUBLIC_GA_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
  // src/components/Auth/SocialButtons.tsx — shows the Google button.
  NEXT_PUBLIC_AUTH_GOOGLE: process.env.NEXT_PUBLIC_AUTH_GOOGLE,
  // src/configs/constants.ts — sender address shown in UI copy.
  NEXT_PUBLIC_EMAIL_FROM: process.env.NEXT_PUBLIC_EMAIL_FROM,
};

/** Which client vars break a real feature when they are missing from the build. */
export const CLIENT_VARS_THAT_BREAK_A_FEATURE = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_AUTH_GOOGLE",
] as const;
