import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, readApiError } from "./api-fetch";

/**
 * Node test environment has no `window`/`CustomEvent`; stub just enough for
 * apiFetch's feature-locked dispatch path.
 */

function makeResponse(status: number, body: unknown, jsonShouldReject = false): Response {
  const json = jsonShouldReject
    ? vi.fn().mockRejectedValue(new Error("not json"))
    : vi.fn().mockResolvedValue(body);
  const res = {
    status,
    json,
    clone: vi.fn(),
  } as unknown as Response;
  (res.clone as ReturnType<typeof vi.fn>).mockReturnValue(res);
  return res;
}

describe("apiFetch", () => {
  let dispatchEvent: ReturnType<typeof vi.fn>;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    vi.stubGlobal(
      "CustomEvent",
      class {
        type: string;
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      },
    );
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the response unchanged on success", async () => {
    const res = makeResponse(200, { ok: true });
    fetchMock.mockResolvedValue(res);

    const result = await apiFetch("/api/x");

    expect(result).toBe(res);
    expect(dispatchEvent).not.toHaveBeenCalled();
  });

  it("dispatches feature-locked on a 403 FEATURE_LOCKED response with full detail", async () => {
    const res = makeResponse(403, {
      code: "FEATURE_LOCKED",
      feature: "quiz_media",
      requiredPlan: "premium",
      limit: 5,
      current: 6,
    });
    fetchMock.mockResolvedValue(res);

    await apiFetch("/api/x");

    expect(dispatchEvent).toHaveBeenCalledOnce();
    const event = dispatchEvent.mock.calls[0][0] as { type: string; detail: unknown };
    expect(event.type).toBe("feature-locked");
    expect(event.detail).toEqual({
      feature: "quiz_media",
      requiredPlan: "premium",
      limit: 5,
      current: 6,
    });
  });

  it("defaults optional detail fields to null when absent", async () => {
    const res = makeResponse(403, { code: "FEATURE_LOCKED", feature: "autosave" });
    fetchMock.mockResolvedValue(res);

    await apiFetch("/api/x");

    const event = dispatchEvent.mock.calls[0][0] as { detail: unknown };
    expect(event.detail).toEqual({
      feature: "autosave",
      requiredPlan: null,
      limit: null,
      current: null,
    });
  });

  it("does not dispatch for a 403 that isn't FEATURE_LOCKED", async () => {
    const res = makeResponse(403, { code: "FORBIDDEN" });
    fetchMock.mockResolvedValue(res);

    await apiFetch("/api/x");

    expect(dispatchEvent).not.toHaveBeenCalled();
  });

  it("does not dispatch and does not throw when the 403 body isn't valid JSON", async () => {
    const res = makeResponse(403, null, true);
    fetchMock.mockResolvedValue(res);

    await expect(apiFetch("/api/x")).resolves.toBe(res);
    expect(dispatchEvent).not.toHaveBeenCalled();
  });

  it("does not dispatch for non-403 error statuses", async () => {
    const res = makeResponse(500, { code: "FEATURE_LOCKED" });
    fetchMock.mockResolvedValue(res);

    await apiFetch("/api/x");

    expect(dispatchEvent).not.toHaveBeenCalled();
  });

  it("forwards input and init through to fetch", async () => {
    const res = makeResponse(200, {});
    fetchMock.mockResolvedValue(res);
    const init = { method: "POST" };

    await apiFetch("/api/x", init);

    expect(fetchMock).toHaveBeenCalledWith("/api/x", init);
  });

  it("still dispatches FEATURE_LOCKED after parse helpers exist (no regression)", async () => {
    const res = makeResponse(403, {
      code: "FEATURE_LOCKED",
      feature: "quiz_media",
      requiredPlan: "premium",
    });
    fetchMock.mockResolvedValue(res);

    const result = await apiFetch("/api/x");
    expect(result).toBe(res);
    expect(dispatchEvent).toHaveBeenCalledOnce();
  });
});

describe("readApiError", () => {
  it("classifies a JSON error body into a tier", async () => {
    const res = makeResponse(409, {
      success: false,
      error: "errors.field.unique",
      field: "code",
    });
    const parsed = await readApiError(res);
    expect(parsed.tier).toBe(1);
    expect(parsed.field).toBe("code");
  });

  it("treats a non-JSON body as tier 3", async () => {
    const res = makeResponse(500, null, true);
    const parsed = await readApiError(res);
    expect(parsed.tier).toBe(3);
  });
});
