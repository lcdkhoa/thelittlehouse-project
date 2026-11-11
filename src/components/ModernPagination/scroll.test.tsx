import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernPagination from "./index";

// jsdom không cuộn được, nên chỉ chốt được cái Link NHẬN: `scroll` của next/link là
// thứ quyết định Next có kéo trang lên khi đổi trang hay không. Hành vi cuộn thật
// được đo bằng Playwright (D-418).
vi.mock("next/link", () => ({
  default: ({
    href,
    scroll,
    children,
    ...rest
  }: {
    href: string;
    scroll?: boolean;
    children: ReactNode;
  }) => (
    <a href={href} data-scroll={scroll === undefined ? "default" : String(scroll)} {...rest}>
      {children}
    </a>
  ),
}));

describe("<ModernPagination /> scroll", () => {
  it("keeps Next's default scroll when the prop is omitted (other list pages unchanged)", () => {
    renderWithProviders(<ModernPagination page={1} pageSize={10} total={30} basePath="/x" />);
    expect(screen.getByRole("link", { name: "Go to page 2" })).toHaveAttribute(
      "data-scroll",
      "default",
    );
  });

  it("scroll={false} keeps the reader where they are on every page link", () => {
    renderWithProviders(
      <ModernPagination page={2} pageSize={10} total={30} basePath="/x" scroll={false} />,
    );
    for (const name of ["Go to page 1", "Go to page 3"]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("data-scroll", "false");
    }
  });
});
