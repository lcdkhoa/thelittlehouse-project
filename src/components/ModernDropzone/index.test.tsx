import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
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
    renderWithProviders(
      <ModernDropzone onFiles={() => {}} label="Thêm tệp" hint="Tối đa 3 tệp" />,
    );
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
});
