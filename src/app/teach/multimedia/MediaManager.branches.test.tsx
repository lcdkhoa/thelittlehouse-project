import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, waitFor, within } from "../../../../test/render";

// Mutable so individual tests can flip the storage cap (branch: capBytes<=0) or
// simulate a near-full quota (branch: usedPct>=90 "warning" color) without a
// separate mock factory per test.
const limitState = vi.hoisted(() => ({ capMb: 200 }));
vi.mock("@/contexts/EntitlementContext", () => ({ useLimit: () => limitState.capMb }));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn() }),
}));
// Mutable so a test can simulate MediaSourceDialog's onSelect firing WITHOUT an
// assetId (a pasted link / reused item with no fresh upload) — branch D-198's
// onReplacePicked guard covers. Also surfaces the `mediaType` prop it was given.
const msdState = vi.hoisted(() => ({ nextAssetId: "B" as string | null }));
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  __esModule: true,
  default: ({
    open,
    onSelect,
    mediaType,
  }: {
    open: boolean;
    onSelect: (r: { assetId: string | null; bunnyVideoId: string; url: string }) => void;
    mediaType: string;
  }) =>
    open ? (
      <div>
        <span>msd-mediaType-{mediaType}</span>
        <button
          type="button"
          onClick={() =>
            onSelect({ assetId: msdState.nextAssetId, bunnyVideoId: "new", url: "hls:new" })
          }
        >
          pick-new
        </button>
      </div>
    ) : null,
}));
vi.mock("@/utils/attach-hls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/attach-hls")>()),
  attachHls: vi.fn(async () => ({ destroy: vi.fn() })),
}));

import MediaManager from "./MediaManager";

const VIDEO = {
  id: "m1",
  kind: "VIDEO",
  provider: "BUNNY",
  status: "READY",
  bunnyVideoId: "g",
  url: "hls:g",
  providerKey: null,
  name: "Intro clip",
  description: null,
  sizeBytes: 10 * 1024 * 1024,
  durationSec: 125,
  width: null,
  height: null,
  ownerId: "u1",
  courseId: null,
  thumbnailUrl: "thumb:g",
  usedCount: 0,
  usageComplete: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

function installFetch() {
  const fetchMock = vi.fn((input: string, init?: { method?: string }) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.match(/\/api\/media\/assets\/m1$/) && method === "PATCH") {
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
    }
    if (url.match(/\/api\/media\/assets\/m1$/) && method === "DELETE") {
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
    }
    if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, data: { asset: VIDEO, usage: [] } }),
      });
    }
    // list
    return Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: { assets: [VIDEO], total: 1, page: 1, pageSize: 24, usedBytes: 10 * 1024 * 1024 },
      }),
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

let fetchMock: ReturnType<typeof installFetch>;
beforeEach(() => {
  fetchMock = installFetch();
  limitState.capMb = 200;
  msdState.nextAssetId = "B";
});
afterEach(() => vi.unstubAllGlobals());

describe("MediaManager — metadata save", () => {
  it("PATCHes an edited name", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    const nameField = await screen.findByDisplayValue("Intro clip");
    fireEvent.change(nameField, { target: { value: "Intro clip v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (c) =>
            String(c[0]).match(/\/assets\/m1$/) &&
            (c[1] as { method?: string })?.method === "PATCH",
        ),
      ).toBe(true),
    );
  });
});

describe("MediaManager — delete a free file", () => {
  it("DELETEs a not-in-use file after confirming", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    await screen.findByText("Move this file to the trash?");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (c) =>
            String(c[0]).includes("/assets/m1") &&
            (c[1] as { method?: string })?.method === "DELETE",
        ),
      ).toBe(true),
    );
  });
});

describe("MediaManager — search", () => {
  it("refetches with the search term", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText("Search by name"), { target: { value: "intro" } });
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("q=intro"))).toBe(true),
    );
  });
});

