import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, waitFor } from "../../../../test/render";

vi.mock("@/contexts/EntitlementContext", () => ({ useLimit: () => 200 }));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  __esModule: true,
  default: () => null,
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
    fireEvent.click(screen.getByRole("button", { name: "Delete file" }));
    await screen.findByText("Delete this file?");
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
