import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, userEvent } from "../../../test/render";
import MediaSourceDialog from "./MediaSourceDialog";

// tus-js-client drives a real resumable XHR upload — stub it to succeed at once
// so these tests reach the encoding-poll phase, which is what's under test.
vi.mock("tus-js-client", () => ({
  Upload: class {
    constructor(
      _file: File,
      private opts: { onSuccess: () => void },
    ) {}
    start() {
      this.opts.onSuccess();
    }
  },
}));

// jsdom loads no media: a <video> fires neither `loadedmetadata` nor `error`, so
// the real probe would hang the upload forever here. It lives in its own module
// precisely so it can be stubbed (D-199).
vi.mock("@/utils/probe-video-height", () => ({ probeVideoHeight: vi.fn(async () => 1080) }));

const CREATE_OK = {
  success: true,
  data: {
    videoId: "g",
    libraryId: 1,
    signature: "s",
    expiration: 1,
    hlsUrl: "https://vz-x.b-cdn.net/g/playlist.m3u8",
  },
};

/** Stub fetch: POST /create always succeeds; /status answers with `status`. */
function stubFetch(status: () => unknown) {
  const fetchMock = vi.fn(async (url: string) =>
    String(url).includes("/status") ? status() : { ok: true, json: async () => CREATE_OK },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderDialog(props: Partial<ComponentProps<typeof MediaSourceDialog>> = {}) {
  return renderWithProviders(
    <MediaSourceDialog
      mediaType="video"
      open
      onClose={vi.fn()}
      onSelect={vi.fn()}
      courseId="c1"
      {...props}
    />,
    { locale: "en" },
  );
}

function uploadAFile() {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, {
    target: { files: [new File(["x"], "clip.mp4", { type: "video/mp4" })] },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("MediaSourceDialog encoding poll (D-199)", () => {
  it("gives up with an error when the status route keeps failing", async () => {
    vi.useFakeTimers();
    stubFetch(() => ({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "boom" }),
    }));
    renderDialog();
    uploadAFile();

    // Three 3s poll ticks: the run of failures must end the loop, not spin on.
    await vi.advanceTimersByTimeAsync(9500);

    expect(
      screen.getByText("Couldn't check the processing status. Please try again."),
    ).toBeInTheDocument();
    // The dialog is usable again rather than locked behind a spinner forever.
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("resolves the encoded duration once Bunny finishes", async () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    stubFetch(() => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { status: 4, finished: true, failed: false, durationSec: 250 },
      }),
    }));
    renderDialog({ onSelect, onClose });
    uploadAFile();

    await vi.advanceTimersByTimeAsync(3500);

    expect(onSelect).toHaveBeenCalledWith({
      url: "https://vz-x.b-cdn.net/g/playlist.m3u8",
      bunnyVideoId: "g",
      durationSec: 250,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("stops immediately when Bunny reports a failed encode", async () => {
    vi.useFakeTimers();
    stubFetch(() => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { status: 5, finished: false, failed: true, durationSec: 0 },
      }),
    }));
    renderDialog();
    uploadAFile();

    await vi.advanceTimersByTimeAsync(3500);

    // A failed encode is terminal — no retries, no waiting out the deadline.
    expect(
      screen.getByText("Video processing failed. Please try another file."),
    ).toBeInTheDocument();
  });
});

describe("MediaSourceDialog link validation (D-199)", () => {
  it("refuses a video link that isn't a URL", async () => {
    const user = userEvent.setup();
    renderDialog();
    // ModernTabs renders a ToggleButtonGroup, so the tab itself is an
    // accessible "button", not a "tab" role.
    await user.click(screen.getByRole("button", { name: "Insert link" }));
    await user.type(screen.getByRole("textbox"), "hello");

    expect(screen.getByRole("button", { name: "Insert" })).toBeDisabled();
    expect(screen.getByText("URL is not valid.")).toBeInTheDocument();
  });

  it("accepts a real video URL", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("button", { name: "Insert link" }));
    await user.type(screen.getByRole("textbox"), "https://youtube.com/watch?v=abc");

    expect(screen.getByRole("button", { name: "Insert" })).toBeEnabled();
  });
});
