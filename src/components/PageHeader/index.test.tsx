import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import PageHeader from "./index";

/**
 * PageHeader — one header anatomy. The key regression guard: the subtitle is a
 * quiet description line, NOT a boxed info alert (the old ModernAlert "?" banner
 * that cluttered every page).
 */

describe("<PageHeader />", () => {
  it("renders the title as the page h1", () => {
    renderWithProviders(<PageHeader title="Gói & Tính năng" />);
    expect(screen.getByRole("heading", { level: 1, name: "Gói & Tính năng" })).toBeInTheDocument();
  });

  it("renders the subtitle as plain text, not an alert", () => {
    const subtitle = "Quản lý các gói đăng ký và giới hạn quyền lợi của từng gói.";
    renderWithProviders(<PageHeader title="Gói & Tính năng" subtitle={subtitle} />);
    expect(screen.getByText(subtitle)).toBeInTheDocument();
    // The subtitle must not be wrapped in a role="alert" box anymore.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders an eyebrow above the title when provided", () => {
    renderWithProviders(<PageHeader eyebrow="Đăng ký & quyền lợi" title="Gói & Tính năng" />);
    expect(screen.getByText("Đăng ký & quyền lợi")).toBeInTheDocument();
  });
});
