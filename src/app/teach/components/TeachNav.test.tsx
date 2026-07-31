import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import TeachNav from "./TeachNav";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderNav = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <TeachNav />
    </ThemeProvider>,
  );

describe("TeachNav", () => {
  it("binds SectionNav to the teach area scope and five sub-routes", () => {
    renderNav();
    expect(screen.getByText("teach.title")).toBeInTheDocument();

    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    // /teach/usage is a permanent tab, not a deep link: a metered allowance is
    // only fair if the teacher can see the meter (D-272 P1.3).
    expect(hrefs).toEqual([
      "/teach",
      "/teach/classroom",
      "/teach/questions",
      "/teach/multimedia",
      "/teach/usage",
    ]);
  });

  it("shows i18n labels for every teach tab", () => {
    renderNav();
    expect(screen.getByRole("link", { name: "teach.nav.courses" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "teach.hub.navLabel" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "teach.bank.link" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "teach.nav.media" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "teach.usage.title" })).toBeInTheDocument();
  });
});
