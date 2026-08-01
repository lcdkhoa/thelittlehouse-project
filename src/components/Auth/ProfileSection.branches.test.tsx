import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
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

function renderProfile(locale: "en" | "vi" = "en") {
  return renderWithProviders(withSnackbar(<ProfileSection />), { locale });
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

describe("ProfileSection — extra branch coverage", () => {
  const saveBtn = () => screen.getByRole("button", { name: /^save$/i });

  it("renders sensibly with no signed-in user (no role chip, '?' initials, no joined date)", () => {
    mockedAuth.mockReturnValue({
      user: null,
      isLoading: true,
      isAuthenticated: false,
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useAuth>);
    renderProfile();
    // name and email both absent -> avatar initials fall back to "?"
    expect(screen.getByText("?")).toBeInTheDocument();
    // role is falsy -> no role chip rendered
    expect(screen.queryByText("Admin")).not.toBeInTheDocument();
    expect(screen.queryByText("Teacher")).not.toBeInTheDocument();
    expect(screen.queryByText("Student")).not.toBeInTheDocument();
    // no createdAt -> no joined-date row
    expect(screen.queryByText(/joined/i)).not.toBeInTheDocument();
  });

  it("formats the joined date using the Vietnamese locale when locale is vi", () => {
    renderProfile("vi");
    expect(screen.getByText(/Tham gia từ/)).toBeInTheDocument();
  });

  it("clears an existing inline field error once the field is edited again", async () => {
    renderProfile();
    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "ab" } });
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Username must be at least 3 characters.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "abcdef" } });
    await waitFor(() => {
      expect(screen.queryByText("Username must be at least 3 characters.")).not.toBeInTheDocument();
    });
  });

  it("shows the 'Saving…' label on the button while the save request is in flight", async () => {
    let resolveFetch!: (v: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => pending),
    );
    renderProfile();
    fireEvent.click(saveBtn());

    expect(await screen.findByText("Saving…")).toBeInTheDocument();
    resolveFetch(jsonResponse({ success: true, data: {} }));
    await waitFor(() => expect(screen.getByText("Save")).toBeInTheDocument());
  });

  it("shows the 'Processing…' label on the upload button while the avatar request is in flight", async () => {
    let resolveFetch!: (v: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => pending),
    );
    renderProfile();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
    });

    expect(await screen.findByText("Processing…")).toBeInTheDocument();
    resolveFetch(jsonResponse({ success: true, data: { url: "https://cdn/a.png" } }));
    await waitFor(() => expect(screen.getByText("Upload")).toBeInTheDocument());
  });

  it("falls back to a toast on a 400 whose field-level details don't match any form field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: "Validation failed",
          details: { properties: { someUnrelatedField: { errors: ["bad"] } } },
        }),
      })),
    );
    renderProfile();
    fireEvent.click(saveBtn());
    // No key in `form` matched -> applyServerFieldErrors returns false -> generic toast.
    expect(await screen.findByText("Validation failed")).toBeInTheDocument();
  });

  it("falls back to the generic save-failed toast when the server gives no error text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 500,
        json: async () => ({ success: false }),
      })),
    );
    renderProfile();
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Could not save profile.")).toBeInTheDocument();
  });

  it("falls back to the generic save-failed toast when avatar upload fails with no error text", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false }),
    );
    renderProfile();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
    });
    expect(await screen.findByText("Could not save profile.")).toBeInTheDocument();
    expect(getSession).not.toHaveBeenCalled();
  });

  it("does nothing when the file input change fires with no file selected (dialog cancelled)", () => {
    renderProfile();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    expect(fetch).not.toHaveBeenCalledWith("/api/account/avatar", expect.anything());
  });

  it("defaults username/phone/gender to empty strings when the user record has them as null", () => {
    mockedAuth.mockReturnValue({
      user: baseUser({ username: null, phone: null, gender: null }),
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useAuth>);
    renderProfile();
    expect(screen.getByLabelText(/username/i)).toHaveValue("");
    expect(screen.getByLabelText(/phone/i)).toHaveValue("");
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.every((r) => !r.checked)).toBe(true);
  });

  it("commits a picked date of birth through the shared date picker", () => {
    // Đồng hồ phải NEO. Ô ngày sinh khai `maxDateTime={new Date()}` và picker vô
    // hiệu hoá mọi ngày sau mốc đó; người dùng chưa có ngày sinh nên lịch mở ở
    // THÁNG HIỆN TẠI. Chạy thật thì ô "10" là ngày tương lai suốt mùng 1→9 mỗi
    // tháng ⇒ click không ăn ⇒ test đỏ theo lịch (đã đỏ thật ngày 2026-08-01).
    // `shouldAdvanceTime` để transition của MUI vẫn chạy dưới fake timer.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    try {
      renderProfile();
      fireEvent.click(screen.getByRole("button", { name: /date of birth/i }));
      const dayBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
        (b) => b.textContent === "10" && !b.getAttribute("aria-label"),
      );
      if (!dayBtn) throw new Error("day 10 not found in the calendar grid");
      expect(dayBtn).not.toBeDisabled();
      fireEvent.click(dayBtn);
      // Placeholder is replaced by the formatted date once a value is committed.
      expect(screen.queryByText("Pick a date")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears an existing date of birth via the picker's Clear action", () => {
    mockedAuth.mockReturnValue({
      user: baseUser({ dateOfBirth: "2000-05-15T00:00:00.000Z" }),
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    } as unknown as ReturnType<typeof useAuth>);
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /date of birth/i }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("Pick a date")).toBeInTheDocument();
  });
});
