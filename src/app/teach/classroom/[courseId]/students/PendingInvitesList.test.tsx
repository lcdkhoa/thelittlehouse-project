import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import PendingInvitesList from "./PendingInvitesList";

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return {
    ...actual,
    useRouter: () => ({ refresh: vi.fn() }),
  };
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PendingInvitesList", () => {
  it("renders nothing when classId is null", () => {
    const { container } = renderWithProviders(
      <SnackbarProvider>
        <PendingInvitesList classId={null} />
      </SnackbarProvider>,
    );
    expect(container.firstChild).toBeNull();
  });

  it("lists pending invites and revokes via DELETE", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: [
            { id: "inv1", email: "a@x.com", status: "PENDING", createdAt: "2026-01-01" },
            { id: "inv2", email: "b@x.com", status: "ACCEPTED", createdAt: "2026-01-01" },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: { deleted: true } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: [] }),
      });
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(
      <SnackbarProvider>
        <PendingInvitesList classId="cls-m" />
      </SnackbarProvider>,
      { locale: "en" },
    );

    expect(await screen.findByText("a@x.com")).toBeInTheDocument();
    expect(screen.queryByText("b@x.com")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Revoke/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/class-invites/inv1", { method: "DELETE" });
    });
  });
});
