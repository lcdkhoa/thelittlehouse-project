import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import AccountNav from "./AccountNav";

let flags = { billing: true };
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => ({ flags }) }));
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <AccountNav />
    </ThemeProvider>,
  );

describe("AccountNav", () => {
  it("shows the billing tab when the brand enables billing", () => {
    flags = { billing: true };
    renderT();
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/account");
    expect(hrefs).toContain("/account/subscription");
    expect(hrefs).toContain("/account/communications");
  });

  it("hides the billing tab for a white-label brand", () => {
    flags = { billing: false };
    renderT();
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).not.toContain("/account/subscription");
    expect(hrefs).toContain("/account/communications");
  });

  // Giao diện KHÔNG phải billing: cổng tier đã gỡ từ D-356 A1, nên tab này hiện
  // cho mọi thương hiệu — kể cả khách hàng nhãn trắng đang tắt `flags.billing`.
  it.each([true, false])("shows the appearance tab when billing=%s", (billing) => {
    flags = { billing };
    renderT();
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/account/theme");
  });

  it("lists the tabs in order", () => {
    flags = { billing: true };
    renderT();
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual([
      "/account",
      "/account/subscription",
      "/account/theme",
      "/account/communications",
      "/account/security",
    ]);
  });

  it("security tab is shown when billing is off", () => {
    flags = { billing: false };
    renderT();
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/account/security");
    expect(hrefs).not.toContain("/account/subscription");
  });
});
