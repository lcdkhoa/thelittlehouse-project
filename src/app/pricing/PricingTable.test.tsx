import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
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
    prices: [{ interval: "MONTH", amount: 99000, savingPct: null, showSaving: true }],
  },
  {
    id: "p-ultra",
    key: "ultra",
    name: "Ultra",
    rank: 2,
    badge: null,
    description: "Everything",
    prices: [{ interval: "MONTH", amount: 199000, savingPct: null, showSaving: true }],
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

describe("PricingTable — current plan and CTA affordances", () => {
  it("marks the current plan card with a Your plan label", () => {
    renderWithProviders(<PricingTable {...baseProps} currentPlanKey="premium" isAuthenticated />);
    expect(screen.getAllByText("Your plan")).toHaveLength(1);
  });

  it("shows Your plan label when showYourPlan is true (teacher)", () => {
    renderWithProviders(
      <PricingTable {...baseProps} currentPlanKey="premium" isAuthenticated showYourPlan={true} />,
    );
    expect(screen.getAllByText("Your plan")).toHaveLength(1);
  });

  it("does not show Your plan label when showYourPlan is false (student or admin)", () => {
    renderWithProviders(
      <PricingTable {...baseProps} currentPlanKey="premium" isAuthenticated showYourPlan={false} />,
    );
    expect(screen.queryByText("Your plan")).not.toBeInTheDocument();
  });

  it("shows the end date on the renew CTA", () => {
    renderWithProviders(
      <PricingTable
        {...baseProps}
        currentPlanKey="premium"
        currentExpiresAt="2026-12-11T00:00:00.000Z"
      />,
    );
    expect(screen.getByRole("button", { name: /renew · ends/i })).toBeInTheDocument();
  });

  it("falls back to the plain renew label when the plan has no end date", () => {
    renderWithProviders(
      <PricingTable {...baseProps} currentPlanKey="premium" currentExpiresAt={null} />,
    );
    expect(screen.getByRole("button", { name: /^renew plan$/i })).toBeInTheDocument();
  });

  it("gives every plan card CTA an icon", () => {
    const CTA = /start for free|current plan|renew|upgrade|downgrade/i;
    const ctas = (container: HTMLElement): HTMLButtonElement[] =>
      Array.from(container.querySelectorAll<HTMLButtonElement>("button")).filter((b) =>
        CTA.test(b.textContent ?? ""),
      );

    // Signed in on premium: downgrade (free) · renew (premium) · upgrade (ultra).
    const paid = renderWithProviders(<PricingTable {...baseProps} currentPlanKey="premium" />);
    expect(ctas(paid.container)).toHaveLength(3);

    // Signed in on free: disabled "Current plan" · upgrade · upgrade.
    const free = renderWithProviders(<PricingTable {...baseProps} currentPlanKey="free" />);
    expect(ctas(free.container)).toHaveLength(3);

    // Anonymous: "Start for free" · upgrade · upgrade.
    const anon = renderWithProviders(
      <PricingTable {...baseProps} isAuthenticated={false} currentPlanKey="free" />,
    );
    expect(ctas(anon.container)).toHaveLength(3);

    const allCtas = [...ctas(paid.container), ...ctas(free.container), ...ctas(anon.container)];
    for (const button of allCtas) {
      expect(button.querySelector("svg")).not.toBeNull();
    }
  });

  it("shows grace-period CTAs on Free (disabled), current plan, and lower paid plan (vi)", () => {
    renderWithProviders(
      <PricingTable
        {...baseProps}
        currentPlanKey="ultra"
        currentExpiresAt="2026-12-01T00:00:00.000Z"
        currentPhase="grace"
        graceEndsAt="2026-12-08T16:59:59.999Z"
      />,
      { locale: "vi" },
    );

    const freeBtn = screen.getByRole("button", { name: "Tự chuyển về Free sau 08/12/2026" });
    expect(freeBtn).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Gia hạn · ân hạn đến hết 08/12/2026" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Chuyển sang gói này" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Chuyển xuống gói này" })).not.toBeInTheDocument();
  });

  it("keeps active-phase CTAs unchanged when currentPhase='active' (vi)", () => {
    renderWithProviders(
      <PricingTable
        {...baseProps}
        currentPlanKey="ultra"
        currentExpiresAt="2026-12-15T00:00:00.000Z"
        currentPhase="active"
        graceEndsAt={null}
      />,
      { locale: "vi" },
    );

    expect(screen.getByRole("button", { name: "Gia hạn · hết hạn 15/12/2026" })).toBeEnabled();
    expect(screen.getAllByRole("button", { name: "Chuyển xuống gói này" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Tự chuyển về Free/ })).not.toBeInTheDocument();
  });

  it("shows demo grace-ended notice (no grace promise) when currentPhase='grace' and graceEndsAt is null (vi)", () => {
    renderWithProviders(
      <PricingTable
        {...baseProps}
        currentPlanKey="ultra"
        currentExpiresAt="2026-12-01T00:00:00.000Z"
        currentPhase="grace"
        graceEndsAt={null}
      />,
      { locale: "vi" },
    );

    const expected =
      "Gói đã hết hạn ngày 01/12/2026. Tài khoản sẽ chuyển về Free trong vòng 24 giờ.";
    expect(screen.getByRole("button", { name: expected })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Gia hạn gói" })).toBeEnabled();
    expect(screen.queryByText(/đến hết/)).not.toBeInTheDocument();
  });
});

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
    // The selected term travels with the plan: /upgrade prices the term the
    // visitor was actually looking at, not always MONTH (D-272).
    expect(push).toHaveBeenCalledWith("/upgrade?plan=ultra&interval=MONTH");

    // Free is a lower rank than the current plan (premium) → Downgrade action.
    const downgradeButton = screen.getByRole("button", { name: /^downgrade$/i });
    await u.click(downgradeButton);
    expect(push).toHaveBeenCalledWith("/upgrade?plan=free&interval=MONTH");
  });

  it("shows a badge chip when the plan carries one", () => {
    renderWithProviders(<PricingTable {...baseProps} />);
    expect(screen.getByText("Popular")).toBeInTheDocument();
  });

  it("colors a badge as default (not primary) when its plan isn't the highlighted one", () => {
    const plansWithBadgeOnFree = [
      { ...plans[0], badge: "Popular" },
      { ...plans[1], badge: null },
      plans[2],
    ];
    renderWithProviders(
      <PricingTable {...baseProps} plans={plansWithBadgeOnFree} highlightKey="premium" />,
    );
    const badge = screen.getByText("Popular");
    // MUI Chip color="default" renders MuiChip-colorDefault; color="primary" would
    // render MuiChip-colorPrimary instead — free isn't highlightKey so it must be default.
    expect(badge.closest(".MuiChip-root")).toHaveClass("MuiChip-colorDefault");
  });

  it("falls back to an empty description when the plan has none", () => {
    const plansNoDesc = [{ ...plans[0], description: null }, plans[1], plans[2]];
    renderWithProviders(<PricingTable {...baseProps} plans={plansNoDesc} />);
    // With description: null, the "|| \"\"" fallback means the free plan's
    // original description text must not appear anywhere.
    expect(screen.queryByText("Get started")).not.toBeInTheDocument();
  });

  it("shows a struck original price + campaign badge when a promo applies", () => {
    renderWithProviders(
      <PricingTable
        {...baseProps}
        promos={{
          // Campaigns are keyed plan:term — a promo on the monthly row must not
          // leak onto a quarterly/yearly price (D-272).
          "premium:MONTH": {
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

  it("labels a FIXED-amount promo with a formatted VND discount, not a percent", () => {
    renderWithProviders(
      <PricingTable
        {...baseProps}
        promos={{
          "ultra:MONTH": {
            name: "Flash Deal",
            type: "FIXED",
            value: 30000,
            discountAmount: 30000,
            finalAmount: 169000,
            endsAt: null,
          },
        }}
      />,
    );
    // FIXED promos render "-<formatted VND>" instead of "-<percent>%".
    expect(screen.getByText(/30,000\s*₫/)).toBeInTheDocument();
  });

  it("falls back to rank 0 when the current plan key matches none of the listed plans", () => {
    // An unknown/legacy currentPlanKey (e.g. a plan since removed) must not
    // crash the upgrade/downgrade rank comparison — it degrades to rank 0.
    renderWithProviders(<PricingTable {...baseProps} currentPlanKey="legacy-tier" />);
    // Every plan then reads as an upgrade relative to rank 0 (except free,
    // which is is not the current plan and not rank>0... premium/ultra both upgrade).
    expect(screen.getAllByRole("button", { name: /^upgrade$/i }).length).toBeGreaterThan(0);
  });

  it("hides the term switch when only the monthly term carries a price", () => {
    // An unpriced term means "not for sale" (D-284/2026-07-31): the seed ships no
    // QUARTER/YEAR rows and the admin fills them in, so until then the switch
    // must not offer a term that would render an empty card.
    renderWithProviders(<PricingTable {...baseProps} />);
    expect(screen.queryByRole("group", { name: /billing term/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /quarterly/i })).not.toBeInTheDocument();
  });

  it("offers a term the admin priced, and prices the plan by that term", async () => {
    const u = userEvent.setup();
    const withQuarter = [
      plans[0],
      {
        ...plans[1],
        prices: [
          { interval: "MONTH", amount: 99000, savingPct: null, showSaving: true },
          // 3 × 99,000 = 297,000 → 267,300 is a 10% saving.
          { interval: "QUARTER", amount: 267300, savingPct: null, showSaving: true },
        ],
      },
      plans[2],
    ];
    renderWithProviders(<PricingTable {...baseProps} plans={withQuarter} />);

    await u.click(screen.getByRole("button", { name: /quarterly/i }));
    expect(screen.getByText("267,300")).toBeInTheDocument();
    // Ultra has no QUARTER row → falls back to its monthly price rather than
    // reading as "Free".
    expect(screen.getByText("199,000")).toBeInTheDocument();
    // Per-month equivalent + this plan's own saving chip.
    expect(screen.getByText(/89,100.*per month/)).toBeInTheDocument();
    // Exactly "−10%" (not "save up to 10%") on the term switch, because premium is
    // the only plan selling the term — plus the plan card's own chip.
    expect(screen.getAllByText("−10%").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/save up to/i)).not.toBeInTheDocument();
  });

  it("carries the selected term into the upgrade route", async () => {
    const u = userEvent.setup();
    push.mockClear();
    const withYear = [
      plans[0],
      {
        ...plans[1],
        prices: [
          { interval: "MONTH", amount: 99000, savingPct: null, showSaving: true },
          { interval: "YEAR", amount: 950400, savingPct: null, showSaving: true },
        ],
      },
      plans[2],
    ];
    renderWithProviders(
      <PricingTable {...baseProps} plans={withYear} currentPlanKey="free" isAuthenticated />,
    );

    await u.click(screen.getByRole("button", { name: /yearly/i }));
    await u.click(screen.getAllByRole("button", { name: /^upgrade$/i })[0]);
    expect(push).toHaveBeenCalledWith("/upgrade?plan=premium&interval=YEAR");
  });

  it("renders prices using the vi-VN grouping separator when locale is vi", () => {
    renderWithProviders(<PricingTable {...baseProps} />, { locale: "vi" });
    // vi-VN groups thousands with "." rather than ",".
    expect(screen.getByText("99.000")).toBeInTheDocument();
  });
});

describe("PricingTable — comparison table", () => {
  it("shows a check icon for an enabled boolean feature and a dash for a disabled one", () => {
    const { container } = renderWithProviders(<PricingTable {...baseProps} />);
    expect(container.querySelectorAll('[data-testid="check-icon"]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-testid="minus-icon"]')).toHaveLength(1);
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

  it("renders a numeric value with no unit suffix when the feature has none", () => {
    const featuresNoUnit = [
      ...features,
      {
        id: "f-nounit",
        key: "co_teachers",
        name: "Co-teachers",
        category: "class",
        valueType: "number" as const,
        unit: null,
      },
    ];
    renderWithProviders(
      <PricingTable
        {...baseProps}
        features={featuresNoUnit}
        cellValues={{ ...baseProps.cellValues, "p-ultra:f-nounit": "5" }}
      />,
    );
    // Below the 999999 "unlimited" threshold and with no unit key, the cell
    // renders the bare number with no trailing unit text.
    expect(screen.getByText("5")).toBeInTheDocument();
  });
});

describe("PricingTable — search, filter, and category grouping", () => {
  it("filters features by search query (accent-insensitive)", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PricingTable {...baseProps} />);

    const searchInput = screen.getByPlaceholderText(/search features/i);
    await u.type(searchInput, "auto");

    expect(screen.getByText("Autosave")).toBeInTheDocument();
    expect(screen.queryByText("Max courses")).not.toBeInTheDocument();
  });

  it("performs accent-insensitive Vietnamese diacritic search matching", async () => {
    const u = userEvent.setup();
    const viFeatures = [
      {
        id: "f-vi-1",
        key: "rich_editor_math",
        name: "Trình soạn thảo nâng cao",
        category: "authoring",
        valueType: "boolean" as const,
        unit: null,
      },
      {
        id: "f-vi-2",
        key: "device_limit",
        name: "Giới hạn thiết bị",
        category: "account",
        valueType: "number" as const,
        unit: null,
      },
    ];
    renderWithProviders(<PricingTable {...baseProps} features={viFeatures} />, { locale: "vi" });

    const searchInput = screen.getByPlaceholderText(/tìm kiếm tính năng/i);
    await u.type(searchInput, "soan thao");

    expect(screen.getByText("Trình soạn thảo nâng cao")).toBeInTheDocument();
    expect(screen.queryByText("Giới hạn thiết bị")).not.toBeInTheDocument();
  });

  it("shows an empty state message when search yields no matching features", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PricingTable {...baseProps} />);

    const searchInput = screen.getByPlaceholderText(/search features/i);
    await u.type(searchInput, "nonexistentfeature");

    expect(screen.getByText(/no matching features found/i)).toBeInTheDocument();
  });

  it("filters rows to show differences only when toggle is enabled", async () => {
    const u = userEvent.setup();
    const diffFeatures = [
      {
        id: "f-same",
        key: "same_feature",
        name: "Same feature across all",
        category: "authoring",
        valueType: "boolean" as const,
        unit: null,
      },
      {
        id: "f-diff",
        key: "diff_feature",
        name: "Different feature across plans",
        category: "authoring",
        valueType: "boolean" as const,
        unit: null,
      },
    ];
    const enabledCells = ["p-ultra:f-diff"];

    renderWithProviders(
      <PricingTable {...baseProps} features={diffFeatures} enabledCells={enabledCells} />,
    );

    expect(screen.getByText("Same feature across all")).toBeInTheDocument();
    expect(screen.getByText("Different feature across plans")).toBeInTheDocument();

    const diffToggle = screen.getByLabelText(/show differences only/i);
    await u.click(diffToggle);

    expect(screen.queryByText("Same feature across all")).not.toBeInTheDocument();
    expect(screen.getByText("Different feature across plans")).toBeInTheDocument();
  });

  it("groups features by category and auto-hides category headers when empty", async () => {
    const u = userEvent.setup();
    const multiCatFeatures = [
      {
        id: "f-cat1",
        key: "f1",
        name: "Feature One",
        category: "authoring",
        valueType: "boolean" as const,
        unit: null,
      },
      {
        id: "f-cat2",
        key: "f2",
        name: "Feature Two",
        category: "teaching",
        valueType: "boolean" as const,
        unit: null,
      },
    ];

    renderWithProviders(<PricingTable {...baseProps} features={multiCatFeatures} />);

    expect(screen.getByText("Authoring")).toBeInTheDocument();
    expect(screen.getByText("Teaching")).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/search features/i);
    await u.type(searchInput, "One");

    expect(screen.getByText("Authoring")).toBeInTheDocument();
    expect(screen.queryByText("Teaching")).not.toBeInTheDocument();
  });

  it("leaves no scroll-container ancestor between the sticky header and the page", () => {
    // `position: sticky` resolves against the nearest scrollport ancestor. Any
    // ancestor with overflow auto/scroll/hidden silently steals the sticky from
    // the page scroller and the header stops pinning — which is exactly what
    // shipped twice on this branch while a z-index-only assertion stayed green.
    renderWithProviders(<PricingTable {...baseProps} />);
    const corner = screen.getByText("Features").closest("th")!;

    const scrollports: string[] = [];
    let el: HTMLElement | null = corner.parentElement;
    while (el && el !== document.body) {
      const cs = getComputedStyle(el);
      if (
        [cs.overflow, cs.overflowX, cs.overflowY].some((v) =>
          ["auto", "scroll", "hidden"].includes(v),
        )
      ) {
        scrollports.push(`${el.tagName}[${el.className}] → ${cs.overflow || cs.overflowY}`);
      }
      el = el.parentElement;
    }
    expect(scrollports).toEqual([]);
  });

  it("pins the header at the top of the page scroller, not below a second header offset", () => {
    // ClientWrapper already reserves the 64px header via `pt`, so the sticky
    // offset must be 0. `top: HEADER_HEIGHT` would park the row 64px too low.
    renderWithProviders(<PricingTable {...baseProps} />);

    const corner = screen.getByText("Features").closest("th")!;
    expect(corner).toHaveStyle({ position: "sticky", top: "0px", zIndex: 14 });

    const planHeader = screen.getByRole("columnheader", { name: "Premium" });
    expect(planHeader).toHaveStyle({ position: "sticky", top: "0px", zIndex: 12 });

    // The z-index ladder from spec §13.3 still holds below the header. These
    // stay in place deliberately even though nothing scrolls horizontally any
    // more — they are correct the moment a fourth plan overflows the table.
    expect(screen.getByText("Autosave").closest("td")).toHaveStyle({
      position: "sticky",
      zIndex: 11,
    });
    expect(screen.getByText("Authoring").closest("td")).toHaveStyle({
      position: "sticky",
      zIndex: 10,
    });
  });
});

