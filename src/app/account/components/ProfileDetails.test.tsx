import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { AccountTicketData } from "@/lib/account-ticket";
import ProfileDetails from "./ProfileDetails";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));

import { useAuth } from "@/contexts/AuthContext";

const mockedAuth = vi.mocked(useAuth);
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

function ticketData(overrides: Partial<AccountTicketData> = {}): AccountTicketData {
  return {
    role: "teacher",
    billing: true,
    planKey: "premium",
    planName: "Premium",
    tierStartedAt: "2026-01-01T00:00:00.000Z",
    tierExpiresAt: "2026-12-31T00:00:00.000Z",
    seats: { used: 12, limit: 15 },
    period: { interval: "MONTH", amount: 199000 },
    hasPassword: true,
    memberSince: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status });
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderDetails(data: AccountTicketData = ticketData(), locale: "en" | "vi" = "en") {
  return renderWithProviders(withSnackbar(<ProfileDetails data={data} />), { locale });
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
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => jsonResponse({ success: true, data: {} })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ProfileDetails — rendering and editing rows", () => {
  it("renders prefilled profile information or Not set", () => {
    mockedAuth.mockReturnValue(
      authState({
        user: baseUser({
          name: "Jane Doe",
          phone: "",
          dateOfBirth: null,
          gender: "",
        }),
      }),
    );
    renderDetails();

    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getAllByText("Not set").length).toBe(3); // phone, dob, gender
    expect(screen.getByText("jane@example.com")).toBeInTheDocument();
    expect(screen.getByText("Email verified")).toBeInTheDocument();
    expect(screen.getByText("English")).toBeInTheDocument();
  });

  it("opts every editing profile field out of browser autofill and inside a form", () => {
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));

    const nameInput = screen.getByLabelText(/full name/i);
    expect(nameInput).toHaveAttribute("autocomplete", "off");
    const form = nameInput.closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("autocomplete", "off");
  });

  it("shows unverified email badge when email is not verified", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ emailVerified: false }) }));
    renderDetails();
    expect(screen.getByText("Email not verified")).toBeInTheDocument();
  });

  it("blocks save and shows inline error when name is cleared", async () => {
    const u = userEvent.setup();
    renderDetails();
    await u.click(screen.getByRole("button", { name: /edit full name/i }));
    const nameInput = screen.getByLabelText(/full name/i);
    await u.clear(nameInput);
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByText("Please enter your full name.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith("/api/account/profile", expect.anything());
  });

  it("PATCH includes only the edited field for name", async () => {
    const u = userEvent.setup();
    renderDetails();
    await u.click(screen.getByRole("button", { name: /edit full name/i }));
    const nameInput = screen.getByLabelText(/full name/i);
    await u.clear(nameInput);
    await u.type(nameInput, "Jane Smith");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/account/profile",
      );
      expect(call).toBeTruthy();
      const body = JSON.parse((call![1] as { body: string }).body);
      expect(body).toEqual({ name: "Jane Smith" });
    });
    await waitFor(() => expect(refetchSession).toHaveBeenCalled());
  });

  it("PATCH includes only the edited field for phone", async () => {
    const u = userEvent.setup();
    renderDetails();
    await u.click(screen.getByRole("button", { name: /edit phone number/i }));
    const phoneInput = screen.getByLabelText(/phone number/i);
    await u.type(phoneInput, "0900000000");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/account/profile",
      );
      expect(call).toBeTruthy();
      const body = JSON.parse((call![1] as { body: string }).body);
      expect(body).toEqual({ phone: "0900000000" });
    });
  });

  it("PATCH includes only the edited field for gender", async () => {
    const u = userEvent.setup();
    renderDetails();
    await u.click(screen.getByRole("button", { name: /edit gender/i }));
    await u.click(screen.getByRole("button", { name: /^female$/i }));
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/account/profile",
      );
      expect(call).toBeTruthy();
      const body = JSON.parse((call![1] as { body: string }).body);
      expect(body).toEqual({ gender: "female" });
    });
  });

  it("server names field paints the box with the server message", async () => {
    const u = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            success: false,
            error: "errors.validation",
            fields: { phone: "errors.field.profilePhoneTooLong" },
          },
          400,
        ),
      ),
    );
    renderDetails();
    await u.click(screen.getByRole("button", { name: /edit phone number/i }));
    await u.type(screen.getByLabelText(/phone number/i), "12345");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(
      await screen.findByText("Phone number must be 20 characters or fewer."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/phone number/i)).toBeInvalid();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("raises the banner when the server names a field this form does not render", async () => {
    const u = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            success: false,
            error: "errors.validation",
            fields: { someUnrelatedField: "errors.field.required" },
          },
          400,
        ),
      ),
    );
    renderDetails();
    await u.click(screen.getByRole("button", { name: /edit full name/i }));
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save profile.");
  });

  it("banners a 400 that names no field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ success: false, error: "errors.validation" }, 400)),
    );
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save profile.");
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("sends a 500 to the toast, never to a box or the banner", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ success: false, error: "errors.generic" }, 500)),
    );
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByText("Could not save profile.")).toBeInTheDocument();
    expect(screen.getByLabelText(/full name/i)).not.toBeInvalid();
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("swallows a network error during profile save", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("keeps server prose intact in the banner instead of a generic fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ success: false, error: "Too many attempts, try again in 60s" }, 429),
      ),
    );
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts, try again in 60s",
    );
  });

  it("clears a red box only when the new value is actually valid", async () => {
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    expect(await screen.findByText("Please enter your full name.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "   " } });
    expect(screen.getByText("Please enter your full name.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Jane" } });
    await waitFor(() => {
      expect(screen.queryByText("Please enter your full name.")).not.toBeInTheDocument();
    });
  });

  it("catches an over-long phone number on the client, before the round trip", async () => {
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit phone number/i }));
    fireEvent.change(screen.getByLabelText(/phone number/i), {
      target: { value: "0".repeat(21) },
    });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    expect(
      await screen.findByText("Phone number must be 20 characters or fewer."),
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith("/api/account/profile", expect.anything());
  });

  it("commits a picked date of birth and clears via the picker Clear action", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
    try {
      renderDetails();
      fireEvent.click(screen.getByRole("button", { name: /edit date of birth/i }));
      fireEvent.click(screen.getByRole("button", { name: /date of birth/i }));
      const dayBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
        (b) => b.textContent === "10" && !b.getAttribute("aria-label"),
      );
      if (!dayBtn) throw new Error("day 10 not found in calendar");
      fireEvent.click(dayBtn);
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
      fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

      await waitFor(() => {
        const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
          (c) => c[0] === "/api/account/profile",
        );
        expect(call).toBeTruthy();
        const body = JSON.parse((call![1] as { body: string }).body);
        expect(body.dateOfBirth).toBe("2026-06-10");
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("correctly renders exactly one group for Gender", () => {
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit gender/i }));
    expect(screen.getAllByRole("group", { name: "Gender" })).toHaveLength(1);
  });

  it("offers a student or teacher the role switch and opens the modal", async () => {
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: "Change role" }));
    expect(await screen.findByText("Switch to Teacher Mode")).toBeInTheDocument();
  });

  it("hides the role switch from an admin", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ role: "admin" }) }));
    renderDetails(ticketData({ role: "admin" }));
    expect(screen.queryByRole("button", { name: "Change role" })).not.toBeInTheDocument();
  });

  // Review Focus 1: editing another row with unsaved changes keeps the first row and banners
  it("editing another row with unsaved changes keeps the first row and banners", async () => {
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Draft Name" } });

    // Click edit on Phone while Name has unsaved changes
    fireEvent.click(screen.getByRole("button", { name: /edit phone number/i }));

    // Name row must remain open with "Draft Name"
    expect(screen.getByLabelText(/full name/i)).toHaveValue("Draft Name");
    // Phone row must NOT be open (no textbox for phone number)
    expect(screen.queryByRole("textbox", { name: /phone number/i })).not.toBeInTheDocument();
    // Banner must show the warning
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Save or cancel the row you are editing first.",
    );
  });

  // Review Focus 2: double click on save sends one PATCH
  it("double click on save sends one PATCH", async () => {
    let resolveFetch!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));
    const saveButton = screen.getByRole("button", { name: /^save$/i });

    fireEvent.click(saveButton);
    fireEvent.click(saveButton);

    expect(fetch).toHaveBeenCalledTimes(1);
    resolveFetch(jsonResponse({ success: true, data: {} }));
  });

  it("Escape cancels the row", () => {
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit full name/i }));
    const input = screen.getByLabelText(/full name/i);
    fireEvent.change(input, { target: { value: "Changed" } });
    fireEvent.keyDown(input, { key: "Escape" });

    // Row closed, input gone, original name displayed
    expect(screen.queryByRole("textbox", { name: /full name/i })).not.toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
  });

  it("Escape cancels the gender row", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ gender: "male" }) }));
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit gender/i }));
    expect(screen.getByRole("button", { name: /^female$/i })).toBeInTheDocument();

    const femaleBtn = screen.getByRole("button", { name: /^female$/i });
    fireEvent.keyDown(femaleBtn, { key: "Escape" });

    expect(screen.queryByRole("button", { name: /^female$/i })).not.toBeInTheDocument();
    expect(screen.getByText("Male")).toBeInTheDocument();
  });

  it("Escape cancels the dateOfBirth row, but ignores if defaultPrevented", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ dateOfBirth: "1990-01-01" }) }));
    renderDetails();
    fireEvent.click(screen.getByRole("button", { name: /edit date of birth/i }));
    const input = screen.getByLabelText(/date of birth/i);

    // Event with defaultPrevented: true should NOT close the row
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    event.preventDefault();
    input.dispatchEvent(event);
    expect(screen.getByLabelText(/date of birth/i)).toBeInTheDocument();

    // Normal Escape cancels the row
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: /date of birth/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit date of birth/i })).toBeInTheDocument();
  });

  it("language row toggles the locale", () => {
    renderDetails(ticketData(), "en");
    expect(screen.getByText("English")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /change language/i }));
    expect(screen.getByText("Tiếng Việt")).toBeInTheDocument();
  });

  it("billing row hidden for student, admin and billing off", () => {
    // student
    const { unmount: unmount1 } = renderDetails(ticketData({ role: "student" }));
    expect(screen.queryByText(/Plan & billing/i)).not.toBeInTheDocument();
    unmount1();

    // admin
    const { unmount: unmount2 } = renderDetails(ticketData({ role: "admin" }));
    expect(screen.queryByText(/Plan & billing/i)).not.toBeInTheDocument();
    unmount2();

    // billing off
    const { unmount: unmount3 } = renderDetails(ticketData({ billing: false }));
    expect(screen.queryByText(/Plan & billing/i)).not.toBeInTheDocument();
    unmount3();
  });

  it("billing row shows the interval and amount when there is a paid period", () => {
    renderDetails(ticketData({ period: { interval: "MONTH", amount: 199000 } }));
    expect(screen.getByText(/Monthly/i)).toBeInTheDocument();
    expect(screen.getByText(/199,000 ₫/i)).toBeInTheDocument();
    const manageLink = screen.getByRole("link", { name: /manage plan/i });
    expect(manageLink).toHaveAttribute("href", "/account/subscription");
  });

  it("billing row shows the plan name from data when there is no paid period", () => {
    renderDetails(ticketData({ period: null, planName: "Gói Cao Cấp" }));

    expect(screen.getByText("Gói Cao Cấp")).toBeInTheDocument();
    expect(screen.queryByText("Premium")).not.toBeInTheDocument();
  });
});
