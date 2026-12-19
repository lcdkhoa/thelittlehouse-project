import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrandProvider } from "@/brands/BrandContext";
import { SHAPE_VAR_NAMES } from "@/styles/shape";
import { getThemeSkin } from "./registry";
import ShapeOverrideVars from "./ShapeOverrideVars";
import { ThemePreferenceProvider, useThemePreference } from "./ThemePreferenceContext";

let mockAllowed = true;

vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: mockAllowed, value: mockAllowed }),
}));

function Controls() {
  const { setThemePreset, setThemeOverrides } = useThemePreference();
  return (
    <>
      <button onClick={() => setThemePreset("hop-mau")}>skin-hop-mau</button>
      <button onClick={() => setThemePreset("muc-tim")}>skin-muc-tim</button>
      <button onClick={() => setThemeOverrides(null)}>restore</button>
    </>
  );
}

function Harness({
  themePreset = "nha-nho",
  themeOverrides = { radiusScale: 0.5, borderWidth: 2 as const },
}: {
  themePreset?: string | null;
  themeOverrides?: { radiusScale?: number; borderWidth?: 0 | 1 | 2 } | null;
}) {
  return (
    <BrandProvider brandId="nha-nho">
      <ThemePreferenceProvider initial={{ themePreset, patternIntensity: "soft", themeOverrides }}>
        <ShapeOverrideVars />
        <Controls />
      </ThemePreferenceProvider>
    </BrandProvider>
  );
}

const getVar = (name: string) => document.documentElement.style.getPropertyValue(name);

afterEach(() => {
  for (const name of SHAPE_VAR_NAMES) {
    document.documentElement.style.removeProperty(name);
  }
  mockAllowed = true;
});

describe("ShapeOverrideVars (Theme 2.0 step 5)", () => {
  it("sets every SHAPE_VAR_NAMES key on documentElement when allowed and patch exists", () => {
    mockAllowed = true;
    render(<Harness />);

    for (const name of SHAPE_VAR_NAMES) {
      expect(getVar(name)).not.toBe("");
    }
  });

  it("recomputes variables on live skin switch (--lh-card-border-c follows new skin ink)", async () => {
    mockAllowed = true;
    render(<Harness themePreset="hop-mau" />);
    const hopMauInk = getThemeSkin("hop-mau").ramps.neutral[900];
    expect(getVar("--lh-card-border-c")).toBe(hopMauInk);

    await userEvent.click(screen.getByText("skin-muc-tim"));
    const mucTimInk = getThemeSkin("muc-tim").ramps.neutral[900];
    expect(getVar("--lh-card-border-c")).toBe(mucTimInk);
    expect(mucTimInk).not.toBe(hopMauInk);
  });

  it("removes every SHAPE_VAR_NAMES key on setThemeOverrides(null)", async () => {
    mockAllowed = true;
    render(<Harness />);
    expect(getVar("--lh-radius-md")).not.toBe("");

    await userEvent.click(screen.getByText("restore"));
    for (const name of SHAPE_VAR_NAMES) {
      expect(getVar(name)).toBe("");
    }
  });

  it("sets no shape variables when not allowed (downgraded user)", () => {
    mockAllowed = false;
    render(<Harness />);

    for (const name of SHAPE_VAR_NAMES) {
      expect(getVar(name)).toBe("");
    }
  });
});
