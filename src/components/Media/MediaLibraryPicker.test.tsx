import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, userEvent, waitFor } from "../../../test/render";
import ModernDialog from "@/components/ModernDialog";
import MediaLibraryPicker from "./MediaLibraryPicker";

/** A single READY-ish asset row as returned by GET /api/media/assets. */
function asset(over: Partial<Record<string, unknown>> = {}) {
  return {
    bunnyVideoId: null,
    url: "https://cdn/a.mp3",
    name: "song.mp3",
    thumbnailUrl: null,
    durationSec: null,
    ...over,
  };
}

/** Capture every fetch URL and reply with the given asset list. */
function stubAssets(list: unknown[], facets: { courses?: { id: string; title: string }[] } = {}) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    calls.push(String(url));
    return {
      ok: true,
      json: async () => ({
        success: true,
        data: { assets: list, facets: { courses: facets.courses ?? [] } },
      }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("MediaLibraryPicker — audio never gates on READY (bug: library import showed nothing)", () => {
  it("lists audio assets and does NOT request status=READY", async () => {
    // Audio has no server-side processing, so its assets stay UPLOADING forever
    // (spec §5). The picker must show them regardless of status.
    const { calls } = stubAssets([asset({ name: "one.mp3" }), asset({ name: "two.mp3" })]);
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "en" });

    await waitFor(() => expect(screen.getByText("one.mp3")).toBeInTheDocument());
    expect(screen.getByText("two.mp3")).toBeInTheDocument();

    const assetsCall = calls.find((c) => c.includes("/api/media/assets"))!;
    expect(assetsCall).toContain("kind=AUDIO");
    expect(assetsCall).not.toContain("status=READY");
  });

  it("picks an audio row through onPick", async () => {
    stubAssets([asset({ name: "pick-me.mp3", url: "https://cdn/pick.mp3" })]);
    const onPick = vi.fn();
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={onPick} />, { locale: "en" });

    fireEvent.click(await screen.findByText("pick-me.mp3"));
    expect(onPick).toHaveBeenCalledWith(
      expect.objectContaining({ url: "https://cdn/pick.mp3", name: "pick-me.mp3" }),
    );
  });
});

describe("MediaLibraryPicker — video still requires READY", () => {
  it("requests status=READY for video", async () => {
    const { calls } = stubAssets([]);
    renderWithProviders(<MediaLibraryPicker kind="VIDEO" onPick={vi.fn()} />, { locale: "en" });

    await waitFor(() => expect(calls.some((c) => c.includes("/api/media/assets"))).toBe(true));
    const assetsCall = calls.find((c) => c.includes("/api/media/assets"))!;
    expect(assetsCall).toContain("kind=VIDEO");
    expect(assetsCall).toContain("status=READY");
  });
});

describe("MediaLibraryPicker — server-side search", () => {
  it("refetches with q= when the user types (searches all files, not just the loaded page)", async () => {
    // Real timers: the 300ms debounce elapses well within waitFor's poll window.
    const { calls } = stubAssets([asset({ name: "alpha.mp3" })]);
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "en" });

    await screen.findByText("alpha.mp3");
    fireEvent.change(screen.getByPlaceholderText("Search your files…"), {
      target: { value: "beta" },
    });

    await waitFor(() => expect(calls.some((c) => c.includes("q=beta"))).toBe(true));
    const searchCall = calls.find((c) => c.includes("q=beta"))!;
    expect(searchCall).not.toContain("status=READY");
  });

  it("shows a no-match message (keeping the search box) when a query returns nothing", async () => {
    // Key off the URL — React Strict Mode remounts effects, so a call-counter
    // would treat the second mount as "search" and return [] too early.
    const fetchMock = vi.fn(async (url: string) => {
      const assets = String(url).includes("q=zzz") ? [] : [asset({ name: "alpha.mp3" })];
      return {
        ok: true,
        json: async () => ({ success: true, data: { assets, facets: { courses: [] } } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "en" });

    await screen.findByText("alpha.mp3");
    fireEvent.change(screen.getByPlaceholderText("Search your files…"), {
      target: { value: "zzz" },
    });

    await screen.findByText("No files match your search.");
    // The search box stays so the user can refine — it is NOT the empty-library state.
    expect(screen.getByPlaceholderText("Search your files…")).toBeInTheDocument();
    expect(screen.queryByText("No uploaded audio yet")).not.toBeInTheDocument();
  });
});

describe("MediaLibraryPicker — empty library", () => {
  it("shows the empty state (no search box) when the user has no assets", async () => {
    stubAssets([]);
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "en" });

    await waitFor(() => expect(screen.getByText("No uploaded audio yet")).toBeInTheDocument());
    expect(screen.queryByPlaceholderText("Search your files…")).not.toBeInTheDocument();
  });
});