describe("PricingTable — filter edge cases", () => {
  it("hides the differences filter when there is nothing to compare", () => {
    // With one plan every feature is trivially "identical", so the toggle would
    // empty the whole table and read as a broken page.
    renderWithProviders(<PricingTable {...baseProps} plans={[plans[1]]} />);
    expect(screen.queryByLabelText(/show differences only/i)).not.toBeInTheDocument();
    expect(screen.getByText("Autosave")).toBeInTheDocument();
  });

  it("still offers the differences filter with two plans", () => {
    renderWithProviders(<PricingTable {...baseProps} plans={[plans[0], plans[1]]} />);
    expect(screen.getByLabelText(/show differences only/i)).toBeInTheDocument();
  });
});

describe("PricingTable — category labelling", () => {
  it("labels a category from the canonical registry key, in the active locale", () => {
    renderWithProviders(
      <PricingTable {...baseProps} features={[{ ...features[0], category: "teaching" }]} />,
      { locale: "vi" },
    );
    expect(screen.getByText("Công cụ Giảng dạy")).toBeInTheDocument();
  });

  it("leaves a feature with no category in an unlabelled group", () => {
    renderWithProviders(
      <PricingTable {...baseProps} features={[{ ...features[0], category: null }]} />,
    );
    expect(screen.queryByText("Teaching")).not.toBeInTheDocument();
    expect(screen.getByText("Autosave")).toBeInTheDocument();
  });

  it("falls back to the raw value rather than printing a bare i18n key", () => {
    // `translate()` returns the key itself when a message is missing
    // (src/i18n/index.ts:44), so an unrecognised category must not render as
    // "features.category.Lớp học". Raw text is ugly; a leaked key is a bug.
    renderWithProviders(
      <PricingTable {...baseProps} features={[{ ...features[0], category: "Lớp học" }]} />,
    );
    expect(screen.queryByText(/features\.category\./)).not.toBeInTheDocument();
    expect(screen.getByText("Lớp học")).toBeInTheDocument();
  });
});

