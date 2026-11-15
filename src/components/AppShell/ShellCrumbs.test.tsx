import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import type { MouseEvent, ReactNode } from "react";
import { createThemeSkin } from "@/styles/theme";
import { ShellCrumbs, RailCrumb } from "./ShellCrumbs";
import { ShellLeaveGuardProvider, useShellLeaveGuard, type LeaveHandler } from "./leave-guard";
import { ShellNavProvider } from "./shell-nav-context";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    className,
    title,
  }: {
    href?: unknown;
    children?: ReactNode;
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
    className?: string;
    title?: string;
  }) => (
    <a
      href={typeof href === "string" ? href : "#"}
      onClick={onClick}
      className={className}
      title={title}
    >
      {children}
    </a>
  ),
}));

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const theme = createThemeSkin("nha-nho");

const renderIn = (ui: ReactNode) => render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

describe("ShellCrumbs", () => {
  it("renders links for the trail and plain text for the current page", () => {
    renderIn(
      <ShellCrumbs
        items={[
          { label: "Khoá học", href: "/teach/courses" },
          { label: "Bài 8", href: "/teach/courses/1" },
          { label: "Hướng dẫn" },
        ]}
      />,
    );

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/teach/courses");
    expect(links[1]).toHaveAttribute("href", "/teach/courses/1");
    expect(getComputedStyle(links[0]).textDecoration).not.toContain("underline");

    const current = screen.getByText("Hướng dẫn");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.closest("a")).toBeNull();
  });

  it("calls onClick once for a crumb without href", () => {
    const onClick = vi.fn();
    renderIn(<ShellCrumbs items={[{ label: "Trình soạn", onClick }, { label: "Hôm nay" }]} />);

    fireEvent.click(screen.getByText("Trình soạn"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("defers navigation to the shell leave guard through GuardedLink", () => {
    const handler = vi.fn(() => true);

    function RegisterLeaveGuard({ guard }: { guard: LeaveHandler }) {
      useShellLeaveGuard(guard);
      return null;
    }

    renderIn(
      <ShellLeaveGuardProvider>
        <RegisterLeaveGuard guard={handler} />
        <ShellCrumbs items={[{ label: "Khoá học", href: "/teach/courses" }, { label: "Bài 8" }]} />
      </ShellLeaveGuardProvider>,
    );

    fireEvent.click(screen.getByText("Khoá học"));
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith("/teach/courses");
  });

  it("RailCrumb shows the active rail label as the current page", () => {
    renderIn(
      <ShellNavProvider activeLabelKey="teach.nav.today">
        <RailCrumb />
      </ShellNavProvider>,
    );

    expect(screen.getByText("teach.nav.today")).toHaveAttribute("aria-current", "page");
  });

  it("RailCrumb renders an empty breadcrumb when no rail label is active", () => {
    renderIn(
      <ShellNavProvider activeLabelKey={null}>
        <RailCrumb />
      </ShellNavProvider>,
    );

    expect(screen.getByLabelText("breadcrumb").textContent).toBe("");
  });

  it("link items truncate with ellipsis, min-width 0, and expose full title", () => {
    const longTitle = "LÀM QUEN VỚI MỘT SỐ YẾU TỐ THỐNG KÊ VÀ XÁC SUẤT";
    renderIn(
      <ShellCrumbs
        items={[
          { label: "Khoá học", href: "/teach/courses" },
          { label: longTitle, href: "/teach/courses/c1" },
          { label: "Bài 1" },
        ]}
      />,
    );

    const courseLink = screen.getByRole("link", { name: longTitle });
    expect(courseLink).toHaveAttribute("title", longTitle);
    const style = window.getComputedStyle(courseLink);
    expect(style.minWidth).toBe("0px");
    expect(style.textOverflow).toBe("ellipsis");
  });
});
