import { Prisma } from "@prisma/client";
import { APIError } from "better-auth/api";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError } from "./auth";
import { DomainError } from "./domain-error";
import { FeatureError } from "./entitlements-core";
import { RateLimitError } from "./rate-limit";

/**
 * Shared API helpers: consistent JSON success/error envelopes and centralized
 * error mapping for the content CRUD routes.
 */

// Defined in its own import-free module so pure libraries can throw it without
// dragging this file's auth/Prisma chain in; re-exported here so the historical
// `import { DomainError } from "@/lib/api-helpers"` keeps working.
export { DomainError };

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

export function jsonError(status: number, error: string, details?: unknown) {
  return NextResponse.json({ success: false, error, ...(details ? { details } : {}) }, { status });
}

/**
 * Maps thrown errors to safe HTTP responses:
 *  - AuthError              → 401/403
 *  - RateLimitError         → 429
 *  - Better Auth APIError   → its own status (e.g. admin guard 401/403, 404)
 *  - ZodError               → 400 with field issues
 *  - Prisma P2025 (no row)  → 404
 *  - Prisma P2002 (unique)  → 409 conflict
 *  - everything else        → 500 (logged, message hidden)
 */
export function handleApiError(error: unknown, context: string) {
  if (error instanceof FeatureError) {
    return NextResponse.json(
      {
        success: false,
        error: error.message,
        code: "FEATURE_LOCKED",
        feature: error.feature,
        requiredPlan: error.requiredPlan,
        ...(error.limit != null ? { limit: error.limit } : {}),
        ...(error.current != null ? { current: error.current } : {}),
      },
      { status: 403 },
    );
  }

  if (error instanceof AuthError) {
    return jsonError(error.status, error.message);
  }

  if (error instanceof RateLimitError) {
    return jsonError(429, error.message);
  }

  if (error instanceof DomainError) {
    return jsonError(error.status, error.message);
  }

  if (error instanceof APIError) {
    const status = typeof error.statusCode === "number" ? error.statusCode : 400;
    const message =
      (error.body as { message?: string } | undefined)?.message ??
      error.message ??
      "Request failed";
    return jsonError(status, message);
  }

  if (error instanceof z.ZodError) {
    return jsonError(400, "Validation failed", z.treeifyError(error));
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") {
      return jsonError(404, "Resource not found");
    }
    if (error.code === "P2002") {
      const target = (error.meta?.target as string[] | undefined)?.join(", ");
      return jsonError(409, `A record with this ${target ?? "value"} already exists`);
    }
  }

  console.error(`[${context}]`, error);
  return jsonError(500, "Internal server error");
}
