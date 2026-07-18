import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import CoursesToolbar from "./CoursesToolbar";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderT = (initialQuery = "") =>
  render(
    <ThemeProvider theme={appTheme}>
      <CoursesToolbar initialQuery={initialQuery} />
    </ThemeProvider>,
  );

describe("CoursesToolbar", () => {
  beforeEach(() => push.mockClear());

  it("pre-fills the search box with the initial query", () => {
    renderT("react");
    expect(screen.getByDisplayValue("react")).toBeInTheDocument();
  });

  it("pushes a query string on Enter", () => {
    renderT();
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "  algebra  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/admin/courses?q=algebra");
  });

  it("pushes the bare path when the query is blank on Enter", () => {
    renderT();
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/admin/courses");
  });

  it("clears the query and navigates to the bare path", () => {
    renderT("old");
    const clear = screen.getByRole("button");
    fireEvent.click(clear);
    expect(push).toHaveBeenCalledWith("/admin/courses");
    expect(screen.getByRole("textbox")).toHaveValue("");
  });
});
