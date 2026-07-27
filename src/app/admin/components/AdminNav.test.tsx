import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import AdminNav from "./AdminNav";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderNav = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <AdminNav />
    </ThemeProvider>,
  );

const ADMIN_HREFS = [
  "/admin/users",
  "/admin/courses",
  "/admin/notifications",
  "/admin/plans",
  "/admin/discounts",
  "/admin/orders",
  "/admin/certificates",
  "/admin/audits",
];

describe("AdminNav", () => {
  it("binds SectionNav to the admin scope and eight sub-routes", () => {
    renderNav();
    expect(screen.getByText("admin.title")).toBeInTheDocument();

    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual(ADMIN_HREFS);
  });

  it("shows i18n labels for every admin tab", () => {
    renderNav();
    expect(screen.getByRole("link", { name: "admin.nav.users" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "admin.nav.courses" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "admin.nav.notifications" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "admin.nav.plans" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "admin.nav.discounts" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "admin.nav.orders" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "admin.nav.certificates" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "admin.nav.audits" })).toBeInTheDocument();
  });
});
