import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import HeaderMyLearningLink from "./HeaderMyLearningLink";

let auth = { user: { role: "student" }, isAuthenticated: true, isLoading: false } as {
  user: { role: string } | null;
  isAuthenticated: boolean;
  isLoading: boolean;
};
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <HeaderMyLearningLink />
    </ThemeProvider>,
  );

describe("HeaderMyLearningLink", () => {
  beforeEach(() => {
    auth = { user: { role: "student" }, isAuthenticated: true, isLoading: false };
  });

  it("renders the my-learning link for a signed-in student", () => {
    renderT();
    const link = screen.getByRole("link", { name: "header.myLearning" });
    expect(link).toHaveAttribute("href", "/my-learning");
  });

  it("renders nothing while the session is loading", () => {
    auth = { user: null, isAuthenticated: false, isLoading: true };
    const { container } = renderT();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for an anonymous visitor", () => {
    auth = { user: null, isAuthenticated: false, isLoading: false };
    const { container } = renderT();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for a teacher", () => {
    auth = { user: { role: "teacher" }, isAuthenticated: true, isLoading: false };
    const { container } = renderT();
    expect(container).toBeEmptyDOMElement();
  });
});
