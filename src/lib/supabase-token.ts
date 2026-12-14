import "server-only";
import { createHmac } from "node:crypto";

/**
 * Mint a Supabase-compatible JWT for the current Better Auth user.
 *
 * The app authenticates with Better Auth, not Supabase Auth, so the Supabase
 * Realtime channel has no identity by default (anon role → RLS returns nothing).
 * We bridge that by signing a short-lived HS256 token with the project's JWT
 * secret (`SUPABASE_JWT_SECRET`), carrying `sub = <userId>` and
 * `role = authenticated`. The client passes it to `supabase.realtime.setAuth()`,
 * so RLS policies can match `auth.jwt() ->> 'sub'` against the row's `userId`.
 *
 * Returns null when the secret isn't configured — callers fall back to polling.
 */
export function mintSupabaseToken(userId: string, ttlSeconds = 3600): string | null {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) return null;

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    aud: "authenticated",
    sub: userId,
    role: "authenticated",
    iat: now,
    exp: now + ttlSeconds,
  };

  const enc = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const signingInput = `${enc(header)}.${enc(payload)}`;
  const signature = createHmac("sha256", secret).update(signingInput).digest("base64url");
  return `${signingInput}.${signature}`;
}
