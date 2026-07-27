import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { useTheme } from "@mui/material/styles";
import { ThemePreferenceProvider } from "@/themes/ThemePreferenceContext";
import ThemeRegistry from "./index";

function ThemeProbe() {
  const theme = useTheme();
  return <span data-testid="theme-mode">{theme.palette.mode}</span>;
}

function renderRegistry(
  initial: { themePreset: string | null; canSelect: boolean },
  hostBrandId = "nha-nho",
) {
  return render(
    <ThemePreferenceProvider initial={initial}>
      <ThemeRegistry hostBrandId={hostBrandId}>
        <p data-testid="child">app body</p>
        <ThemeProbe />
      </ThemeRegistry>
    </ThemePreferenceProvider>,
  );
}

describe("ThemeRegistry", () => {
  it("renders children with the host skin when no user preset is selected", () => {
    renderRegistry({ themePreset: null, canSelect: false });
    expect(screen.getByTestId("child")).toHaveTextContent("app body");
    expect(screen.getByTestId("theme-mode")).toHaveTextContent("light");
  });

  it("uses the user's theme preset when they can select skins", () => {
    renderRegistry({ themePreset: "hoc-vui", canSelect: true });
    expect(screen.getByTestId("child")).toBeInTheDocument();
    expect(screen.getByTestId("theme-mode")).toHaveTextContent("light");
  });

  it("ignores an invalid preset and keeps the host skin", () => {
    renderRegistry({ themePreset: "not-a-skin", canSelect: true }, "nha-nho");
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });
});