describe("MediaLibraryPicker — error", () => {
  it("shows an error message when the request fails", async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, json: async () => ({ success: false }) }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "en" });

    await waitFor(() =>
      expect(screen.getByText("Couldn't load your library. Please try again.")).toBeInTheDocument(),
    );
  });
});

describe("MediaLibraryPicker — ModernFilter", () => {
  it("kind KHÔNG xuất hiện như một nhóm lọc — nó do nơi gọi quyết định", async () => {
    stubAssets([asset()]);
    const user = userEvent.setup();
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "vi" });
    await screen.findByText("song.mp3");
    await user.click(await screen.findByRole("button", { name: /bộ lọc/i }));
    expect(screen.queryByText(/^Loại$/)).toBeNull();
  });

  it("chọn khoá học thì gửi courseId lên API", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          assets: [asset()],
          facets: { courses: [{ id: "c1", title: "Khoá A" }] },
        },
      }),
    } as unknown as Response);

    const user = userEvent.setup();
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "vi" });
    await screen.findByText("song.mp3");

    await user.click(await screen.findByRole("button", { name: /bộ lọc/i }));
    await user.click(await screen.findByRole("button", { name: "Khoá A" }));
    await user.click(screen.getByRole("button", { name: /áp dụng/i }));

    await waitFor(() => {
      const lastUrl = String(fetchSpy.mock.calls.at(-1)?.[0]);
      expect(lastUrl).toContain("courseId=c1");
    });
  });

  it("kind vẫn bị ép cứng theo prop kể cả khi đã lọc thứ khác", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { assets: [], total: 0, facets: { courses: [] } },
      }),
    } as unknown as Response);

    renderWithProviders(<MediaLibraryPicker kind="VIDEO" onPick={vi.fn()} />, { locale: "vi" });

    await waitFor(() => {
      expect(String(fetchSpy.mock.calls.at(-1)?.[0])).toContain("kind=VIDEO");
    });
  });

  it("đổi kind thì reset filters (không mang lọc khoá học sang loại media khác)", async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          assets: [asset({ name: "a.mp3" })],
          facets: { courses: [{ id: "c1", title: "Khoá A" }] },
        },
      }),
    }));
    vi.stubGlobal("fetch", fetchSpy);
    const user = userEvent.setup();
    const { rerender } = renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, {
      locale: "vi",
    });
    await screen.findByText("a.mp3");
    await user.click(await screen.findByRole("button", { name: /bộ lọc/i }));
    await user.click(await screen.findByRole("button", { name: "Khoá A" }));
    await user.click(screen.getByRole("button", { name: /áp dụng/i }));
    await waitFor(() => {
      expect(String(fetchSpy.mock.calls.at(-1)?.[0])).toContain("courseId=c1");
    });

    rerender(<MediaLibraryPicker kind="VIDEO" onPick={vi.fn()} />);
    await waitFor(() => {
      const last = String(fetchSpy.mock.calls.at(-1)?.[0]);
      expect(last).toContain("kind=VIDEO");
      expect(last).not.toContain("courseId=");
    });
  });

  it("gửi unusedOnly=1 khi chọn 'chỉ hiện tệp chưa dùng'", async () => {
    const { fetchMock } = stubAssets([asset()]);
    const user = userEvent.setup();
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "vi" });
    await screen.findByText("song.mp3");

    await user.click(await screen.findByRole("button", { name: /bộ lọc/i }));
    await user.click(await screen.findByRole("button", { name: /chưa dùng/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng/i }));

    await waitFor(() => {
      expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain("unusedOnly=1");
    });
  });

  it("nhóm ngày đi ra thành from/to, KHÔNG bao giờ thành created=", async () => {
    const { fetchMock } = stubAssets([asset()]);
    const user = userEvent.setup();
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "vi" });
    await screen.findByText("song.mp3");

    await user.click(await screen.findByRole("button", { name: /bộ lọc/i }));
    await user.click(screen.getByLabelText("Từ ngày"));
    await user.click(await screen.findByRole("button", { name: "7 ngày qua" }));
    await user.click(screen.getByRole("button", { name: /áp dụng/i }));

    await waitFor(() => {
      const last = String(fetchMock.mock.calls.at(-1)?.[0]);
      // Bất biến #2 của epic: tên NHÓM không bao giờ được lên query param —
      // gửi `created=7days` là hỏng im lặng, API bỏ qua mà UI không báo gì.
      expect(last).not.toContain("created=");
      expect(last).toContain("from=");
    });
  });

  /**
   * ĐỔI CÓ CHỦ Ý ở pha C. Chốt cũ nói picker ẢNH phải GIẤU bộ lọc "chưa dùng" —
   * đúng với pha B, khi API luôn trả 0 dòng cho ảnh nên bật lên là ngõ cụt. Từ
   * pha C ảnh có `MediaBodyRef` + cầu chì `Lesson.bodyIndexedAt`, "chưa dùng"
   * cho ảnh trả lời được thật, nên bộ lọc quay lại cho MỌI loại.
   */
  it("picker ẢNH CÓ bộ lọc 'chưa dùng' từ pha C (index thân bài đã trả lời được)", async () => {
    stubAssets([asset({ url: "https://cdn/a.png", name: "a.png" })]);
    const user = userEvent.setup();
    renderWithProviders(<MediaLibraryPicker kind="IMAGE" onPick={vi.fn()} />, { locale: "vi" });
    await screen.findByText("a.png");

    await user.click(await screen.findByRole("button", { name: /bộ lọc/i }));
    expect(screen.getByText("Ngày tải lên")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /chưa dùng/i })).toBeInTheDocument();
  });

  it("video/audio thì vẫn có bộ lọc 'chưa dùng'", async () => {
    stubAssets([asset()]);
    const user = userEvent.setup();
    renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "vi" });
    await screen.findByText("song.mp3");

    await user.click(await screen.findByRole("button", { name: /bộ lọc/i }));
    expect(screen.getByRole("button", { name: /chưa dùng/i })).toBeInTheDocument();
  });

  describe("MediaLibraryPicker dialog keyboard behavior", () => {
    it("Escape in the search with text keeps the dialog open", async () => {
      stubAssets([asset({ name: "song.mp3" })]);
      const user = userEvent.setup();
      const onClose = vi.fn();
      renderWithProviders(
        <ModernDialog open onClose={onClose} title="Media Dialog">
          <MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />
        </ModernDialog>,
        { locale: "en" },
      );
      await screen.findByText("song.mp3");

      const searchInput = screen.getByRole("searchbox");
      await user.type(searchInput, "test");
      expect(searchInput).toHaveValue("test");

      await user.keyboard("{Escape}");

      expect(searchInput).toHaveValue("");
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText("Media Dialog")).toBeInTheDocument();
    });

    it("Escape when the search is empty closes the dialog", async () => {
      stubAssets([asset({ name: "song.mp3" })]);
      const user = userEvent.setup();
      const onClose = vi.fn();
      renderWithProviders(
        <ModernDialog open onClose={onClose} title="Media Dialog">
          <MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />
        </ModernDialog>,
        { locale: "en" },
      );
      await screen.findByText("song.mp3");

      const searchInput = screen.getByRole("searchbox");
      await user.click(searchInput);

      await user.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
    });
  });
});