// ---------------------------------------------------------------------------
// Remaining reachable branches: format helpers, filters, list edge cases,
// detail-drawer edge cases, failure paths for save/delete/replace, the
// no-thumbnail table icon fallback, and the drawer's per-kind preview.
// ---------------------------------------------------------------------------

function listResponse(assets: unknown[], over: Record<string, unknown> = {}) {
  return {
    ok: true,
    json: async () => ({
      success: true,
      data: {
        assets,
        total: assets.length,
        page: 1,
        pageSize: 24,
        usedBytes: 10 * 1024 * 1024,
        ...over,
      },
    }),
  };
}

describe("MediaManager — size/duration formatting", () => {
  it("renders a fractional size with one decimal and a dash for a zero duration", async () => {
    const asset = { ...VIDEO, id: "m1", sizeBytes: 1536, durationSec: 0 };
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(listResponse([asset]))),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.getByText("1.5 KB")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});

describe("MediaManager — unused-only filter", () => {
  it("refetches with unusedOnly=1 when the filter chip is applied", async () => {
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    // Nhãn nhóm ("Usage") khác nhãn chip, nên chip là duy nhất — không phải mò
    // theo vị trí trong DOM như trước.
    await user.click(screen.getByRole("button", { name: /^show unused only$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("unusedOnly=1"))).toBe(true),
    );
  });

  // ── Cầu chì của bất biến #5 (spec 2026-08-08 §7, pha C) ────────────────────
  it("cầu chì còn mở ⇒ hiện GHI CHÚ, không để người dùng đọc '0 dòng' thành 'không có tệp nào'", async () => {
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    fetchMock.mockImplementation((input: unknown) => {
      const url = String(input);
      if (url.includes("unusedOnly=1")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: {
              assets: [],
              total: 0,
              page: 1,
              pageSize: 24,
              usedBytes: 0,
              indexIncomplete: true,
              facets: { courses: [] },
            },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            assets: [VIDEO],
            total: 1,
            page: 1,
            pageSize: 24,
            usedBytes: 0,
            indexIncomplete: false,
            facets: { courses: [] },
          },
        }),
      });
    });

    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    // Chưa bật bộ lọc thì KHÔNG được có ghi chú — nó chỉ nói về bộ lọc đó.
    expect(screen.queryByText(/lesson bodies are still being scanned/i)).toBeNull();

    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /^show unused only$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));

    await waitFor(() =>
      expect(screen.getByText(/lesson bodies are still being scanned/i)).toBeInTheDocument(),
    );
  });
});

describe("MediaManager — usedBytes fallback", () => {
  it("falls back to 0 used bytes when the list response omits usedBytes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            data: { assets: [VIDEO], total: 1, page: 1, pageSize: 24 },
          }),
        }),
      ),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });
});

describe("MediaManager — storage cap edge cases", () => {
  it("shows 0% used when the plan's storage cap is 0", async () => {
    limitState.capMb = 0;
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });

  it("colors the storage bar as a warning once usage crosses 90%", async () => {
    limitState.capMb = 200; // 200 MB cap
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(listResponse([VIDEO], { usedBytes: Math.round(200 * 1024 * 1024 * 0.95) })),
      ),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(document.querySelector(".MuiLinearProgress-colorWarning")).toBeInTheDocument();
  });
});

describe("MediaManager — pagination", () => {
  it("shows page controls once the total exceeds one page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(listResponse([VIDEO], { total: 50 }))),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    const nav = screen.getByRole("navigation");
    expect(within(nav).getByRole("button", { name: "Go to page 2" })).toBeInTheDocument();
  });
});

