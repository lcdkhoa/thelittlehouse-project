import { describe, expect, it } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import ContentImage from "./ContentImage";
import { TrashedMediaProvider } from "./TrashedMediaContext";

/**
 * ContentImage renders the image + optional caption. Its real branches are the
 * caption present/absent split and the onLoad aspect measurement; the
 * rotation/quarter-turn layout math depends on a non-zero clientWidth that jsdom
 * doesn't provide, so we exercise those code paths without asserting pixels.
 */
const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

describe("ContentImage", () => {
  it("renders the image with its src and alt", () => {
    const { container } = renderT(<ContentImage src="https://x/a.png" alt="a diagram" />);
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "https://x/a.png");
    expect(img).toHaveAttribute("alt", "a diagram");
  });

  it("shows a figcaption only when a caption is provided", () => {
    const { container, rerender } = renderT(<ContentImage src="https://x/a.png" />);
    expect(container.querySelector("figcaption")).toBeNull();

    rerender(
      <ThemeProvider theme={appTheme}>
        <ContentImage src="https://x/a.png" caption="Figure 1" />
      </ThemeProvider>,
    );
    expect(screen.getByText("Figure 1")).toBeInTheDocument();
    expect(container.querySelector("figcaption")).not.toBeNull();
  });

  it("handles the image onLoad without crashing (aspect measurement)", () => {
    const { container } = renderT(<ContentImage src="https://x/a.png" />);
    const img = container.querySelector("img")!;
    Object.defineProperty(img, "naturalWidth", { value: 800, configurable: true });
    Object.defineProperty(img, "naturalHeight", { value: 400, configurable: true });
    fireEvent.load(img);
    expect(img).toBeInTheDocument();
  });

  it("still renders when rotated/flipped (quarter-turn branch)", () => {
    const { container } = renderT(
      <ContentImage src="https://x/a.png" rotation={90} flipH flipV selected />,
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "https://x/a.png");
  });

  // ── Thùng rác media (spec 2026-08-08 §5.4) ───────────────────────────────────
  // Bề mặt quyết định cách vẽ, KHÔNG phải vai người xem: player ẩn, editor dán
  // nhãn. Không có provider ⇒ y như trước.
  describe("thùng rác", () => {
    it("mode hide ⇒ vẽ ô trống, KHÔNG render <img>", () => {
      const { container } = renderT(
        <TrashedMediaProvider urls={["a.png"]} mode="hide">
          <ContentImage src="a.png" alt="A" caption="Hình 1" />
        </TrashedMediaProvider>,
      );
      expect(container.querySelector("img")).toBeNull();
      expect(screen.getByText("content.imageUnavailable")).toBeInTheDocument();
    });

    it("mode badge ⇒ VẪN render <img> kèm nhãn (editor không được mất ảnh)", () => {
      const { container } = renderT(
        <TrashedMediaProvider urls={["a.png"]} mode="badge">
          <ContentImage src="a.png" alt="A" />
        </TrashedMediaProvider>,
      );
      expect(container.querySelector("img")).toHaveAttribute("src", "a.png");
      expect(screen.getByText("content.imageInTrash")).toBeInTheDocument();
    });

    it("URL không ở thùng rác ⇒ không nhãn, không ô trống", () => {
      const { container } = renderT(
        <TrashedMediaProvider urls={["other.png"]} mode="hide">
          <ContentImage src="a.png" alt="A" />
        </TrashedMediaProvider>,
      );
      expect(container.querySelector("img")).toHaveAttribute("src", "a.png");
      expect(screen.queryByText("content.imageUnavailable")).not.toBeInTheDocument();
      expect(screen.queryByText("content.imageInTrash")).not.toBeInTheDocument();
    });
  });
});
