import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { appTheme } from "@/styles/theme";
import ShellTopbar, { SHELL_TOPBAR_PAD_RIGHT } from "./ShellTopbar";

vi.mock("@/components/Header/components/UtilityControls", () => ({
  default: () => <div data-testid="utility" />,
}));

vi.mock("@/components/Header/components/HeaderSearchBar", () => ({
  default: ({ width }: { width?: number }) => <div data-testid="search" data-width={width} />,
}));

const renderTopbar = (props: { crumbs: ReactNode; mobileStart?: ReactNode }) =>
  render(
    <ThemeProvider theme={appTheme}>
      <ShellTopbar {...props} />
    </ThemeProvider>,
  );

describe("ShellTopbar", () => {
  it("renders the header with crumbs, mobile start, search and utilities", () => {
    renderTopbar({
      crumbs: <span data-testid="crumbs">Khoá học</span>,
      mobileStart: <span data-testid="mobile-start">Menu</span>,
    });

    expect(screen.getByTestId("shell-topbar").tagName).toBe("HEADER");
    expect(screen.getByTestId("shell-topbar-crumbs")).toContainElement(
      screen.getByTestId("crumbs"),
    );
    expect(screen.getByTestId("shell-topbar-mobile")).toContainElement(
      screen.getByTestId("mobile-start"),
    );
    expect(screen.getByTestId("search")).toHaveAttribute("data-width", "240");
    expect(screen.getByTestId("utility")).toBeInTheDocument();
  });

  it("omits the mobile slot when no mobileStart is provided", () => {
    renderTopbar({ crumbs: <span data-testid="crumbs">Khoá học</span> });
    expect(screen.queryByTestId("shell-topbar-mobile")).toBeNull();
    expect(screen.getByTestId("shell-topbar-crumbs")).toContainElement(
      screen.getByTestId("crumbs"),
    );
  });

  it("exposes the right padding constant used for the plan badge", () => {
    expect(SHELL_TOPBAR_PAD_RIGHT.xs).toBe("32px");
    expect(SHELL_TOPBAR_PAD_RIGHT.md).toBe("24px");
    expect(SHELL_TOPBAR_PAD_RIGHT.lg).toBe("32px");
  });
});