describe("PricingTable — pinned-header chrome", () => {
  it("separates the pinned header from the body with the same visible line the rows use", () => {
    // Once the row floats over scrolling content it cannot be edgeless. MUI's
    // default TableCell border is a lightened divider — measured rgb(252,251,250)
    // on a white cell, i.e. invisible. The header must carry the real divider,
    // the same line the body rows already draw.
    renderWithProviders(<PricingTable {...baseProps} />);
    const corner = screen.getByText("Features").closest("th")!;
    const planHeader = screen.getByRole("columnheader", { name: "Premium" });
    const bodyCell = screen.getByText("Autosave").closest("td")!;

    // Assert the declaration, not the resolved colour: jsdom does not apply
    // MUI's own TableCell default, so comparing colours passes vacuously and
    // could never go red — the very failure mode this suite already shipped once.
    expect(getComputedStyle(bodyCell).borderBottomStyle).toBe("solid");
    expect(getComputedStyle(corner).borderBottomStyle).toBe("solid");
    expect(getComputedStyle(corner).borderBottomWidth).toBe("1px");
    expect(getComputedStyle(planHeader).borderBottomStyle).toBe("solid");
    expect(getComputedStyle(planHeader).borderBottomWidth).toBe("1px");
  });

  it("gives the frozen feature column a right edge", () => {
    // Without it, content slides under the frozen column with no seam the
    // moment the table is wide enough to scroll (mockup line 474).
    renderWithProviders(<PricingTable {...baseProps} />);
    const featureCell = screen.getByText("Autosave").closest("td")!;
    expect(getComputedStyle(featureCell).borderRightStyle).toBe("solid");
  });

  it("carries the row hover across the frozen feature column", () => {
    // The frozen cell paints its own opaque background, and cell backgrounds
    // always paint above row backgrounds — so without an explicit rule the
    // hover tint stops dead at the first column (mockup line 477).
    const { container } = renderWithProviders(<PricingTable {...baseProps} />);
    const rules = [...container.ownerDocument.styleSheets].flatMap((s) => {
      try {
        return [...s.cssRules].map((r) => r.cssText);
      } catch {
        return [];
      }
    });
    expect(rules.some((r) => /:hover\s+td\b/.test(r))).toBe(true);
  });
});

