import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminHealthCrumbsPage from "./page";
import AdminHealthErrorCrumbsPage from "./errors/[fp]/page";

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

vi.mock("@/components/AppShell/ShellCrumbs", () => ({
  TrailCrumbs: ({ trail }: { trail: { label: string; href?: string }[] }) => (
    <nav data-testid="trail-crumbs" data-trail={JSON.stringify(trail)} />
  ),
}));

describe("Admin health crumbs", () => {
  it("renders health trail", async () => {
    const ui = await AdminHealthCrumbsPage();
    render(ui);
    const trail = JSON.parse(screen.getByTestId("trail-crumbs").getAttribute("data-trail") ?? "[]");
    expect(trail).toEqual([
      { label: "admin.health.crumbSystem", href: "/admin/audits" },
      { label: "admin.health.title" },
    ]);
  });

  it("renders health error detail trail", async () => {
    const ui = await AdminHealthErrorCrumbsPage();
    render(ui);
    const trail = JSON.parse(screen.getByTestId("trail-crumbs").getAttribute("data-trail") ?? "[]");
    expect(trail).toEqual([
      { label: "admin.health.crumbSystem", href: "/admin/audits" },
      { label: "admin.health.title", href: "/admin/health" },
      { label: "admin.health.tabErrors", href: "/admin/health?tab=errors" },
      { label: "admin.health.errorDetail" },
    ]);
  });
});
