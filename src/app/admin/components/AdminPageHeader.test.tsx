import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AdminPageHeader from "./AdminPageHeader";

describe("AdminPageHeader", () => {
  it("AdminPageHeader renders title, count, description and actions", () => {
    renderWithProviders(
      <AdminPageHeader
        title="Templates"
        count={12}
        description="Manage your templates"
        breadcrumbs={[{ label: "Admin", href: "/admin" }, { label: "Templates" }]}
        actions={<button type="button">New template</button>}
      />,
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Templates");
    expect(screen.getByText("12").textContent).toBe("12");
    expect(screen.getByText("Manage your templates")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/admin");
    expect(screen.getByRole("button", { name: "New template" })).toBeTruthy();
  });
});
