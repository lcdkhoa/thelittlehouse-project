import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { AccountTicketData } from "@/lib/account-ticket";
import { formatDate } from "@/utils/format";
import ProfileTicket from "./ProfileTicket";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));

vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: ({ open, onSelect }: { open: boolean; onSelect: (img: { url: string }) => void }) =>
    open ? (
      <button type="button" onClick={() => onSelect({ url: "https://cdn/picked.png" })}>
        pick-image
      </button>
    ) : null,
}));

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
    phase: "active",
    tierStartedAt: "2026-01-01T00:00:00.000Z",
    tierExpiresAt: "2026-12-31T00:00:00.000Z",
    graceEndsAt: null,
    renewUrl: null,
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

function renderTicket(data: AccountTicketData, locale: "en" | "vi" = "en") {
  return renderWithProviders(withSnackbar(<ProfileTicket data={data} />), { locale });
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

describe("ProfileTicket — five visual variants", () => {
  it("renders paid variant with plan name, seat status, renew date, and no pricing link", () => {
    const data = ticketData({
      role: "teacher",
      billing: true,
      planKey: "premium",
      seats: { used: 12, limit: 15 },
      tierExpiresAt: "2026-12-31T00:00:00.000Z",
    });
    renderTicket(data);

    expect(screen.getByText("Premium")).toBeInTheDocument();
    expect(screen.getByText(/12 \/ 15 seats/i)).toBeInTheDocument();
    expect(screen.getByText(/Renew by/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /see plans|pricing/i })).not.toBeInTheDocument();
  });

  it("paid stub shows the plan name from data", () => {
    const data = ticketData({ planKey: "premium", planName: "Gói Cao Cấp" });
    renderTicket(data);

    expect(screen.getByText("Gói Cao Cấp")).toBeInTheDocument();
    expect(screen.queryByText("Ultra")).not.toBeInTheDocument();
  });

  it("renders free variant with planName from data, student limit line, link to /pricing, and no seats count", () => {
    const data = ticketData({
      role: "teacher",
      billing: true,
      planKey: "free",
      planName: "Gói Khởi Đầu",
      seats: { used: 3, limit: 15 },
    });
    renderTicket(data);

    expect(screen.getByText("Gói Khởi Đầu")).toBeInTheDocument();
    expect(screen.getByText("15 students — enough for one class.")).toBeInTheDocument();
    const pricingLink = screen.getByRole("link", { name: /see plans/i });
    expect(pricingLink).toHaveAttribute("href", "/pricing");
    expect(screen.queryByText(/seats/i)).not.toBeInTheDocument();
  });

  it("free variant with null seats omits student count line", () => {
    const data = ticketData({
      role: "teacher",
      billing: true,
      planKey: "free",
      planName: "Gói Miễn Phí",
      seats: null,
    });
    renderTicket(data);

    expect(screen.getByText("Gói Miễn Phí")).toBeInTheDocument();
    expect(screen.queryByText(/students/i)).not.toBeInTheDocument();
  });

  it("renders student variant with student never pay line, no plan name, and no pricing link", () => {
    const data = ticketData({
      role: "student",
      billing: true,
      planKey: "free",
      seats: null,
    });
    mockedAuth.mockReturnValue(authState({ user: baseUser({ role: "student" }) }));
    renderTicket(data);

    expect(screen.getByText("Students never pay")).toBeInTheDocument();
    expect(screen.queryByText("Free")).not.toBeInTheDocument();
    expect(screen.queryByText("Premium")).not.toBeInTheDocument();
    expect(screen.queryByText("Ultra")).not.toBeInTheDocument();
    expect(screen.queryByText(/seats/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /see plans/i })).not.toBeInTheDocument();
  });

  it("renders admin variant with admin no plan line, no plan name, and no pricing link", () => {
    const data = ticketData({
      role: "admin",
      billing: true,
      planKey: "free",
      seats: null,
    });
    mockedAuth.mockReturnValue(authState({ user: baseUser({ role: "admin" }) }));
    renderTicket(data);

    expect(screen.getByText("Admins have no plan")).toBeInTheDocument();
    expect(screen.queryByText("Free")).not.toBeInTheDocument();
    expect(screen.queryByText("Premium")).not.toBeInTheDocument();
    expect(screen.queryByText("Ultra")).not.toBeInTheDocument();
    expect(screen.queryByText(/seats/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /see plans/i })).not.toBeInTheDocument();
  });

  // Review Focus 3: role-only không có chữ nào trong {"Free", "Premium", "Ultra", "ghế", "đ"}
  it("renders role-only variant when billing is disabled without any plan, seat, or price mentions", () => {
    const data = ticketData({
      role: "teacher",
      billing: false,
      planKey: "premium",
      seats: null,
    });
    mockedAuth.mockReturnValue(authState({ user: baseUser({ role: "teacher" }) }));
    renderTicket(data, "vi");

    // Only shows the role label in the stub
    const stub = screen.getByTestId("stub-card-stub");
    expect(within(stub).getByText("Giáo viên")).toBeInTheDocument();
    // Must NOT contain any of the forbidden words
    const forbidden = ["Free", "Premium", "Ultra", "ghế", "đ"];
    for (const word of forbidden) {
      expect(screen.queryByText(new RegExp(`\\b${word}\\b`, "i"))).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("link", { name: /xem gói|bảng giá/i })).not.toBeInTheDocument();
  });

  // Review Focus 4: paid with no expiry shows no renew date
  it("paid with no expiry shows no renew date", () => {
    const data = ticketData({
      role: "teacher",
      billing: true,
      planKey: "ultra",
      planName: "Ultra",
      tierExpiresAt: null,
    });
    renderTicket(data);

    expect(screen.getByText("Ultra")).toBeInTheDocument();
    expect(screen.queryByText(/Renew by/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Gia hạn/i)).not.toBeInTheDocument();
  });

  it("demo user in grace (graceEndsAt=null) shows 24h Free message without renew/grace promise", () => {
    const data = ticketData({
      role: "teacher",
      billing: true,
      planKey: "ultra",
      planName: "Ultra",
      phase: "grace",
      tierExpiresAt: "2026-12-01T00:00:00.000Z",
      graceEndsAt: null,
    });
    renderTicket(data, "vi");

    const stub = screen.getByTestId("stub-card-stub");
    expect(stub).toHaveTextContent("sẽ chuyển về Free trong vòng 24 giờ");
    expect(stub).not.toHaveTextContent("Gia hạn");
    expect(stub).not.toHaveTextContent("đến hết");
  });

  it("regular user in grace shows 'Ân hạn đến hết {graceEnd}' instead of past renew date, while active shows 'Gia hạn'", () => {
    const graceData = ticketData({
      role: "teacher",
      billing: true,
      planKey: "premium",
      planName: "Premium",
      phase: "grace",
      tierExpiresAt: "2026-12-01T00:00:00.000Z",
      graceEndsAt: "2026-12-08T16:59:59.999Z",
    });
    const { rerender } = renderTicket(graceData, "vi");

    const stub = screen.getByTestId("stub-card-stub");
    expect(stub).toHaveTextContent("Ân hạn đến hết 08/12/2026");
    expect(stub).not.toHaveTextContent("Gia hạn 01/12/2026");

    rerender(
      withSnackbar(
        <ProfileTicket
          data={ticketData({
            role: "teacher",
            billing: true,
            planKey: "premium",
            planName: "Premium",
            phase: "active",
            tierExpiresAt: "2026-12-31T00:00:00.000Z",
            graceEndsAt: null,
          })}
        />,
      ),
    );
    expect(screen.getByTestId("stub-card-stub")).toHaveTextContent("Gia hạn 31/12/2026");
  });
});

