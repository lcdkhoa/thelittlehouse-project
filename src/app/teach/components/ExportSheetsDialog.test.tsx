import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { DEFAULT_EXPORT_SHEETS, EXPORT_SHEET_IDS } from "@/lib/export-sheets";
import ExportSheetsDialog, { EXPORT_SHEETS_STORAGE_KEY } from "./ExportSheetsDialog";

function checkbox(id: string): HTMLInputElement {
  return document.getElementById(`export-sheet-${id}`) as HTMLInputElement;
}

function renderDialog() {
  const onClose = vi.fn();
  const onExport = vi.fn();
  renderWithProviders(
    <ExportSheetsDialog open onClose={onClose} onExport={onExport} loading={false} />,
    { locale: "vi" },
  );
  return { onClose, onExport };
}

beforeEach(() => {
  localStorage.clear();
});

describe("ExportSheetsDialog", () => {
  it("lần đầu tích đúng 5 sheet mặc định", () => {
    renderDialog();
    for (const id of EXPORT_SHEET_IDS) {
      expect(checkbox(id).checked).toBe(DEFAULT_EXPORT_SHEETS.includes(id));
    }
  });

  it("nhớ lựa chọn lần trước từ localStorage", () => {
    localStorage.setItem(EXPORT_SHEETS_STORAGE_KEY, JSON.stringify(["gradebook", "submissions"]));
    renderDialog();
    expect(checkbox("gradebook").checked).toBe(true);
    expect(checkbox("submissions").checked).toBe(true);
    expect(checkbox("progress").checked).toBe(false);
  });

  it("id lạ trong localStorage bị bỏ", () => {
    localStorage.setItem(
      EXPORT_SHEETS_STORAGE_KEY,
      JSON.stringify(["gradebook", "bogus", "progress"]),
    );
    renderDialog();
    expect(checkbox("gradebook").checked).toBe(true);
    expect(checkbox("progress").checked).toBe(true);
    expect(checkbox("attempts").checked).toBe(false);
  });

  it("Chọn tất cả rồi Bỏ chọn", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Chọn tất cả" }));
    for (const id of EXPORT_SHEET_IDS) {
      expect(checkbox(id).checked).toBe(true);
    }
    fireEvent.click(screen.getByRole("button", { name: "Bỏ chọn" }));
    for (const id of EXPORT_SHEET_IDS) {
      expect(checkbox(id).checked).toBe(false);
    }
  });

  it("bấm Xuất khi rỗng ⇒ hiện lỗi, không gọi onExport, nút vẫn bấm được", () => {
    const { onExport } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ chọn" }));
    const submit = screen.getByRole("button", { name: "Xuất Excel" });
    expect(submit).not.toBeDisabled();
    fireEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent(/trang tính|noSheets/i);
    expect(onExport).not.toHaveBeenCalled();
    expect(checkbox("gradebook").checked).toBe(false);
  });

  it("tích submissions ⇒ hiện câu có thể chậm", () => {
    renderDialog();
    fireEvent.click(checkbox("submissions"));
    expect(
      screen.getByText(
        "Bài nộp và trang theo mục đọc nội dung từng bài — có thể mất vài chục giây.",
      ),
    ).toBeInTheDocument();
  });

  it("onExport nhận đúng thứ tự EXPORT_SHEET_IDS", () => {
    localStorage.setItem(
      EXPORT_SHEETS_STORAGE_KEY,
      JSON.stringify(["perItem", "gradebook", "submissions"]),
    );
    const { onExport } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Xuất Excel" }));
    expect(onExport).toHaveBeenCalledWith(["gradebook", "submissions", "perItem"]);
  });

  it("lưu lựa chọn vào localStorage khi xuất", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Chọn tất cả" }));
    fireEvent.click(screen.getByRole("button", { name: "Xuất Excel" }));
    expect(localStorage.getItem(EXPORT_SHEETS_STORAGE_KEY)).toBe(JSON.stringify(EXPORT_SHEET_IDS));
  });
});
