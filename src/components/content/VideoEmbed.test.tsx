import { describe, it, expect } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import VideoEmbed from "./VideoEmbed";

const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

describe("VideoEmbed", () => {
  it("renders a YouTube nocookie iframe from a watch url", () => {
    renderT(<VideoEmbed url="https://youtube.com/watch?v=abc123" title="Lesson" />);
    expect(screen.getByText("YouTube")).toBeInTheDocument();
    const iframe = screen.getByTitle("Lesson") as HTMLIFrameElement;
    expect(iframe.src).toContain("youtube-nocookie.com/embed/abc123");
  });

  it("parses the youtu.be short form", () => {
    renderT(<VideoEmbed url="https://youtu.be/short99" />);
    const iframe = screen.getByTitle("Embedded video") as HTMLIFrameElement;
    expect(iframe.src).toContain("/embed/short99");
  });

  it("parses the /shorts/ and /embed/ forms", () => {
    const { rerender } = renderT(<VideoEmbed url="https://youtube.com/shorts/sh1" />);
    expect((screen.getByTitle("Embedded video") as HTMLIFrameElement).src).toContain("/embed/sh1");
    rerender(
      <ThemeProvider theme={appTheme}>
        <VideoEmbed url="https://youtube.com/embed/em1" />
      </ThemeProvider>,
    );
    expect((screen.getByTitle("Embedded video") as HTMLIFrameElement).src).toContain("/embed/em1");
  });

  it("renders a Vimeo player iframe", () => {
    renderT(<VideoEmbed url="https://vimeo.com/456" />);
    expect(screen.getByText("Vimeo")).toBeInTheDocument();
    const iframe = screen.getByTitle("Embedded video") as HTMLIFrameElement;
    expect(iframe.src).toContain("player.vimeo.com/video/456");
  });

  it("falls back to a native <video> for a direct file url", () => {
    const { container } = renderT(<VideoEmbed url="https://cdn.x/movie.mp4" title="Clip" />);
    expect(screen.getByText("Video")).toBeInTheDocument();
    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.getAttribute("src")).toBe("https://cdn.x/movie.mp4");
  });

  it("renders an optional caption when provided", () => {
    renderT(<VideoEmbed url="https://vimeo.com/1" caption="A caption" />);
    expect(screen.getByText("A caption")).toBeInTheDocument();
  });

  it("omits the figcaption when no caption is given", () => {
    const { container } = renderT(<VideoEmbed url="https://vimeo.com/1" />);
    expect(container.querySelector("figcaption")).toBeNull();
  });
});
