import { describe, expect, it } from "vitest";
import {
  serializeFilters,
  parseFilters,
  countActiveFilters,
  type FilterValues,
} from "./filter-params";

const CONFIG = [
  { name: "status", type: "multiselect" as const },
  { name: "seat", type: "single" as const },
  { name: "created", type: "dateRange" as const },
];

describe("serializeFilters", () => {
  it("nối nhiều giá trị bằng dấu phẩy", () => {
    expect(serializeFilters({ status: ["PENDING", "PAID"] })).toEqual({
      status: "PENDING,PAID",
    });
  });

  it("BỎ HẲN nhóm rỗng — không sinh 'status=' (mảng rỗng ⇒ Prisma khớp 0 dòng)", () => {
    expect(serializeFilters({ status: [] })).toEqual({});
    expect(serializeFilters({ status: undefined })).toEqual({});
  });

  it("giữ nguyên thứ tự giá trị người dùng chọn", () => {
    expect(serializeFilters({ status: ["PAID", "PENDING"] }).status).toBe("PAID,PENDING");
  });
});

describe("parseFilters", () => {
  it("tách CSV thành mảng", () => {
    const out = parseFilters(new URLSearchParams("status=PENDING,PAID"), CONFIG);
    expect(out.status).toEqual(["PENDING", "PAID"]);
  });

  it("URL cũ một giá trị vẫn chạy — tương thích ngược", () => {
    const out = parseFilters(new URLSearchParams("status=PENDING"), CONFIG);
    expect(out.status).toEqual(["PENDING"]);
  });

  it("chuỗi rỗng ⇒ KHÔNG có khoá (không phải mảng rỗng)", () => {
    const out = parseFilters(new URLSearchParams("status="), CONFIG);
    expect("status" in out).toBe(false);
  });

  it("bỏ qua param không có trong config", () => {
    const out = parseFilters(new URLSearchParams("khongCoTrongConfig=x"), CONFIG);
    expect(out).toEqual({});
  });

  it("nhóm 'single' chỉ giữ giá trị đầu dù URL nhồi nhiều", () => {
    const out = parseFilters(new URLSearchParams("seat=overSeats,linhTinh"), CONFIG);
    expect(out.seat).toEqual(["overSeats"]);
  });

  it("cắt khoảng trắng thừa và bỏ phần tử rỗng", () => {
    const out = parseFilters(new URLSearchParams("status=PENDING, ,PAID"), CONFIG);
    expect(out.status).toEqual(["PENDING", "PAID"]);
  });

  it("nhận cả object phẳng (searchParams của server component)", () => {
    const out = parseFilters({ status: "PAID" }, CONFIG);
    expect(out.status).toEqual(["PAID"]);
  });

  it("round-trip: serialize rồi parse cho lại giá trị ban đầu", () => {
    const original: FilterValues = { status: ["PENDING", "PAID"], seat: ["overSeats"] };
    const round = parseFilters(new URLSearchParams(serializeFilters(original)), CONFIG);
    expect(round).toEqual(original);
  });
});

describe("countActiveFilters", () => {
  it("đếm số NHÓM đang lọc, không phải số giá trị", () => {
    expect(countActiveFilters({ status: ["A", "B", "C"], seat: ["x"] })).toBe(2);
  });

  it("nhóm rỗng hoặc undefined không được tính", () => {
    expect(countActiveFilters({ status: [], seat: undefined })).toBe(0);
  });

  it("không có nhóm nào → 0", () => {
    expect(countActiveFilters({})).toBe(0);
  });
});
