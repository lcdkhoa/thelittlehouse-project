import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { renderWithProviders, userEvent } from "../../../test/render";
import ImagePickerDialog from "./ImagePickerDialog";

/** jsdom's FileReader never fires for these stub files — stub the data URL out. */
function stubFileReader(result = "data:image/png;base64,AAA") {
  class FR {
    onload: ((ev: { target: { result: string } }) => void) | null = null;
    readAsDataURL() {
      this.onload?.({ target: { result } });
    }
  }
  vi.stubGlobal("FileReader", FR);
}

function imageFile(name = "anh.png", type = "image/png") {
  return new File(["x"], name, { type });
}

/** Stub POST /api/media/upload-image. */
function mockUpload(
  result: { ok?: boolean; success?: boolean; url?: string; error?: string } | "reject",
) {
  const fetchMock = vi.fn(async () => {
    if (result === "reject") throw new Error("offline");
    const { ok = true, success = true, url = "https://cdn/x.png", error } = result;
    return { ok, json: async () => ({ success, error, data: { url } }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderPicker(over: Partial<React.ComponentProps<typeof ImagePickerDialog>> = {}) {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  const view = renderWithProviders(
    <ImagePickerDialog open onClose={onClose} onSelect={onSelect} {...over} />,
  );
  return { onSelect, onClose, ...view };
}

/**
 * Choose a file through the hidden <input type="file">. Queried off `document`,
 * not the render container: ModernDialog portals its content into document.body.
 */
async function choose(file: File) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await userEvent.setup().upload(input, file);
  return input;
}

beforeEach(() => {
  vi.clearAllMocks();
  stubFileReader();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ImagePickerDialog — layout", () => {
  it("opens on the Upload tab with the dropzone and a disabled confirm", () => {
    renderPicker();

    expect(screen.getByText("Click to choose an image or drag and drop here")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Insert" })).toBeDisabled();
  });

  it("uses a custom confirm label when the caller supplies one", () => {
    renderPicker({ confirmLabel: "Chọn ảnh bìa" });

    expect(screen.getByRole("button", { name: "Chọn ảnh bìa" })).toBeInTheDocument();
  });

  it("hides the Library tab when showLibrary is false", () => {
    renderPicker({ showLibrary: false });

    expect(screen.getByRole("button", { name: /Upload/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Enter URL/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Library|Thư viện/i })).not.toBeInTheDocument();
  });

  it("hides the alt/caption fields unless withMeta is set", () => {
    renderPicker();

    expect(screen.queryByLabelText(/Alt/)).not.toBeInTheDocument();
  });

  it("collects alt and caption when withMeta is set", () => {
    renderPicker({ withMeta: true });

    expect(screen.getByLabelText(/Alt/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Caption/)).toBeInTheDocument();
  });
});

describe("ImagePickerDialog — choosing a file", () => {
  it("shows the file name and a preview once an image is chosen", async () => {
    renderPicker();

    await choose(imageFile());

    expect(await screen.findByText("anh.png")).toBeInTheDocument();
    expect(screen.getByAltText("preview")).toHaveAttribute("src", "data:image/png;base64,AAA");
    expect(screen.getByRole("button", { name: "Insert" })).toBeEnabled();
  });

  it("rejects a non-image file with an inline error", async () => {
    renderPicker();

    // Driven with fireEvent, not userEvent.upload: the latter enforces the
    // input's accept="image/*" and would drop the file before the component
    // sees it. `accept` is only a browser hint, so the guard must still hold.
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "tai-lieu.pdf", { type: "application/pdf" })] },
    });

    expect(await screen.findByText("Invalid file — please choose an image.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Insert" })).toBeDisabled();
  });

  it("clears the chosen file and its preview via the remove button", async () => {
    const user = userEvent.setup();
    renderPicker();
    await choose(imageFile());
    await screen.findByText("anh.png");

    // The only icon-button in the body is the file's remove (×).
    await user.click(
      screen.getAllByRole("button").find((b) => b.querySelector("svg[data-testid='CloseIcon']"))!,
    );

    expect(screen.queryByText("anh.png")).not.toBeInTheDocument();
    expect(screen.getByText("Click to choose an image or drag and drop here")).toBeInTheDocument();
  });
});

describe("ImagePickerDialog — drag and drop", () => {
  const dropzone = () =>
    screen.getByText("Click to choose an image or drag and drop here").parentElement!;

  it("accepts an image dropped onto the dropzone", async () => {
    renderPicker();
    const file = imageFile("keo-tha.png");

    fireEvent.drop(dropzone(), { dataTransfer: { files: [file] } });

    expect(await screen.findByText("keo-tha.png")).toBeInTheDocument();
  });

  it("rejects a dropped non-image", async () => {
    renderPicker();

    fireEvent.drop(dropzone(), {
      dataTransfer: { files: [new File(["x"], "a.zip", { type: "application/zip" })] },
    });

    expect(await screen.findByText("Invalid file — please choose an image.")).toBeInTheDocument();
  });

  it("ignores a drop that carries no file", () => {
    renderPicker();

    fireEvent.drop(dropzone(), { dataTransfer: { files: [] } });

    expect(screen.getByText("Click to choose an image or drag and drop here")).toBeInTheDocument();
  });

  it("survives dragOver/dragLeave without a file", () => {
    renderPicker();

    fireEvent.dragOver(dropzone());
    fireEvent.dragLeave(dropzone());

    expect(screen.getByText("Click to choose an image or drag and drop here")).toBeInTheDocument();
  });
});