describe("MediaManager — table preview icon fallback", () => {
  it("shows a fallback icon (no <img>) for audio/video rows without a thumbnail", async () => {
    const audio = {
      ...VIDEO,
      id: "a1",
      kind: "AUDIO",
      name: "Podcast",
      thumbnailUrl: null,
      url: null,
    };
    const vid = { ...VIDEO, id: "v1", kind: "VIDEO", name: "No-thumb clip", thumbnailUrl: null };
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(listResponse([audio, vid]))),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Podcast")).toBeInTheDocument());
    expect(screen.getByText("No-thumb clip")).toBeInTheDocument();
    // Neither row has a thumbnail/image src, so no <img> renders for either.
    expect(document.querySelectorAll("img").length).toBe(0);
  });
});

describe("MediaManager — description column", () => {
  it("shows the description caption when present", async () => {
    const withDesc = { ...VIDEO, description: "A short intro" };
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(listResponse([withDesc]))),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("A short intro")).toBeInTheDocument());
  });
});

describe("MediaManager — detail fetch resolves without success (no throw)", () => {
  it("falls back to an empty usage list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({ ok: false, json: async () => ({ success: false }) });
        }
        return Promise.resolve(listResponse([VIDEO]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByText("Not used anywhere yet.")).toBeInTheDocument());
  });
});

describe("MediaManager — saveMeta failure", () => {
  it("re-enables Save after a failed PATCH", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: { method?: string }) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.match(/\/api\/media\/assets\/m1$/) && method === "PATCH") {
          return Promise.resolve({ ok: false, json: async () => ({ success: false }) });
        }
        if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: VIDEO, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([VIDEO]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled());
  });
});

describe("MediaManager — doDelete failure", () => {
  it("keeps the confirm dialog open and re-enables Delete after a failed DELETE", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: { method?: string }) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.match(/\/api\/media\/assets\/m1$/) && method === "DELETE") {
          return Promise.resolve({ ok: false, json: async () => ({ success: false }) });
        }
        if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: VIDEO, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([VIDEO]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    await screen.findByText("Move this file to the trash?");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Delete" })).not.toBeDisabled());
    expect(screen.getByText("Move this file to the trash?")).toBeInTheDocument();
  });
});

describe("MediaManager — admin viewing an asset chưa soi hết lượt dùng", () => {
  it("does not force-delete and shows the unknown-usage copy when usageComplete is false", async () => {
    const image = {
      ...VIDEO,
      id: "m1",
      kind: "IMAGE",
      url: "https://cdn/x.png",
      usedCount: 0,
      usageComplete: false,
    };
    const fm = vi.fn((input: string, init?: { method?: string }) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.match(/\/api\/media\/assets\/m1$/) && method === "DELETE") {
        return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
      }
      if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true, data: { asset: image, usage: [] } }),
        });
      }
      return Promise.resolve(listResponse([image]));
    });
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Move to trash" })).not.toBeDisabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    expect(
      screen.getByText(
        "We can't check whether this image is used inside lesson content. If it is, that spot will show an empty placeholder. You have 7 days to restore it.",
      ),
    ).toBeInTheDocument();

    // isAdmin is true but usedCount is 0 (not a positive count), so `forced`
    // resolves false: no force=1 flag on the DELETE.
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(
        fm.mock.calls.some(
          (c) =>
            String(c[0]).match(/\/assets\/m1/) &&
            (c[1] as { method?: string })?.method === "DELETE",
        ),
      ).toBe(true),
    );
    expect(fm.mock.calls.some((c) => String(c[0]).includes("force=1"))).toBe(false);
  });
});

describe("MediaManager — canReplace is false for an IMAGE asset", () => {
  it("hides the Replace CTA in the drawer", async () => {
    const image = { ...VIDEO, id: "m1", kind: "IMAGE", url: "https://cdn/x.png" };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: image, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([image]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    expect(screen.queryByRole("button", { name: "Replace file" })).not.toBeInTheDocument();
  });
});

describe("MediaManager — usage entry without a lessonId", () => {
  it("renders it as plain text, not a link", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: { asset: VIDEO, usage: [{ kind: "question", label: "Quiz question #1" }] },
            }),
          });
        }
        return Promise.resolve(listResponse([VIDEO]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    const entry = await screen.findByText("Quiz question #1");
    expect(entry.closest("a")).toBeNull();
  });
});

