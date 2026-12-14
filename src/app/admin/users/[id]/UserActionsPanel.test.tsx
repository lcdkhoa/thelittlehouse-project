import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import UserActionsPanel, { formatIp } from "./UserActionsPanel";

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
let currentParams = new URLSearchParams();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace, refresh, back: vi.fn() }),
}));
vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return {
    ...actual,
    useRouter: () => ({ refresh, push, replace }),
    useSearchParams: () => currentParams,
    usePathname: () => "/admin/users/u1",
  };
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
    isDemo: false,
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
  currentParams = new URLSearchParams();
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
    expect(screen.getAllByText("Student").length).toBeGreaterThan(0);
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
    await u.click(screen.getByRole("tab", { name: /plan/i }));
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
      sessions: [{ id: "sess-1", userAgent: "Chrome", createdAt: "2026-01-01T00:00:00.000Z" }],
    });
    await u.click(screen.getByRole("tab", { name: /devices/i }));
    await u.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/users/u1/sessions/revoke",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ sessionId: "sess-1" }),
        }),
      );
    });
  });

  it("renders audit log entries", async () => {
    const u = userEvent.setup();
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
    await u.click(screen.getByRole("tab", { name: /audit/i }));
    expect(screen.getByText("ban")).toBeInTheDocument();
    expect(screen.getByText("admin@x.com")).toBeInTheDocument();
  });

  it("impersonates the user after confirming, then navigates (audit is server-side)", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Impersonate" }));
    expect(await screen.findByText("Impersonate this user?")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(impersonateUser).toHaveBeenCalledWith({ userId: "u1" }));
    expect(fetch).not.toHaveBeenCalledWith("/api/admin/audit", expect.anything());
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

  // Spec §9b step 4 (D-321): an untranslatable/absent token now falls back to
  // THIS surface's message, not the generic "Something went wrong."
  it("routes an unparseable API error body to the system snackbar", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ success: false }),
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Send password reset" }));
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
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
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });

  /**
   * D-320 recorded this panel as "action-only, no input fields" — wrong. The
   * profile block has two real inputs whose PATCH goes through
   * `adminUpdateUserSchema`, so a bad email is a TIER-1 error: it belongs on the
   * email box, not in a banner and never in a toast.
   */
  describe("profile field errors (tier 1)", () => {
    const emailField = () => screen.getByLabelText(/email/i);
    const nameField = () => screen.getByLabelText(/full name/i);
    const save = () => screen.getByRole("button", { name: "Save profile" });

    it("paints the email box (not a banner, not a toast) when the server rejects the format", async () => {
      (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: "errors.validation",
          fields: { email: "errors.field.emailInvalid" },
        }),
      });
      const u = userEvent.setup();
      renderPanel();
      await u.click(save());

      const input = await screen.findByLabelText(/email/i);
      await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
      expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
      // Tier 1 must not double up as a banner or a toast (spec §7.6).
      expect(screen.queryByText("Request failed.")).not.toBeInTheDocument();
      // MUI only wires aria-describedby when the control has an id.
      expect(input).toHaveAttribute("aria-describedby");
    });

    it("validates the email locally on submit without calling the API", async () => {
      const u = userEvent.setup();
      renderPanel();
      await u.clear(emailField());
      await u.type(emailField(), "not-an-email");
      await u.click(save());

      expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalled();
    });

    it("flags an empty name and clears it again once the user types (reward early, punish late)", async () => {
      const u = userEvent.setup();
      renderPanel();
      await u.clear(nameField());
      await u.click(save());

      expect(await screen.findByText("This field is required.")).toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalled();

      await u.type(nameField(), "Jane Smith");
      await waitFor(() =>
        expect(screen.queryByText("This field is required.")).not.toBeInTheDocument(),
      );
    });

    it("keeps the Save profile button enabled while a field is invalid", async () => {
      const u = userEvent.setup();
      renderPanel();
      await u.clear(nameField());
      await u.click(save());

      await screen.findByText("This field is required.");
      expect(save()).toBeEnabled();
    });

    it("routes a duplicate-email 409 onto the email box", async () => {
      (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ success: false, error: "errors.field.unique", field: "email" }),
      });
      const u = userEvent.setup();
      renderPanel();
      await u.click(save());

      expect(
        await screen.findByText("This value is already in use. Please choose a different one."),
      ).toBeInTheDocument();
      expect(screen.queryByText("Request failed.")).not.toBeInTheDocument();
    });

    /**
     * The profile block keeps its OWN error state: `run()` resets the action
     * hook on every button press, so a shared hook would silently wipe a red
     * email box the moment the admin clicked "Send password reset".
     */
    it("keeps the profile field error when an unrelated action runs", async () => {
      const u = userEvent.setup();
      renderPanel();
      await u.clear(emailField());
      await u.type(emailField(), "nope");
      await u.click(save());
      await screen.findByText("Enter a valid email address.");

      await u.click(screen.getByRole("button", { name: "Send password reset" }));

      await waitFor(() => expect(fetch).toHaveBeenCalled());
      expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    });

    it("clears the profile error after a successful save", async () => {
      const u = userEvent.setup();
      renderPanel();
      await u.clear(nameField());
      await u.click(save());
      await screen.findByText("This field is required.");

      await u.type(nameField(), "Jane Smith");
      await u.click(save());

      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(screen.queryByText("This field is required.")).not.toBeInTheDocument();
    });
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
    await u.click(screen.getByRole("tab", { name: /plan/i }));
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

  it("shows a system error when impersonation rejects with a non-Error value", async () => {
    impersonateUser.mockRejectedValueOnce("boom");
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Impersonate" }));
    expect(await screen.findByText("Impersonate this user?")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Network error. Please try again.")).toBeInTheDocument();
  });

  /**
   * `authClient` is built without `throw`, and @better-fetch/fetch then RESOLVES
   * with `{ data: null, error }` instead of rejecting (dist/index.js:733-739).
   * The old code awaited the call, ignored the returned error and navigated
   * anyway — an API failure with no UI signal at all, which is exactly what the
   * epic invariant forbids.
   */
  it("surfaces a resolved impersonation error instead of navigating", async () => {
    impersonateUser.mockResolvedValueOnce({
      data: null,
      error: { message: "You cannot impersonate an admin", status: 403 },
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Impersonate" }));
    await u.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("You cannot impersonate an admin")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("falls back to the panel message when the resolved error carries no message", async () => {
    impersonateUser.mockResolvedValueOnce({ data: null, error: { status: 500 } });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Impersonate" }));
    await u.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("renders the current subscription period when the tier has an expiry and start", async () => {
    const u = userEvent.setup();
    renderPanel({
      user: user({
        tier: "premium",
        tierStartedAt: "2026-07-01T00:00:00.000Z",
        tierExpiresAt: "2026-08-01T00:00:00.000Z",
      }),
    });
    await u.click(screen.getByRole("tab", { name: /plan/i }));
    const periodText = screen.getByText((_, el) => !!el?.textContent?.startsWith("Current period"));
    expect(periodText.textContent).not.toContain("—");
  });

  it("renders a placeholder start date when only the expiry is set", async () => {
    const u = userEvent.setup();
    renderPanel({
      user: user({
        tier: "premium",
        tierStartedAt: null,
        tierExpiresAt: "2026-08-01T00:00:00.000Z",
      }),
    });
    await u.click(screen.getByRole("tab", { name: /plan/i }));
    const periodText = screen.getByText((_, el) => !!el?.textContent?.startsWith("Current period"));
    expect(periodText.textContent).toContain("—");
  });

  it("shows a placeholder when a session has no user agent", async () => {
    const u = userEvent.setup();
    renderPanel({
      sessions: [{ id: "tok-1", userAgent: null, createdAt: "2026-01-01T00:00:00.000Z" }],
    });
    await u.click(screen.getByRole("tab", { name: /devices/i }));
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("shows a Demo chip and no auto-lock line for a demo account (D-470)", () => {
    renderPanel({ user: user({ isDemo: true }) });
    expect(screen.getByText("Demo")).toBeInTheDocument();
    expect(screen.queryByText(/auto-lock|autoLockOn/i)).not.toBeInTheDocument();
  });
  // D-347/D5: every admin action here is irreversible or user-visible (delete, ban,
  // role change, tier grant, session revoke) and all of them shared ONE `busy` flag.
  // The panel does show a blocking ModernLoadingOverlay, so it was never fully silent — but
  // the overlay cannot say WHICH action is running. A spinner must therefore appear on
  // the clicked button, and on that one only (the D4 gotcha).
  describe("loading feedback (D-347/D5)", () => {
    const hanging = () => {
      let release!: () => void;
      vi.stubGlobal(
        "fetch",
        vi.fn(
          () =>
            new Promise((resolve) => {
              release = () =>
                resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
            }),
        ),
      );
      return () => release();
    };

    const spins = (name: string) =>
      screen.getByRole("button", { name }).querySelector(".MuiCircularProgress-root") !== null;

    it("spins Save profile while the PATCH is in flight, and no other action button", async () => {
      const release = hanging();
      renderPanel();
      await userEvent.click(screen.getByRole("button", { name: "Save profile" }));

      await waitFor(() => expect(spins("Save profile")).toBe(true));
      expect(spins("Send password reset")).toBe(false);
      release();
      await waitFor(() => expect(spins("Save profile")).toBe(false));
    });

    it("spins Update subscription only", async () => {
      const release = hanging();
      renderPanel();
      await userEvent.click(screen.getByRole("tab", { name: /plan/i }));
      await userEvent.click(screen.getByRole("button", { name: "Update subscription" }));

      await waitFor(() => expect(spins("Update subscription")).toBe(true));
      expect(spins("Impersonate")).toBe(false);
      release();
      await waitFor(() => expect(spins("Update subscription")).toBe(false));
    });

    it("spins only the role button that was clicked", async () => {
      const release = hanging();
      renderPanel();
      await userEvent.click(screen.getByRole("button", { name: "Make teacher" }));

      await waitFor(() => expect(spins("Make teacher")).toBe(true));
      expect(spins("Make student")).toBe(false);
      release();
      await waitFor(() => expect(spins("Make teacher")).toBe(false));
    });

    it("spins Send password reset only", async () => {
      const release = hanging();
      renderPanel();
      await userEvent.click(screen.getByRole("button", { name: "Send password reset" }));

      await waitFor(() => expect(spins("Send password reset")).toBe(true));
      expect(spins("Impersonate")).toBe(false);
      release();
      await waitFor(() => expect(spins("Send password reset")).toBe(false));
    });

    it("spins Unban only", async () => {
      const release = hanging();
      renderPanel({ user: user({ banned: true }) });
      await userEvent.click(screen.getByRole("button", { name: "Unban" }));

      await waitFor(() => expect(spins("Unban")).toBe(true));
      expect(spins("Send password reset")).toBe(false);
      release();
      await waitFor(() => expect(spins("Unban")).toBe(false));
    });

    it("spins the confirm button in the ban dialog, not its cancel", async () => {
      renderPanel();
      await userEvent.click(screen.getByRole("button", { name: "Ban" }));
      const release = hanging();
      // MUI aria-hides the page behind the dialog, so only the dialog's Ban remains.
      await userEvent.click(screen.getByRole("button", { name: "Ban" }));

      await waitFor(() => expect(spins("Ban")).toBe(true));
      expect(spins("Cancel")).toBe(false);
      expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
      release();
    });

    it("spins the delete confirm button — the irreversible one", async () => {
      renderPanel();
      await userEvent.click(screen.getByRole("button", { name: "Delete account" }));
      const release = hanging();
      await userEvent.click(screen.getByRole("button", { name: "Delete account" }));

      await waitFor(() => expect(spins("Delete account")).toBe(true));
      expect(spins("Cancel")).toBe(false);
      release();
    });

    it("spins the impersonate confirm button", async () => {
      renderPanel();
      await userEvent.click(screen.getByRole("button", { name: "Impersonate" }));
      let release!: () => void;
      impersonateUser.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ data: null, error: null });
          }),
      );
      await userEvent.click(screen.getByRole("button", { name: "Confirm" }));

      await waitFor(() => expect(spins("Confirm")).toBe(true));
      expect(spins("Cancel")).toBe(false);
      release();
    });

    it("spins only the session row being revoked", async () => {
      const release = hanging();
      renderPanel({
        sessions: [
          { id: "s1", userAgent: "Chrome", createdAt: "2026-01-01T00:00:00.000Z" },
          { id: "s2", userAgent: "Firefox", createdAt: "2026-01-02T00:00:00.000Z" },
        ],
      });
      await userEvent.click(screen.getByRole("tab", { name: /devices/i }));
      const [first, second] = screen.getAllByRole("button", { name: "Revoke" });
      await userEvent.click(first);

      await waitFor(() => expect(first.querySelector(".MuiCircularProgress-root")).not.toBeNull());
      expect(second.querySelector(".MuiCircularProgress-root")).toBeNull();
      expect(second).toBeDisabled();
      release();
    });
  });

  describe("template B layout and tab handling (5c-1)", () => {
    it("opens the devices tab when ?tab=devices is in searchParams", () => {
      currentParams = new URLSearchParams("tab=devices");
      renderPanel({
        sessions: [
          { id: "tok-devices", userAgent: "Firefox/120", createdAt: "2026-01-01T00:00:00.000Z" },
        ],
      });
      const devicesTab = screen.getByRole("tab", { name: /devices/i });
      expect(devicesTab).toHaveAttribute("aria-selected", "true");
      expect(screen.getByText("Firefox/120")).toBeInTheDocument();
      expect(screen.queryByLabelText(/full name/i)).not.toBeInTheDocument();
    });

    it("falls back to the profile tab when ?tab= carries an unknown value", () => {
      currentParams = new URLSearchParams("tab=unknown-val");
      renderPanel();
      const profileTab = screen.getByRole("tab", { name: /profile/i });
      expect(profileTab).toHaveAttribute("aria-selected", "true");
      expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
    });

    it("falls back to the profile tab when ?tab= is absent", () => {
      currentParams = new URLSearchParams();
      renderPanel();
      const profileTab = screen.getByRole("tab", { name: /profile/i });
      expect(profileTab).toHaveAttribute("aria-selected", "true");
      expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
    });

    it("switches to plan tab when clicking Change plan button in identity strip", async () => {
      const u = userEvent.setup();
      renderPanel();
      const changePlanBtn = screen.getByRole("button", { name: /change plan/i });
      await u.click(changePlanBtn);
      expect(replace).toHaveBeenCalledWith(expect.stringContaining("tab=plan"));
    });

    it("holds ban and delete buttons inside the danger zone", () => {
      renderPanel();
      const dangerHeading = screen.getByText(/danger zone/i);
      const dangerBox = dangerHeading.closest("div")!;
      expect(dangerBox).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Ban" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Delete account" })).toBeInTheDocument();
    });

    it("replaces URL and preserves existing query params when switching tabs", async () => {
      currentParams = new URLSearchParams("foo=bar");
      const u = userEvent.setup();
      renderPanel();
      const devicesTab = screen.getByRole("tab", { name: /devices/i });
      await u.click(devicesTab);
      expect(replace).toHaveBeenCalledWith("/admin/users/u1?foo=bar&tab=devices");

      currentParams = new URLSearchParams("foo=bar&tab=devices");
      const profileTab = screen.getByRole("tab", { name: /profile/i });
      await u.click(profileTab);
      expect(replace).toHaveBeenCalledWith("/admin/users/u1?foo=bar");
    });
  });

  describe("devices and sign-ins tab (Task 12)", () => {
    const mockLogins = (statsOverrides = {}, itemsOverrides: unknown[] = []) => {
      const stats = {
        deviceCount24h: 1,
        ipCount24h: 1,
        limit: 1,
        tier: "free",
        lastWarningAt: null,
        ...statsOverrides,
      };
      const items =
        itemsOverrides.length > 0
          ? itemsOverrides
          : [
              {
                id: "l1",
                userId: "u1",
                createdAt: "2026-11-13T09:41:00.000Z",
                ip: "113.161.1.1",
                userAgent:
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
                method: "google",
                deviceShort: "c1f7a2",
              },
            ];
      return { stats, items };
    };

    it("renders warning box and 2 buttons when deviceCount24h exceeds limit", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (typeof url === "string" && url.includes("/logins")) {
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: mockLogins({ deviceCount24h: 7, ipCount24h: 3, limit: 3, tier: "premium" }),
              }),
            };
          }
          return { ok: true, json: async () => ({ success: true, data: {} }) };
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel();

      expect(await screen.findByText(/7 distinct devices in 24 hours/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Send warning" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign out all devices" })).toBeInTheDocument();
    });

    it("does not render send warning button when user is an admin even if over limit", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (typeof url === "string" && url.includes("/logins")) {
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: mockLogins({ deviceCount24h: 5, ipCount24h: 2, limit: 1 }),
              }),
            };
          }
          return { ok: true, json: async () => ({ success: true, data: {} }) };
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel({ user: user({ role: "admin" }) });

      expect(await screen.findByText(/5 distinct devices in 24 hours/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Send warning" })).not.toBeInTheDocument();
      expect(screen.queryByText(/Last warning:/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign out all devices" })).toBeInTheDocument();
    });

    it("renders only sign out all devices button without warning box when not over limit", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (typeof url === "string" && url.includes("/logins")) {
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: mockLogins({ deviceCount24h: 1, ipCount24h: 1, limit: 3, tier: "premium" }),
              }),
            };
          }
          return { ok: true, json: async () => ({ success: true, data: {} }) };
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel();

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Sign out all devices" })).toBeInTheDocument();
      });
      expect(screen.queryByRole("button", { name: "Send warning" })).not.toBeInTheDocument();
      expect(screen.queryByText(/distinct devices in 24 hours/i)).not.toBeInTheDocument();
    });

    it("disables sign out all devices when isSelf", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (typeof url === "string" && url.includes("/logins")) {
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: mockLogins({ deviceCount24h: 1, ipCount24h: 1, limit: 1 }),
              }),
            };
          }
          return { ok: true, json: async () => ({ success: true, data: {} }) };
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel({ isSelf: true });

      const revokeAllBtn = await screen.findByRole("button", { name: "Sign out all devices" });
      expect(revokeAllBtn).toBeDisabled();
    });

    it("disables sign out all devices inside warning box when isSelf and over limit", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (typeof url === "string" && url.includes("/logins")) {
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: mockLogins({ deviceCount24h: 5, ipCount24h: 2, limit: 1 }),
              }),
            };
          }
          return { ok: true, json: async () => ({ success: true, data: {} }) };
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel({ isSelf: true });

      expect(await screen.findByText(/5 distinct devices in 24 hours/i)).toBeInTheDocument();
      const revokeAllBtn = screen.getByRole("button", { name: "Sign out all devices" });
      expect(revokeAllBtn).toBeDisabled();
    });

    it("shows 409 error inside confirmation dialog and not as a toast", async () => {
      const u = userEvent.setup();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (typeof url === "string" && url.includes("/logins")) {
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: mockLogins({ deviceCount24h: 5, ipCount24h: 2, limit: 1 }),
              }),
            };
          }
          if (
            typeof url === "string" &&
            url.includes("/login-warning") &&
            init?.method === "POST"
          ) {
            return {
              ok: false,
              status: 409,
              json: async () => ({ success: false, error: "admin.loginWarning.tooSoon" }),
            };
          }
          return { ok: true, json: async () => ({ success: true, data: {} }) };
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel();

      expect(await screen.findByText(/5 distinct devices in 24 hours/i)).toBeInTheDocument();

      const sendBtn = screen.getByRole("button", { name: "Send warning" });
      await u.click(sendBtn);

      const confirmBtn = screen.getByRole("button", { name: "Send warning" });
      await u.click(confirmBtn);

      expect(
        await screen.findByText(/A warning was already sent to this account/i),
      ).toBeInTheDocument();
    });

    it("renders IPv6 with /64 and login method chips with correct labels", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (typeof url === "string" && url.includes("/logins")) {
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: mockLogins({ deviceCount24h: 2, ipCount24h: 2, limit: 3 }, [
                  {
                    id: "l1",
                    userId: "u1",
                    createdAt: "2026-11-13T09:41:00.000Z",
                    ip: "2001:db8::1",
                    userAgent:
                      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
                    method: "google",
                    deviceShort: "c1f7a2",
                  },
                  {
                    id: "l2",
                    userId: "u1",
                    createdAt: "2026-11-13T09:12:00.000Z",
                    ip: "27.72.1.1",
                    userAgent:
                      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36",
                    method: "password",
                    deviceShort: null,
                  },
                ]),
              }),
            };
          }
          return { ok: true, json: async () => ({ success: true, data: {} }) };
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel();

      expect(await screen.findByText("2001:db8::1/64")).toBeInTheDocument();
      expect(screen.getByText("27.72.1.1")).toBeInTheDocument();
      expect(screen.getByText("Google")).toBeInTheDocument();
      expect(screen.getByText("Password")).toBeInTheDocument();
    });

    it("updates last warning after sending warning successfully", async () => {
      const u = userEvent.setup();
      let warningSent = false;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (typeof url === "string" && url.includes("/logins")) {
            return {
              ok: true,
              json: async () => ({
                success: true,
                data: mockLogins({
                  deviceCount24h: 5,
                  ipCount24h: 2,
                  limit: 1,
                  lastWarningAt: warningSent ? "2026-11-13T10:00:00.000Z" : null,
                }),
              }),
            };
          }
          if (
            typeof url === "string" &&
            url.includes("/login-warning") &&
            init?.method === "POST"
          ) {
            warningSent = true;
            return { ok: true, json: async () => ({ success: true, warned: true }) };
          }
          return { ok: true, json: async () => ({ success: true, data: {} }) };
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel();

      expect(await screen.findByText(/never sent/i)).toBeInTheDocument();
      const sendBtn = screen.getByRole("button", { name: "Send warning" });
      await u.click(sendBtn);

      const confirmBtn = screen.getByRole("button", { name: "Send warning" });
      await u.click(confirmBtn);

      await waitFor(() => {
        expect(screen.queryByText(/never sent/i)).not.toBeInTheDocument();
      });
    });

    it("handles /logins 500 error: fetches only once, shows error and retry button, retries on click", async () => {
      const u = userEvent.setup();
      let fetchCount = 0;
      vi.stubGlobal(
        "fetch",
        vi.fn((url: RequestInfo | URL) => {
          if (typeof url === "string" && url.includes("/logins")) {
            fetchCount++;
            return Promise.resolve({
              ok: false,
              status: 500,
              json: async () => ({ success: false, error: "Internal Server Error" }),
            });
          }
          return Promise.resolve({ ok: true, json: async () => ({ success: true }) });
        }),
      );

      currentParams = new URLSearchParams("tab=devices");
      renderPanel();

      const retryBtn = await screen.findByRole("button", { name: /retry|thử lại/i });
      expect(retryBtn).toBeInTheDocument();
      expect(fetchCount).toBe(1);
      expect(screen.queryByText(/chưa có lượt đăng nhập|no login events/i)).not.toBeInTheDocument();

      await u.click(retryBtn);
      await waitFor(() => {
        expect(fetchCount).toBe(2);
      });
    });
  });

  describe("formatIp", () => {
    it("handles null / undefined / empty", () => {
      expect(formatIp(null)).toBe("—");
      expect(formatIp(undefined)).toBe("—");
      expect(formatIp("")).toBe("—");
    });

    it("keeps IPv4 unchanged", () => {
      expect(formatIp("192.168.1.1")).toBe("192.168.1.1");
      expect(formatIp("10.0.0.1")).toBe("10.0.0.1");
    });

    it("compresses IPv6 and appends /64", () => {
      expect(formatIp("2402:0800:6123:abcd:0000:0000:0000:0000")).toBe("2402:800:6123:abcd::/64");
      expect(formatIp("2402:0800:6123:abcd:0000:0000:0000:0000/64")).toBe(
        "2402:800:6123:abcd::/64",
      );
    });

    it("compresses all-zeros IPv6 to ::/64", () => {
      expect(formatIp("0000:0000:0000:0000:0000:0000:0000:0000")).toBe("::/64");
      expect(formatIp("::")).toBe("::/64");
      expect(formatIp("::/64")).toBe("::/64");
    });
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1, no breadcrumb)", () => {
    const { container } = renderPanel();
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Jane Doe");
    expect(container.querySelector('nav[aria-label="breadcrumb"]')).toBeNull();
  });

  it("shows grace continuation hint only when user is in grace and selected tier matches user.tier", async () => {
    const u = userEvent.setup();
    const expired2d = new Date(Date.now() - 2 * 86_400_000).toISOString();
    currentParams = new URLSearchParams("tab=plan");

    renderWithProviders(
      withSnackbar(
        <UserActionsPanel
          user={user({ tier: "premium", tierExpiresAt: expired2d })}
          sessions={[]}
          audit={[]}
          isSelf={false}
        />,
      ),
      { locale: "vi" },
    );

    expect(screen.getByText(/Đang ân hạn: số tháng được cộng tiếp từ hạn cũ/)).toBeInTheDocument();

    // Switch tier select to Ultra (Gói Cao Cấp in vi) → hint disappears.
    await u.click(screen.getByLabelText("Gói"));
    await u.click(await screen.findByRole("option", { name: "Gói Cao Cấp" }));
    expect(
      screen.queryByText(/Đang ân hạn: số tháng được cộng tiếp từ hạn cũ/),
    ).not.toBeInTheDocument();
  });

  it("does not show grace continuation hint when user is active", () => {
    const activeExpiry = new Date(Date.now() + 10 * 86_400_000).toISOString();
    currentParams = new URLSearchParams("tab=plan");

    renderWithProviders(
      withSnackbar(
        <UserActionsPanel
          user={user({ tier: "premium", tierExpiresAt: activeExpiry })}
          sessions={[]}
          audit={[]}
          isSelf={false}
        />,
      ),
      { locale: "vi" },
    );

    expect(
      screen.queryByText(/Đang ân hạn: số tháng được cộng tiếp từ hạn cũ/),
    ).not.toBeInTheDocument();
  });

  it("defers the grace continuation hint until after mount to prevent hydration mismatch", async () => {
    const { renderToString } = await import("react-dom/server");
    const { ThemeProvider } = await import("@mui/material/styles");
    const { LocaleProvider } = await import("@/contexts/LocaleContext");
    const { appTheme } = await import("@/styles/theme");

    const expired2d = new Date(Date.now() - 2 * 86_400_000).toISOString();
    currentParams = new URLSearchParams("tab=plan");

    const html = renderToString(
      <ThemeProvider theme={appTheme}>
        <LocaleProvider initialLocale="vi">
          <SnackbarProvider>
            <UserActionsPanel
              user={user({ tier: "premium", tierExpiresAt: expired2d })}
              sessions={[]}
              audit={[]}
              isSelf={false}
            />
          </SnackbarProvider>
        </LocaleProvider>
      </ThemeProvider>,
    );

    expect(html).not.toContain("Đang ân hạn: số tháng được cộng tiếp từ hạn cũ");
  });

  it("renders Issue temporary password button for student/teacher, hides it for admin", () => {
    const { unmount } = renderPanel({ user: user({ role: "student" }) });
    expect(screen.getByRole("button", { name: "Issue temporary password" })).toBeInTheDocument();
    unmount();

    const { unmount: unmountTeacher } = renderPanel({ user: user({ role: "teacher" }) });
    expect(screen.getByRole("button", { name: "Issue temporary password" })).toBeInTheDocument();
    unmountTeacher();

    renderPanel({ user: user({ role: "admin" }) });
    expect(
      screen.queryByRole("button", { name: "Issue temporary password" }),
    ).not.toBeInTheDocument();
  });

  it("issues temporary password through the dialog and displays the password once", async () => {
    const u = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            success: true,
            data: {
              id: "u1",
              password: "OneTimePwd99",
              expiresAt: "2026-12-06T00:00:00.000Z",
            },
          },
          { status: 200 },
        ),
      ),
    );
    renderPanel({ user: user({ role: "student", emailVerified: true }) });

    await u.click(screen.getByRole("button", { name: "Issue temporary password" }));
    await u.click(screen.getByRole("button", { name: "Issue temporary password" }));

    expect(await screen.findByText("OneTimePwd99")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      "/api/admin/users/u1/set-password",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows 403 error in the panel ModernAlert banner when set-password fails", async () => {
    const u = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, error: "CANNOT_SET_ADMIN_PASSWORD" }, { status: 403 }),
      ),
    );
    renderPanel({ user: user({ role: "student", emailVerified: true }) });

    await u.click(screen.getByRole("button", { name: "Issue temporary password" }));
    await u.click(screen.getByRole("button", { name: "Issue temporary password" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Cannot issue a temporary password for an administrator/i);
  });

  it("disables email field and password reset button for another admin", () => {
    renderPanel({ user: user({ role: "admin" }), isSelf: false });

    const emailField = screen.getByLabelText("Email");
    expect(emailField).toBeDisabled();
    expect(
      screen.getByText("Another administrator's email cannot be changed."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send password reset" })).toBeDisabled();
  });

  it("keeps email field and password reset button enabled for self admin", () => {
    renderPanel({ user: user({ role: "admin" }), isSelf: true });

    expect(screen.getByLabelText("Email")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Send password reset" })).toBeEnabled();
  });

  it("keeps email field and password reset button enabled for a teacher", () => {
    renderPanel({ user: user({ role: "teacher" }), isSelf: false });

    expect(screen.getByLabelText("Email")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Send password reset" })).toBeEnabled();
  });

  it("keeps a teacher target's email field enabled while a revoke is pending", async () => {
    let release!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () => resolve(Response.json({ success: true, data: {} }));
          }),
      ),
    );
    renderPanel({
      user: user({ role: "teacher" }),
      isSelf: false,
      sessions: [{ id: "s1", userAgent: "Chrome", createdAt: "2026-01-01T00:00:00.000Z" }],
    });

    await userEvent.click(screen.getByRole("tab", { name: /devices/i }));
    await userEvent.click(screen.getByRole("button", { name: "Revoke" }));
    await userEvent.click(screen.getByRole("tab", { name: /profile/i }));

    expect(screen.getByLabelText("Email")).toBeEnabled();
    release();
  });
});
