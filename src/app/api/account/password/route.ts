import { APIError } from "better-auth/api";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth-server";
import { DomainError, handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { refreshUserSessionCache } from "@/lib/session-cache";
import { changePasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Better Auth signals failures with `APIError.from(status, BASE_ERROR_CODES.X)`,
 * whose body is `{ message, code }` (`defineErrorCodes`,
 * `@better-auth/core/dist/utils/error-codes.mjs`). `handleApiError`'s APIError
 * branch forwards only `body.message` — English prose like "Invalid password" —
 * so a Vietnamese user read that verbatim, and it arrived with no `field` even
 * though it belongs to exactly one input.
 *
 * Mapped HERE and not in `handleApiError`: that helper sits on every route's
 * catch path, so preferring `code` globally would swap real prose for a generic
 * fallback at every Better Auth call site that has no `errors.domain.*` entry
 * yet — the same blast radius D-317 already paid for once. A code missing from
 * this table keeps its prose.
 *
 * `null` = the failure is real but belongs to no input (tier 2).
 */
const PASSWORD_ERROR_FIELDS: Record<string, string | null> = {
  INVALID_PASSWORD: "currentPassword",
  PASSWORD_TOO_SHORT: "newPassword",
  PASSWORD_TOO_LONG: "newPassword",
  CREDENTIAL_ACCOUNT_NOT_FOUND: null,
};

function rethrowWithErrorCode(error: unknown): never {
  if (error instanceof APIError) {
    const code = (error.body as { code?: string } | undefined)?.code;
    if (code && code in PASSWORD_ERROR_FIELDS) {
      const status = typeof error.statusCode === "number" ? error.statusCode : 400;
      throw new DomainError(code, status, PASSWORD_ERROR_FIELDS[code] ?? undefined);
    }
  }
  throw error;
}

// ─── POST /api/account/password ───────────────────────────────────────────────
// Self-service password change. Requires: currentPassword, newPassword (≥8 chars).
// Delegates verification + update to Better Auth's changePassword API.
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "account-password", limit: 10, windowSec: 900 });

    const body = await req.json();
    const { currentPassword, newPassword } = changePasswordSchema.parse(body);

    if (newPassword === currentPassword) {
      throw new DomainError("PASSWORD_UNCHANGED", 400, "newPassword");
    }

    // Better Auth 1.7 deletes EVERY session of this user (including the caller's),
    // then creates a fresh session for the caller and sets its cookie through the
    // nextCookies() plugin — so this is not a self-logout.
    try {
      await auth.api.changePassword({
        headers: req.headers,
        body: { currentPassword, newPassword, revokeOtherSessions: true },
      });
    } catch (error) {
      rethrowWithErrorCode(error);
    }

    const cleared = await prisma.user.updateMany({
      where: { id: user.id, mustChangePassword: true },
      data: { mustChangePassword: false, tempPasswordExpiresAt: null },
    });
    if (cleared.count > 0) {
      await refreshUserSessionCache(user.id);
    }

    return jsonOk({ message: "Password updated successfully" });
  } catch (error) {
    return handleApiError(error, "POST /api/account/password", req);
  }
}
