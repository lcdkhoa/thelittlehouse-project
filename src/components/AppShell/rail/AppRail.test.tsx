import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { HOME } from "@/configs/constants";
import { createThemeSkin } from "@/styles/theme";
import AppRail from "./AppRail";
import type { RailGroup, RailItem } from "./types";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

vi.mock("@/brands/BrandContext", () => ({
  useBrand: () => ({
    id: "nha-nho",
    siteName: "Nhà Nhỏ",
    assets: { logo: "/logo.png", favicon: "/favicon.ico" },
  }),
}));

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: Record<string, unknown>) => <img alt={String(props.alt ?? "")} />,
}));

function DummyIcon({ size = 18 }: { size?: number }) {
  return <svg data-testid="dummy-icon" width={size} height={size} />;
}

const GROUPS: RailGroup[] = [
  {
    labelKey: "group.teaching",
    items: [
      { href: "/teach", labelKey: "nav.today", icon: DummyIcon },
      { href: "/teach/courses", labelKey: "nav.courses", icon: DummyIcon, badge: 3 },
      { href: "/teach/zero", labelKey: "nav.zero", icon: DummyIcon, badge: 0 },
    ],
  },
];

const FOOTER_ITEMS: RailItem[] = [{ href: "/courses", labelKey: "nav.catalog", icon: DummyIcon }];

function renderWithTheme(ui: ReactNode) {
  return render(<ThemeProvider theme={createThemeSkin("nha-nho")}>{ui}</ThemeProvider>);
}

