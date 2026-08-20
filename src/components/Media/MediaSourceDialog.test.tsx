import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, userEvent, waitFor } from "../../../test/render";
import MediaSourceDialog from "./MediaSourceDialog";

// The library picker fetches its own list on mount — stub it to a plain button
// so the "From library" tab renders without a network call.
vi.mock("./MediaLibraryPicker", () => ({
  default: ({ onPick }: { onPick: (v: unknown) => void }) => (
    <button
      type="button"
      onClick={() => onPick({ url: "https://lib/v.m3u8", bunnyVideoId: "lib1", durationSec: 42 })}
    >
      pick-library-video
    </button>
  ),
}));

// tus-js-client drives a real resumable XHR upload — stub it to succeed at once
// so these tests reach the encoding-poll phase, which is what's under test.
// Mutable so a test can flip it to reject with a non-Error value (branch:
// `e instanceof Error ? e.message : t(fallback)`), then reset it back.
const tusState = vi.hoisted(() => ({ mode: "success" as "success" | { error: unknown } }));
vi.mock("tus-js-client", () => ({
  Upload: class {
    constructor(
      _file: File,
      private opts: { onSuccess: () => void; onError: (e: unknown) => void },
    ) {}
    start() {
      if (tusState.mode === "success") this.opts.onSuccess();
      else this.opts.onError(tusState.mode.error);
    }
  },
}));

// jsdom loads no media: a <video> fires neither `loadedmetadata` nor `error`, so
// the real probe would hang the upload forever here. It lives in its own module
// precisely so it can be stubbed (D-199).
vi.mock("@/utils/probe-video-height", () => ({ probeVideoHeight: vi.fn(async () => 1080) }));
// jsdom không bắn `loadedmetadata`/`error` cho `<audio>` ⇒ phải chặn, nếu không mọi
// test upload audio treo (xem chú thích trong `probe-audio-duration.ts`).
vi.mock("@/utils/probe-audio-duration", () => ({ probeAudioDuration: vi.fn(async () => 30) }));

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
  tusState.mode = "success";
});

const POLL_INTERVAL_MS = 3000;
const POLL_DEADLINE_MS = 10 * 60 * 1000;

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
      assetId: null,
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

  it("audio: enables 'Use link' only for a direct audio file URL", () => {
    renderDialog({ mediaType: "audio" });
    fireEvent.click(screen.getByRole("button", { name: "Insert link" }));
    const box = screen.getByRole("textbox");

    // A valid http(s) URL that isn't an audio file is rejected (D-199 audio ext).
    fireEvent.change(box, { target: { value: "https://youtube.com/watch?v=abc" } });
    expect(screen.getByRole("button", { name: "Use link" })).toBeDisabled();
    expect(
      screen.getByText("Link must be a direct audio file (.mp3, .m4a, .wav, .ogg)."),
    ).toBeInTheDocument();

    // A direct .wav (with a query string) passes.
    fireEvent.change(box, { target: { value: "https://cdn.example.com/song.wav?token=1" } });
    expect(screen.getByRole("button", { name: "Use link" })).toBeEnabled();
  });

  it("inserts a pasted link (trimmed) and closes", () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    renderDialog({ onSelect, onClose });
    fireEvent.click(screen.getByRole("button", { name: "Insert link" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "  https://youtu.be/abc  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));

    expect(onSelect).toHaveBeenCalledWith({ url: "https://youtu.be/abc", bunnyVideoId: null });
    expect(onClose).toHaveBeenCalled();
  });
});

