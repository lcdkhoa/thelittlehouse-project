import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiFilterParams,
  serializeFilters,
  parseFilters,
  countActiveFilters,
  isGroupActive,
  pruneInactiveFilters,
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

  // §6.2: giá trị lạ bị LỌC BỎ, không throw. Nhóm nào khai `options` thì
  // parseFilters phải đọc y như popup đọc — nếu không, badge sẽ đếm một giá trị
  // mà không chip nào sáng và server thì bỏ qua (đúng lỗi D-301 với overSeats).
  describe("giá trị ngoài options", () => {
    const WITH_OPTIONS = [
      {
        name: "visibility",
        type: "multiselect" as const,
        closedSet: true,
        options: [{ value: "PUBLIC" }, { value: "PRIVATE" }],
      },
      // Nhóm id/facet: có options nhưng KHÔNG closedSet — server không validate
      // được id nên một id lạ thực sự lọc ra 0 dòng, badge phải nói thật.
      {
        name: "category",
        type: "multiselect" as const,
        options: [{ value: "cat1" }],
      },
      { name: "created", type: "dateRange" as const },
    ];

    it("bỏ hẳn nhóm khi MỌI giá trị đều ngoài options — badge không được đếm", () => {
      const out = parseFilters(new URLSearchParams("visibility=DRAFT"), WITH_OPTIONS);
      expect("visibility" in out).toBe(false);
      expect(countActiveFilters(out, WITH_OPTIONS)).toBe(0);
    });

    it("giữ phần hợp lệ, lọc bỏ phần lạ", () => {
      const out = parseFilters(new URLSearchParams("visibility=PUBLIC,DRAFT"), WITH_OPTIONS);
      expect(out.visibility).toEqual(["PUBLIC"]);
    });

    it("nhóm không khai options (dateRange, id tự do) giữ nguyên giá trị", () => {
      const out = parseFilters(new URLSearchParams("created=7days"), WITH_OPTIONS);
      expect(out.created).toEqual(["7days"]);
    });

    it("nhóm multiselect không khai options vẫn giữ mọi giá trị", () => {
      const out = parseFilters(new URLSearchParams("status=BATKY"), CONFIG);
      expect(out.status).toEqual(["BATKY"]);
    });

    // Nếu lọc cả nhóm id thì thành lời nói dối NGƯỢC: badge 0 trong khi server
    // vẫn lọc theo id lạ ⇒ bảng trắng mà không có dấu hiệu nào đang lọc.
    it("nhóm id/facet (có options, KHÔNG closedSet) giữ nguyên id lạ — badge phải nói thật", () => {
      const out = parseFilters(new URLSearchParams("category=id-da-xoa"), WITH_OPTIONS);
      expect(out.category).toEqual(["id-da-xoa"]);
      expect(countActiveFilters(out, WITH_OPTIONS)).toBe(1);
    });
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

  // Bấm "Tuỳ chỉnh" mà chưa chọn ngày nào sinh ra ["custom", "", ""] —
  // `dateRangeFromValue` trả {} cho nó, tức KHÔNG lọc gì. Badge đếm nó là nói dối.
  it("nhóm ngày 'Tuỳ chỉnh' chưa có mốc nào KHÔNG được tính là đang lọc", () => {
    expect(countActiveFilters({ created: ["custom", "", ""] }, CONFIG)).toBe(0);
    expect(countActiveFilters({ created: ["custom"] }, CONFIG)).toBe(0);
  });

  it("nhóm ngày 'Tuỳ chỉnh' có ít nhất một mốc thì được tính", () => {
    expect(countActiveFilters({ created: ["custom", "2026-07-01", ""] }, CONFIG)).toBe(1);
    expect(countActiveFilters({ created: ["custom", "", "2026-07-15"] }, CONFIG)).toBe(1);
  });

  it("preset ngày thường vẫn được tính", () => {
    expect(countActiveFilters({ created: ["7days"] }, CONFIG)).toBe(1);
  });

  // Luật "custom" chỉ áp cho nhóm dateRange: một nhóm multiselect hoàn toàn có
  // thể có option tên "custom", và giá trị đó thì đang lọc thật.
  it("giá trị 'custom' của nhóm multiselect vẫn là đang lọc", () => {
    expect(countActiveFilters({ status: ["custom"] }, CONFIG)).toBe(1);
  });
});