describe("MediaManager — replace flow: source picked with no assetId", () => {
  it("errors out without opening the consequences dialog", async () => {
    msdState.nextAssetId = null;
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    fireEvent.click(screen.getByRole("button", { name: "Replace file" }));
    fireEvent.click(screen.getByText("pick-new"));
    await waitFor(() => expect(screen.queryByText("pick-new")).not.toBeInTheDocument());
    expect(screen.queryByText("Continue")).not.toBeInTheDocument();
  });

  it("opens MediaSourceDialog with mediaType=audio for an AUDIO asset", async () => {
    const audio = { ...VIDEO, id: "m1", kind: "AUDIO" };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: audio, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([audio]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    fireEvent.click(screen.getByRole("button", { name: "Replace file" }));
    expect(screen.getByText("msd-mediaType-audio")).toBeInTheDocument();
  });
});

describe("MediaManager — confirmReplace failure", () => {
  it("keeps the final-confirm dialog open and re-enables it after a failed POST", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: { method?: string }) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.includes("/replace")) {
          return Promise.resolve({ ok: false, json: async () => ({ success: false }) });
        }
        if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: VIDEO, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([VIDEO]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    fireEvent.click(screen.getByRole("button", { name: "Replace file" }));
    fireEvent.click(screen.getByText("pick-new"));
    await waitFor(() => expect(screen.getByText("Continue")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByText(/Are you sure you want to replace/i);
    const confirmBtns = screen.getAllByRole("button", { name: "Replace file" });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]);
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Replace file" }).length).toBeGreaterThan(0),
    );
    expect(screen.getByText(/Are you sure you want to replace/i)).toBeInTheDocument();
  });
});

describe("MediaManager — drawer preview by kind", () => {
  it("renders an <audio> element for an AUDIO asset with a url", async () => {
    const audio = { ...VIDEO, id: "m1", kind: "AUDIO", url: "https://cdn/a.mp3" };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: audio, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([audio]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    expect(document.querySelector('audio[src="https://cdn/a.mp3"]')).toBeInTheDocument();
  });

  it("renders nothing for an AUDIO asset that has no url yet (still uploading)", async () => {
    const audio = {
      ...VIDEO,
      id: "m1",
      kind: "AUDIO",
      url: null,
      thumbnailUrl: null,
      status: "UPLOADING",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: audio, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([audio]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    // Neither the table row (no thumbnail) nor MediaPreview (no url) renders
    // an <img>/<audio>/<video> anywhere in the document.
    expect(document.querySelector("audio")).not.toBeInTheDocument();
    expect(document.querySelector("video")).not.toBeInTheDocument();
    expect(document.querySelector("img")).not.toBeInTheDocument();
  });

  it("renders an <img> for an IMAGE asset with a url", async () => {
    const image = { ...VIDEO, id: "m1", kind: "IMAGE", url: "https://cdn/x.png" };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: image, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([image]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    expect(document.querySelector('img[src="https://cdn/x.png"]')).toBeInTheDocument();
  });

  it("wires a native <video> src for a non-HLS video url (attachHls not invoked)", async () => {
    const vid = { ...VIDEO, id: "m1", url: "https://cdn.example.com/clip.mp4" };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: vid, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([vid]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    const video = document.querySelector("video") as HTMLVideoElement;
    expect(video.src).toBe("https://cdn.example.com/clip.mp4");
  });

  it("takes the HLS path (attachHls) for a .m3u8 video url, leaving <video src> unset", async () => {
    const vid = { ...VIDEO, id: "m1", url: "https://vz-x.b-cdn.net/g/playlist.m3u8" };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/)) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, data: { asset: vid, usage: [] } }),
          });
        }
        return Promise.resolve(listResponse([vid]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await screen.findByDisplayValue("Intro clip");
    const video = document.querySelector("video") as HTMLVideoElement;
    expect(video.src).toBe("");
  });
});

