import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLessonNotes, type LessonNoteDto } from "./useLessonNotes";

const NOTE: LessonNoteDto = {
  id: "note-1",
  lessonId: "lesson-1",
  courseId: "course-1",
  body: "hello",
  anchor: null,
  color: null,
  timestampSec: null,
  createdAt: "2026-07-15T00:00:00.000Z",
  updatedAt: "2026-07-15T00:00:00.000Z",
};

function jsonResponse(body: unknown, ok = true) {
  return {
    ok,
    json: () => Promise.resolve(body),
  } as Response;
}

describe("useLessonNotes", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not fetch when disabled", async () => {
    const { result } = renderHook(() => useLessonNotes("lesson-1", false));
    expect(fetch).not.toHaveBeenCalled();
    expect(result.current.notes).toEqual([]);
    expect(result.current.loaded).toBe(false);
  });

  it("does not fetch when lessonId is empty", async () => {
    renderHook(() => useLessonNotes("", true));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("loads notes on mount when enabled", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: [NOTE] }),
    );
    const { result } = renderHook(() => useLessonNotes("lesson-1", true));

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.notes).toEqual([NOTE]);
    expect(fetch).toHaveBeenCalledWith("/api/lessons/lesson-1/notes");
  });

  it("marks loaded=true but keeps notes empty when the API returns success:false", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false, error: "nope" }),
    );
    const { result } = renderHook(() => useLessonNotes("lesson-1", true));

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.notes).toEqual([]);
  });

  it("never blocks the lesson: fetch rejection still sets loaded=true", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));
    const { result } = renderHook(() => useLessonNotes("lesson-1", true));

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.notes).toEqual([]);
  });

  it("resets notes/loaded when lessonId changes", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      jsonResponse({ success: true, data: [NOTE] }),
    );
    const { result, rerender } = renderHook(({ id }) => useLessonNotes(id, true), {
      initialProps: { id: "lesson-1" },
    });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.notes).toEqual([NOTE]);

    rerender({ id: "lesson-2" });
    // Immediately after the id change (before the new fetch resolves) state resets.
    expect(result.current.notes).toEqual([]);
    await waitFor(() => expect(result.current.loaded).toBe(true));
  });

  describe("create", () => {
    it("appends the returned note on success", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [] })) // initial load
        .mockResolvedValueOnce(jsonResponse({ success: true, data: NOTE })); // create
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let created: LessonNoteDto | null = null;
      await act(async () => {
        created = await result.current.create({ body: "hello" });
      });

      expect(created).toEqual(NOTE);
      expect(result.current.notes).toEqual([NOTE]);
      expect(fetch).toHaveBeenLastCalledWith(
        "/api/lessons/lesson-1/notes",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("sets error 'limit' when the server reports NOTE_LIMIT", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [] }))
        .mockResolvedValueOnce(
          jsonResponse({ success: false, details: { code: "NOTE_LIMIT" } }, false),
        );
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let created: LessonNoteDto | null = NOTE;
      await act(async () => {
        created = await result.current.create({ body: "hello" });
      });

      expect(created).toBeNull();
      expect(result.current.error).toBe("limit");
      expect(result.current.notes).toEqual([]);
    });

    it("sets error 'save' on a generic failure response", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [] }))
        .mockResolvedValueOnce(jsonResponse({ success: false }, false));
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      await act(async () => {
        await result.current.create({ body: "hello" });
      });

      expect(result.current.error).toBe("save");
    });

    it("sets error 'save' when fetch throws", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [] }))
        .mockRejectedValueOnce(new Error("network"));
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      await act(async () => {
        await result.current.create({ body: "hello" });
      });

      expect(result.current.error).toBe("save");
      expect(result.current.notes).toEqual([]);
    });
  });

  describe("update", () => {
    it("optimistically patches and keeps the change on success", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [NOTE] }))
        .mockResolvedValueOnce(jsonResponse({}, true));
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let ok = false;
      await act(async () => {
        ok = await result.current.update(NOTE.id, { body: "updated" });
      });

      expect(ok).toBe(true);
      expect(result.current.notes[0].body).toBe("updated");
      expect(fetch).toHaveBeenLastCalledWith(
        `/api/notes/${NOTE.id}`,
        expect.objectContaining({ method: "PATCH" }),
      );
    });

    it("on server rejection: rolls back to the pre-update array and sets error 'save'", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [NOTE] }))
        .mockResolvedValueOnce(jsonResponse({}, false));
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let ok = true;
      await act(async () => {
        ok = await result.current.update(NOTE.id, { body: "updated" });
      });

      expect(ok).toBe(false);
      expect(result.current.notes).toEqual([NOTE]);
      expect(result.current.error).toBe("save");
    });

    it("on a thrown fetch error: rolls back to the pre-update array and sets error 'save'", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [NOTE] }))
        .mockRejectedValueOnce(new Error("network"));
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      await act(async () => {
        await result.current.update(NOTE.id, { body: "updated" });
      });

      expect(result.current.notes).toEqual([NOTE]);
      expect(result.current.error).toBe("save");
    });
  });

  describe("remove", () => {
    it("optimistically removes and stays removed on success", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [NOTE] }))
        .mockResolvedValueOnce(jsonResponse({}, true));
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let ok = false;
      await act(async () => {
        ok = await result.current.remove(NOTE.id);
      });

      expect(ok).toBe(true);
      expect(result.current.notes).toEqual([]);
      expect(fetch).toHaveBeenLastCalledWith(
        `/api/notes/${NOTE.id}`,
        expect.objectContaining({ method: "DELETE" }),
      );
    });

    it("on server rejection: rolls back to the pre-remove array and sets error 'delete'", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: [NOTE] }))
        .mockResolvedValueOnce(jsonResponse({}, false));
      const { result } = renderHook(() => useLessonNotes("lesson-1", true));
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let ok = true;
      await act(async () => {
        ok = await result.current.remove(NOTE.id);
      });

      expect(ok).toBe(false);
      expect(result.current.notes).toEqual([NOTE]);
      expect(result.current.error).toBe("delete");
    });
  });

  it("clearError resets the error field", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: [] }),
    );
    const { result } = renderHook(() => useLessonNotes("lesson-1", true));
    await waitFor(() => expect(result.current.loaded).toBe(true));

    act(() => {
      result.current.clearError();
    });
    expect(result.current.error).toBeNull();
  });

  describe("guest mode (D-443 #10)", () => {
    it("đọc, tạo, sửa, xoá trong localStorage guest-notes:{courseId} và không gọi API mạng", async () => {
      const storedNote = {
        id: "guest-1",
        lessonId: "lesson-1",
        courseId: "course-1",
        body: "Ghi chú cũ",
        anchor: null,
        color: null,
        timestampSec: null,
        createdAt: "2026-07-15T00:00:00.000Z",
        updatedAt: "2026-07-15T00:00:00.000Z",
      };
      localStorage.setItem("guest-notes:course-1", JSON.stringify([storedNote]));

      const { result } = renderHook(() =>
        useLessonNotes("lesson-1", true, { isGuest: true, courseId: "course-1" }),
      );

      await waitFor(() => expect(result.current.loaded).toBe(true));
      expect(result.current.notes).toEqual([storedNote]);
      expect(fetch).not.toHaveBeenCalled();

      // Create
      let created: LessonNoteDto | null = null;
      await act(async () => {
        created = await result.current.create({ body: "Ghi chú mới" });
      });
      expect(created).toBeTruthy();
      expect(created?.body).toBe("Ghi chú mới");
      expect(result.current.notes).toHaveLength(2);
      expect(fetch).not.toHaveBeenCalled();

      // Update
      await act(async () => {
        await result.current.update("guest-1", { body: "Đã sửa" });
      });
      expect(result.current.notes.find((n) => n.id === "guest-1")?.body).toBe("Đã sửa");
      expect(fetch).not.toHaveBeenCalled();

      // Remove
      await act(async () => {
        await result.current.remove("guest-1");
      });
      expect(result.current.notes.find((n) => n.id === "guest-1")).toBeUndefined();
      expect(fetch).not.toHaveBeenCalled();

      // LocalStorage should reflect the deletion
      const raw = localStorage.getItem("guest-notes:course-1");
      const list = JSON.parse(raw!);
      expect((list as LessonNoteDto[]).find((n) => n.id === "guest-1")).toBeUndefined();
    });

    it("khách học thử ghi trial-notes, khách share ghi guest-notes (D-444 R2-M2)", async () => {
      // 1. Khách share
      const { result: shareResult } = renderHook(() =>
        useLessonNotes("lesson-1", true, { isGuest: true, isTrial: false, courseId: "course-1" }),
      );
      await waitFor(() => expect(shareResult.current.loaded).toBe(true));
      await act(async () => {
        await shareResult.current.create({ body: "Share note" });
      });
      expect(localStorage.getItem("guest-notes:course-1")).toContain("Share note");
      expect(localStorage.getItem("trial-notes:course-1")).toBeNull();

      // 2. Khách học thử
      const { result: trialResult } = renderHook(() =>
        useLessonNotes("lesson-1", true, { isGuest: true, isTrial: true, courseId: "course-1" }),
      );
      await waitFor(() => expect(trialResult.current.loaded).toBe(true));
      await act(async () => {
        await trialResult.current.create({ body: "Trial note" });
      });
      expect(localStorage.getItem("trial-notes:course-1")).toContain("Trial note");
      expect(localStorage.getItem("guest-notes:course-1")).not.toContain("Trial note");
    });

    it("tạo ghi chú học thử có id bắt đầu bằng trial-", async () => {
      const { result } = renderHook(() =>
        useLessonNotes("lesson-1", true, {
          isGuest: true,
          isTrial: true,
          courseId: "course-trial-id",
        }),
      );
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let created: LessonNoteDto | null = null;
      await act(async () => {
        created = await result.current.create({ body: "Trial note" });
      });

      expect(created?.id).toMatch(/^trial-[^\s(){}=>]+$/);
    });

    it("tạo ghi chú khách share có id bắt đầu bằng guest-", async () => {
      const { result } = renderHook(() =>
        useLessonNotes("lesson-1", true, {
          isGuest: true,
          isTrial: false,
          courseId: "course-share-id",
        }),
      );
      await waitFor(() => expect(result.current.loaded).toBe(true));

      let created: LessonNoteDto | null = null;
      await act(async () => {
        created = await result.current.create({ body: "Share note" });
      });

      expect(created?.id).toMatch(/^guest-[^\s(){}=>]+$/);
    });
  });
});
