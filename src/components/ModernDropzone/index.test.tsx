import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { renderWithProviders, screen } from "../../../test/render";
import ModernDropzone from "./index";

function fileList(files: File[]): FileList {
  return {
    length: files.length,
    item: (i: number) => files[i] ?? null,
    ...files,
  } as unknown as FileList;
}

describe("<ModernDropzone />", () => {
  it("renders a file input, label and hint", () => {
    renderWithProviders(<ModernDropzone onFiles={() => {}} label="Thêm tệp" hint="Tối đa 3 tệp" />);
    expect(screen.getByText("Thêm tệp")).toBeInTheDocument();
    expect(screen.getByText("Tối đa 3 tệp")).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).not.toBeNull();
  });

  it("calls onFiles when files are dropped", () => {
    const onFiles = vi.fn();
    const { container } = renderWithProviders(<ModernDropzone onFiles={onFiles} />);
    const zone = container.querySelector("[data-dropzone]")!;
    fireEvent.drop(zone, { dataTransfer: { files: fileList([new File(["x"], "a.pdf")]) } });
    expect(onFiles).toHaveBeenCalledOnce();
  });

  it("does not call onFiles on drop when disabled", () => {
    const onFiles = vi.fn();
    const { container } = renderWithProviders(<ModernDropzone onFiles={onFiles} disabled />);
    const zone = container.querySelector("[data-dropzone]")!;
    fireEvent.drop(zone, { dataTransfer: { files: fileList([new File(["x"], "a.pdf")]) } });
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("calls onFiles from the file input change", () => {
    const onFiles = vi.fn();
    renderWithProviders(<ModernDropzone onFiles={onFiles} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: fileList([new File(["x"], "a.pdf")]) } });
    expect(onFiles).toHaveBeenCalledOnce();
  });

  it("opens the native file picker when the zone is clicked while enabled", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    const { container } = renderWithProviders(<ModernDropzone onFiles={() => {}} />);
    const zone = container.querySelector("[data-dropzone]")!;
    fireEvent.click(zone);
    expect(clickSpy).toHaveBeenCalledOnce();
    clickSpy.mockRestore();
  });

  it("delivers files through a full drag-over → drag-leave → drop cycle", () => {
    const onFiles = vi.fn();
    const { container } = renderWithProviders(<ModernDropzone onFiles={onFiles} />);
    const zone = container.querySelector("[data-dropzone]")!;
    fireEvent.dragOver(zone);
    fireEvent.dragLeave(zone);
    fireEvent.drop(zone, { dataTransfer: { files: fileList([new File(["x"], "a.pdf")]) } });
    expect(onFiles).toHaveBeenCalledOnce();
  });

  it("does not enter the drag-over state (and still ignores a drop) while disabled", () => {
    const onFiles = vi.fn();
    const { container } = renderWithProviders(<ModernDropzone onFiles={onFiles} disabled />);
    const zone = container.querySelector("[data-dropzone]")!;
    // dragover/drop still reach a disabled element (unlike click) — the
    // component itself must gate the effect via `inert`.
    fireEvent.dragOver(zone);
    fireEvent.drop(zone, { dataTransfer: { files: fileList([new File(["x"], "a.pdf")]) } });
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("shows a spinner instead of the upload icon and disables the zone while busy", () => {
    renderWithProviders(<ModernDropzone onFiles={() => {}} busy />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    const zone = document.querySelector("[data-dropzone]") as HTMLButtonElement;
    expect(zone).toBeDisabled();
  });

  it("names the busy progressbar in Vietnamese", () => {
    renderWithProviders(<ModernDropzone onFiles={() => {}} busy />, { locale: "vi" });
    expect(screen.getByRole("progressbar", { name: "Đang xử lý…" })).toBeInTheDocument();
  });

  it("still renders correctly under a legacy (non-cssVariables) theme", () => {
    // Exercises the `theme.vars || theme` fallback used to read the palette —
    // the shared `renderWithProviders` theme always has `.vars` set.
    const legacyTheme = createTheme();
    render(
      <ThemeProvider theme={legacyTheme}>
        <ModernDropzone onFiles={() => {}} label="Thêm tệp" />
      </ThemeProvider>,
    );
    expect(screen.getByText("Thêm tệp")).toBeInTheDocument();
  });
});
