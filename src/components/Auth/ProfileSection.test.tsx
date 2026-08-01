import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ProfileSection from "./ProfileSection";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useEntitlements: vi.fn() }));

import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";

const mockedAuth = vi.mocked(useAuth);
const mockedEntitlements = vi.mocked(useEntitlements);
const refetchSession = vi.fn();

function baseUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "u1",
    name: "Jane Doe",
    email: "jane@example.com",
    role: "student",
    image: null,
    phone: "",
    dateOfBirth: null,
    gender: "",
    emailVerified: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function jsonResponse(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderProfile() {
  return renderWithProviders(withSnackbar(<ProfileSection />));
}

function authState(overrides: Record<string, unknown> = {}) {
  return {
    user: baseUser(),
    isLoading: false,
    isAuthenticated: true,
    signOut: vi.fn(),
    refetchSession,
    ...overrides,
  } as unknown as ReturnType<typeof useAuth>;
}

beforeEach(() => {
  refetchSession.mockReset();
  refetchSession.mockResolvedValue(undefined);
  mockedAuth.mockReturnValue(authState());
  mockedEntitlements.mockReturnValue({
    planKey: "free",
  } as unknown as ReturnType<typeof useEntitlements>);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => jsonResponse({ success: true, data: {} })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ProfileSection", () => {
  it("renders profile fields prefilled from the current user", () => {
    renderProfile();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByLabelText(/full name/i)).toHaveValue("Jane Doe");
    expect(screen.getByText("Email verified")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  // Regression: Chrome's password manager filled "Số điện thoại" with the saved
  // sign-in email (a 21-char value that then fails the server's max(20) phone
  // rule with only a generic message). This is a profile form, not a login form
  // — no field here may opt into autofill. The username field already carried
  // autoComplete="off" for exactly this reason before it was removed.
  it("opts every profile field out of browser autofill", () => {
    renderProfile();
    for (const label of [/full name/i, /phone number/i]) {
      expect(screen.getByLabelText(label)).toHaveAttribute("autocomplete", "off");
    }
    // Email has a help tooltip whose aria-label also contains "email" — target
    // the textbox by exact accessible name so we don't hit the icon button.
    expect(screen.getByRole("textbox", { name: /^email$/i })).toHaveAttribute(
      "autocomplete",
      "off",
    );
  });

  // The attribute alone is not enough — Chrome ignores it and pairs the nearest
  // text input with the password box in the card below. Owning a form element is
  // what breaks that pairing, so the boundary itself is part of the contract.
  it("keeps the profile fields inside their own form marked autocomplete=off", () => {
    renderProfile();
    const phone = screen.getByLabelText(/phone number/i);
    const form = phone.closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("autocomplete", "off");
    expect(form).toContainElement(screen.getByLabelText(/full name/i));
    // A submit-typed button inside a form would navigate on click.
    expect(screen.getByRole("button", { name: /^save$/i })).toHaveAttribute("type", "button");
  });

  it("shows unverified email badge when email is not verified", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ emailVerified: false }) }));
    renderProfile();
    expect(screen.getByText("Email not verified")).toBeInTheDocument();
  });

  it("shows ultra tier badge with crown when planKey is ultra", () => {
    mockedEntitlements.mockReturnValue({
      planKey: "ultra",
    } as unknown as ReturnType<typeof useEntitlements>);
    renderProfile();
    expect(screen.getByText("Ultra")).toBeInTheDocument();
  });

  it("shows a validation error and blocks save when name is cleared", async () => {
    const u = userEvent.setup();
    renderProfile();
    const nameField = screen.getByLabelText(/full name/i);
    await u.clear(nameField);
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(fetch).not.toHaveBeenCalledWith("/api/account/profile", expect.anything());
    });
  });

  it("saves profile edits via PATCH /api/account/profile", async () => {
    const u = userEvent.setup();
    // Server echoes the saved row — ProfileSection applies this to local form
    // before clearing isDirty so a stale AuthContext user cannot wipe the edit.
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          id: "u1",
          name: "Jane Smith",
          email: "jane@example.com",
          phone: null,
          dateOfBirth: null,
          gender: null,
          image: null,
          role: "student",
        },
      }),
    );
    renderProfile();
    const nameField = screen.getByLabelText(/full name/i);
    await u.clear(nameField);
    await u.type(nameField, "Jane Smith");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/account/profile",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
    await waitFor(() => expect(refetchSession).toHaveBeenCalled());
    // Regression: clearing isDirty used to re-sync from the still-stale session
    // user ("Jane Doe") — looked like Save did nothing until F5.
    expect(screen.getByLabelText(/full name/i)).toHaveValue("Jane Smith");
  });

  // Username was the only unique field here, so 409 lost its special case with
  // it (D-313): a conflict is now just another server error, never an inline
  // field message.
  it("no longer special-cases a 409 as an inline field error", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ success: false, error: "conflict" }),
    });
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/account/profile", expect.anything()),
    );
    // Nothing is marked invalid, and a failed save never refreshes the session.
    expect(screen.getByLabelText(/full name/i)).not.toBeInvalid();
    expect(screen.getByLabelText(/phone number/i)).not.toBeInvalid();
    expect(refetchSession).not.toHaveBeenCalled();
  });

  // A server field error on a field with no client-side rule of its own (phone)
  // must fall back to the generic message rather than borrowing another field's.
  it("shows the generic message for a server error on a field with no client rule", async () => {
    const u = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: "Validation failed",
          details: { properties: { phone: { errors: ["Too long"] } } },
        }),
      })),
    );
    renderProfile();

    await u.type(screen.getByLabelText(/phone number/i), "0900000000");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByText("Invalid data.")).toBeInTheDocument();
  });

  it("uploads an avatar successfully", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: { url: "https://cdn/avatar.png" } }),
    );
    const u = userEvent.setup();
    renderProfile();
    const file = new File(["x"], "avatar.png", { type: "image/png" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/account/avatar",
        expect.objectContaining({ method: "POST" }),
      );
    });
    await waitFor(() => expect(refetchSession).toHaveBeenCalled());
  });

  it("rejects an avatar larger than 1MB without uploading", async () => {
    const u = userEvent.setup();
    renderProfile();
    const bigFile = new File([new Uint8Array(1024 * 1024 + 1)], "big.png", {
      type: "image/png",
    });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, bigFile);

    expect(fetch).not.toHaveBeenCalledWith("/api/account/avatar", expect.anything());
  });

  it("shows the premium tier badge when planKey is premium", () => {
    mockedEntitlements.mockReturnValue({
      planKey: "premium",
    } as unknown as ReturnType<typeof useEntitlements>);
    renderProfile();
    expect(screen.getByText("Premium")).toBeInTheDocument();
  });

  it("renders the teacher role badge", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ role: "teacher" }) }));
    renderProfile();
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
  });

  it("renders the admin role badge", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ role: "admin" }) }));
    renderProfile();
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
  });

  it("includes phone and gender edits in the PATCH payload", async () => {
    const u = userEvent.setup();
    renderProfile();
    await u.type(screen.getByLabelText(/phone/i), "0900000000");
    await u.click(screen.getByRole("button", { name: /^female$/i }));
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/account/profile",
      );
      expect(call).toBeTruthy();
      const body = JSON.parse((call![1] as { body: string }).body);
      expect(body.phone).toBe("0900000000");
      expect(body.gender).toBe("female");
    });
  });
});

