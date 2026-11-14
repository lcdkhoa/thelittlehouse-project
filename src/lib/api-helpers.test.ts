import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { APIError } from "better-auth/api";
import { describe, expect, it } from "vitest";
import { z } from "zod";

/**
 * We exercise `handleApiError`'s error → HTTP mapping plus the jsonOk/jsonError
 * envelopes. `@/lib/auth` is fully mocked (its real module pulls in the Better
 * Auth server + prisma chain) but re-exports a real `AuthError` class so
 * `handleApiError`'s instanceof mapping still works end to end — the same
 * pattern as src/app/api/courses/route.test.ts. Prisma errors are constructed
 * as real `Prisma.PrismaClientKnownRequestError` instances because the source
 * detects them with `instanceof`, not a bare `.code` check.
 */
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError };
});
vi.mock("./auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError };
});

import { DomainError, handleApiError, jsonError, jsonOk } from "./api-helpers";
import { AuthError } from "@/lib/auth";
import { FeatureError } from "./entitlements-core";
import { RateLimitError } from "./rate-limit";

async function body(res: Response) {
  return res.json();
}

describe("jsonOk", () => {
  it("wraps data in a success envelope with a default 200", async () => {
    const res = jsonOk({ id: "x" });
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ success: true, data: { id: "x" } });
  });

  it("honors a custom status (e.g. 201)", async () => {
    const res = jsonOk({ id: "y" }, 201);
    expect(res.status).toBe(201);
  });
});

describe("jsonError", () => {
  it("wraps an error message in a failure envelope", async () => {
    const res = jsonError(400, "Bad");
    expect(res.status).toBe(400);
    expect(await body(res)).toEqual({ success: false, error: "Bad" });
  });

  it("includes details only when provided", async () => {
    const withDetails = jsonError(422, "Nope", { field: "x" });
    expect(await body(withDetails)).toEqual({
      success: false,
      error: "Nope",
      details: { field: "x" },
    });
    const withoutDetails = await body(jsonError(422, "Nope"));
    expect(withoutDetails).not.toHaveProperty("details");
  });
});

