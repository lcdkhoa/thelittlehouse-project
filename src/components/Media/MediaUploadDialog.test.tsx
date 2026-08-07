import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, waitFor } from "../../../test/render";
import MediaUploadDialog from "./MediaUploadDialog";

const snackbar = { success: vi.fn(), error: vi.fn() };
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => snackbar,
}));

const uploadImageFile = vi.fn(async () => undefined);
const uploadAudioFile = vi.fn(async () => undefined);
const uploadVideoFile = vi.fn(async () => undefined);

vi.mock("./upload-helpers", () => ({
  IMAGE_ACCEPT: "image/*",
  AUDIO_ACCEPT: "audio/*",
  VIDEO_ACCEPT: "video/*",
  uploadImageFile: (...a: unknown[]) => uploadImageFile(...a),
  uploadAudioFile: (...a: unknown[]) => uploadAudioFile(...a),
  uploadVideoFile: (...a: unknown[]) => uploadVideoFile(...a),
}));

function file(name: string, size: number, type: string) {
  const f = new File([new Uint8Array(8)], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
}

function renderDialog(props: Partial<ComponentProps<typeof MediaUploadDialog>> = {}) {
  const onClose = props.onClose ?? vi.fn();
  const onUploaded = props.onUploaded ?? vi.fn();
  const result = renderWithProviders(
    <MediaUploadDialog
      open
      onClose={onClose}
      onUploaded={onUploaded}
      remainingBytes={10 * 1024 * 1024}
      isAdmin={false}
      {...props}
    />,
    { locale: "en" },
  );
  return { ...result, onClose, onUploaded };
}

function pick(files: File[]) {
  const el = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(el, { target: { files } });
}

function switchBulk() {
  fireEvent.click(screen.getByText(/Bulk \(audio/i));
}

beforeEach(() => {
  vi.clearAllMocks();
  uploadImageFile.mockResolvedValue(undefined);
  uploadAudioFile.mockResolvedValue(undefined);
  uploadVideoFile.mockResolvedValue(undefined);
});

describe("MediaUploadDialog", () => {
  it("single mode keeps only the first file even when FileList has many", () => {
    renderDialog();
    pick([file("a.png", 100, "image/png"), file("b.png", 100, "image/png")]);
    expect(screen.getByText("a.png")).toBeInTheDocument();
    expect(screen.queryByText("b.png")).not.toBeInTheDocument();
  });

  it("blocks upload when over quota for non-admin", () => {
    renderDialog({ remainingBytes: 50 });
    pick([file("big.png", 100, "image/png")]);
    expect(screen.getByText(/exceed your remaining storage/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
  });

  it("admin bypasses the client-side quota gate", () => {
    renderDialog({ remainingBytes: 50, isAdmin: true });
    pick([file("big.png", 100, "image/png")]);
    expect(screen.queryByText(/exceed your remaining storage/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload" })).not.toBeDisabled();
  });

  it("blocks oversized images (>5MB) and unsupported mime types", () => {
    const { unmount } = renderDialog({ remainingBytes: 100 * 1024 * 1024 });
    pick([file("huge.png", 6 * 1024 * 1024, "image/png")]);
    expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
    expect(screen.getByText(/5 MB or smaller/i)).toBeInTheDocument();
    unmount();

    renderDialog({ remainingBytes: 100 * 1024 * 1024 });
    pick([file("x.bin", 10, "application/octet-stream")]);
    expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
    expect(screen.getByText(/unsupported file type/i)).toBeInTheDocument();
  });

  it("bulk mode skips videos on upload while still uploading image/audio", async () => {
    const { onUploaded, onClose } = renderDialog({ remainingBytes: 50 * 1024 * 1024 });
    switchBulk();
    pick([
      file("a.png", 100, "image/png"),
      file("v.mp4", 200, "video/mp4"),
      file("b.mp3", 100, "audio/mpeg"),
    ]);
    expect(screen.getByText(/videos can only be uploaded one at a time/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    await waitFor(() => expect(onUploaded).toHaveBeenCalled());
    expect(uploadImageFile).toHaveBeenCalledTimes(1);
    expect(uploadAudioFile).toHaveBeenCalledTimes(1);
    expect(uploadVideoFile).not.toHaveBeenCalled();
    expect(snackbar.success).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  // D-347/D5: the button only swapped its label while an upload ran. Uploads are
  // the slowest action in the app, so this is exactly where feedback matters.
  it("spins beside the uploading label while files are going up", async () => {
    let release!: () => void;
    uploadImageFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ url: "/x.png" });
        }),
    );
    renderDialog({ remainingBytes: 50 * 1024 * 1024 });
    pick([file("a.png", 100, "image/png")]);
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));

    const btn = await screen.findByRole("button", { name: /Uploading/i });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    release();
  });

  it("partial failure reports via snackbar.error but still closes", async () => {
    uploadImageFile.mockRejectedValueOnce(new Error("boom"));
    const { onUploaded } = renderDialog({ remainingBytes: 50 * 1024 * 1024 });
    switchBulk();
    pick([file("a.png", 10, "image/png"), file("b.mp3", 10, "audio/mpeg")]);
    fireEvent.click(screen.getByRole("button", { name: "Upload" }));
    await waitFor(() => expect(snackbar.error).toHaveBeenCalled());
    expect(onUploaded).toHaveBeenCalled();
  });

  it("removeFile drops a row; Upload disabled with no files; Cancel closes when idle", () => {
    const { onClose } = renderDialog();
    expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
    pick([file("keep.png", 10, "image/png")]);
    fireEvent.click(screen.getByLabelText("Delete"));
    expect(screen.queryByText("keep.png")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("mode switch clears previously picked files", () => {
    renderDialog();
    pick([file("solo.png", 10, "image/png")]);
    expect(screen.getByText("solo.png")).toBeInTheDocument();
    switchBulk();
    expect(screen.queryByText("solo.png")).not.toBeInTheDocument();
  });
});
