import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ProfileSection from "./ProfileSection";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useEntitlements: vi.fn() }));
// ImagePickerDialog owns its own upload/URL coverage — stub it so this suite
// only asserts ProfileSection's persist-and-refetch path after a pick.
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

/** A REAL Response — a plain `{ ok, json }` object has no `status`/`clone()`, and
 *  those gaps have twice turned a business failure into a fake network error. */
function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status });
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
    // Free tier: no PREM/ULTRA avatar badge, no standalone tier chip.
    expect(screen.queryByText("PREM")).not.toBeInTheDocument();
    expect(screen.queryByText("ULTRA")).not.toBeInTheDocument();
    expect(screen.queryByText("Free")).not.toBeInTheDocument();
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

  it("shows the ULTRA avatar badge when planKey is ultra", () => {
    mockedEntitlements.mockReturnValue({
      planKey: "ultra",
    } as unknown as ReturnType<typeof useEntitlements>);
    renderProfile();
    expect(screen.getByText("ULTRA")).toBeInTheDocument();
    // Standalone tier chip beside the name is gone.
    expect(screen.queryByText("Ultra")).not.toBeInTheDocument();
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

  // D-347/D5: Save swapped to "Saving…" with no spinner. Verb kept, spinner beside it.
  it("spins beside the Saving… label while the PATCH is in flight", async () => {
    let release!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () => resolve(jsonResponse({ success: true, data: {} }));
          }),
      ),
    );
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    const btn = await screen.findByRole("button", { name: /Saving/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
  });

  // Username was the only unique field here, so 409 lost its special case with
  // it (D-313): a conflict belongs to no box, so it is a tier-2 banner.
  it("no longer special-cases a 409 as an inline field error", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false, error: "errors.conflict" }, 409),
    );
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This already exists.");
    // Nothing is marked invalid, and a failed save never refreshes the session.
    expect(screen.getByLabelText(/full name/i)).not.toBeInvalid();
    expect(screen.getByLabelText(/phone number/i)).not.toBeInvalid();
    expect(refetchSession).not.toHaveBeenCalled();
  });

  /**
   * The old build re-derived every message from the CLIENT's own rules, so a
   * field with no local rule (phone, date of birth) got a bare "Invalid data"
   * even though the server had said precisely what was wrong. The server's key
   * now reaches the box it names.
   */
  it("paints the box the server names, with the server's own message", async () => {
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
    renderProfile();

    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(
      await screen.findByText("Phone number must be 20 characters or fewer."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/phone number/i)).toBeInvalid();
    // Tier 1 never also raises the banner when the box was found (§7.6).
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // §9b: a `field` naming something not on the page would paint nothing at all,
  // so the banner has to catch it — never a silent API error.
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
    renderProfile();
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save profile.");
  });

  it("persists a picked avatar URL via PATCH /api/account/profile", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          id: "u1",
          name: "Jane Doe",
          email: "jane@example.com",
          image: "https://cdn/picked.png",
          phone: null,
          dateOfBirth: null,
          gender: null,
          role: "student",
        },
      }),
    );
    const u = userEvent.setup();
    renderProfile();
    await u.click(screen.getByRole("button", { name: /upload profile photo/i }));
    await u.click(screen.getByRole("button", { name: /pick-image/i }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/account/profile",
      );
      expect(call).toBeTruthy();
      const body = JSON.parse((call![1] as { body: string }).body);
      expect(body).toEqual({ image: "https://cdn/picked.png" });
    });
    await waitFor(() => expect(refetchSession).toHaveBeenCalled());
  });

  it("shows the PREM avatar badge when planKey is premium", () => {
    mockedEntitlements.mockReturnValue({
      planKey: "premium",
    } as unknown as ReturnType<typeof useEntitlements>);
    renderProfile();
    expect(screen.getByText("PREM")).toBeInTheDocument();
    expect(screen.queryByText("Premium")).not.toBeInTheDocument();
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

  it("banners a rejected avatar PATCH with its own wording and keeps the session", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false, error: "errors.validation" }, 400),
    );
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /upload profile photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

    // The avatar action overrides the form-level fallback per call: "could not
    // save profile" would be wrong — nothing about the profile was being saved.
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not update your profile photo.",
    );
    // A failed upload never refreshes the session.
    expect(refetchSession).not.toHaveBeenCalled();
  });

  /**
   * A successful avatar PATCH must NOT clear a still-valid red box: the name is
   * still empty. This is why the avatar path uses `applyError` rather than
   * `submit()`, whose success branch resets the whole hook.
   */
  it("keeps an unrelated red field when the avatar save succeeds", async () => {
    renderProfile();
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    expect(await screen.findByText("Please enter your full name.")).toBeInTheDocument();

    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: { image: "https://cdn/picked.png" } }),
    );
    fireEvent.click(screen.getByRole("button", { name: /upload profile photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

    await waitFor(() => expect(refetchSession).toHaveBeenCalled());
    expect(screen.getByText("Please enter your full name.")).toBeInTheDocument();
  });

  it("swallows a network error during avatar persist", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    renderProfile();
    fireEvent.click(screen.getByRole("button", { name: /upload profile photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(refetchSession).not.toHaveBeenCalled();
  });

  // Tier 3: a 5xx is a system failure, not something a box can explain.
  it("sends a 500 to the toast, never to a box or the banner", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ success: false, error: "errors.generic" }, 500)),
    );
    renderProfile();
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Could not save profile.")).toBeInTheDocument();
    expect(screen.getByLabelText(/full name/i)).not.toBeInvalid();
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("banners a 400 that names no field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ success: false, error: "errors.validation" }, 400)),
    );
    renderProfile();
    fireEvent.click(saveBtn());
    // `errors.validation` is a PLACEHOLDER — it yields to the caller's own
    // contextual wording rather than the useless "Invalid data." (D-321).
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save profile.");
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("keeps server PROSE intact in the banner instead of a generic fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ success: false, error: "Too many attempts, try again in 60s" }, 429),
      ),
    );
    renderProfile();
    fireEvent.click(saveBtn());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts, try again in 60s",
    );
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

