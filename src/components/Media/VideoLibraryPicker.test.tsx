import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../test/render";
import VideoLibraryPicker from "./VideoLibraryPicker";

/** One VIDEO row as GET /api/media/assets returns it. */
function asset(over: Record<string, unknown> = {}) {
  return {
    bunnyVideoId: "bv1",
    url: "https://vz-1.b-cdn.net/bv1/playlist.m3u8",
    name: "Bài giảng 1",
    thumbnailUrl: "https://vz-1.b-cdn.net/bv1/thumb.jpg",
    durationSec: 600,
    ...over,
  };
}

/** Stub the asset registry with a given payload (or a failure). */
function mockAssets(result: { ok?: boolean; success?: boolean; assets?: unknown[] } | "reject") {
  const fetchMock = vi.fn(async () => {
    if (result === "reject") throw new Error("network down");
    const { ok = true, success = true, assets = [] } = result;
    return { ok, json: async () => ({ success, data: { assets } }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("VideoLibraryPicker — loading", () => {
  it("asks the registry for READY videos only", async () => {
    const fetchMock = mockAssets({ assets: [asset()] });

    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/media/assets?kind=VIDEO&status=READY");
  });

  it("shows a spinner until the library arrives", () => {
    mockAssets({ assets: [asset()] });

    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });
});

describe("VideoLibraryPicker — failure and empty states", () => {
  it("shows the error alert when the request rejects", async () => {
    mockAssets("reject");

    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);

    expect(await screen.findByText(/Couldn't load your video library/)).toBeInTheDocument();
  });

  it("shows the error alert on a non-OK response", async () => {
    mockAssets({ ok: false, assets: [] });

    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);

    expect(await screen.findByText(/Couldn't load your video library/)).toBeInTheDocument();
  });

  it("shows the error alert when the envelope reports failure", async () => {
    mockAssets({ ok: true, success: false });

    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);

    expect(await screen.findByText(/Couldn't load your video library/)).toBeInTheDocument();
  });

  it("shows the empty state — not a bare search box — when nothing is uploaded", async () => {
    mockAssets({ assets: [] });

    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);

    expect(await screen.findByText("No uploaded videos yet")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Search your videos…")).not.toBeInTheDocument();
  });

  it("treats a row missing its bunnyVideoId or url as unusable", async () => {
    // Such a row can't be attached to a lesson, so it must be filtered out —
    // and if it was the only row, the picker is genuinely empty.
    mockAssets({ assets: [asset({ bunnyVideoId: null }), asset({ url: null })] });

    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);

    expect(await screen.findByText("No uploaded videos yet")).toBeInTheDocument();
  });
});

describe("VideoLibraryPicker — listing and search", () => {
  it("lists every usable video", async () => {
    mockAssets({
      assets: [asset(), asset({ bunnyVideoId: "bv2", name: "Bài giảng 2" })],
    });

    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);

    expect(await screen.findByText("Bài giảng 1")).toBeInTheDocument();
    expect(screen.getByText("Bài giảng 2")).toBeInTheDocument();
  });

  it("filters by title, case-insensitively", async () => {
    const user = userEvent.setup();
    mockAssets({
      assets: [asset({ name: "Hình học" }), asset({ bunnyVideoId: "bv2", name: "Đại số" })],
    });
    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);
    await screen.findByText("Hình học");

    await user.type(screen.getByPlaceholderText("Search your videos…"), "hÌnH");

    expect(screen.getByText("Hình học")).toBeInTheDocument();
    expect(screen.queryByText("Đại số")).not.toBeInTheDocument();
  });

  it("ignores surrounding whitespace in the search term", async () => {
    const user = userEvent.setup();
    mockAssets({
      assets: [asset({ name: "Hình học" }), asset({ bunnyVideoId: "b2", name: "Đại số" })],
    });
    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);
    await screen.findByText("Hình học");

    await user.type(screen.getByPlaceholderText("Search your videos…"), "   ");

    // A whitespace-only needle is not a filter — everything stays listed.
    expect(screen.getByText("Hình học")).toBeInTheDocument();
    expect(screen.getByText("Đại số")).toBeInTheDocument();
  });

  it("keeps the search box (not the empty state) when a filter matches nothing", async () => {
    const user = userEvent.setup();
    mockAssets({ assets: [asset({ name: "Hình học" })] });
    renderWithProviders(<VideoLibraryPicker onPick={vi.fn()} />);
    await screen.findByText("Hình học");

    await user.type(screen.getByPlaceholderText("Search your videos…"), "zzz");

    expect(screen.queryByText("Hình học")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search your videos…")).toBeInTheDocument();
    expect(screen.queryByText("No uploaded videos yet")).not.toBeInTheDocument();
  });
});

describe("VideoLibraryPicker — picking a video", () => {
  it("hands back the id, url and real encoded length on click", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    mockAssets({ assets: [asset()] });
    renderWithProviders(<VideoLibraryPicker onPick={onPick} />);
    await screen.findByText("Bài giảng 1");

    await user.click(screen.getByRole("button"));

    expect(onPick).toHaveBeenCalledWith({
      bunnyVideoId: "bv1",
      url: "https://vz-1.b-cdn.net/bv1/playlist.m3u8",
      durationSec: 600,
    });
  });

  it("passes a null duration through rather than inventing one", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    mockAssets({ assets: [asset({ durationSec: null })] });
    renderWithProviders(<VideoLibraryPicker onPick={onPick} />);
    await screen.findByText("Bài giảng 1");

    await user.click(screen.getByRole("button"));

    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ durationSec: null }));
  });

  it.each(["{Enter}", " "])("picks a video with the %s key for keyboard users", async (key) => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    mockAssets({ assets: [asset()] });
    renderWithProviders(<VideoLibraryPicker onPick={onPick} />);
    await screen.findByText("Bài giảng 1");

    screen.getByRole("button").focus();
    await user.keyboard(key);

    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ bunnyVideoId: "bv1" }));
  });

  it("ignores an unrelated key", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    mockAssets({ assets: [asset()] });
    renderWithProviders(<VideoLibraryPicker onPick={onPick} />);
    await screen.findByText("Bài giảng 1");

    screen.getByRole("button").focus();
    await user.keyboard("a");

    expect(onPick).not.toHaveBeenCalled();
  });
});