describe("ProfileTicket — avatar & meta behavior", () => {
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
    renderTicket(ticketData());

    fireEvent.click(screen.getByRole("button", { name: /change photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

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

  it("banners a rejected avatar PATCH with its own wording and keeps the session", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false, error: "errors.validation" }, 400),
    );
    renderTicket(ticketData());
    fireEvent.click(screen.getByRole("button", { name: /change photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not update your profile photo.",
    );
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("swallows a network error during avatar persist", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    renderTicket(ticketData());
    fireEvent.click(screen.getByRole("button", { name: /change photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(refetchSession).not.toHaveBeenCalled();
  });

  it("uses the avatar's own wording when the avatar persist fails with no error text", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false }),
    );
    renderTicket(ticketData());
    fireEvent.click(screen.getByRole("button", { name: /change photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

    expect(await screen.findByText("Could not update your profile photo.")).toBeInTheDocument();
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
    renderTicket(ticketData());
    fireEvent.click(screen.getByRole("button", { name: /change photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

    expect(await screen.findByRole("button", { name: /processing/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /processing/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /pick-image/i })).not.toBeInTheDocument();

    resolveFetch(jsonResponse({ success: true, data: { image: "https://cdn/a.png" } }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /change photo/i })).toBeInTheDocument(),
    );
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
    renderTicket(ticketData());
    fireEvent.click(screen.getByRole("button", { name: /change photo/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick-image/i }));

    expect(await screen.findByRole("button", { name: /processing/i })).toBeInTheDocument();
    resolveFetch(jsonResponse({ success: true, data: { image: "https://cdn/a.png" } }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /change photo/i })).toBeInTheDocument(),
    );
  });

  it("derives avatar initials from the email when the user has no name and no image", () => {
    mockedAuth.mockReturnValue(authState({ user: baseUser({ name: null, image: null }) }));
    renderTicket(ticketData());
    expect(screen.getByText("J")).toBeInTheDocument();
  });

  it("formats the joined date using the Vietnamese locale when locale is vi", () => {
    const memberSince = "2026-03-15T00:00:00.000Z";
    renderTicket(ticketData({ memberSince }), "vi");
    expect(screen.getByText(/Thành viên từ/)).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(formatDate(new Date(memberSince), "vi"))),
    ).toBeInTheDocument();
  });

  it("omits the joined date when the user has no createdAt, and falls back to email for the display name", () => {
    mockedAuth.mockReturnValue(
      authState({ user: baseUser({ createdAt: null, name: "", image: "https://cdn/a.png" }) }),
    );
    renderTicket(ticketData({ memberSince: null }));
    expect(screen.queryByText(/member since/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("jane@example.com").length).toBeGreaterThan(0);
  });

  it("shows Signs in with Google when hasPassword is false", () => {
    renderTicket(ticketData({ hasPassword: false }));
    expect(screen.getByText("Signs in with Google")).toBeInTheDocument();
  });

  it("does not show Signs in with Google when hasPassword is true", () => {
    renderTicket(ticketData({ hasPassword: true }));
    expect(screen.queryByText("Signs in with Google")).not.toBeInTheDocument();
  });
});
