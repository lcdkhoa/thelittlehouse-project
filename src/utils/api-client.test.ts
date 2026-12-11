import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "./api-client";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

function jsonResponse(ok: boolean, body: unknown) {
  return { ok, json: vi.fn().mockResolvedValue(body) };
}

describe("apiClient", () => {
  it("performs a GET with no body/content-type header by default", async () => {
    fetchMock.mockResolvedValue(jsonResponse(true, { success: true, data: { id: "1" } }));
    const result = await apiClient("/api/x");
    expect(result).toEqual({ id: "1" });
    expect(fetchMock).toHaveBeenCalledWith("/api/x", {
      method: "GET",
      headers: undefined,
      body: undefined,
    });
  });

  it("serializes a JSON body and sets Content-Type for a write", async () => {
    fetchMock.mockResolvedValue(jsonResponse(true, { success: true, data: { ok: true } }));
    const payload = { name: "test" };
    await apiClient("/api/x", "POST", payload);
    expect(fetchMock).toHaveBeenCalledWith("/api/x", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  });

  it("returns json.data on success", async () => {
    fetchMock.mockResolvedValue(jsonResponse(true, { success: true, data: [1, 2, 3] }));
    expect(await apiClient("/api/x")).toEqual([1, 2, 3]);
  });

  it("throws with json.error when res.ok is false", async () => {
    fetchMock.mockResolvedValue(jsonResponse(false, { success: false, error: "Not found" }));
    await expect(apiClient("/api/x")).rejects.toThrow("Not found");
  });

  it("throws when success:false even if res.ok is true", async () => {
    fetchMock.mockResolvedValue(jsonResponse(true, { success: false, error: "Bad request" }));
    await expect(apiClient("/api/x")).rejects.toThrow("Bad request");
  });

  it("throws with empty message when error field is missing", async () => {
    fetchMock.mockResolvedValue(jsonResponse(false, {}));
    await expect(apiClient("/api/x")).rejects.toThrow("");
  });

  it("falls back to an empty object when response body isn't valid JSON", async () => {
    const res = { ok: false, json: vi.fn().mockRejectedValue(new Error("bad json")) };
    fetchMock.mockResolvedValue(res);
    await expect(apiClient("/api/x")).rejects.toThrow("");
  });

  it("attaches json.code onto the thrown Error when present, and leaves it undefined otherwise", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(false, {
        success: false,
        error: "This feature requires a higher plan",
        code: "FEATURE_LOCKED",
      }),
    );
    await expect(apiClient("/api/x")).rejects.toMatchObject({
      message: "This feature requires a higher plan",
      code: "FEATURE_LOCKED",
    });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(false, {
        success: false,
        error: "Not found",
      }),
    );
    try {
      await apiClient("/api/x");
      expect.unreachable("should have thrown");
    } catch (e) {
      expect((e as Error).message).toBe("Not found");
      expect((e as { code?: unknown }).code).toBeUndefined();
    }
  });
});
