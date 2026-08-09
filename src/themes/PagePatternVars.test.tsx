import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { PatternIntensity } from "@/styles/page-pattern";
import PagePatternVars, { PAGE_PATTERN_OPACITY_VAR } from "./PagePatternVars";
import { ThemePreferenceProvider, useThemePreference } from "./ThemePreferenceContext";

function Changer() {
  const { setPatternIntensity } = useThemePreference();
  return (
    <>
      <button onClick={() => setPatternIntensity("bold")}>bold</button>
      <button onClick={() => setPatternIntensity("flat")}>flat</button>
    </>
  );
}

function Harness({ initial }: { initial: PatternIntensity }) {
  return (
    <ThemePreferenceProvider initial={{ themePreset: null, patternIntensity: initial }}>
      <PagePatternVars />
      <Changer />
    </ThemePreferenceProvider>
  );
}

const readVar = () => document.documentElement.style.getPropertyValue(PAGE_PATTERN_OPACITY_VAR);

afterEach(() => {
  document.documentElement.style.removeProperty(PAGE_PATTERN_OPACITY_VAR);
});

describe("PagePatternVars (D-360)", () => {
  it("writes the seeded choice onto the document root", () => {
    render(<Harness initial="flat" />);
    expect(readVar()).toBe("0");
  });

  it("follows a change immediately — no reload, no theme rebuild", async () => {
    render(<Harness initial="soft" />);
    expect(readVar()).toBe("0.55");

    await userEvent.click(screen.getByText("bold"));
    expect(readVar()).toBe("1");

    await userEvent.click(screen.getByText("flat"));
    expect(readVar()).toBe("0");
  });

  it('writes "0" for Nền phẳng, not an empty string', () => {
    // `setProperty(name, "")` XOÁ biến, và khi biến biến mất thì `body::before`
    // rơi về fallback 0.55 — tức chọn "Nền phẳng" lại hoá ra bật hoa văn.
    render(<Harness initial="flat" />);
    expect(readVar()).not.toBe("");
    expect(readVar()).toBe("0");
  });

  it("renders nothing visible", () => {
    const { container } = render(
      <ThemePreferenceProvider initial={{ themePreset: null, patternIntensity: "soft" }}>
        <PagePatternVars />
      </ThemePreferenceProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