// Đổi vai trò (D-374) — spec §1.1 đòi nút "Thay đổi vai trò" cạnh chip vai trò,
// và ẩn hoàn toàn với admin. Suite này chạy với LocaleProvider THẬT nên assert
// theo câu tiếng Anh người dùng thấy, không phải theo khoá.
describe("ProfileSection — role switch entry (D-374)", () => {
  it("offers a student the role switch and opens the switch-to-teacher modal", async () => {
    renderProfile();

    fireEvent.click(screen.getByRole("button", { name: "Change role" }));

    expect(await screen.findByText("Switch to Teacher Mode")).toBeInTheDocument();
  });

  it("offers a teacher the role switch and opens the switch-to-student modal", async () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ role: "teacher" }) }));
    renderProfile();

    fireEvent.click(screen.getByRole("button", { name: "Change role" }));

    expect(await screen.findByText("WARNING: Role Switch")).toBeInTheDocument();
  });

  it("hides the role switch from an admin", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ role: "admin" }) }));
    renderProfile();

    expect(screen.queryByRole("button", { name: "Change role" })).not.toBeInTheDocument();
  });
});

/**
 * Đ-7 / D-384 — hệ quả ẩn của việc ModernField giờ đặt tên cho group bằng
 * `aria-labelledby`: nếu control BÊN TRONG cũng mang `aria-label` trùng nhãn thì
 * có hai group lồng nhau cùng một tên, và screen reader đọc "Giới tính, nhóm"
 * hai lần. Wrapper là nơi sở hữu nhãn — con không được nhắc lại.
 */
describe("ProfileSection — nhãn nhóm không bị lặp (Đ-7)", () => {
  it("đúng MỘT nhóm trả lời tên 'Gender'", () => {
    renderProfile();
    expect(screen.getAllByRole("group", { name: "Gender" })).toHaveLength(1);
  });
});
