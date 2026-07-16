import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, waitFor } from "../../../../test/render";

vi.mock("@/contexts/EntitlementContext", () => ({
  useLimit: () => 200,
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
  id: "m2",
  kind: "IMAGE",
  provider: "CLOUDINARY",
  status: "READY",
  bunnyVideoId: null,
  url: "https://cdn/x.png",
  providerKey: "x",
  name: "Diagram",
  description: null,
  sizeBytes: 250 * 1024,
  durationSec: null,
  width: 800,
  height: 600,
  ownerId: "u1",
  courseId: null,
  thumbnailUrl: null,
  usedCount: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-03T00:00:00.000Z",
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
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
    }),
  );
});

describe("MediaManager", () => {
  it("renders both assets with the right usage chips + a storage bar", async () => {
    renderWithProviders(<MediaManager />, { locale: "en" });

    await waitFor(() => expect(screen.getByText("Intro clip")).toBeInTheDocument());
    expect(screen.getByText("Diagram")).toBeInTheDocument();

    // Video shows its live count; image shows unknown (usage can't be computed).
    expect(screen.getByText("2 lesson(s)")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();

    // Storage bar renders.
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });
});
