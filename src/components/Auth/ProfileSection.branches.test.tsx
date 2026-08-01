import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ProfileSection from "./ProfileSection";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useEntitlements: vi.fn() }));
vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: ({ open, onSelect }: { open: boolean; onSelect: (img: { url: string }) => void }) =>
    open ? (
      <button type="button" onClick={() => onSelect({ url: "https://cdn/picked.png" })}>
        pick-image
      </button>
    ) : null,
}));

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

function renderProfile(locale: "en" | "vi" = "en") {
  return renderWithProviders(withSnackbar(<ProfileSection />), { locale });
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

describe("ProfileSection — extra branch coverage", () => {
  const saveBtn = () => screen.getByRole("button", { name: /^save$/i });

  it("renders sensibly with no signed-in user (no role chip, '?' initials, no joined date)", () => {
    mockedAuth.mockReturnValue(authState({ user: null, isLoading: true, isAuthenticated: false }));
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
    // `name` is the only field left with a client-side rule of its own once the
    // username field was removed (D-313).
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "" } });
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Please enter your full name.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Jane" } });
    await waitFor(() => {
      expect(screen.queryByText("Please enter your full name.")).not.toBeInTheDocument();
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
    fireEvent.click(screen.getByRole("button", { name: /upload profile photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

    expect(await screen.findByRole("button", { name: /processing/i })).toBeInTheDocument();
    resolveFetch(jsonResponse({ success: true, data: { image: "https://cdn/a.png" } }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /upload profile photo/i })).toBeInTheDocument(),
    );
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

  it("falls back to the generic save-failed toast when avatar persist fails with no error text", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false }),
    );
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /upload profile photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));
    expect(await screen.findByText("Could not save profile.")).toBeInTheDocument();
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("does not open the picker while an avatar persist is already in flight", async () => {
    let resolveFetch!: (v: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => pending),
    );
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /upload profile photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));
    expect(await screen.findByRole("button", { name: /processing/i })).toBeInTheDocument();
    // Upload control is disabled mid-flight — cannot re-open the picker.
    expect(screen.getByRole("button", { name: /processing/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /pick-image/i })).not.toBeInTheDocument();
    resolveFetch(jsonResponse({ success: true, data: { image: "https://cdn/a.png" } }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /upload profile photo/i })).toBeInTheDocument(),
    );
  });

  it("defaults phone/gender to empty strings when the user record has them as null", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ phone: null, gender: null }) }));
    renderProfile();
    expect(screen.getByLabelText(/phone number/i)).toHaveValue("");
    for (const name of [/^male$/i, /^female$/i, /^other$/i]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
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
    mockedAuth.mockReturnValue(
      authState({ user: baseUser({ dateOfBirth: "2000-05-15T00:00:00.000Z" }) }),
    );
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /date of birth/i }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("Pick a date")).toBeInTheDocument();
  });
});
