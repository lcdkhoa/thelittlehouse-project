import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import UserActionsPanel from "./UserActionsPanel";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
}));
vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => ({ refresh, push, replace: vi.fn() }) };
});

const impersonateUser = vi.fn();
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    admin: {
      impersonateUser: (...args: unknown[]) => impersonateUser(...args),
    },
  },
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function user(overrides: Partial<Parameters<typeof UserActionsPanel>[0]["user"]> = {}) {
  return {
    id: "u1",
    name: "Jane Doe",
    email: "jane@example.com",
    role: "student" as const,
    tier: "free",
    tierStartedAt: null,
    tierExpiresAt: null,
    bonusSeats: 0,
    bonusSeatsExpiresAt: null,
    banned: false,
    banReason: null,
    emailVerified: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function renderPanel(props: Partial<Parameters<typeof UserActionsPanel>[0]> = {}) {
  return renderWithProviders(
    withSnackbar(
      <UserActionsPanel user={user()} sessions={[]} audit={[]} isSelf={false} {...props} />,
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: {} }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("UserActionsPanel", () => {
  it("renders the user header and role chip", () => {
    renderPanel();
    // "Jane Doe" also appears in the breadcrumb's current-page item; scope to
    // the page heading to avoid an ambiguous match.
    expect(screen.getByRole("heading", { name: "Jane Doe" })).toBeInTheDocument();
    expect(screen.getByText("jane@example.com")).toBeInTheDocument();
    expect(screen.getByText("Student")).toBeInTheDocument();
  });

  it("shows a banned chip when the user is banned", () => {
    renderPanel({ user: user({ banned: true }) });
    expect(screen.getByText("Banned")).toBeInTheDocument();
  });

  it("shows a self chip and disables self-affecting actions when isSelf", () => {
    renderPanel({ isSelf: true });
    expect(screen.getByText("This is you")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ban" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete account" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Impersonate" })).toBeDisabled();
  });

  it("saves profile edits via PATCH /api/admin/users/[id]", async () => {
    const u = userEvent.setup();
    renderPanel();
    const nameField = screen.getByLabelText(/full name/i);
    await u.clear(nameField);
    await u.type(nameField, "Jane Smith");
    await u.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("grants a tier with months via PATCH /api/admin/users/[id]/tier", async () => {
    const u = userEvent.setup();
    renderPanel();
    // Switch tier select to premium.
    await u.click(screen.getByLabelText("Tier"));
    await u.click(await screen.findByRole("option", { name: "Premium" }));
    await u.click(screen.getByRole("button", { name: "Update subscription" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/tier",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/admin/users/u1/tier",
    );
    const body = JSON.parse(call![1].body);
    expect(body).toEqual({ tier: "premium", months: 1 });
  });

  it("promotes a student to teacher", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Make teacher" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/role",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
  });

  it("bans a user through the confirm dialog with a reason", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Ban" }));
    expect(await screen.findByText("Ban this user?")).toBeInTheDocument();
    await u.type(screen.getByLabelText("Reason (optional)"), "spam");
    // MUI marks the rest of the page aria-hidden while the dialog is open, so
    // the trigger button (also labelled "Ban") drops out of the accessible
    // tree — only the dialog's own confirm button remains queryable by role.
    await u.click(screen.getByRole("button", { name: "Ban" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/ban",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("unbans a banned user", async () => {
    const u = userEvent.setup();
    renderPanel({ user: user({ banned: true }) });
    await u.click(screen.getByRole("button", { name: "Unban" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/ban",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
  });

  it("sends a password reset email", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Send password reset" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/reset-password",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("revokes a session", async () => {
    const u = userEvent.setup();
    renderPanel({
      sessions: [{ token: "tok-1", userAgent: "Chrome", createdAt: "2026-01-01T00:00:00.000Z" }],
    });
    await u.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/sessions/revoke",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("renders audit log entries", () => {
    renderPanel({
      audit: [
        {
          id: "a1",
          action: "ban",
          actorEmail: "admin@x.com",
          createdAt: "2026-01-01T10:00:00.000Z",
        },
      ],
    });
    expect(screen.getByText("ban")).toBeInTheDocument();
    expect(screen.getByText("admin@x.com")).toBeInTheDocument();
  });

  it("impersonates the user after confirming, records audit, then navigates", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Impersonate" }));
    expect(await screen.findByText("Impersonate this user?")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(impersonateUser).toHaveBeenCalledWith({ userId: "u1" }));
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/audit",
      expect.objectContaining({ method: "POST" }),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/courses"));
  });

  it("deletes the user after confirming", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Delete account" }));
    expect(await screen.findByText("Delete this user?")).toBeInTheDocument();
    // Same aria-hidden-background effect as the ban dialog above.
    await u.click(screen.getByRole("button", { name: "Delete account" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/users"));
  });

  it("shows an error alert when a request fails", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: "Boom" }),
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Send password reset" }));
    expect(await screen.findByText("Boom")).toBeInTheDocument();
  });

  it("routes an unparseable API error body to the system snackbar", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ success: false }),
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Send password reset" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("routes a rejected request to the system snackbar", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce("network down");
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Send password reset" }));
    expect(await screen.findByText("Network error. Please try again.")).toBeInTheDocument();
  });

  it("routes a 500 response to the system snackbar", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "errors.generic" }),
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Send password reset" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("shows the admin role chip and label", () => {
    renderPanel({ user: user({ role: "admin" }) });
    expect(screen.getAllByText("Admin").length).toBeGreaterThan(0);
  });

  it("shows the teacher role chip and label, and disables Make teacher", () => {
    renderPanel({ user: user({ role: "teacher" }) });
    expect(screen.getAllByText("Teacher").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Make teacher" })).toBeDisabled();
  });

  it("saves the free tier without a months field in the payload", async () => {
    const u = userEvent.setup();
    renderPanel(); // default tier is "free"
    await u.click(screen.getByRole("button", { name: "Update subscription" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/tier",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/admin/users/u1/tier",
    );
    const body = JSON.parse(call![1].body);
    expect(body).toEqual({ tier: "free" });
  });

  it("bans a user without typing a reason", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Ban" }));
    expect(await screen.findByText("Ban this user?")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Ban" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/ban",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/admin/users/u1/ban",
    );
    expect(JSON.parse(call![1].body)).toEqual({});
  });

  it("shows an error alert when impersonation fails with a message", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: "Audit failed" }),
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Impersonate" }));
    expect(await screen.findByText("Impersonate this user?")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Audit failed")).toBeInTheDocument();
    expect(impersonateUser).not.toHaveBeenCalled();
  });

  it("shows a system error when impersonation rejects with a non-Error value", async () => {
    impersonateUser.mockRejectedValueOnce("boom");
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Impersonate" }));
    expect(await screen.findByText("Impersonate this user?")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Network error. Please try again.")).toBeInTheDocument();
  });

  it("renders the current subscription period when the tier has an expiry and start", () => {
    renderPanel({
      user: user({
        tier: "premium",
        tierStartedAt: "2026-07-01T00:00:00.000Z",
        tierExpiresAt: "2026-08-01T00:00:00.000Z",
      }),
    });
    const periodText = screen.getByText((_, el) => !!el?.textContent?.startsWith("Current period"));
    expect(periodText.textContent).not.toContain("—");
  });

  it("renders a placeholder start date when only the expiry is set", () => {
    renderPanel({
      user: user({
        tier: "premium",
        tierStartedAt: null,
        tierExpiresAt: "2026-08-01T00:00:00.000Z",
      }),
    });
    const periodText = screen.getByText((_, el) => !!el?.textContent?.startsWith("Current period"));
    expect(periodText.textContent).toContain("—");
  });

  it("shows a placeholder when a session has no user agent", () => {
    renderPanel({
      sessions: [{ token: "tok-1", userAgent: null, createdAt: "2026-01-01T00:00:00.000Z" }],
    });
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
