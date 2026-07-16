import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import VideoSourceDialog from "./VideoSourceDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

vi.mock("tus-js-client", () => ({ Upload: vi.fn() }));

describe("VideoSourceDialog", () => {
  it("renders the upload button and a link field", () => {
    render(
      <VideoSourceDialog open onClose={() => {}} onSelect={() => {}} courseId="c1" initialUrl="" />,
    );
    expect(screen.getByText("editor.video.uploadButton")).toBeInTheDocument();
    expect(screen.getByLabelText("editor.video.urlLabel")).toBeInTheDocument();
  });

  it("passes a pasted link through onSelect with bunnyVideoId null", () => {
    const onSelect = vi.fn();
    render(
      <VideoSourceDialog open onClose={() => {}} onSelect={onSelect} courseId="c1" initialUrl="" />,
    );
    fireEvent.change(screen.getByLabelText("editor.video.urlLabel"), {
      target: { value: "https://youtu.be/abc" },
    });
    fireEvent.click(screen.getByText("editor.video.insert"));
    expect(onSelect).toHaveBeenCalledWith({ url: "https://youtu.be/abc", bunnyVideoId: null });
  });
});