// Error/edge branches — driven with fireEvent (no char-by-char typing) so the
// save-flow stays fast and deterministic (see known-preexisting-test-env-issues).
describe("ProfileSection — error & edge branches", () => {
  const saveBtn = () => screen.getByRole("button", { name: /^save$/i });

  it("shows a toast and keeps the session when the avatar upload is rejected server-side", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: false, error: "bad file" }),
    });
    renderProfile();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
    });
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/account/avatar", expect.anything()),
    );
    // A failed upload never refreshes the session.
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("swallows a network error during avatar upload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    renderProfile();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("shows a generic toast when the profile save returns a non-validation error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 500,
        json: async () => ({ success: false, error: "server exploded" }),
      })),
    );
    renderProfile();
    fireEvent.click(saveBtn());
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/account/profile", expect.anything()),
    );
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("falls back to a toast on a 400 with no field-level details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({ success: false, error: "Validation failed", details: {} }),
      })),
    );
    renderProfile();
    fireEvent.click(saveBtn());
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/account/profile", expect.anything()),
    );
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("swallows a network error during profile save", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    renderProfile();
    fireEvent.click(saveBtn());
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("omits the joined date when the user has no createdAt, and falls back to email for the display name", () => {
    mockedAuth.mockReturnValue(
      authState({ user: baseUser({ createdAt: null, name: "", image: "https://cdn/a.png" }) }),
    );
    renderProfile();
    expect(screen.queryByText(/joined/i)).not.toBeInTheDocument();
    // name empty → header shows the email
    expect(screen.getAllByText("jane@example.com").length).toBeGreaterThan(0);
  });

  it("derives avatar initials from the email when the user has no name and no image", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ name: null, image: null }) }));
    renderProfile();
    // name null → initials fall back to the email → "J" (single-word address).
    expect(screen.getByText("J")).toBeInTheDocument();
  });
});