describe("PricingTable — narrow-width two-plan compare (spec §5.2)", () => {
  it("offers a two-plan compare picker with exactly two plans selected by default", () => {
    renderWithProviders(<PricingTable {...baseProps} />);
    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    const group = screen.getByRole("group", { name: /compare two plans/i, hidden: true });
    const pressed = within(group)
      .getAllByRole("button", { hidden: true })
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed).toHaveLength(2);
    // Defaults to the current plan plus the next tier up — the comparison the
    // visitor actually came for. currentPlanKey is "free" here.
    expect(pressed.map((b) => b.textContent)).toEqual(["Free", "Premium"]);
  });

  it("defaults to the current paid plan and the tier above it", () => {
    renderWithProviders(<PricingTable {...baseProps} currentPlanKey="premium" />);
    const group = screen.getByRole("group", { name: /compare two plans/i, hidden: true });
    const pressed = within(group)
      .getAllByRole("button", { hidden: true })
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed.map((b) => b.textContent)).toEqual(["Premium", "Ultra"]);
  });

  it("falls back to the top two plans when the current plan is the highest tier", () => {
    // No "next tier up" exists — the picker must still open with two plans
    // rather than one, or the table renders a single column.
    renderWithProviders(<PricingTable {...baseProps} currentPlanKey="ultra" />);
    const group = screen.getByRole("group", { name: /compare two plans/i, hidden: true });
    const pressed = within(group)
      .getAllByRole("button", { hidden: true })
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed.map((b) => b.textContent)).toEqual(["Premium", "Ultra"]);
  });

  it("swaps the compared pair without ever dropping below two plans", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PricingTable {...baseProps} />);
    const group = screen.getByRole("group", { name: /compare two plans/i, hidden: true });
    const pressedNow = () =>
      within(group)
        .getAllByRole("button", { hidden: true })
        .filter((b) => b.getAttribute("aria-pressed") === "true")
        .map((b) => b.textContent);

    // Picking a third plan evicts the older of the pair, it does not make three.
    await u.click(within(group).getByRole("button", { name: "Ultra", hidden: true }));
    expect(pressedNow()).toEqual(["Premium", "Ultra"]);

    // Clicking an already-selected plan must not deselect it — two is the floor.
    await u.click(within(group).getByRole("button", { name: "Ultra", hidden: true }));
    expect(pressedNow()).toEqual(["Premium", "Ultra"]);
  });

  it("keeps every plan column in the DOM so the wide layout is unaffected", () => {
    // The narrow layout hides a column with a CSS media rule, not by unmounting —
    // unmounting would strip the plan from the >=720px table too.
    renderWithProviders(<PricingTable {...baseProps} />);
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
    expect(screen.getByRole("columnheader", { name: "Ultra" })).toBeInTheDocument();
  });
});