describe("MediaSourceDialog initial tab (D-195)", () => {
  it("opens on the Link tab with the value visible for a pasted external link", () => {
    renderDialog({ initialUrl: "https://youtu.be/abc" });
    expect(screen.getByRole("textbox")).toHaveValue("https://youtu.be/abc");
    expect(screen.getByRole("button", { name: "Insert" })).toBeEnabled();
  });

  it("opens on the Upload tab for an uploaded HLS (.m3u8) source", () => {
    renderDialog({ initialUrl: "https://vz-x.b-cdn.net/g/playlist.m3u8" });
    // Upload tab active → the file upload button is present, no URL textbox.
    expect(screen.getByRole("button", { name: "Upload video" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});

describe("MediaSourceDialog library tab (D-195, video only)", () => {
  it("selects a reused library video and closes", () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    renderDialog({ onSelect, onClose });
    fireEvent.click(screen.getByRole("button", { name: "From library" }));
    fireEvent.click(screen.getByRole("button", { name: "pick-library-video" }));

    expect(onSelect).toHaveBeenCalledWith({
      url: "https://lib/v.m3u8",
      bunnyVideoId: "lib1",
      durationSec: 42,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("audio also exposes the library tab (D-246)", () => {
    renderDialog({ mediaType: "audio" });
    expect(screen.getByRole("button", { name: "From library" })).toBeInTheDocument();
  });
});

describe("MediaSourceDialog audio upload (D-192)", () => {
  it("uploads via the signed PUT then selects the public URL", async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    const fetchMock = vi.fn(
      async (url: string) =>
        String(url).includes("audio-upload-url")
          ? {
              ok: true,
              json: async () => ({
                success: true,
                data: {
                  uploadUrl: "https://put.example.com/a.mp3",
                  publicUrl: "https://pub.example.com/a.mp3",
                  assetId: "a1",
                },
              }),
            }
          : { ok: true }, // the storage PUT
    );
    vi.stubGlobal("fetch", fetchMock);

    renderDialog({ mediaType: "audio", onSelect, onClose });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.mp3", { type: "audio/mpeg" })] },
    });

    await waitFor(() =>
      expect(onSelect).toHaveBeenCalledWith({
        url: "https://pub.example.com/a.mp3",
        bunnyVideoId: null,
        assetId: "a1",
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("surfaces an error when the storage PUT fails", async () => {
    const fetchMock = vi.fn(
      async (url: string) =>
        String(url).includes("audio-upload-url")
          ? {
              ok: true,
              json: async () => ({
                success: true,
                data: { uploadUrl: "https://put", publicUrl: "https://pub/a.mp3", assetId: "a1" },
              }),
            }
          : { ok: false }, // PUT rejected
    );
    vi.stubGlobal("fetch", fetchMock);

    renderDialog({ mediaType: "audio" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.mp3", { type: "audio/mpeg" })] },
    });

    await waitFor(() => expect(screen.getByText("Upload failed")).toBeInTheDocument());
    // The dialog is usable again, not stuck in a busy state.
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });
});

describe("MediaSourceDialog video create failure", () => {
  it("shows the create error and re-enables the dialog", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      json: async () => ({ success: false, error: "quota exceeded" }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    renderDialog();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "clip.mp4", { type: "video/mp4" })] },
    });

    await waitFor(() => expect(screen.getByText("quota exceeded")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });
});

// ---------------------------------------------------------------------------
// Remaining reachable branches: the tab-sync effect's `open===false` leg, the
// poll loop's transient-error/still-processing/deadline legs, default
// courseId, missing-error-field fallback text, non-Error rejections, an
// empty file-input change, the busy-close guard, and a stale error persisting
// across a tab switch.
// ---------------------------------------------------------------------------

describe("MediaSourceDialog tab-sync effect (open=false)", () => {
  it("does nothing (dialog hidden) when mounted closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByText("Insert video")).not.toBeInTheDocument();
  });
});

describe("MediaSourceDialog encoding poll — extra branches", () => {
  it("keeps retrying through a status failure with no `.error` field, then a still-processing tick, then finishes without a numeric duration", async () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    let call = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (!String(url).includes("/status")) return { ok: true, json: async () => CREATE_OK };
      call += 1;
      if (call === 1) {
        // No `error` key at all: the `sj?.error ?? "..."` fallback branch.
        return { ok: false, json: async () => ({}) };
      }
      if (call === 2) {
        // Neither finished nor failed: the `sj.data?.finished` false branch,
        // looping for another tick.
        return {
          ok: true,
          json: async () => ({ success: true, data: { finished: false, failed: false } }),
        };
      }
      // Finished, but durationSec isn't a number: the ternary's null branch.
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: { finished: true, failed: false, durationSec: null },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderDialog({ onSelect });
    uploadAFile();

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3 + 500);

    expect(onSelect).toHaveBeenCalledWith({
      url: "https://vz-x.b-cdn.net/g/playlist.m3u8",
      bunnyVideoId: "g",
      durationSec: null,
      assetId: null,
    });
  });

  it("gives up once the poll deadline passes without the encode ever finishing or failing", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("/status")
        ? {
            ok: true,
            json: async () => ({ success: true, data: { finished: false, failed: false } }),
          }
        : { ok: true, json: async () => CREATE_OK },
    );
    vi.stubGlobal("fetch", fetchMock);
    renderDialog();
    uploadAFile();

    await vi.advanceTimersByTimeAsync(POLL_DEADLINE_MS + POLL_INTERVAL_MS);

    expect(
      screen.getByText(
        "The video is taking too long to process. Check back later or try uploading again.",
      ),
    ).toBeInTheDocument();
  }, 20000);
});

describe("MediaSourceDialog — default courseId", () => {
  it("sends courseId: null for a video upload when no courseId prop is given", async () => {
    // The create call (and its body) resolves via microtasks before the poll
    // loop's real setTimeout ever fires, so this doesn't need fake timers.
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("/status")
        ? {
            ok: true,
            json: async () => ({
              success: true,
              data: { finished: true, failed: false, durationSec: 1 },
            }),
          }
        : { ok: true, json: async () => CREATE_OK },
    );
    vi.stubGlobal("fetch", fetchMock);
    renderDialog({ courseId: undefined });
    uploadAFile();

    await waitFor(() => {
      const createCall = fetchMock.mock.calls.find((c) => String(c[0]).includes("/create"));
      expect(createCall).toBeTruthy();
    });
    const createCall = fetchMock.mock.calls.find((c) => String(c[0]).includes("/create"))!;
    const body = JSON.parse((createCall[1] as { body: string }).body);
    expect(body.courseId).toBeNull();
  });

  it("sends courseId: null for an audio upload when no courseId prop is given", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("audio-upload-url")
        ? {
            ok: true,
            json: async () => ({
              success: true,
              data: { uploadUrl: "https://put", publicUrl: "https://pub/a.mp3", assetId: "a1" },
            }),
          }
        : { ok: true },
    );
    vi.stubGlobal("fetch", fetchMock);
    renderDialog({ mediaType: "audio", courseId: undefined });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.mp3", { type: "audio/mpeg" })] },
    });

    await waitFor(() => {
      const createCall = fetchMock.mock.calls.find((c) =>
        String(c[0]).includes("audio-upload-url"),
      );
      expect(createCall).toBeTruthy();
    });
    const createCall = fetchMock.mock.calls.find((c) => String(c[0]).includes("audio-upload-url"))!;
    const body = JSON.parse((createCall[1] as { body: string }).body);
    expect(body.courseId).toBeNull();
  });
});

