import "server-only";

import { jwtVerify } from "jose";
import { auth } from "@/lib/auth-server";

/**
 * Which address is a verification link for? Read it straight out of the signed
 * token (spec §3.1.3) — the confirm page must never trust `?email=`, which is
 * attacker-controlled.
 *
 * A token that does not verify (expired, tampered, wrong secret) or that carries
 * an `updateTo` (that link verifies the NEW address of a change-email flow) gives
 * null, so the caller falls back to asking for the address.
 */
export async function emailFromVerifyToken(
  token: string | null | undefined,
): Promise<string | null> {
  if (!token) return null;
  try {
    const secret = (await auth.$context).secret;
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ["HS256"],
    });
    if (payload.updateTo) return null;
    const email = payload.email;
    if (typeof email !== "string" || email.length === 0) return null;
    return email;
  } catch {
    return null;
  }
}
