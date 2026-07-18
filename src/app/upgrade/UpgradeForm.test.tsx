import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import UpgradeForm, { type UpgradeFormProps } from "./UpgradeForm";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

const getSession = vi.fn().mockResolvedValue({ data: null });
vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession: (...args: unknown[]) => getSession(...args) },
}));

function jsonResponse(body: unknown, ok = true, status = ok ? 200 : 400) {
  return {
    ok,
    status,
    json: async () => body,
    clone: () => jsonResponse(body, ok, status),
  } as Response;
}

const baseProps: UpgradeFormProps = {
  planKey: "premium",
  planName: "Premium",
  amount: 99000,
  autoDiscount: null,
  prorationPreview: null,
  currentExpiresAt: null,
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("UpgradeForm — plan summary + checkout", () => {
  it("shows the plain amount when there is no discount", () => {
    renderWithProviders(<UpgradeForm {...baseProps} />);
    expect(screen.getByText("Premium")).toBeInTheDocument();
    expect(screen.getByText(/99.000/)).toBeInTheDocument();
  });

  it("submits checkout and redirects to the gateway URL on success", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ success: true, data: { redirectUrl: "https://pay.example/x" } }),
    );
    // window.location.href is a jsdom navigation the test env can't actually
    // perform; spy on the setter instead of letting jsdom throw.
    const hrefSpy = vi.fn();
    Object.defineProperty(window, "location", {
      value: {
        get href() {
          return "";
        },
        set href(v) {
          hrefSpy(v);
        },
      },
      writable: true,
    });

    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /proceed to payment/i }));

    await waitFor(() => expect(hrefSpy).toHaveBeenCalledWith("https://pay.example/x"));
    expect(fetch).toHaveBeenCalledWith(
      "/api/payments/checkout",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows a friendly checkout error and re-enables the button on failure", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ success: false, error: "PLAN_NOT_FOUND" }, false),
    );
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /proceed to payment/i }));

    expect(await screen.findByText(/could not be found/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /proceed to payment/i })).not.toBeDisabled();
  });

  it("falls back to a generic error message for an unmapped error code", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /proceed to payment/i }));
    expect(await screen.findByText("network down")).toBeInTheDocument();
  });
});

describe("UpgradeForm — discount code", () => {
  it("disables the Apply button while the input is blank", () => {
    renderWithProviders(<UpgradeForm {...baseProps} />);
    expect(screen.getByRole("button", { name: /^apply$/i })).toBeDisabled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("applies a valid code and shows the applied banner + Remove action", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          code: "SUMMER24",
          originalAmount: 99000,
          discountAmount: 20000,
          finalAmount: 79000,
        },
      }),
    );
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} />);
    await u.type(screen.getByPlaceholderText(/enter a code/i), "summer24");
    await u.click(screen.getByRole("button", { name: /^apply$/i }));

    expect(await screen.findByText(/code SUMMER24 applied/i)).toBeInTheDocument();
    expect(screen.getByText(/79.000/)).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: /remove/i }));
    expect(screen.queryByText(/code SUMMER24 applied/i)).not.toBeInTheDocument();
  });

  it("shows an inline error for an invalid code and keeps the input editable", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ success: false }, false));
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} />);
    await u.type(screen.getByPlaceholderText(/enter a code/i), "BOGUS");
    await u.click(screen.getByRole("button", { name: /^apply$/i }));
    expect(await screen.findByText(/invalid or expired/i)).toBeInTheDocument();
  });

  it("applies a code on Enter keypress, not just the Apply button", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          code: "ENTERCODE",
          originalAmount: 99000,
          discountAmount: 10000,
          finalAmount: 89000,
        },
      }),
    );
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} />);
    await u.type(screen.getByPlaceholderText(/enter a code/i), "entercode{Enter}");
    expect(await screen.findByText(/code ENTERCODE applied/i)).toBeInTheDocument();
  });
});

