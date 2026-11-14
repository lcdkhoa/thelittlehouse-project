import { Prisma } from "@prisma/client";
import { APIError } from "better-auth/api";
import { NextResponse } from "next/server";
import { z } from "zod";
import { reportError } from "@/lib/observability";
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
 * Columns that map 1:1 onto a user-visible form field. A P2002 whose
 * `meta.target` is exactly one of these becomes tier 1 (`field` set). Anything
 * else (composite uniques, internal ids) falls back to tier 2 — never invent a
 * red border on a field the user cannot see.
 */
const FORM_VISIBLE_UNIQUE_FIELDS = new Set(["code", "email", "slug", "key", "phone"]);

function mapUniqueTargetToField(target: unknown): string | undefined {
  if (!Array.isArray(target) || target.length !== 1) return undefined;
  const col = target[0];
  if (typeof col !== "string") return undefined;
  return FORM_VISIBLE_UNIQUE_FIELDS.has(col) ? col : undefined;
}

/** Flatten Zod issues → path → first message (i18n key). Nested paths use dots. */
export function flattenZodFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    if (issue.path.length === 0) continue;
    const path = issue.path.join(".");
    if (fields[path] === undefined) {
      fields[path] = issue.message;
    }
  }
  return fields;
}

/**
 * Maps thrown errors to safe HTTP responses:
 *  - AuthError              → 401/403
 *  - RateLimitError         → 429
 *  - Better Auth APIError   → its own status (e.g. admin guard 401/403, 404)
 *  - ZodError               → 400 with `fields` (path → i18n key)
 *  - Prisma P2025 (no row)  → 404
 *  - Prisma P2002 (unique)  → 409; form-visible column → `field`, else tier-2 key
 *  - everything else        → 500 (logged, message hidden)
 */
export function handleApiError(error: unknown, context: string, req?: Request) {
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
        // Hết dung lượng mà thùng rác đang giữ chỗ: client mời dọn rác thay vì
        // mời nâng gói (spec 2026-08-08 §5.2).
        ...(error.trashedMb != null ? { trashedMb: error.trashedMb } : {}),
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
    return NextResponse.json(
      {
        success: false,
        error: error.message,
        ...(error.field ? { field: error.field } : {}),
      },
      { status: error.status },
    );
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
    const fields = flattenZodFields(error);
    return NextResponse.json(
      {
        success: false,
        error: "errors.validation",
        ...(Object.keys(fields).length > 0 ? { fields } : {}),
      },
      { status: 400 },
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") {
      return jsonError(404, "Resource not found");
    }
    if (error.code === "P2002") {
      const field = mapUniqueTargetToField(error.meta?.target);
      if (field) {
        return NextResponse.json(
          { success: false, error: "errors.field.unique", field },
          { status: 409 },
        );
      }
      return NextResponse.json({ success: false, error: "errors.conflict" }, { status: 409 });
    }
  }

  reportError(error, {
    source: context.includes("/api/cron/") ? "cron" : "api",
    status: 500,
    route: context,
    req,
  });
  // An i18n KEY, not the English sentence this used to send. The stopgap
  // classifies a server string by SHAPE, so "Internal server error" read as real
  // prose written for the user and was passed through untouched — a Vietnamese
  // user's every 500 was an English sentence, and `useFormErrors` could never
  // reach the caller's contextual message because prose outranks a fallback.
  // `errors.generic` is a PLACEHOLDER, so a surface with its own wording ("Could
  // not save profile.") now wins, and one without gets a localized generic.
  // Verified safe: no code branches on the old string, and all 38 remaining
  // raw-error call sites resolve through serverErrorText/serverErrorMessage.
  return jsonError(500, "errors.generic");
}
