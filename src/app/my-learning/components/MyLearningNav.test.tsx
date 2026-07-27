import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import MyLearningNav from "./MyLearningNav";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderNav = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <MyLearningNav />
    </ThemeProvider>,
  );

describe("MyLearningNav", () => {
  it("binds SectionNav to the my-learning scope and four sub-routes", () => {
    renderNav();
    expect(screen.getByText("myLearning.title")).toBeInTheDocument();

    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual([
      "/my-learning",
      "/my-learning/completed",
      "/my-learning/notes",
      "/my-learning/certificates",
    ]);
  });

  it("shows i18n labels for every my-learning tab", () => {
    renderNav();
    expect(screen.getByRole("link", { name: "myLearning.tabs.inProgress" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "myLearning.tabs.completed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "myLearning.tabs.notes" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "myLearning.tabs.certificates" })).toBeInTheDocument();
  });
});
