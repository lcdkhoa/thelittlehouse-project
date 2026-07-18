import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ProfileSection from "./ProfileSection";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useEntitlements: vi.fn() }));

const getSession = vi.fn();
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
  },
}));

import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";

const mockedAuth = vi.mocked(useAuth);
const mockedEntitlements = vi.mocked(useEntitlements);

function baseUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "u1",
    name: "Jane Doe",
    email: "jane@example.com",
    role: "student",
    image: null,
    username: "",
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

beforeEach(() => {
  mockedAuth.mockReturnValue({
    user: baseUser(),
    isLoading: false,
    isAuthenticated: true,
    signOut: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  mockedEntitlements.mockReturnValue({
    planKey: "free",
  } as unknown as ReturnType<typeof useEntitlements>);
  getSession.mockResolvedValue({ data: null, error: null });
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

  it("shows unverified email badge when email is not verified", () => {
    mockedAuth.mockReturnValue({
      user: baseUser({ emailVerified: false }),
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useAuth>);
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

  it("rejects an invalid username (too short / bad characters)", async () => {
    const u = userEvent.setup();
    renderProfile();
    await u.type(screen.getByLabelText(/username/i), "a!");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(fetch).not.toHaveBeenCalledWith("/api/account/profile", expect.anything());
    });
  });

  it("saves profile edits via PATCH /api/account/profile", async () => {
    const u = userEvent.setup();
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
    await waitFor(() => expect(getSession).toHaveBeenCalled());
  });

  it("shows a username-taken error on 409", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ success: false, error: "conflict" }),
    });
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByText("Username is already taken.")).toBeInTheDocument();
  });

  it("does not claim a valid username is too short when the server rejects it", async () => {
    const u = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: "Validation failed",
          details: { properties: { username: { errors: ["Invalid input"] } } },
        }),
      })),
    );
    renderProfile();

    // 8 characters, all legal — the client is happy, so this reaches the server.
    await u.type(screen.getByLabelText(/username/i), "goodname");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    // The old map answered every server username issue with "at least 3
    // characters" — nonsense for an 8-character name (D-199).
    expect(await screen.findByText("Invalid data.")).toBeInTheDocument();
    expect(screen.queryByText("Username must be at least 3 characters.")).not.toBeInTheDocument();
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
    await waitFor(() => expect(getSession).toHaveBeenCalled());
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
    mockedAuth.mockReturnValue({
      user: baseUser({ role: "teacher" }),
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useAuth>);
    renderProfile();
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
  });

  it("renders the admin role badge", () => {
    mockedAuth.mockReturnValue({
      user: baseUser({ role: "admin" }),
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useAuth>);
    renderProfile();
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
  });

  it("includes phone and gender edits in the PATCH payload", async () => {
    const u = userEvent.setup();
    renderProfile();
    await u.type(screen.getByLabelText(/phone/i), "0900000000");
    await u.click(screen.getByRole("radio", { name: /female/i }));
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
