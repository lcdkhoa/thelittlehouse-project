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

const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

beforeEach(() => {
  vi.clearAllMocks();
});

/** One PENDING invite, then whatever the revoke DELETE should answer with. */
function stubListThen(revoke: Response) {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        success: true,
        data: [{ id: "inv1", email: "a@x.com", status: "PENDING", createdAt: "2026-01-01" }],
      }),
    )
    .mockResolvedValueOnce(revoke);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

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

  // D-347/D5: Revoke only greyed out. The flag is already per-row (busyId), so
  // one row's spinner must never appear on another's.
  it("spins only the row being revoked", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: [
            { id: "inv1", email: "a@x.com", status: "PENDING", createdAt: "2026-01-01" },
            { id: "inv2", email: "b@x.com", status: "PENDING", createdAt: "2026-01-01" },
          ],
        }),
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
          }),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(
      <SnackbarProvider>
        <PendingInvitesList classId="cls-m" />
      </SnackbarProvider>,
      { locale: "en" },
    );
    await screen.findByText("a@x.com");
    const [first, second] = screen.getAllByRole("button", { name: /Revoke/i });
    await user.click(first);

    await waitFor(() => expect(first.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(second.querySelector(".MuiCircularProgress-root")).toBeNull();
    expect(second).not.toBeDisabled(); // a different invite is still revocable
    release();
  });

  /**
   * Revoking used one toast for every outcome, so "this invite was already
   * accepted" — the reason the teacher most needs — never reached them.
   */
  it("shows the server's refusal in a banner, not a toast", async () => {
    const user = userEvent.setup();
    stubListThen(
      Response.json(
        { success: false, error: "That invite was already accepted." },
        { status: 409 },
      ),
    );
    renderWithProviders(
      <SnackbarProvider>
        <PendingInvitesList classId="cls-m" />
      </SnackbarProvider>,
      { locale: "en" },
    );

    await user.click(await screen.findByRole("button", { name: /Revoke/i }));

    expect(await screen.findByText("That invite was already accepted.")).toBeInTheDocument();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("routes a 500 to the system toast", async () => {
    const user = userEvent.setup();
    stubListThen(Response.json({ success: false, error: "errors.generic" }, { status: 500 }));
    renderWithProviders(
      <SnackbarProvider>
        <PendingInvitesList classId="cls-m" />
      </SnackbarProvider>,
      { locale: "en" },
    );

    await user.click(await screen.findByRole("button", { name: /Revoke/i }));

    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("That didn't work. Try again."),
    );
  });
});

describe("PendingInvitesList embedded", () => {
  const renderList = (embedded?: boolean) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ success: true, data: [] })));
    return renderWithProviders(
      <SnackbarProvider>
        <PendingInvitesList classId="cls-m" embedded={embedded} />
      </SnackbarProvider>,
      { locale: "en" },
    );
  };

  it("embedded drops the panel title; default keeps it", async () => {
    const first = renderList(true);
    expect(await screen.findByText("No pending invites.")).toBeInTheDocument();
    expect(screen.queryByText("Pending invites")).not.toBeInTheDocument();
    first.unmount();
    renderList();
    expect(await screen.findByText("Pending invites")).toBeInTheDocument();
  });
});
