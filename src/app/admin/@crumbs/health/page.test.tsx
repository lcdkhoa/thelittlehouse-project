import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../../test/render";
import AdminHealthCrumbsPage from "./page";
import AdminHealthErrorCrumbsPage from "./errors/[fp]/page";

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

describe("Admin health crumbs", () => {
  it("renders health trail", async () => {
    const ui = await AdminHealthCrumbsPage();
    renderWithProviders(ui);

    expect(screen.getByRole("link", { name: "admin.health.crumbSystem" })).toHaveAttribute(
      "href",
      "/admin/audits",
    );
    expect(screen.getByText("admin.health.title")).toBeInTheDocument();
  });

  it("renders health error detail trail", async () => {
    const ui = await AdminHealthErrorCrumbsPage();
    renderWithProviders(ui);

    expect(screen.getByRole("link", { name: "admin.health.crumbSystem" })).toHaveAttribute(
      "href",
      "/admin/audits",
    );
    expect(screen.getByRole("link", { name: "admin.health.title" })).toHaveAttribute(
      "href",
      "/admin/health",
    );
    expect(screen.getByRole("link", { name: "admin.health.tabErrors" })).toHaveAttribute(
      "href",
      "/admin/health?tab=errors",
    );
    expect(screen.getByText("admin.health.errorDetail")).toBeInTheDocument();
  });
});
