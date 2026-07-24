import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, waitFor } from "../../../test/render";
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
function stubAssets(list: unknown[]) {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    calls.push(String(url));
    return { ok: true, json: async () => ({ success: true, data: { assets: list } }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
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
    // First response has one row; the search response is empty.
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call += 1;
      const assets = call === 1 ? [asset({ name: "alpha.mp3" })] : [];
      return { ok: true, json: async () => ({ success: true, data: { assets } }) };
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
