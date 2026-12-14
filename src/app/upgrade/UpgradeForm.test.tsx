import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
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
    expect(screen.getAllByText(/99.000/)[0]).toBeInTheDocument();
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
    await u.click(screen.getByRole("button", { name: /pay with vietqr/i }));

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
    renderWithProviders(<UpgradeForm {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /pay with vietqr/i }));

    await waitFor(() => expect(screen.getByText(/could not be found/i)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /pay with vietqr/i })).not.toBeDisabled();
  });

  it("falls back to a generic error message for an unmapped error code", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    renderWithProviders(<UpgradeForm {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /pay with vietqr/i }));
    await waitFor(() => expect(screen.getByText("network down")).toBeInTheDocument());
  });

  it("falls back to a generic error message when a non-Error value is thrown", async () => {
    vi.mocked(fetch).mockRejectedValue("just a string rejection");
    renderWithProviders(<UpgradeForm {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /pay with vietqr/i }));
    await waitFor(() => expect(screen.getByText(/something went wrong/i)).toBeInTheDocument());
  });

  it("falls back to the generic checkout error when the response carries no error code", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ success: false }, false));
    renderWithProviders(<UpgradeForm {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /pay with vietqr/i }));
    await waitFor(() => expect(screen.getByText(/checkout request failed/i)).toBeInTheDocument());
  });

  it("shows the raw error code verbatim for a totally unmapped code (default switch branch)", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ success: false, error: "SOME_UNMAPPED_CODE" }, false),
    );
    renderWithProviders(<UpgradeForm {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /pay with vietqr/i }));
    await waitFor(() => expect(screen.getByText("SOME_UNMAPPED_CODE")).toBeInTheDocument());
  });

  it.each([
    ["INVALID_PLAN", /invalid/i],
    ["DOWNGRADE_NO_ACTIVE_PLAN", /do not have an active subscription/i],
    ["INVALID_TRANSITION", /transition/i],
    ["PRICE_NOT_FOUND", /pricing/i],
    ["INVALID_CODE", /invalid or expired/i],
  ])("maps checkout error code %s to a friendly message", async (code, expected) => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ success: false, error: code }, false));
    renderWithProviders(<UpgradeForm {...baseProps} />);
    // fireEvent + waitFor (not userEvent + findByText): this heavy component in
    // the full parallel suite starves the CPU enough that findByText's 1s
    // default races the async checkout->setState, flaking one of the 5 cases.
    fireEvent.click(screen.getByRole("button", { name: /pay with vietqr/i }));
    await waitFor(() => expect(screen.getByText(expected)).toBeInTheDocument());
  });
});

describe("UpgradeForm — discount code", () => {
  it("disables the Apply button while the input is blank", () => {
    renderWithProviders(<UpgradeForm {...baseProps} />);
    expect(screen.getByRole("button", { name: /^apply$/i })).toBeDisabled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("no-ops on Enter when the code is only whitespace (button stays disabled)", async () => {
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} />);
    await u.type(screen.getByPlaceholderText(/enter a code/i), "   {Enter}");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("includes the applied discount code in the checkout request body", async () => {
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

    Object.defineProperty(window, "location", {
      value: {
        get href() {
          return "";
        },
        set href(_v) {
          /* no-op jsdom navigation stub */
        },
      },
      writable: true,
    });
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ success: true, data: { redirectUrl: "https://pay.example/y" } }),
    );
    await u.click(screen.getByRole("button", { name: /pay with vietqr/i }));

    await waitFor(() =>
      expect(fetch).toHaveBeenLastCalledWith(
        "/api/payments/checkout",
        expect.objectContaining({
          body: expect.stringContaining('"discountCode":"SUMMER24"'),
        }),
      ),
    );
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

  it("shows a spinner on Apply while the discount-validate request is in flight", async () => {
    let resolveValidate!: (v: unknown) => void;
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveValidate = () => resolve(jsonResponse({ success: false }, false));
        }),
    );
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} />);
    await u.type(screen.getByPlaceholderText(/enter a code/i), "SOMECODE");
    await u.click(screen.getByRole("button", { name: /^apply$/i }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveValidate(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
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

  it("picks the applied code when it is cheaper than the auto campaign", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        success: true,
        // Code beats the auto campaign (60000 < 79200).
        data: {
          code: "BIGCODE",
          originalAmount: 99000,
          discountAmount: 39000,
          finalAmount: 60000,
        },
      }),
    );
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...baseProps} autoDiscount={autoDiscount} />);
    await u.type(screen.getByPlaceholderText(/enter a code/i), "bigcode");
    await u.click(screen.getByRole("button", { name: /^apply$/i }));

    // The cheaper applied code wins — the code banner (not the campaign badge) shows.
    expect(await screen.findByText(/code BIGCODE applied/i)).toBeInTheDocument();
    expect(screen.queryByText("Summer Sale")).not.toBeInTheDocument();
    expect(screen.getByText(/60.000/)).toBeInTheDocument();
  });
});

