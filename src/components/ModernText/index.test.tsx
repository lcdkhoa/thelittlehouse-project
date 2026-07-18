import { describe, it, expect } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import ModernText from "./index";

const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

describe("ModernText", () => {
  it("renders children with pre-line whitespace by default", () => {
    renderT(<ModernText>{"a\nb"}</ModernText>);
    const el = screen.getByText(/a/);
    expect(el).toHaveStyle({ whiteSpace: "pre-line" });
  });

  it("skips the pre-line default when noWrap is set", () => {
    renderT(<ModernText noWrap>hello</ModernText>);
    const el = screen.getByText("hello");
    // MUI noWrap applies white-space: nowrap, not pre-line
    expect(el).not.toHaveStyle({ whiteSpace: "pre-line" });
  });

  it("merges a provided sx array", () => {
    renderT(
      <ModernText sx={[{ mt: 1 }, { color: "red" }]} data-testid="t">
        x
      </ModernText>,
    );
    expect(screen.getByTestId("t")).toBeInTheDocument();
  });

  it("forwards Typography props like variant", () => {
    renderT(<ModernText variant="h1">Big</ModernText>);
    expect(screen.getByRole("heading", { name: "Big" })).toBeInTheDocument();
  });
});
