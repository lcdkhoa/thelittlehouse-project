import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import {
  CELL_MAX,
  addResearchSheet,
  commonCells,
  finishSheet,
  mapLimit,
  quizSubmittedAt,
  splitItemCode,
  textCell,
  timeCell,
} from "./research-export-common";
import type { ResearchExportContext } from "./research-export-context";

vi.mock("./prisma", () => ({ prisma: {} }));

const CUT_SUFFIX = "…(đã cắt)";

describe("splitItemCode", () => {
  it('"1.4 Kế hoạch tự học" ⇒ code 1.4, name "Kế hoạch tự học"', () => {
    expect(splitItemCode("1.4 Kế hoạch tự học")).toEqual({
      code: "1.4",
      name: "Kế hoạch tự học",
    });
  });

  it('"6.2. Chỉnh sửa theo góp ý" ⇒ code 6.2', () => {
    expect(splitItemCode("6.2. Chỉnh sửa theo góp ý")).toEqual({
      code: "6.2",
      name: "Chỉnh sửa theo góp ý",
    });
  });

  it("không có mã ⇒ code rỗng, name giữ nguyên", () => {
    expect(splitItemCode("KIỂM TRA NGẮN VÀ TỰ ĐÁNH GIÁ")).toEqual({
      code: "",
      name: "KIỂM TRA NGẮN VÀ TỰ ĐÁNH GIÁ",
    });
    expect(splitItemCode("Bài 7")).toEqual({ code: "", name: "Bài 7" });
  });

  it('"  3.1 – Video" ⇒ code 3.1, name Video', () => {
    expect(splitItemCode("  3.1 – Video")).toEqual({ code: "3.1", name: "Video" });
  });
});

describe("textCell", () => {
  it("null/undefined ⇒ chuỗi rỗng", () => {
    expect(textCell(null)).toBe("");
    expect(textCell(undefined)).toBe("");
  });

  it("chặn công thức Excel", () => {
    expect(textCell("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)");
  });

  it("cắt 40 000 ký tự còn đúng CELL_MAX, có hậu tố", () => {
    const out = textCell("a".repeat(40_000));
    expect(out.length).toBe(CELL_MAX);
    expect(out.endsWith(CUT_SUFFIX)).toBe(true);
    const body = out.slice(0, CELL_MAX - CUT_SUFFIX.length);
    expect(body).toBe("a".repeat(CELL_MAX - CUT_SUFFIX.length));
  });
});

describe("timeCell", () => {
  it("null ⇒ chuỗi rỗng (không phải '—')", () => {
    expect(timeCell(null)).toBe("");
    expect(timeCell(undefined)).toBe("");
  });

  it("ngày hợp lệ ⇒ giờ Việt Nam", () => {
    expect(timeCell(new Date("2026-09-01T10:00:00Z"))).toBe("01/09/2026 17:00");
  });
});

describe("quizSubmittedAt", () => {
  it("lượt thi: startedAt + durationSeconds", () => {
    const startedAt = new Date("2026-09-01T10:00:00Z");
    const createdAt = new Date("2026-09-01T12:00:00Z");
    expect(quizSubmittedAt({ startedAt, durationSeconds: 3600, createdAt })).toEqual(
      new Date(startedAt.getTime() + 3_600_000),
    );
  });

  it("lượt thường (không có startedAt) ⇒ createdAt", () => {
    const createdAt = new Date("2026-09-01T12:00:00Z");
    expect(quizSubmittedAt({ startedAt: null, durationSeconds: 600, createdAt })).toEqual(
      createdAt,
    );
  });

  it("thiếu durationSeconds ⇒ createdAt", () => {
    const startedAt = new Date("2026-09-01T10:00:00Z");
    const createdAt = new Date("2026-09-01T12:00:00Z");
    expect(quizSubmittedAt({ startedAt, durationSeconds: null, createdAt })).toEqual(createdAt);
  });
});

describe("commonCells", () => {
  const ctx = {
    classTitle: "Lớp Toán 10A",
    users: [
      { id: "u1", name: "Nguyễn Văn A" },
      { id: "u2", name: "=Bùi Thị B" },
    ],
    codeByUser: new Map([["u2", "12B2-08"]]),
    k: (key: string) => (key === "valueHS" ? "HS" : key),
  } as unknown as ResearchExportContext;

  it("mã HS rỗng khi học sinh chưa có mã", () => {
    expect(commonCells(ctx, "u1", 1)).toEqual(["", "Nguyễn Văn A", "Lớp Toán 10A", "HS", 1]);
  });

  it("đủ mã, tên bị chặn công thức", () => {
    expect(commonCells(ctx, "u2", 7)).toEqual(["12B2-08", "'=Bùi Thị B", "Lớp Toán 10A", "HS", 7]);
  });
});

describe("addResearchSheet / finishSheet", () => {
  it("thêm sheet với hàng tiêu đề, đóng băng 1 hàng 2 cột", () => {
    const wb = new ExcelJS.Workbook();
    const sheet = addResearchSheet(wb, "Danh-muc", ["Mã HS", "=Họ tên"]);
    sheet.addRow(["12B2-07", "Nguyễn Văn A"]);
    finishSheet(sheet);

    expect(wb.worksheets.map((w) => w.name)).toEqual(["Danh-muc"]);
    expect(sheet.getRow(1).getCell(1).value).toBe("Mã HS");
    expect(sheet.getRow(1).getCell(2).value).toBe("'=Họ tên");
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1, xSplit: 2 });
  });
});

describe("mapLimit", () => {
  it("không vượt quá 8 luồng và giữ nguyên thứ tự", async () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    const pending: (() => void)[] = [];
    let active = 0;
    let peak = 0;

    const promise = mapLimit(items, 8, (item) => {
      active += 1;
      peak = Math.max(peak, active);
      return new Promise<string>((resolve) => {
        pending.push(() => {
          active -= 1;
          resolve(`r${item}`);
        });
      });
    });

    // Let the pool fill up, then drain batch by batch.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(peak).toBe(8);
    while (pending.length > 0) {
      for (const release of pending.splice(0, pending.length)) release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const out = await promise;
    expect(out).toEqual(items.map((i) => `r${i}`));
    expect(peak).toBeLessThanOrEqual(8);
  });
});
