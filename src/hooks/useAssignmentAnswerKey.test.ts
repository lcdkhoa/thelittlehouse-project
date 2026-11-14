import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useAssignmentAnswerKey } from "./useAssignmentAnswerKey";

const ok = (data: unknown) => ({ ok: true, json: async () => ({ success: true, data }) });

afterEach(() => vi.unstubAllGlobals());

describe("useAssignmentAnswerKey", () => {
  it("enabled=false ⇒ không gọi mạng, trả rỗng", () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const { result } = renderHook(() => useAssignmentAnswerKey("l1", false, null));
    expect(result.current).toEqual({});
    expect(f).not.toHaveBeenCalled();
  });

  it("đã mở ⇒ map theo questionId", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        ok({
          available: true,
          locked: false,
          hints: [{ questionId: "q1", prompt: "P", sample: "Cách 2.", explanation: null }],
        }),
      ),
    );
    const { result } = renderHook(() => useAssignmentAnswerKey("l1", true, "t1"));
    await waitFor(() =>
      expect(result.current).toEqual({ q1: { sample: "Cách 2.", explanation: null } }),
    );
    expect(fetch).toHaveBeenCalledWith("/api/lessons/l1/assignment/hints");
  });

  it("locked hoặc lỗi mạng ⇒ rỗng, không ném", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ok({ available: true, locked: true, hints: [] })),
    );
    const a = renderHook(() => useAssignmentAnswerKey("l1", true, "t1"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(a.result.current).toEqual({});

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("offline"))),
    );
    const b = renderHook(() => useAssignmentAnswerKey("l1", true, "t2"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(b.result.current).toEqual({});
  });

  it("reloadKey đổi ⇒ tải lại", async () => {
    const f = vi.fn(async () => ok({ available: true, locked: false, hints: [] }));
    vi.stubGlobal("fetch", f);
    const { rerender } = renderHook(({ k }) => useAssignmentAnswerKey("l1", true, k), {
      initialProps: { k: "a" },
    });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    rerender({ k: "b" });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(2));
  });

  it("shareToken được gửi qua query param ?share= khi có (D-443)", async () => {
    const f = vi.fn(async () =>
      ok({
        available: true,
        locked: false,
        hints: [{ questionId: "q1", prompt: "P", sample: "Mẫu", explanation: null }],
      }),
    );
    vi.stubGlobal("fetch", f);
    const { result } = renderHook(() =>
      useAssignmentAnswerKey("l1", true, "t1", "guest-share-token"),
    );
    await waitFor(() =>
      expect(result.current).toEqual({ q1: { sample: "Mẫu", explanation: null } }),
    );
    expect(f).toHaveBeenCalledWith("/api/lessons/l1/assignment/hints?share=guest-share-token");
  });
});