describe("isGroupActive", () => {
  it("rỗng hoặc undefined → không lọc", () => {
    expect(isGroupActive(undefined)).toBe(false);
    expect(isGroupActive([])).toBe(false);
  });

  it("chỉ áp luật 'custom' khi được cho biết đây là nhóm ngày", () => {
    expect(isGroupActive(["custom", "", ""], true)).toBe(false);
    expect(isGroupActive(["custom", "", ""], false)).toBe(true);
  });

  it("khoảng trắng không tính là mốc ngày", () => {
    expect(isGroupActive(["custom", "  ", ""], true)).toBe(false);
  });
});

describe("pruneInactiveFilters", () => {
  it("bỏ hẳn nhóm ngày 'Tuỳ chỉnh' chưa có mốc", () => {
    expect(pruneInactiveFilters({ status: ["PAID"], created: ["custom", "", ""] }, CONFIG)).toEqual(
      {
        status: ["PAID"],
      },
    );
  });

  it("giữ nguyên nhóm đang lọc thật", () => {
    const values: FilterValues = { status: ["PAID"], created: ["custom", "2026-07-01", ""] };
    expect(pruneInactiveFilters(values, CONFIG)).toEqual(values);
  });

  it("bỏ cả nhóm mảng rỗng và undefined", () => {
    expect(pruneInactiveFilters({ status: [], seat: undefined }, CONFIG)).toEqual({});
  });
});

describe("serializeFilters — nhóm ngày rỗng", () => {
  it("KHÔNG sinh 'created=custom,,' cho nhóm ngày chưa có mốc", () => {
    expect(serializeFilters({ created: ["custom", "", ""] }, CONFIG)).toEqual({});
  });

  it("vẫn sinh param khi khoảng ngày có mốc", () => {
    expect(serializeFilters({ created: ["custom", "2026-07-01", ""] }, CONFIG)).toEqual({
      created: "custom,2026-07-01,",
    });
  });
});

describe("apiFilterParams", () => {
  // Neo đồng hồ: preset ngày tính theo "bây giờ" của máy chạy test.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 31, 15, 30, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("nhóm ngày KHÔNG BAO GIỜ ra dưới tên nhóm — nó thành from/to", () => {
    const out = apiFilterParams({ status: ["PAID"], created: ["7days"] }, CONFIG);
    expect(out.created).toBeUndefined();
    expect(out.status).toBe("PAID");
    // "7days" cố ý chỉ có mốc đầu (từ 7 ngày trước tới bây giờ).
    expect(out.from).toBe(new Date(2026, 6, 24, 0, 0, 0, 0).toISOString());
    expect(out.to).toBeUndefined();
  });

  it("khoảng tuỳ chỉnh có đủ hai đầu thì ra đủ from và to", () => {
    const out = apiFilterParams({ created: ["custom", "2026-07-01", "2026-07-05"] }, CONFIG);
    expect(out.from).toBe(new Date(2026, 6, 1, 0, 0, 0, 0).toISOString());
    expect(out.to).toBe(new Date(2026, 6, 5, 23, 59, 59, 999).toISOString());
  });

  it("bấm 'Tuỳ chỉnh' mà chưa chọn ngày ⇒ không sinh param nào", () => {
    expect(apiFilterParams({ created: ["custom", "", ""] }, CONFIG)).toEqual({});
  });

  it("bỏ qua nhóm ngày THỨ HAI thay vì để nó rò ra dưới tên nhóm", () => {
    const config = [...CONFIG, { name: "updated", type: "dateRange" as const }];
    const out = apiFilterParams({ created: ["today"], updated: ["7days"] }, config);
    expect(out.updated).toBeUndefined();
    expect(out.created).toBeUndefined();
    expect(out.from).toBe(new Date(2026, 6, 31, 0, 0, 0, 0).toISOString());
  });

  it("nhóm single vẫn ra param bình thường (unusedOnly=1)", () => {
    expect(apiFilterParams({ seat: ["1"] }, CONFIG)).toEqual({ seat: "1" });
  });

  it("không có nhóm ngày trong config thì không sinh from/to", () => {
    const config = [{ name: "status", type: "multiselect" as const }];
    expect(apiFilterParams({ status: ["PAID"] }, config)).toEqual({ status: "PAID" });
  });
});
