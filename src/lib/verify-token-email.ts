import "server-only";

import { errors, jwtVerify } from "jose";
import { auth } from "@/lib/auth-server";

/**
 * What is a verification link good for? Decode it straight from the signed
 * token (spec §3.1.3) — the confirm page must never trust `?email=`, which is
 * attacker-controlled.
 *
 * `valid` is a token that verifies (HS256, same secret Better Auth signs with),
 * carries a non-empty `email`, and has no `updateTo` claim. `updateTo` means the
 * link verifies the NEW address of a change-email flow, so it is not a sign-up
 * verification link and is treated as `invalid`.
 *
 * `expired` is the one failure we can report separately: jose 6 checks the
 * signature BEFORE `exp`, so `errors.JWTExpired#payload` is authenticated. The
 * same email/updateTo rules apply to that payload; a failure there (including a
 * wrong signature, which makes jose throw something other than JWTExpired) is
 * `invalid`. The address is never read from `?email=`.
 */
export type VerifyLink =
  { status: "valid"; email: string } | { status: "expired"; email: string } | { status: "invalid" };

/** The address a payload is for, or null when it is not a sign-up link. */
function emailFromPayload(payload: Record<string, unknown> | undefined): string | null {
  if (!payload || payload.updateTo !== undefined) return null;
  const email = payload.email;
  if (typeof email !== "string" || email.length === 0) return null;
  return email;
}

export async function inspectVerifyToken(token: string): Promise<VerifyLink> {
  try {
    const secret = (await auth.$context).secret;
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ["HS256"],
    });
    const email = emailFromPayload(payload);
    return email ? { status: "valid", email } : { status: "invalid" };
  } catch (err) {
    if (err instanceof errors.JWTExpired) {
      const email = emailFromPayload(err.payload);
      return email ? { status: "expired", email } : { status: "invalid" };
    }
    return { status: "invalid" };
  }
}