// ─── Pha B: ảnh có số thật + nhãn theo cặp (usedCount, usageComplete) ──────────
describe("MediaManager — nhãn lượt dùng theo bất biến #5", () => {
  const image = (over: Record<string, unknown>) => ({
    ...VIDEO,
    id: "m1",
    kind: "IMAGE",
    url: "https://cdn/x.png",
    thumbnailUrl: null,
    durationSec: null,
    ...over,
  });

  it("đếm được 2 nơi nhưng chưa soi hết ⇒ 'At least 2', KHÔNG rơi về 'Unknown'", async () => {
    // Bất biến #5: số dương thì LUÔN được nói ra, kể cả khi chưa soi hết.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(listResponse([image({ usedCount: 2, usageComplete: false })]))),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("At least 2 place(s)")).toBeInTheDocument());
    expect(screen.queryByText("Unknown")).not.toBeInTheDocument();
  });

  it("0 nơi + chưa soi hết ⇒ 'Unknown', không được nói 'Not used'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(listResponse([image({ usedCount: 0, usageComplete: false })]))),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Unknown")).toBeInTheDocument());
    expect(screen.queryByText("Not used")).not.toBeInTheDocument();
  });

  it("0 nơi + đã soi hết ⇒ 'Not used'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(listResponse([{ ...VIDEO, usedCount: 0, usageComplete: true }]))),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Not used")).toBeInTheDocument());
  });
});

describe("MediaManager — ảnh đang dùng bị chặn xoá (pha B)", () => {
  const inUseImage = {
    ...VIDEO,
    id: "m1",
    kind: "IMAGE",
    url: "https://cdn/x.png",
    thumbnailUrl: null,
    durationSec: null,
    usedCount: 1,
    usageComplete: false,
  };

  it("giáo viên: nút chuyển vào thùng rác bị khoá kèm số nơi", async () => {
    // Trước pha B ảnh luôn "không xác định" nên nút này LUÔN mở — đúng khoảng hở.
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: { method?: string }) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/) && (init?.method ?? "GET") === "GET") {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: { asset: inUseImage, usage: [], usageHidden: 1 },
            }),
          });
        }
        return Promise.resolve(listResponse([inUseImage]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Move to trash" })).toBeDisabled(),
    );
    expect(screen.getByText(/used in 1 lesson/i)).toBeInTheDocument();
    // Không liệt kê được nơi nào (khoá học của người khác) nhưng vẫn phải nói ra là
    // CÓ nơi — nếu không, người dùng đọc "chưa dùng ở đâu" rồi ngơ ngác vì bị chặn.
    expect(screen.getByText("and 1 other place(s) you cannot view")).toBeInTheDocument();
    expect(screen.queryByText("Not used anywhere yet.")).not.toBeInTheDocument();
  });
});

describe("MediaManager — danh sách nơi dùng đa bề mặt", () => {
  it("khoá học có link, ngân hàng có link, ảnh đại diện KHÔNG link", async () => {
    const image = {
      ...VIDEO,
      id: "m1",
      kind: "IMAGE",
      url: "https://cdn/x.png",
      thumbnailUrl: null,
      durationSec: null,
      usedCount: 3,
      usageComplete: false,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: { method?: string }) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/) && (init?.method ?? "GET") === "GET") {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: {
                asset: image,
                usage: [
                  { kind: "course", courseId: "c1", courseSlug: "s1", label: "Khoá 1" },
                  { kind: "bank", label: "Câu hỏi X" },
                  { kind: "avatar", label: "Ảnh đại diện", labelKey: "teach.media.usageAvatar" },
                ],
                usageHidden: 2,
              },
            }),
          });
        }
        return Promise.resolve(listResponse([image]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));

    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Khoá 1" })).toHaveAttribute(
        "href",
        "/teach/courses/c1",
      ),
    );
    expect(screen.getByRole("link", { name: "Question bank: Câu hỏi X" })).toHaveAttribute(
      "href",
      "/teach/questions",
    );
    // Ảnh đại diện: nhãn đi qua labelKey (server không biết locale) và KHÔNG có link.
    expect(screen.getByText("Profile picture")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Profile picture" })).not.toBeInTheDocument();
    expect(screen.getByText("and 2 other place(s) you cannot view")).toBeInTheDocument();
  });
});

