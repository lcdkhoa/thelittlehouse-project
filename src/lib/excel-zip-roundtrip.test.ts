import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";

vi.mock("./prisma", () => ({ prisma: {} }));

import { applySheetStyling } from "./classroom-excel";

describe("exceljs zip roundtrip", () => {
  it("xlsx written by exceljs reads back with values, styling and frozen panes", async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Grades", {
      views: [{ state: "frozen", ySplit: 1, xSplit: 4 }],
    });

    sheet.addRow(["Mã", "Họ tên", "Lớp", "Email", "Điểm"]);
    sheet.addRow(["HS01", "Nguyễn Văn Ả", "10A1", "a@example.com", 9.5]);
    applySheetStyling(sheet);

    const buf = await wb.xlsx.writeBuffer();
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(buf);

    expect(back.worksheets.map((ws) => ws.name)).toEqual(["Grades"]);
    const readSheet = back.getWorksheet("Grades")!;
    expect(readSheet.getCell("B2").value).toBe("Nguyễn Văn Ả");
    expect(readSheet.getCell("E2").value).toBe(9.5);
    expect(readSheet.views[0]).toMatchObject({
      state: "frozen",
      ySplit: 1,
      xSplit: 4,
    });
    expect(readSheet.getRow(1).getCell(1).font?.bold).toBe(true);
    const fill = readSheet.getCell("A1").fill as ExcelJS.FillPattern;
    expect(fill.fgColor?.argb).toBe("FFF1F5F9");
  });
});