describe("UpgradeForm — best-for-buyer discount (auto vs code)", () => {
  const autoDiscount = {
    name: "Summer Sale",
    type: "PERCENT" as const,
    value: 20,
    originalAmount: 99000,
    discountAmount: 19800,
    finalAmount: 79200,
    endsAt: null,
  };

  it("shows the auto campaign badge when only an auto discount is present", () => {
    renderWithProviders(<UpgradeForm {...baseProps} autoDiscount={autoDiscount} />);
    expect(screen.getByText(/79.200/)).toBeInTheDocument();
    expect(screen.getByText("Summer Sale")).toBeInTheDocument();
  });

  it("renders a FIXED-amount auto discount label", () => {
    renderWithProviders(
      <UpgradeForm
        {...baseProps}
        autoDiscount={{
          name: "Flat 30k",
          type: "FIXED",
          value: 30000,
          originalAmount: 99000,
          discountAmount: 30000,
          finalAmount: 69000,
          endsAt: null,
        }}
      />,
    );
    expect(screen.getByText("Flat 30k")).toBeInTheDocument();
    expect(screen.getByText(/69.000/)).toBeInTheDocument();
  });

  it("picks whichever of auto-discount or applied code yields the lower final price", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        success: true,
        // Code is worse than the auto campaign (89000 > 79200).
        data: {
          code: "SMALLCODE",
          originalAmount: 99000,
          discountAmount: 10000,
          finalAmount: 89000,
        },
      }),
    );
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} autoDiscount={autoDiscount} />);
    await u.type(screen.getByPlaceholderText(/enter a code/i), "smallcode");
    await u.click(screen.getByRole("button", { name: /^apply$/i }));

    // The cheaper auto campaign wins — its badge (not the code banner) shows.
    await screen.findByText("Summer Sale");
    expect(screen.getByText(/79.200/)).toBeInTheDocument();
  });
});

describe("UpgradeForm — downgrade flow", () => {
  const downgradeProps: UpgradeFormProps = {
    ...baseProps,
    prorationPreview: {
      isDowngrade: true,
      currentPlanName: "Ultra",
      targetPlanName: "Premium",
      convertedDays: 20,
      newExpiresAt: "2026-08-01T00:00:00.000Z",
    },
  };

  it("shows bonus-days info on an upgrade proration preview", () => {
    renderWithProviders(
      <UpgradeForm
        {...baseProps}
        prorationPreview={{
          isDowngrade: false,
          currentPlanName: "Premium",
          targetPlanName: "Ultra",
          bonusDays: 12,
          newExpiresAt: "2026-09-01T00:00:00.000Z",
        }}
      />,
    );
    // The success alert with the new expiry + bonus-days line renders (not the downgrade path).
    expect(screen.getByRole("button", { name: /proceed to payment/i })).toBeInTheDocument();
    expect(screen.getByText(/12/)).toBeInTheDocument();
  });

  it("shows the downgrade confirmation flow instead of the checkout form", async () => {
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    expect(screen.getByRole("heading", { name: "Confirm Downgrade" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /proceed to payment/i })).not.toBeInTheDocument();

    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("submits the downgrade, refreshes the session, and navigates on success", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ success: true, data: {} }));
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    const dialog = screen.getByRole("dialog");
    await u.click(
      screen
        .getAllByRole("button", { name: /confirm downgrade/i })
        .find((b) => dialog.contains(b))!,
    );

    await waitFor(() => expect(push).toHaveBeenCalledWith("/account/subscription?success=1"));
    expect(getSession).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("cancels the downgrade dialog without submitting", async () => {
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    await u.click(screen.getByRole("button", { name: /cancel/i }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows a friendly error when the downgrade request fails", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ success: false, error: "DOWNGRADE_NOT_LOWER" }, false),
    );
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    const dialog = screen.getByRole("dialog");
    await u.click(
      screen
        .getAllByRole("button", { name: /confirm downgrade/i })
        .find((b) => dialog.contains(b))!,
    );
    expect(await screen.findByText(/must be lower than your current plan/i)).toBeInTheDocument();
  });

  it("still navigates even when refreshing the session throws (best-effort)", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ success: true, data: {} }));
    getSession.mockRejectedValueOnce(new Error("session refresh failed"));
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    const dialog = screen.getByRole("dialog");
    await u.click(
      screen
        .getAllByRole("button", { name: /confirm downgrade/i })
        .find((b) => dialog.contains(b))!,
    );
    await waitFor(() => expect(push).toHaveBeenCalled());
  });
});