describe("ImagePickerDialog — URL tab", () => {
  it("enables confirm and previews once a URL is typed", async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(screen.getByRole("button", { name: /Enter URL/ }));
    await user.type(screen.getByLabelText("Image URL"), "https://cdn/a.png");

    expect(screen.getByAltText("preview")).toHaveAttribute("src", "https://cdn/a.png");
    expect(screen.getByRole("button", { name: "Insert" })).toBeEnabled();
  });

  it("selects the trimmed URL without ever calling the upload API", async () => {
    const user = userEvent.setup();
    const fetchMock = mockUpload({});
    const { onSelect, onClose } = renderPicker();

    await user.click(screen.getByRole("button", { name: /Enter URL/ }));
    await user.type(screen.getByLabelText("Image URL"), "  https://cdn/a.png  ");
    await user.click(screen.getByRole("button", { name: "Insert" }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith({ url: "https://cdn/a.png", alt: "", caption: "" });
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps confirm disabled for a whitespace-only URL", async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(screen.getByRole("button", { name: /Enter URL/ }));
    await user.type(screen.getByLabelText("Image URL"), "   ");

    expect(screen.getByRole("button", { name: "Insert" })).toBeDisabled();
  });

  it("carries alt and caption through with the URL", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPicker({ withMeta: true });

    await user.click(screen.getByRole("button", { name: /Enter URL/ }));
    await user.type(screen.getByLabelText("Image URL"), "https://cdn/a.png");
    await user.type(screen.getByLabelText(/Alt/), "Sơ đồ");
    await user.type(screen.getByLabelText(/Caption/), "Hình 1");
    await user.click(screen.getByRole("button", { name: "Insert" }));

    expect(onSelect).toHaveBeenCalledWith({
      url: "https://cdn/a.png",
      alt: "Sơ đồ",
      caption: "Hình 1",
    });
  });
});

describe("ImagePickerDialog — uploading", () => {
  it("uploads the chosen file and selects the returned CDN url", async () => {
    const user = userEvent.setup();
    const fetchMock = mockUpload({ url: "https://cdn/uploaded.png" });
    const { onSelect, onClose } = renderPicker();
    await choose(imageFile());

    await user.click(screen.getByRole("button", { name: "Insert" }));

    await waitFor(() => expect(onSelect).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/media/upload-image",
      expect.objectContaining({ method: "POST" }),
    );
    expect(onSelect).toHaveBeenCalledWith({
      url: "https://cdn/uploaded.png",
      alt: "",
      caption: "",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("POSTs to a custom uploadEndpoint when provided (e.g. account avatar)", async () => {
    const user = userEvent.setup();
    const fetchMock = mockUpload({ url: "https://cdn/avatar.png" });
    const { onSelect } = renderPicker({ uploadEndpoint: "/api/account/avatar" });
    await choose(imageFile());

    await user.click(screen.getByRole("button", { name: "Insert" }));

    await waitFor(() => expect(onSelect).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/account/avatar",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("surfaces the server's error and stays open on a failed upload", async () => {
    const user = userEvent.setup();
    mockUpload({ ok: false, success: false, error: "Ảnh quá lớn" });
    const { onSelect, onClose } = renderPicker();
    await choose(imageFile());

    await user.click(screen.getByRole("button", { name: "Insert" }));

    expect(await screen.findByText("Ảnh quá lớn")).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("falls back to a generic message when the server gives no error text", async () => {
    const user = userEvent.setup();
    mockUpload({ ok: false, success: false });
    renderPicker();
    await choose(imageFile());

    await user.click(screen.getByRole("button", { name: "Insert" }));

    expect(await screen.findByText("Upload failed.")).toBeInTheDocument();
  });

  it("reports a network failure distinctly", async () => {
    const user = userEvent.setup();
    mockUpload("reject");
    const { onSelect } = renderPicker();
    await choose(imageFile());

    await user.click(screen.getByRole("button", { name: "Insert" }));

    expect(
      await screen.findByText("Upload failed — check your network connection."),
    ).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("ImagePickerDialog — cancel resets state", () => {
  it("closes and clears the chosen file so the next open starts fresh", async () => {
    const user = userEvent.setup();
    const { onClose, rerender, onSelect } = renderPicker();
    await choose(imageFile());
    await screen.findByText("anh.png");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();

    // Re-opening must not resurrect the previous pick.
    rerender(<ImagePickerDialog open onClose={onClose} onSelect={onSelect} />);

    expect(screen.queryByText("anh.png")).not.toBeInTheDocument();
    expect(screen.getByText("Click to choose an image or drag and drop here")).toBeInTheDocument();
  });
});
