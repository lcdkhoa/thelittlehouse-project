import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AudioSourceDialog from "./AudioSourceDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

describe("AudioSourceDialog", () => {
  it("accepts a direct audio link and calls onSelect", () => {
    const onSelect = vi.fn();
    render(<AudioSourceDialog open onClose={() => {}} onSelect={onSelect} />);
    fireEvent.change(screen.getByLabelText("editor.audio.urlLabel"), {
      target: { value: "https://x.com/a.mp3" },
    });
    fireEvent.click(screen.getByText("editor.audio.insert"));
    expect(onSelect).toHaveBeenCalledWith("https://x.com/a.mp3");
  });

  it("keeps insert disabled for a non-audio link", () => {
    render(<AudioSourceDialog open onClose={() => {}} onSelect={() => {}} />);
    fireEvent.change(screen.getByLabelText("editor.audio.urlLabel"), {
      target: { value: "https://x.com/page.html" },
    });
    expect(screen.getByText("editor.audio.insert").closest("button")).toBeDisabled();
  });
});
