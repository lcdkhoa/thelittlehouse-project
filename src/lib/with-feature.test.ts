import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The withFeature HOF runs the boolean gate before the handler and routes any
 * thrown error through handleApiError. We mock the entitlement gate; api-helpers
 * (handleApiError) stays real so the FeatureError→403 mapping is exercised.
 */

vi.mock("@/lib/entitlements", () => ({ requireFeature: vi.fn() }));

// handleApiError transitively imports @/lib/auth → @/lib/prisma; stub both so the
// prisma client (which throws without DATABASE_URL) is never constructed. AuthError
// must be a real class so handleApiError's instanceof branch is well-formed.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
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

import { withFeature } from "./with-feature";
import { FeatureError } from "./entitlements-core";
import { requireFeature } from "@/lib/entitlements";

const mockedRequireFeature = vi.mocked(requireFeature);

function makeReq(): NextRequest {
  return {
    method: "POST",
    url: "https://example.com/api/thing",
  } as unknown as NextRequest;
}

beforeEach(() => vi.clearAllMocks());

describe("withFeature", () => {
  it("runs the handler when the gate passes", async () => {
    mockedRequireFeature.mockResolvedValue(undefined);
    const handler = vi.fn(async () => new Response("ok", { status: 200 }));

    const wrapped = withFeature("autosave", handler);
    const res = await wrapped(makeReq(), {});

    expect(mockedRequireFeature).toHaveBeenCalledWith(expect.anything(), "autosave");
    expect(handler).toHaveBeenCalledOnce();
    expect(res.status).toBe(200);
  });

  it("short-circuits to a 403 envelope when the gate throws FeatureError", async () => {
    mockedRequireFeature.mockRejectedValue(new FeatureError("autosave", null));
    const handler = vi.fn();

    const wrapped = withFeature("autosave", handler);
    const res = await wrapped(makeReq(), {});
    const body = await res.json();

    expect(handler).not.toHaveBeenCalled();
    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
  });

  it("routes a handler error through handleApiError too", async () => {
    mockedRequireFeature.mockResolvedValue(undefined);
    const handler = vi.fn(async () => {
      throw new FeatureError("autosave", null);
    });

    const wrapped = withFeature("autosave", handler);
    const res = await wrapped(makeReq(), {});

    expect(res.status).toBe(403);
  });
});