describe("MediaManager — xoá hàng loạt sau khi ảnh có số thật", () => {
  const inUse = {
    ...VIDEO,
    id: "m1",
    kind: "IMAGE",
    url: "https://cdn/a.png",
    thumbnailUrl: null,
    durationSec: null,
    usedCount: 1,
    usageComplete: false,
  };
  const free = { ...inUse, id: "m2", name: "Free image", usedCount: 0 };

  function installList(isAdmin: boolean) {
    const fm = vi.fn((input: string, init?: { method?: string }) => {
      if ((init?.method ?? "GET") === "DELETE") {
        return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
      }
      return Promise.resolve(listResponse([inUse, free]));
    });
    vi.stubGlobal("fetch", fm);
    renderWithProviders(<MediaManager isAdmin={isAdmin} />, { locale: "en" });
    return fm;
  }

  async function selectAllAndTrash() {
    await waitFor(() => expect(screen.getByText("Free image")).toBeInTheDocument());
    // Ô đầu tiên là select-all của thanh chọn (nằm TRÊN bảng).
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Move to trash" }));
    // Nút xác nhận trong hộp thoại mang nhãn chung "Delete".
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  }

  it("giáo viên BỎ QUA ảnh đang dùng (một lần DELETE, không có force)", async () => {
    const fm = installList(false);
    await selectAllAndTrash();
    await waitFor(() =>
      expect(fm.mock.calls.filter((c) => c[1]?.method === "DELETE")).toHaveLength(1),
    );
    const call = fm.mock.calls.find((c) => c[1]?.method === "DELETE");
    expect(String(call?.[0])).toContain("/api/media/assets/m2");
    expect(String(call?.[0])).not.toContain("force=1");
  });

  it("admin tự gửi force=1 cho ảnh đang dùng", async () => {
    const fm = installList(true);
    await selectAllAndTrash();
    await waitFor(() =>
      expect(fm.mock.calls.filter((c) => c[1]?.method === "DELETE")).toHaveLength(2),
    );
    expect(
      fm.mock.calls.some((c) => c[1]?.method === "DELETE" && String(c[0]).includes("force=1")),
    ).toBe(true);
  });
});

describe("MediaManager — cảnh báo thay tệp đếm CẢ nơi bị ẩn", () => {
  it("video dùng ở khoá học người khác (ref bị ẩn) vẫn phải vào con số cảnh báo", async () => {
    // Thay tệp tráo nội dung ở MỌI nơi đang dùng, kể cả nơi người này không xem
    // được — cảnh báo mà chỉ đếm phần liệt kê được thì nói "0 bài học" trong khi
    // vẫn sắp đổi nội dung của khoá học khác.
    const video = { ...VIDEO, id: "m1", usedCount: 2, usageComplete: true };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: { method?: string }) => {
        const url = String(input);
        if (url.match(/\/api\/media\/assets\/m1$/) && (init?.method ?? "GET") === "GET") {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              data: { asset: video, usage: [], usageHidden: 2 },
            }),
          });
        }
        return Promise.resolve(listResponse([video]));
      }),
    );
    renderWithProviders(<MediaManager isAdmin />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Replace file" })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Replace file" }));
    fireEvent.click(await screen.findByText("pick-new"));
    expect(await screen.findByText("Replace a file used in 2 lesson(s)")).toBeInTheDocument();
  });
});
