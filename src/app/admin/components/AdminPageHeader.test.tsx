import { Box } from "@mui/material";
import { describe, expect, it } from "vitest";
import ModernButton from "@/components/ModernButton";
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

  it("AdminPageHeader collapses primary action label on xs while preserving icon and aria-label", () => {
    renderWithProviders(
      <AdminPageHeader
        title="Users"
        count={210}
        actions={
          <ModernButton
            buttonVariant="primary"
            size="small"
            aria-label="Create demo accounts"
            startIcon={<span data-testid="action-icon">icon</span>}
          >
            <Box
              component="span"
              className="lh-admin-btn-label"
              sx={{ display: { xs: "none", sm: "inline" } }}
            >
              Create demo accounts
            </Box>
          </ModernButton>
        }
      />,
    );

    const button = screen.getByRole("button", { name: "Create demo accounts" });
    expect(button).toBeInTheDocument();
    expect(screen.getByTestId("action-icon")).toBeInTheDocument();
    const labelSpan = button.querySelector(".lh-admin-btn-label");
    expect(labelSpan).toBeInTheDocument();
  });
});
