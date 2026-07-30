import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassInviteBanner from "./ClassInviteBanner";

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => ({ refresh: vi.fn() }) };
});

beforeEach(() => {
  vi.clearAllMocks();
});

function renderBanner() {
  return renderWithProviders(
    <SnackbarProvider>
      <ClassInviteBanner courseId="c1" />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

describe("ClassInviteBanner", () => {
  it("renders nothing when there is no matching invite", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: [{ id: "i1", courseId: "other", classTitle: "X" }],
        }),
      }),
    );
    const { container } = renderBanner();
    await waitFor(() => expect(container.firstChild).toBeNull());
  });

  it("shows accept/decline when there is a pending invite for this course", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: [{ id: "i1", courseId: "c1", classTitle: "Kỳ 1" }],
        }),
      }),
    );
    renderBanner();
    expect(await screen.findByText(/Kỳ 1/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Accept/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Decline/i })).toBeInTheDocument();
  });

  it("on 403 accept shows plain full message with NO upgrade/pricing link", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: [{ id: "i1", courseId: "c1", classTitle: "Kỳ 1" }],
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({ success: false, error: "CLASS_FULL" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    renderBanner();
    await screen.findByRole("button", { name: /Accept/i });
    await user.click(screen.getByRole("button", { name: /Accept/i }));
    expect(await screen.findByText(/class is full/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /upgrade|pricing/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/\/upgrade|\/pricing/i)).not.toBeInTheDocument();
    // No FEATURE_LOCKED upsell button either
    expect(screen.queryByRole("button", { name: /upgrade/i })).not.toBeInTheDocument();
  });
});