describe("handleApiError", () => {
  it("maps AuthError to its own status (401 / 403)", async () => {
    const r401 = handleApiError(new AuthError(401, "Unauthorized"), "t");
    expect(r401.status).toBe(401);
    expect(await body(r401)).toEqual({ success: false, error: "Unauthorized" });

    const r403 = handleApiError(new AuthError(403, "Forbidden"), "t");
    expect(r403.status).toBe(403);
    expect(await body(r403)).toEqual({ success: false, error: "Forbidden" });
  });

  it("maps FeatureError to 403 with the FEATURE_LOCKED payload", async () => {
    const err = new FeatureError(
      "autosave",
      { key: "premium", name: "Premium" },
      {
        message: "Upgrade needed",
        limit: 10,
        current: 12,
      },
    );
    const res = handleApiError(err, "t");
    expect(res.status).toBe(403);
    expect(await body(res)).toEqual({
      success: false,
      error: "Upgrade needed",
      code: "FEATURE_LOCKED",
      feature: "autosave",
      requiredPlan: { key: "premium", name: "Premium" },
      limit: 10,
      current: 12,
    });
  });

  // Hết dung lượng mà thùng rác đang giữ chỗ (spec 2026-08-08 §5.2): con số này
  // phải ĐI RA TỚI CLIENT, nếu không UI vẫn mời nâng gói trong khi câu trả lời
  // đúng là dọn rác.
  it("gửi kèm trashedMb khi lỗi hết dung lượng mang nó", async () => {
    const err = new FeatureError("storage_max_mb", null, {
      message: "Storage limit reached",
      limit: 200,
      current: 199,
      trashedMb: 40,
    });
    expect(await body(handleApiError(err, "t"))).toMatchObject({ trashedMb: 40 });
  });

  it("KHÔNG gửi trashedMb cho lỗi tính năng khác (khoá không liên quan dung lượng)", async () => {
    const err = new FeatureError("autosave", null, { message: "x" });
    expect(await body(handleApiError(err, "t"))).not.toHaveProperty("trashedMb");
  });

  it("maps FeatureError to 403 without limit/current keys when the error carries neither", async () => {
    const err = new FeatureError(
      "autosave",
      { key: "premium", name: "Premium" },
      { message: "Upgrade needed" },
    );
    const res = handleApiError(err, "t");
    expect(res.status).toBe(403);
    const json = await body(res);
    expect(json).not.toHaveProperty("limit");
    expect(json).not.toHaveProperty("current");
  });

  it("maps RateLimitError to 429", async () => {
    const res = handleApiError(new RateLimitError(), "t");
    expect(res.status).toBe(429);
    expect((await body(res)).success).toBe(false);
  });

  it("maps DomainError to its configured status", async () => {
    const res = handleApiError(new DomainError("DOWNGRADE_NOT_LOWER", 409), "t");
    expect(res.status).toBe(409);
    expect(await body(res)).toEqual({ success: false, error: "DOWNGRADE_NOT_LOWER" });
  });

  it("includes DomainError.field when provided (tier-1 routing), without breaking 2-arg throws", async () => {
    const res = handleApiError(new DomainError("DISCOUNT_CODE_TAKEN", 409, "code"), "t");
    expect(res.status).toBe(409);
    expect(await body(res)).toEqual({
      success: false,
      error: "DISCOUNT_CODE_TAKEN",
      field: "code",
    });
  });

  it("maps a Better Auth APIError to its numeric statusCode + body message", async () => {
    const err = new APIError(401, { message: "Session expired" });
    const res = handleApiError(err, "t");
    expect(res.status).toBe(401);
    expect(await body(res)).toEqual({ success: false, error: "Session expired" });
  });

  it("defaults a Better Auth APIError to 400 when statusCode isn't a number, falling back to error.message", async () => {
    // A status key not present in better-call's statusCodes map resolves
    // `statusCode` to `undefined` (not a number) — the code should default to
    // 400 rather than pass through a non-numeric status.
    const err = new APIError("NOT_A_REAL_STATUS" as never, undefined);
    const res = handleApiError(err, "t");
    expect(res.status).toBe(400);
    // No body.message was given, so it falls through to the Error's own
    // message (an empty string here, since no message was passed to super()).
    expect((await body(res)).error).toBe("");
  });

  it("falls back to a fixed message when neither the body nor the error itself carry one", async () => {
    const err = new APIError(400, undefined);
    // A real Error-derived APIError always has `.message` as a string (empty
    // when unset, never null/undefined), so this defensive final fallback is
    // otherwise unreachable — force it to simulate the worst case.
    Object.defineProperty(err, "message", { value: undefined, configurable: true });
    const res = handleApiError(err, "t");
    expect(res.status).toBe(400);
    expect((await body(res)).error).toBe("Request failed");
  });

  it("maps a ZodError to 400 with fields (i18n keys) and keeps details out of the payload", async () => {
    const schema = z.object({
      name: z.string(),
      minOrderAmount: z.number().min(1, "errors.field.minOrderMin"),
    });
    const parsed = schema.safeParse({ name: 123, minOrderAmount: 0 });
    expect(parsed.success).toBe(false);
    const res = handleApiError(parsed.error, "t");
    expect(res.status).toBe(400);
    const json = await body(res);
    expect(json.success).toBe(false);
    expect(json.error).toBe("errors.validation");
    expect(json.fields.name).toBeDefined();
    expect(json.fields.minOrderAmount).toBe("errors.field.minOrderMin");
    // `details` (zod's treeified tree) existed for ONE reader —
    // applyServerFieldErrors — which is gone. `fields` is the
    // whole tier-1 contract now, so shipping the tree as well would be a second,
    // richer shape nobody parses and every new form could drift onto.
    expect(json.details).toBeUndefined();
  });

  it("flattens nested Zod paths with dot notation and keeps the first issue per field", async () => {
    const schema = z.object({
      options: z.array(z.object({ text: z.string().min(1, "errors.field.required") })),
    });
    const parsed = schema.safeParse({ options: [{ text: "" }] });
    expect(parsed.success).toBe(false);
    const json = await body(handleApiError(parsed.error, "t"));
    expect(json.fields["options.0.text"]).toBe("errors.field.required");
  });

  it("maps Prisma P2025 (no row) to 404", async () => {
    const err = new Prisma.PrismaClientKnownRequestError("Not found", {
      code: "P2025",
      clientVersion: "7.0.0",
    });
    const res = handleApiError(err, "t");
    expect(res.status).toBe(404);
    expect(await body(res)).toEqual({ success: false, error: "Resource not found" });
  });

  it("maps Prisma P2002 on a form-visible column to tier 1 (field + i18n key)", async () => {
    const err = new Prisma.PrismaClientKnownRequestError("Unique", {
      code: "P2002",
      clientVersion: "7.0.0",
      meta: { target: ["code"] },
    });
    const res = handleApiError(err, "t");
    expect(res.status).toBe(409);
    expect(await body(res)).toEqual({
      success: false,
      error: "errors.field.unique",
      field: "code",
    });
  });

  it("falls back to tier 2 for P2002 on a non-form / composite target (no field painted)", async () => {
    const composite = new Prisma.PrismaClientKnownRequestError("Unique", {
      code: "P2002",
      clientVersion: "7.0.0",
      meta: { target: ["email", "name"] },
    });
    expect(await body(handleApiError(composite, "t"))).toEqual({
      success: false,
      error: "errors.conflict",
    });

    const unknown = new Prisma.PrismaClientKnownRequestError("Unique", {
      code: "P2002",
      clientVersion: "7.0.0",
      meta: { target: ["openClassId"] },
    });
    expect(await body(handleApiError(unknown, "t"))).toEqual({
      success: false,
      error: "errors.conflict",
    });
  });

  it("falls back to tier 2 for P2002 without a target", async () => {
    const err = new Prisma.PrismaClientKnownRequestError("Unique", {
      code: "P2002",
      clientVersion: "7.0.0",
    });
    const res = handleApiError(err, "t");
    expect(res.status).toBe(409);
    expect(await body(res)).toEqual({ success: false, error: "errors.conflict" });
  });

  it("falls back to 500 for an unknown/unmapped error (message hidden)", async () => {
    const res = handleApiError(new Error("boom secret"), "t");
    expect(res.status).toBe(500);
    // A KEY, not an English sentence: the client classifies server strings by
    // shape, so prose is passed through verbatim and would reach a Vietnamese
    // user as "Internal server error" — while also outranking the surface's own
    // contextual message. The thrown message itself stays hidden either way.
    expect(await body(res)).toEqual({ success: false, error: "errors.generic" });
    expect(await body(handleApiError(new Error("boom secret"), "t"))).not.toMatchObject({
      error: expect.stringContaining("boom secret"),
    });
  });

  it("falls back to 500 for a non-P2025/P2002 Prisma code", async () => {
    const err = new Prisma.PrismaClientKnownRequestError("Other", {
      code: "P2003",
      clientVersion: "7.0.0",
    });
    const res = handleApiError(err, "t");
    expect(res.status).toBe(500);
  });

  describe("observability integration", () => {
    let tmpDir: string;
    const originalLogDir = process.env.LOG_DIR;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-api-helpers-test-"));
      process.env.LOG_DIR = tmpDir;
    });

    afterEach(() => {
      if (originalLogDir === undefined) delete process.env.LOG_DIR;
      else process.env.LOG_DIR = originalLogDir;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it("emits reportError to error.log on 500 with source api and request details", async () => {
      const req = new Request("http://localhost/api/test?token=secret123", {
        headers: { "cf-ray": "ray-test-123" },
      });
      const res = handleApiError(new Error("unexpected crash"), "GET /api/test", req);
      expect(res.status).toBe(500);
      expect(await body(res)).toEqual({ success: false, error: "errors.generic" });

      const logFile = path.join(tmpDir, "error.log");
      expect(fs.existsSync(logFile)).toBe(true);
      const lines = fs.readFileSync(logFile, "utf8").trim().split("\n");
      const last = JSON.parse(lines.at(-1)!);
      expect(last.source).toBe("api");
      expect(last.status).toBe(500);
      expect(last.route).toBe("GET /api/test");
      expect(last.url).toBe("/api/test?token=***");
      expect(last.requestId).toBe("ray-test-123");
    });

    it("emits source cron when route context includes /api/cron/", async () => {
      const res = handleApiError(new Error("cron error"), "GET /api/cron/asr-sweep");
      expect(res.status).toBe(500);

      const logFile = path.join(tmpDir, "error.log");
      const lines = fs.readFileSync(logFile, "utf8").trim().split("\n");
      const last = JSON.parse(lines.at(-1)!);
      expect(last.source).toBe("cron");
      expect(last.status).toBe(500);
      expect(last.route).toBe("GET /api/cron/asr-sweep");
    });

    it("does not emit reportError for 4xx errors", async () => {
      handleApiError(new AuthError(401, "unauthorized"), "GET /api/guarded");
      handleApiError(new AuthError(403, "forbidden"), "GET /api/guarded");
      handleApiError(
        new Prisma.PrismaClientKnownRequestError("Not found", {
          code: "P2025",
          clientVersion: "7.0.0",
        }),
        "GET /api/guarded",
      );

      const logFile = path.join(tmpDir, "error.log");
      expect(fs.existsSync(logFile)).toBe(false);
    });
  });
});
