import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import QualityMenu from "./QualityMenu";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

type Hls = import("hls.js").default;
function makeHls(heights: number[]) {
  return {
    // own `constructor` prop shadows Object; the component reads `.Events` off it
    constructor: { Events: { MANIFEST_PARSED: "mp", LEVEL_SWITCHED: "ls" } },
    levels: heights.map((h) => ({ height: h })),
    autoLevelEnabled: true,
    currentLevel: -1,
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as Hls;
}

const renderT = (hls: Hls | null) =>
  render(
    <ThemeProvider theme={appTheme}>
      <QualityMenu hls={hls} />
    </ThemeProvider>,
  );

describe("QualityMenu", () => {
  it("renders nothing without an hls instance", () => {
    const { container } = renderT(null);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing with fewer than two renditions", () => {
    const { container } = renderT(makeHls([720]));
    expect(container).toBeEmptyDOMElement();
  });

  it("lists Auto plus each rendition height and switches level on pick", () => {
    const hls = makeHls([360, 720]);
    renderT(hls);
    fireEvent.click(screen.getByRole("button", { name: "courses.player.quality" }));
    expect(screen.getByText("courses.player.qualityAuto")).toBeInTheDocument();
    expect(screen.getByText("360p")).toBeInTheDocument();
    fireEvent.click(screen.getByText("720p"));
    expect(hls.currentLevel).toBe(1);
  });
});
