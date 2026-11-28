import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { DEFAULT_EXPORT_SHEETS, EXPORT_SHEET_IDS } from "@/lib/export-sheets";
import ExportSheetsDialog, {
  EXPORT_SHEETS_STORAGE_KEY,
  finalModuleStorageKey,
} from "./ExportSheetsDialog";

function checkbox(id: string): HTMLInputElement {
  return document.getElementById(`export-sheet-${id}`) as HTMLInputElement;
}

function renderDialog(props: Partial<Parameters<typeof ExportSheetsDialog>[0]> = {}) {
  const onClose = vi.fn();
  const onExport = vi.fn();
  renderWithProviders(
    <ExportSheetsDialog open onClose={onClose} onExport={onExport} loading={false} {...props} />,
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
    expect(onExport).toHaveBeenCalledWith(["gradebook", "submissions", "perItem"], null);
  });

  it("lưu lựa chọn vào localStorage khi xuất", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Chọn tất cả" }));
    fireEvent.click(screen.getByRole("button", { name: "Xuất Excel" }));
    expect(localStorage.getItem(EXPORT_SHEETS_STORAGE_KEY)).toBe(JSON.stringify(EXPORT_SHEET_IDS));
  });

  describe("chọn module kiểm tra tổng kết (D-473)", () => {
    const modules = [
      { id: "m1", title: "Module 1" },
      { id: "m2", title: "Module 2 - Final Test" },
    ];

    it("ô chọn ẩn khi bỏ tích progress, hiện khi tích", () => {
      renderDialog({ modules, courseId: "c1" });
      expect(document.getElementById("export-final-module")).toBeInTheDocument();

      fireEvent.click(checkbox("progress"));
      expect(document.getElementById("export-final-module")).not.toBeInTheDocument();

      fireEvent.click(checkbox("progress"));
      expect(document.getElementById("export-final-module")).toBeInTheDocument();
    });

    it("chọn module rồi Xuất ⇒ onExport nhận id", () => {
      const { onExport } = renderDialog({ modules, courseId: "c1" });
      const combobox = screen.getByRole("combobox");
      fireEvent.mouseDown(combobox);
      fireEvent.click(screen.getByRole("option", { name: /Module 2/ }));
      fireEvent.click(screen.getByRole("button", { name: "Xuất Excel" }));
      expect(onExport).toHaveBeenCalledWith(expect.anything(), "m2");
    });

    it("bỏ tích progress ⇒ onExport nhận null", () => {
      const { onExport } = renderDialog({ modules, courseId: "c1" });
      const combobox = screen.getByRole("combobox");
      fireEvent.mouseDown(combobox);
      fireEvent.click(screen.getByRole("option", { name: /Module 2/ }));
      fireEvent.click(checkbox("progress"));
      fireEvent.click(screen.getByRole("button", { name: "Xuất Excel" }));
      expect(onExport).toHaveBeenCalledWith(expect.anything(), null);
    });

    it("lưu/đọc localStorage theo courseId (khoá khác không thấy)", () => {
      renderDialog({ modules, courseId: "c1" });
      const combobox = screen.getByRole("combobox");
      fireEvent.mouseDown(combobox);
      fireEvent.click(screen.getByRole("option", { name: /Module 2/ }));
      fireEvent.click(screen.getByRole("button", { name: "Xuất Excel" }));
      expect(localStorage.getItem("lh.gradebookExportFinalModule.c1")).toBe("m2");

      renderDialog({ modules, courseId: "c2" });
      const comboboxes = screen.getAllByRole("combobox");
      const comboboxC2 = comboboxes[comboboxes.length - 1];
      expect(comboboxC2).toHaveTextContent("Không tách");
    });

    it("id lưu không còn trong modules ⇒ 'Không tách'", () => {
      localStorage.setItem("lh.gradebookExportFinalModule.c1", "deleted-mod");
      renderDialog({ modules, courseId: "c1" });
      const combobox = screen.getByRole("combobox");
      expect(combobox).toHaveTextContent("Không tách");
    });

    it("1a. nhớ lựa chọn module đã lưu khi mở lại; bấm Xuất ⇒ onExport nhận đúng id", () => {
      localStorage.setItem(finalModuleStorageKey("c1"), "m2");
      const { onExport } = renderDialog({ modules, courseId: "c1" });
      const combobox = screen.getByRole("combobox");
      expect(combobox).toHaveTextContent("Module 2 - Final Test");

      fireEvent.click(screen.getByRole("button", { name: "Xuất Excel" }));
      expect(onExport).toHaveBeenCalledWith(expect.anything(), "m2");
    });

    it("1b. có id đã lưu, chọn 'Không tách', bấm Xuất ⇒ khoá storage bị xoá (removeItem)", () => {
      localStorage.setItem(finalModuleStorageKey("c1"), "m2");
      renderDialog({ modules, courseId: "c1" });
      const combobox = screen.getByRole("combobox");
      expect(combobox).toHaveTextContent("Module 2 - Final Test");

      fireEvent.mouseDown(combobox);
      fireEvent.click(screen.getByRole("option", { name: "Không tách" }));
      fireEvent.click(screen.getByRole("button", { name: "Xuất Excel" }));

      expect(localStorage.getItem(finalModuleStorageKey("c1"))).toBeNull();
    });

    it("modules rỗng ⇒ không có ô chọn", () => {
      renderDialog({ modules: [], courseId: "c1" });
      expect(document.getElementById("export-final-module")).not.toBeInTheDocument();
    });
  });
});