describe("AppRail", () => {
  it("renders group labels and item labels when expanded", () => {
    renderWithTheme(
      <AppRail
        groups={GROUPS}
        footerItems={FOOTER_ITEMS}
        activeHref="/teach"
        collapsed={false}
        onToggle={vi.fn()}
        variant="docked"
        ariaLabel="Teach rail"
        testId="teach-rail"
      />,
    );

    const aside = screen.getByTestId("teach-rail");
    expect(aside).toHaveAttribute("data-rail", "expanded");
    expect(screen.getByText("group.teaching")).toBeInTheDocument();
    expect(screen.getByText("nav.today")).toBeInTheDocument();
    expect(screen.getByText("nav.courses")).toBeInTheDocument();
    expect(screen.getByText("nav.catalog")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();

    const activeLink = screen.getByRole("link", { name: /nav\.today/i });
    expect(activeLink).toHaveAttribute("aria-current", "page");
    const otherLink = screen.getByRole("link", { name: /nav\.courses/i });
    expect(otherLink).not.toHaveAttribute("aria-current", "page");

    const toggleBtn = screen.getByRole("button", { name: "shell.rail.collapse" });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
  });

  it("hides labels and shows tooltip on focus when collapsed", async () => {
    const user = userEvent.setup();
    renderWithTheme(
      <AppRail
        groups={GROUPS}
        footerItems={FOOTER_ITEMS}
        activeHref="/teach"
        collapsed={true}
        onToggle={vi.fn()}
        variant="docked"
        ariaLabel="Teach rail"
        testId="teach-rail"
      />,
    );

    const aside = screen.getByTestId("teach-rail");
    expect(aside).toHaveAttribute("data-rail", "collapsed");
    expect(screen.queryByText("group.teaching")).not.toBeInTheDocument();
    expect(screen.queryByText("nav.today")).not.toBeInTheDocument();
    expect(screen.queryByText("3")).not.toBeInTheDocument();

    const todayLink = screen.getByRole("link", { name: "nav.today" });
    await user.hover(todayLink);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("nav.today");

    expect(screen.getByRole("link", { name: "nav.courses, 3" })).toBeInTheDocument();
    expect(screen.getAllByLabelText("Teach rail")).toHaveLength(1);

    const toggleBtn = screen.getByRole("button", { name: "shell.rail.expand" });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
  });

  it("calls onToggle and onItemClick", () => {
    const onToggle = vi.fn();
    const onItemClick = vi.fn();
    renderWithTheme(
      <AppRail
        groups={GROUPS}
        footerItems={FOOTER_ITEMS}
        activeHref="/teach"
        collapsed={false}
        onToggle={onToggle}
        onItemClick={onItemClick}
        variant="docked"
        ariaLabel="Teach rail"
        testId="teach-rail"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "shell.rail.collapse" }));
    expect(onToggle).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("link", { name: /nav\.courses/i }));
    expect(onItemClick).toHaveBeenCalledTimes(1);
  });

  it("always shows labels and omits collapse button in drawer variant", () => {
    renderWithTheme(
      <AppRail
        groups={GROUPS}
        footerItems={FOOTER_ITEMS}
        activeHref="/teach"
        collapsed={true}
        variant="drawer"
        ariaLabel="Teach rail"
        testId="teach-rail"
      />,
    );

    const aside = screen.getByTestId("teach-rail");
    expect(aside).toHaveAttribute("data-rail", "expanded");
    expect(screen.getByText("nav.today")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /shell\.rail\./i })).not.toBeInTheDocument();
  });

  it("positions the active 3px indicator at the left edge of the rail (-12px)", () => {
    renderWithTheme(
      <AppRail
        groups={GROUPS}
        footerItems={FOOTER_ITEMS}
        activeHref="/teach"
        collapsed={false}
        onToggle={vi.fn()}
        variant="docked"
        ariaLabel="Teach rail"
        testId="teach-rail"
      />,
    );

    const activeLink = screen.getByRole("link", { name: /nav\.today/i });
    const indicator = activeLink.firstElementChild?.firstElementChild as HTMLElement | null;
    expect(indicator).not.toBeNull();
    expect(getComputedStyle(indicator!).left).toBe("-12px");
  });

  it("links the rail logo to HOME", () => {
    renderWithTheme(
      <AppRail
        groups={GROUPS}
        footerItems={FOOTER_ITEMS}
        activeHref="/teach"
        collapsed={false}
        onToggle={vi.fn()}
        variant="docked"
        ariaLabel="Teach rail"
        testId="teach-rail"
      />,
    );

    const logoLink = screen.getByRole("link", { name: "Nhà Nhỏ" });
    expect(logoLink).toHaveAttribute("href", HOME);
  });

  it("shows expand tooltip when toggle button is focused in collapsed mode", async () => {
    renderWithTheme(
      <AppRail
        groups={GROUPS}
        footerItems={FOOTER_ITEMS}
        activeHref="/teach"
        collapsed={true}
        onToggle={vi.fn()}
        variant="docked"
        ariaLabel="Teach rail"
        testId="teach-rail"
      />,
    );

    const toggleBtn = screen.getByRole("button", { name: "shell.rail.expand" });
    fireEvent.mouseOver(toggleBtn);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("shell.rail.expand");
  });

  it("rotates the collapse toggle icon with the rail state", () => {
    const { rerender } = renderWithTheme(
      <AppRail
        groups={GROUPS}
        footerItems={FOOTER_ITEMS}
        activeHref="/teach"
        collapsed={false}
        onToggle={vi.fn()}
        variant="docked"
        ariaLabel="Teach rail"
        testId="teach-rail"
      />,
    );

    const expandedSvg = screen
      .getByRole("button", { name: "shell.rail.collapse" })
      .querySelector("svg");
    expect(expandedSvg).not.toBeNull();
    expect(getComputedStyle(expandedSvg!.parentElement as HTMLElement).transform).toBe(
      "rotate(90deg)",
    );

    rerender(
      <ThemeProvider theme={createThemeSkin("nha-nho")}>
        <AppRail
          groups={GROUPS}
          footerItems={FOOTER_ITEMS}
          activeHref="/teach"
          collapsed={true}
          onToggle={vi.fn()}
          variant="docked"
          ariaLabel="Teach rail"
          testId="teach-rail"
        />
      </ThemeProvider>,
    );

    const collapsedSvg = screen
      .getByRole("button", { name: "shell.rail.expand" })
      .querySelector("svg");
    expect(collapsedSvg).not.toBeNull();
    expect(getComputedStyle(collapsedSvg!.parentElement as HTMLElement).transform).toBe(
      "rotate(-90deg)",
    );
  });
});
