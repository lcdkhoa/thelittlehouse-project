import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, waitFor } from "../../../../test/render";

vi.mock("@/contexts/EntitlementContext", () => ({
  useLimit: () => 200,
}));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn() }),
}));
// Stub the upload dialog: when open, expose a button that "picks" a new asset B.
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  __esModule: true,
  default: ({
    open,
    onSelect,
  }: {
    open: boolean;
    onSelect: (r: { assetId: string; bunnyVideoId: string; url: string }) => void;
  }) =>
    open ? (
      <button
        type="button"
        onClick={() => onSelect({ assetId: "B", bunnyVideoId: "new", url: "hls:new" })}
      >
        pick-new
      </button>
    ) : null,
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
  usedCount: 2,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};
const IMAGE = {
  ...VIDEO,
  id: "m2",
  kind: "IMAGE",
  provider: "CLOUDINARY",
  bunnyVideoId: null,
  url: "https://cdn/x.png",
  providerKey: "x",
  name: "Diagram",
  durationSec: null,
  thumbnailUrl: null,
  usedCount: null,
};

const DETAIL = {
  asset: VIDEO,
  usage: [{ kind: "lesson", lessonId: "l1", lessonTitle: "Lesson One", label: "Lesson One" }],
};

function mockFetch() {
  return vi.fn((input: string, init?: { method?: string }) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("/api/media/assets/m1/replace")) {
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
    }
    if (url.match(/\/api\/media\/assets\/m1$/) && method === "GET") {
      return Promise.resolve({ ok: true, json: async () => ({ success: true, data: DETAIL }) });
    }
    // list
    return Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          assets: [VIDEO, IMAGE],
          total: 2,
          page: 1,
          pageSize: 24,
          usedBytes: 10 * 1024 * 1024,
        },
      }),
    });
  });
}

let fetchMock: ReturnType<typeof mockFetch>;
beforeEach(() => {
  fetchMock = mockFetch();
  vi.stubGlobal("fetch", fetchMock);
});

describe("MediaManager list", () => {
  it("renders both assets with the right usage chips + a storage bar", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.getByText("Diagram")).toBeInTheDocument();
    expect(screen.getByText("2 lesson(s)")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });
});

describe("MediaManager detail drawer", () => {
  it("opens a row and shows the used-by list", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByText("Lesson One")).toBeInTheDocument());
  });

  it("disables delete for a teacher when the file is in use", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByText("Lesson One")).toBeInTheDocument());
    const del = screen.getByRole("button", { name: "Delete file" });
    expect(del).toBeDisabled();
    expect(screen.getByText(/used in 2 lesson/i)).toBeInTheDocument();
  });

  it("requires two confirmations before POSTing a replace", async () => {
    renderWithProviders(<MediaManager isAdmin={false} />, { locale: "en" });
    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Intro clip"));
    await waitFor(() => expect(screen.getByText("Lesson One")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Replace file" }));
    fireEvent.click(screen.getByText("pick-new")); // MediaSourceDialog stub -> onSelect

    // Dialog 1 (consequences) shown; no replace call yet.
    await waitFor(() => expect(screen.getByText("Continue")).toBeInTheDocument());
    const replaceCalls = () =>
      fetchMock.mock.calls.filter((c) => String(c[0]).includes("/replace")).length;
    expect(replaceCalls()).toBe(0);

    fireEvent.click(screen.getByText("Continue")); // -> dialog 2
    await waitFor(() =>
      expect(screen.getByText(/Are you sure you want to replace/i)).toBeInTheDocument(),
    );
    expect(replaceCalls()).toBe(0);

    // Final confirm (dialog 2's confirm button) POSTs the replace. Both the
    // drawer CTA and this button read "Replace file"; the last one is the dialog.
    const confirmBtns = screen.getAllByRole("button", { name: "Replace file" });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]);
    await waitFor(() => expect(replaceCalls()).toBe(1));
  });
});
