import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { useTheme } from "@mui/material/styles";
import SkinThemeProvider from "@/themes/SkinThemeProvider";

function ThemeProbe() {
  const theme = useTheme();
  return <span data-testid="theme-mode">{theme.palette.mode}</span>;
}

describe("SkinThemeProvider", () => {
  it("scopes data-skin on the subtree and provides a nested MUI theme", () => {
    render(
      <SkinThemeProvider skinId="hoc-vui">
        <p data-testid="child">lesson content</p>
        <ThemeProbe />
      </SkinThemeProvider>,
    );

    expect(screen.getByTestId("child")).toHaveTextContent("lesson content");
    expect(document.querySelector('[data-skin="hoc-vui"]')).toBeInTheDocument();
    expect(screen.getByTestId("theme-mode")).toHaveTextContent("light");
  });

  it("re-scopes when skinId changes", () => {
    const { rerender } = render(
      <SkinThemeProvider skinId="nha-nho">
        <span>child</span>
      </SkinThemeProvider>,
    );
    expect(document.querySelector('[data-skin="nha-nho"]')).toBeInTheDocument();

    rerender(
      <SkinThemeProvider skinId="hoc-vui">
        <span>child</span>
      </SkinThemeProvider>,
    );
    expect(document.querySelector('[data-skin="hoc-vui"]')).toBeInTheDocument();
    expect(document.querySelector('[data-skin="nha-nho"]')).not.toBeInTheDocument();
  });
});
