import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../test/render";
import SearchFilterBar from "./SearchFilterBar";

const TABS = [
  { label: "All Tools", count: 5 },
  { label: "Favorites", count: 0 },
];

function renderBar(over: Partial<React.ComponentProps<typeof SearchFilterBar>> = {}) {
  const onSearchChange = vi.fn();
  const onTabChange = vi.fn();
  const onFilterToggle = vi.fn();
  const view = renderWithProviders(
    <SearchFilterBar
      searchQuery=""
      onSearchChange={onSearchChange}
      tabs={TABS}
      activeTab={0}
      onTabChange={onTabChange}
      onFilterToggle={onFilterToggle}
      {...over}
    />,
  );
  return { onSearchChange, onTabChange, onFilterToggle, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SearchFilterBar — search box", () => {
  it("falls back to a generic placeholder", () => {
    renderBar();

    expect(screen.getByPlaceholderText("Search...")).toBeInTheDocument();
  });

  it("uses the caller's placeholder when given", () => {
    renderBar({ searchPlaceholder: "Tìm khoá học…" });

    expect(screen.getByPlaceholderText("Tìm khoá học…")).toBeInTheDocument();
  });

  it("renders as a controlled input showing the current query", () => {
    renderBar({ searchQuery: "hình học" });

    expect(screen.getByPlaceholderText("Search...")).toHaveValue("hình học");
  });

  it("reports each keystroke to the parent", async () => {
    const user = userEvent.setup();
    const { onSearchChange } = renderBar();

    await user.type(screen.getByPlaceholderText("Search..."), "ab");

    // Controlled with a fixed value, so every keystroke is a separate change.
    expect(onSearchChange).toHaveBeenCalledTimes(2);
  });
});

describe("SearchFilterBar — tabs", () => {
  it("renders each tab with its label and count badge", () => {
    renderBar();

    // ModernTabs is built on ToggleButtonGroup → its items are buttons, not tabs.
    expect(screen.getByRole("button", { name: /All Tools/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Favorites/ })).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("reports the clicked tab by index", async () => {
    const user = userEvent.setup();
    const { onTabChange } = renderBar();

    await user.click(screen.getByRole("button", { name: /Favorites/ }));

    expect(onTabChange).toHaveBeenCalledWith(1);
  });

  it("marks the active tab as pressed", () => {
    renderBar({ activeTab: 1 });

    expect(screen.getByRole("button", { name: /Favorites/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /All Tools/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it.each([
    ["error", "rgb"],
    ["success", "rgb"],
    ["warning", "rgb"],
    [undefined, "rgb"],
  ])("renders a %s badge without crashing", (badgeColor) => {
    renderBar({
      tabs: [
        {
          label: "Pending",
          count: 3,
          badgeColor: badgeColor as "error" | "success" | "warning" | undefined,
        },
      ],
    });

    expect(screen.getByText("3")).toBeInTheDocument();
  });
});

describe("SearchFilterBar — filter chips", () => {
  const FILTERS = [
    { label: "Math", value: "math", count: 4 },
    { label: "Physics", value: "physics" },
  ];

  it("renders no chip row when filters are omitted", () => {
    renderBar();

    expect(screen.queryByText("Math")).not.toBeInTheDocument();
  });

  it("renders no chip row for an empty filter list", () => {
    renderBar({ filters: [] });

    expect(screen.queryByText("Math")).not.toBeInTheDocument();
  });

  it("shows a count only for filters that carry one", () => {
    renderBar({ filters: FILTERS });

    expect(screen.getByText("Math")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    // Physics has no count → no badge number beside it.
    expect(screen.getByText("Physics")).toBeInTheDocument();
  });

  it("renders a zero count rather than hiding it", () => {
    // `count === 0` is falsy — a `f.count && …` check would wrongly hide it.
    // The tabs here deliberately carry no 0 of their own, so the only "0" on
    // screen can be the chip's.
    renderBar({
      tabs: [{ label: "All Tools", count: 5 }],
      filters: [{ label: "Chemistry", value: "chem", count: 0 }],
    });

    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("toggles a filter by its value", async () => {
    const user = userEvent.setup();
    const { onFilterToggle } = renderBar({ filters: FILTERS });

    await user.click(screen.getByText("Physics"));

    expect(onFilterToggle).toHaveBeenCalledWith("physics");
  });

  it("does not crash when a chip is clicked with no toggle handler", async () => {
    const user = userEvent.setup();
    renderBar({ filters: FILTERS, onFilterToggle: undefined });

    await user.click(screen.getByText("Math"));

    expect(screen.getByText("Math")).toBeInTheDocument();
  });

  it("renders active filters alongside inactive ones", () => {
    renderBar({ filters: FILTERS, activeFilters: ["math"] });

    expect(screen.getByText("Math")).toBeInTheDocument();
    expect(screen.getByText("Physics")).toBeInTheDocument();
  });
});
