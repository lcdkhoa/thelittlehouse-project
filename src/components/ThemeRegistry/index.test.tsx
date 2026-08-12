import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { useTheme } from "@mui/material/styles";
import { ThemePreferenceProvider } from "@/themes/ThemePreferenceContext";
import ThemeRegistry from "./index";

/**
 * Probes the palette, not just `palette.mode` — every skin is light-only (D-157),
 * so asserting "light" proved nothing about which skin actually mounted. D-357
 * switched these to `primary.main`, which differs per skin and is the thing a
 * user sees change when they pick one.
 */
function ThemeProbe() {
  const theme = useTheme();
  return (
    <>
      <span data-testid="theme-mode">{theme.palette.mode}</span>
      <span data-testid="primary-main">{theme.palette.primary.main}</span>
    </>
  );
}

const NHA_NHO = "#1F5C43";
const HOC_VUI = "#2563EB";
const HOP_MAU = "#0C7A6F";

function renderRegistry(initial: { themePreset: string | null }, hostBrandId = "nha-nho") {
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
    renderRegistry({ themePreset: null });
    expect(screen.getByTestId("child")).toHaveTextContent("app body");
    expect(screen.getByTestId("theme-mode")).toHaveTextContent("light");
    expect(screen.getByTestId("primary-main")).toHaveTextContent(NHA_NHO);
  });

  it("uses the user's theme preset", () => {
    renderRegistry({ themePreset: "hoc-vui" });
    expect(screen.getByTestId("primary-main")).toHaveTextContent(HOC_VUI);
  });

  it("ignores an invalid preset and keeps the host skin", () => {
    renderRegistry({ themePreset: "not-a-skin" }, "nha-nho");
    expect(screen.getByTestId("child")).toBeInTheDocument();
    expect(screen.getByTestId("primary-main")).toHaveTextContent(NHA_NHO);
  });

  /**
   * The point of D-356: a free student's own skin choice must actually repaint
   * the app, not merely persist. There is no tier or role input to this
   * component at all any more — that IS the assertion. Before D-356 the same
   * seed carried `canSelect: false` and resolved back to the host brand.
   */
  it("applies a free student's chosen skin app-wide (D-356 Decision A1)", () => {
    renderRegistry({ themePreset: "hop-mau" }, "nha-nho");
    expect(screen.getByTestId("primary-main")).toHaveTextContent(HOP_MAU);
    expect(screen.getByTestId("primary-main")).not.toHaveTextContent(NHA_NHO);
  });

  /**
   * `hostBrandId` is the fallback when the viewer picked nothing. Passing a
   * value that differs from the default is what makes this test able to fail —
   * with `"nha-nho"` it would be a duplicate of the first case. Since D-378 the
   * registry holds a single brand, so the distinguishable value is a skin id;
   * `resolveSkinId` takes a plain string and does not care which registry it
   * came from, which is precisely the fallback under test here.
   */
  it("falls back to the host id's skin when the viewer has no preset", () => {
    renderRegistry({ themePreset: null }, "hop-mau");
    expect(screen.getByTestId("primary-main")).toHaveTextContent(HOP_MAU);
    expect(screen.getByTestId("primary-main")).not.toHaveTextContent(NHA_NHO);
  });
});