describe("MediaSourceDialog — error fallback text when the server omits `error`", () => {
  it("shows the default video upload error", async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, json: async () => ({ success: false }) }));
    vi.stubGlobal("fetch", fetchMock);
    renderDialog();
    uploadAFile();
    await waitFor(() =>
      expect(screen.getByText("Couldn't upload the video. Please try again.")).toBeInTheDocument(),
    );
  });

  it("shows the default audio upload error", async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, json: async () => ({ success: false }) }));
    vi.stubGlobal("fetch", fetchMock);
    renderDialog({ mediaType: "audio" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.mp3", { type: "audio/mpeg" })] },
    });
    await waitFor(() => expect(screen.getByText("Upload failed")).toBeInTheDocument());
  });
});

describe("MediaSourceDialog — non-Error rejections fall back to the generic message", () => {
  it("video: tus rejecting with a plain string still shows the translated fallback", async () => {
    tusState.mode = { error: "network hiccup" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => CREATE_OK })),
    );
    renderDialog();
    uploadAFile();
    await waitFor(() =>
      expect(screen.getByText("Couldn't upload the video. Please try again.")).toBeInTheDocument(),
    );
  });

  it("audio: a thrown non-Error value still shows the translated fallback", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("audio-upload-url")
        ? {
            ok: true,
            json: () => {
              throw "boom";
            },
          }
        : { ok: true },
    );
    vi.stubGlobal("fetch", fetchMock);
    renderDialog({ mediaType: "audio" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.mp3", { type: "audio/mpeg" })] },
    });
    await waitFor(() =>
      expect(screen.getByText("Couldn't upload the audio. Please try again.")).toBeInTheDocument(),
    );
  });
});

describe("MediaSourceDialog — empty file-input change", () => {
  it("does nothing when the change event carries no file", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderDialog();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Upload video" })).toBeInTheDocument();
  });
});

describe("MediaSourceDialog — busy close guard", () => {
  it("ignores an Escape-triggered close while an upload is in progress", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    stubFetch(() => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { finished: true, failed: false, durationSec: 1 },
      }),
    }));
    renderDialog({ onClose });
    uploadAFile();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("MediaSourceDialog — error persists across a tab switch", () => {
  it("still shows the upload error after switching to the Link tab", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      json: async () => ({ success: false, error: "quota exceeded" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderDialog();
    uploadAFile();
    await waitFor(() => expect(screen.getByText("quota exceeded")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Insert link" }));
    expect(screen.getByText("quota exceeded")).toBeInTheDocument();
  });
});
