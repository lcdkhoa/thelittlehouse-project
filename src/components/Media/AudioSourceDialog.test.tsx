import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AudioSourceDialog from "./AudioSourceDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

const audioFile = () => new File(["x"], "song.mp3", { type: "audio/mpeg" });
// ModernDialog renders through a portal, so query the whole document, not `container`.
const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;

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

  it("warns when a non-audio link is typed", () => {
    render(<AudioSourceDialog open onClose={() => {}} onSelect={() => {}} />);
    fireEvent.change(screen.getByLabelText("editor.audio.urlLabel"), {
      target: { value: "https://x.com/page.html" },
    });
    expect(screen.getByText("editor.audio.invalidUrl")).toBeInTheDocument();
  });

  it("uploads a file (presigned PUT) and selects the public url", async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    global.fetch = vi.fn((url: string, init?: RequestInit) => {
      if (typeof url === "string" && url.includes("audio-upload-url")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              data: { uploadUrl: "https://r2/put", publicUrl: "https://r2/song.mp3" },
            }),
        });
      }
      // the PUT to R2
      expect(init?.method).toBe("PUT");
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }) as unknown as typeof fetch;

    render(<AudioSourceDialog open onClose={onClose} onSelect={onSelect} courseId="c1" />);
    fireEvent.change(fileInput(), { target: { files: [audioFile()] } });
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("https://r2/song.mp3"));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows an error when the presign request fails", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        json: () => Promise.resolve({ success: false, error: "nope" }),
      }),
    ) as unknown as typeof fetch;
    render(<AudioSourceDialog open onClose={() => {}} onSelect={() => {}} />);
    fireEvent.change(fileInput(), { target: { files: [audioFile()] } });
    await waitFor(() => expect(screen.getByText("nope")).toBeInTheDocument());
  });

  it("shows the generic upload error when the R2 PUT fails", async () => {
    global.fetch = vi.fn((url: string) => {
      if (typeof url === "string" && url.includes("audio-upload-url")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              data: { uploadUrl: "https://r2/put", publicUrl: "u" },
            }),
        });
      }
      return Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
    }) as unknown as typeof fetch;
    const onSelect = vi.fn();
    render(<AudioSourceDialog open onClose={() => {}} onSelect={onSelect} />);
    fireEvent.change(fileInput(), { target: { files: [audioFile()] } });
    await waitFor(() => expect(screen.getByText("editor.audio.uploadError")).toBeInTheDocument());
    expect(onSelect).not.toHaveBeenCalled();
  });
});
