import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import PricingTable from "./PricingTable";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const plans = [
  {
    id: "p-free",
    key: "free",
    name: "Free",
    rank: 0,
    badge: null,
    description: "Get started",
    prices: [],
  },
  {
    id: "p-premium",
    key: "premium",
    name: "Premium",
    rank: 1,
    badge: "Popular",
    description: "For power users",
    prices: [{ interval: "MONTH", amount: 99000 }],
  },
  {
    id: "p-ultra",
    key: "ultra",
    name: "Ultra",
    rank: 2,
    badge: null,
    description: "Everything",
    prices: [{ interval: "MONTH", amount: 199000 }],
  },
];

const features = [
  {
    id: "f-bool",
    key: "autosave",
    name: "Autosave",
    category: "authoring",
    valueType: "boolean" as const,
    unit: null,
  },
  {
    id: "f-num",
    key: "max_courses",
    name: "Max courses",
    category: "authoring",
    valueType: "number" as const,
    unit: "course",
  },
  {
    id: "f-unlimited",
    key: "bank_size",
    name: "Bank size",
    category: "authoring",
    valueType: "number" as const,
    unit: null,
  },
];

const baseProps = {
  isAuthenticated: true,
  currentPlanKey: "free",
  highlightKey: "premium",
  plans,
  features,
  enabledCells: ["p-premium:f-bool", "p-ultra:f-bool"],
  cellValues: { "p-premium:f-num": "10", "p-ultra:f-num": "50", "p-ultra:f-unlimited": "1000000" },
  promos: {},
};

describe("PricingTable — plan cards", () => {
  it("shows Free for a plan with no monthly price", () => {
    renderWithProviders(<PricingTable {...baseProps} />);
    // "Free" appears 3x (plan name, price, and the comparison-table column
    // header) — assert on the big price display specifically (an <h3>).
    expect(screen.getByRole("heading", { level: 3, name: "Free" })).toBeInTheDocument();
  });

  it("shows a formatted price for a paid plan", () => {
    renderWithProviders(<PricingTable {...baseProps} />);
    expect(screen.getByText("99,000")).toBeInTheDocument();
  });

  it("shows a signup CTA for the free plan when the visitor is anonymous", async () => {
    const u = userEvent.setup();
    renderWithProviders(
      <PricingTable {...baseProps} isAuthenticated={false} currentPlanKey="free" />,
    );
    const cta = screen.getByRole("button", { name: /start for free/i });
    await u.click(cta);
    expect(push).toHaveBeenCalledWith("/signup");
  });

  it("disables the button on the current free plan for a signed-in free user", () => {
    renderWithProviders(<PricingTable {...baseProps} isAuthenticated currentPlanKey="free" />);
    expect(screen.getByRole("button", { name: /current plan/i })).toBeDisabled();
  });

  it("labels Renew on the current paid plan", () => {
    renderWithProviders(<PricingTable {...baseProps} currentPlanKey="premium" />);
    expect(screen.getByRole("button", { name: /^renew plan$/i })).toBeInTheDocument();
  });

  it("labels Upgrade for a higher-rank plan and Downgrade for a lower-rank one", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PricingTable {...baseProps} currentPlanKey="premium" isAuthenticated />);
    const upgradeButton = screen.getByRole("button", { name: /^upgrade$/i });
    expect(upgradeButton).toBeInTheDocument();
    await u.click(upgradeButton);
    expect(push).toHaveBeenCalledWith("/upgrade?plan=ultra");

    // Free is a lower rank than the current plan (premium) → Downgrade action.
    const downgradeButton = screen.getByRole("button", { name: /^downgrade$/i });
    await u.click(downgradeButton);
    expect(push).toHaveBeenCalledWith("/upgrade?plan=free");
  });

  it("shows a badge chip when the plan carries one", () => {
    renderWithProviders(<PricingTable {...baseProps} />);
    expect(screen.getByText("Popular")).toBeInTheDocument();
  });

  it("shows a struck original price + campaign badge when a promo applies", () => {
    renderWithProviders(
      <PricingTable
        {...baseProps}
        promos={{
          premium: {
            name: "Summer Sale",
            type: "PERCENT",
            value: 20,
            discountAmount: 19800,
            finalAmount: 79200,
            endsAt: null,
          },
        }}
      />,
    );
    expect(screen.getByText("79,200")).toBeInTheDocument();
    expect(screen.getByText("99,000")).toBeInTheDocument(); // struck original
    expect(screen.getByText("Summer Sale")).toBeInTheDocument();
  });
});

describe("PricingTable — comparison table", () => {
  it("shows a check icon for an enabled boolean feature and a dash for a disabled one", () => {
    const { container } = renderWithProviders(<PricingTable {...baseProps} />);
    expect(container.querySelectorAll('[data-testid="CheckIcon"]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-testid="RemoveIcon"]')).toHaveLength(1);
  });

  it("renders a numeric feature value with its localized unit", () => {
    renderWithProviders(<PricingTable {...baseProps} />);
    expect(screen.getByText("10 courses")).toBeInTheDocument();
  });

  it("shows 'unlimited' once the numeric value crosses the 999999 threshold", () => {
    renderWithProviders(<PricingTable {...baseProps} />);
    expect(screen.getByText("unlimited")).toBeInTheDocument();
  });

  it("shows a dash placeholder when a numeric cell has no value at all", () => {
    renderWithProviders(
      <PricingTable {...baseProps} currentPlanKey="free" enabledCells={[]} cellValues={{}} />,
    );
    // 3 features x 3 plans = 9 cells, all boolean-off or unset numeric → dashes present.
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});
