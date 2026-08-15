import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import VideoUrlDialog from "./VideoUrlDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderT = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

const urlField = () => screen.getByRole("textbox", { name: "editor.video.urlLabel" });

describe("VideoUrlDialog", () => {
  it("renders nothing visible when closed", () => {
    renderT(<VideoUrlDialog open={false} onClose={() => {}} onSelect={() => {}} />);
    expect(screen.queryByText("editor.video.title")).not.toBeInTheDocument();
  });

  it("detects a YouTube url and enables insert", () => {
    renderT(<VideoUrlDialog open onClose={() => {}} onSelect={() => {}} />);
    fireEvent.change(urlField(), { target: { value: "https://youtube.com/watch?v=abc" } });
    expect(screen.getByText("YouTube")).toBeInTheDocument();
    expect(screen.getByText("editor.video.insert").closest("button")).not.toBeDisabled();
  });

  it("detects vimeo, direct file, and generic embed sources", () => {
    const { rerender } = renderT(
      <VideoUrlDialog
        open
        onClose={() => {}}
        onSelect={() => {}}
        initialUrl="https://vimeo.com/123"
      />,
    );
    expect(screen.getByText("Vimeo")).toBeInTheDocument();

    fireEvent.change(urlField(), { target: { value: "https://cdn.x/a.mp4" } });
    expect(screen.getByText("editor.video.sourceDirect")).toBeInTheDocument();

    fireEvent.change(urlField(), { target: { value: "https://example.com/embed" } });
    expect(screen.getByText("editor.video.sourceEmbed")).toBeInTheDocument();

    // keep rerender referenced (guards against unused-var lint)
    expect(typeof rerender).toBe("function");
  });

  it("warns and disables insert for a non-http/invalid url", () => {
    renderT(<VideoUrlDialog open onClose={() => {}} onSelect={() => {}} />);
    fireEvent.change(urlField(), { target: { value: "not-a-url" } });
    expect(screen.getByText("editor.video.invalidUrl")).toBeInTheDocument();
    expect(screen.getByText("editor.video.insert").closest("button")).toBeDisabled();
  });

  it("keeps insert disabled while the url is empty", () => {
    renderT(<VideoUrlDialog open onClose={() => {}} onSelect={() => {}} />);
    expect(screen.getByText("editor.video.insert").closest("button")).toBeDisabled();
  });

  it("submits trimmed url plus caption and closes", () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    renderT(<VideoUrlDialog open onClose={onClose} onSelect={onSelect} />);
    fireEvent.change(urlField(), { target: { value: "  https://youtu.be/xyz  " } });
    fireEvent.change(screen.getByRole("textbox", { name: "editor.video.captionLabel" }), {
      target: { value: "my clip" },
    });
    fireEvent.click(screen.getByText("editor.video.insert"));
    expect(onSelect).toHaveBeenCalledWith({ url: "https://youtu.be/xyz", caption: "my clip" });
    expect(onClose).toHaveBeenCalled();
  });

  it("cancel triggers onClose without selecting", () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    renderT(<VideoUrlDialog open onClose={onClose} onSelect={onSelect} />);
    fireEvent.click(screen.getByText("common.cancel"));
    expect(onClose).toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("resets fields to the initial values each time it opens", () => {
    const { rerender } = renderT(
      <VideoUrlDialog
        open={false}
        onClose={() => {}}
        onSelect={() => {}}
        initialUrl="https://vimeo.com/9"
        initialCaption="cap"
      />,
    );
    rerender(
      <ThemeProvider theme={appTheme}>
        <VideoUrlDialog
          open
          onClose={() => {}}
          onSelect={() => {}}
          initialUrl="https://vimeo.com/9"
          initialCaption="cap"
        />
      </ThemeProvider>,
    );
    expect(urlField()).toHaveValue("https://vimeo.com/9");
    expect(screen.getByRole("textbox", { name: "editor.video.captionLabel" })).toHaveValue("cap");
  });
});