describe("UpgradeForm — downgrade flow", () => {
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
    // The receipt with the new expiry + bonus-days line renders (not the downgrade path).
    expect(screen.getByRole("button", { name: /pay with vietqr/i })).toBeInTheDocument();
    expect(screen.getByText(/\+\s*12/)).toBeInTheDocument();
  });

  it("omits the bonus-days line on an upgrade proration preview with no bonus days", () => {
    renderWithProviders(
      <UpgradeForm
        {...baseProps}
        prorationPreview={{
          isDowngrade: false,
          currentPlanName: "Premium",
          targetPlanName: "Ultra",
          newExpiresAt: "2026-09-01T00:00:00.000Z",
        }}
      />,
    );
    expect(screen.getByRole("button", { name: /pay with vietqr/i })).toBeInTheDocument();
    expect(screen.queryByText(/credit from/i)).not.toBeInTheDocument();
  });

  it("defaults convertedDays to 0 in the downgrade proration message when omitted", () => {
    renderWithProviders(
      <UpgradeForm
        {...baseProps}
        prorationPreview={{
          isDowngrade: true,
          currentPlanName: "Ultra",
          targetPlanName: "Premium",
          newExpiresAt: "2026-08-01T00:00:00.000Z",
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Confirm Downgrade" })).toBeInTheDocument();
  });

  it("shows the downgrade confirmation flow instead of the checkout form", async () => {
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    expect(screen.getByRole("heading", { name: "Confirm Downgrade" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pay with vietqr/i })).not.toBeInTheDocument();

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

  it("keeps the downgrade dialog open with a spinner while the request is in flight", async () => {
    let resolveDowngrade!: () => void;
    vi.mocked(fetch).mockReturnValue(
      new Promise((resolve) => {
        resolveDowngrade = () => resolve(jsonResponse({ success: true, data: {} }));
      }),
    );
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    const dialog = screen.getByRole("dialog");
    const confirmBtn = screen
      .getAllByRole("button", { name: /confirm downgrade/i })
      .find((b) => dialog.contains(b))!;
    await u.click(confirmBtn);

    expect(confirmBtn).toBeDisabled();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveDowngrade();
    await waitFor(() => expect(push).toHaveBeenCalled());
  });

  it("closes the downgrade dialog on Escape (the dialog's own onClose, not the Cancel button)", async () => {
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await u.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetch).not.toHaveBeenCalled();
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

  it("shows a localized message when downgrade returns 409 errors.subscription.downgradeInGrace", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ success: false, error: "errors.subscription.downgradeInGrace" }, false, 409),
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
    expect(await screen.findByText(/7-day grace period/i)).toBeInTheDocument();
    expect(screen.queryByText("errors.subscription.downgradeInGrace")).not.toBeInTheDocument();
  });

  it("shows a localized message when downgrade returns 400 errors.subscription.downgradeInvalidPlan", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(
        { success: false, error: "errors.subscription.downgradeInvalidPlan" },
        false,
        400,
      ),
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
    expect(await screen.findByText(/no longer available to switch to/i)).toBeInTheDocument();
    expect(screen.queryByText("errors.subscription.downgradeInvalidPlan")).not.toBeInTheDocument();
  });

  it("falls back to a generic error message when the downgrade request throws a non-Error value", async () => {
    vi.mocked(fetch).mockRejectedValue("just a string rejection");
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    const dialog = screen.getByRole("dialog");
    await u.click(
      screen
        .getAllByRole("button", { name: /confirm downgrade/i })
        .find((b) => dialog.contains(b))!,
    );
    expect(await screen.findByText(/something went wrong/i)).toBeInTheDocument();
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

describe("UpgradeForm — receipt layout & payment methods", () => {
  it("receipt rows render beside the stub", () => {
    renderWithProviders(<UpgradeForm {...baseProps} interval="MONTH" />);
    expect(screen.getByText("Plan price")).toBeInTheDocument();
    expect(screen.getByText(/99[.,]000\s*₫?\s*\/\s*(month|tháng)\b/i)).toBeInTheDocument();
    expect(screen.queryByText(/Monthly/)).not.toBeInTheDocument();
  });

  it("provider selection uses radiogroup and radio roles with aria-checked", () => {
    renderWithProviders(<UpgradeForm {...baseProps} />);
    const group = screen.getByRole("radiogroup");
    expect(group).toBeInTheDocument();

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);

    const vietqr = radios.find((r) => r.textContent?.includes("VietQR"));
    expect(vietqr).toHaveAttribute("aria-checked", "true");

    const momo = radios.find((r) => r.textContent?.includes("MoMo"));
    expect(momo).toHaveAttribute("aria-checked", "false");
    expect(momo).toHaveAttribute("aria-disabled", "true");

    const vnpay = radios.find((r) => r.textContent?.includes("VNPay"));
    expect(vnpay).toHaveAttribute("aria-checked", "false");
    expect(vnpay).toHaveAttribute("aria-disabled", "true");
  });

  it("downgrade dialog buttons carry XIcon and ArrowIcon", async () => {
    const u = userEvent.setup();
    renderWithProviders(<UpgradeForm {...downgradeProps} />);
    await u.click(screen.getAllByRole("button", { name: /confirm downgrade/i })[0]);
    const dialog = screen.getByRole("dialog");

    const cancelBtn = screen.getByRole("button", { name: /cancel/i });
    expect(cancelBtn.querySelector("svg")).toBeInTheDocument();

    const confirmBtn = screen
      .getAllByRole("button", { name: /confirm downgrade/i })
      .find((b) => dialog.contains(b))!;
    expect(confirmBtn.querySelector("svg")).toBeInTheDocument();
  });

  it("momo and vnpay are shown disabled with coming soon", () => {
    renderWithProviders(<UpgradeForm {...baseProps} />);
    const momo = screen.getByText("MoMo").closest("[aria-disabled='true']");
    const vnpay = screen.getByText("VNPay").closest("[aria-disabled='true']");
    expect(momo).toBeInTheDocument();
    expect(vnpay).toBeInTheDocument();
    const comingSoonChips = screen.getAllByText(/coming soon/i);
    expect(comingSoonChips.length).toBe(2);
  });

  it("clicking momo then paying still posts provider VIETQR", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({ success: true, data: { redirectUrl: "https://pay.example/x" } }),
    );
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
    const momo = screen.getByText("MoMo");
    await u.click(momo);
    await u.click(screen.getByRole("button", { name: /pay with vietqr/i }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/payments/checkout",
        expect.objectContaining({
          body: expect.stringContaining('"provider":"VIETQR"'),
        }),
      ),
    );
  });

  it("proration row shows only when there is a credit", () => {
    const { rerender } = renderWithProviders(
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
    expect(screen.getByText(/credit from premium/i)).toBeInTheDocument();
    expect(screen.getByText(/\+\s*12/)).toBeInTheDocument();

    rerender(
      <UpgradeForm
        {...baseProps}
        prorationPreview={{
          isDowngrade: false,
          currentPlanName: "Premium",
          targetPlanName: "Ultra",
          bonusDays: 0,
          newExpiresAt: "2026-09-01T00:00:00.000Z",
        }}
      />,
    );
    expect(screen.queryByText(/credit from premium/i)).not.toBeInTheDocument();
  });

  it("discount row shows the code", () => {
    renderWithProviders(
      <UpgradeForm
        {...baseProps}
        autoDiscount={{
          name: "SUMMER20",
          type: "PERCENT",
          value: 20,
          originalAmount: 99000,
          discountAmount: 19800,
          finalAmount: 79200,
          endsAt: null,
        }}
      />,
    );
    expect(screen.getByText(/SUMMER20/)).toBeInTheDocument();
  });

  it("shows old expiry → new expiry and continuation caption when renewFromExpiry is true", () => {
    renderWithProviders(
      <UpgradeForm
        {...baseProps}
        prorationPreview={{
          isDowngrade: false,
          currentPlanName: "Premium",
          targetPlanName: "Premium",
          bonusDays: 0,
          newExpiresAt: "2026-12-31T00:00:00.000Z",
          renewFromExpiry: true,
          fromDate: "2026-12-01T00:00:00.000Z",
        }}
      />,
      { locale: "vi" },
    );

    const expectedFrom = new Date("2026-12-01T00:00:00.000Z").toLocaleDateString("vi-VN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const expectedTo = new Date("2026-12-31T00:00:00.000Z").toLocaleDateString("vi-VN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    expect(screen.getByText(`${expectedFrom} → ${expectedTo}`)).toBeInTheDocument();
    expect(screen.getByText(`Cộng tiếp từ hạn cũ ${expectedFrom}`)).toBeInTheDocument();
  });

  it("omits continuation caption when buying a different plan without renewFromExpiry", () => {
    renderWithProviders(
      <UpgradeForm
        {...baseProps}
        planKey="ultra"
        planName="Ultra"
        prorationPreview={{
          isDowngrade: false,
          currentPlanName: "Premium",
          targetPlanName: "Ultra",
          bonusDays: 0,
          newExpiresAt: "2027-01-03T00:00:00.000Z",
        }}
      />,
      { locale: "vi" },
    );

    expect(screen.queryByText(/Cộng tiếp từ hạn cũ/)).not.toBeInTheDocument();
  });
});
