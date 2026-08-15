import { describe, expect, it } from "vitest";
import {
  DEFAULT_CLIP,
  factValue,
  LANDING_COPY,
  LANE_COLOR,
  LANES,
  type LandingLane,
} from "./content";

/** Bảng copy của bề mặt marketing (D-354 pha 5; hai làn từ D-387). */

const LOCALES = ["vi", "en"] as const;

/** Mọi chuỗi lá trong một nhánh copy, kèm đường dẫn để báo lỗi cho ra chỗ. */
function leaves(value: unknown, path = ""): { path: string; text: string }[] {
  if (typeof value === "string") return [{ path, text: value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => leaves(v, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  }
  return [];
}

/** Hình dạng khoá (không lấy giá trị) — để so hai ngôn ngữ với nhau. */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, shape(v)]),
    );
  }
  return typeof value;
}

describe("LANDING_COPY", () => {
  it("exposes a default mascot clip", () => {
    expect(DEFAULT_CLIP).toMatch(/\.webm$/);
  });

  it.each(LOCALES)("ships a complete %s copy set — no half-translated surface", (locale) => {
    const found = leaves(LANDING_COPY[locale]);
    expect(found.length).toBeGreaterThan(40);
    for (const { path, text } of found) {
      expect(text.trim(), `${locale}.${path} is empty`).not.toBe("");
    }
  });

  it("keeps both locales at exactly the same shape", () => {
    // Thêm một dòng copy mà quên bản dịch kia là cách phổ biến nhất để rò tiếng
    // Việt sang giao diện tiếng Anh. So cả cây, không chỉ khoá tầng một — copy
    // giờ lồng hai tầng (shared / teacher / student).
    expect(shape(LANDING_COPY.vi)).toEqual(shape(LANDING_COPY.en));
  });

  it("actually says something different in each language", () => {
    expect(LANDING_COPY.vi.teacher.ctaPrimary).not.toBe(LANDING_COPY.en.teacher.ctaPrimary);
    expect(LANDING_COPY.vi.student.headline).not.toBe(LANDING_COPY.en.student.headline);
  });

  it("leads with what the product does, not with a time-of-day greeting", () => {
    // Hero cũ mở bằng "Chào buổi sáng." — không nói gì với người lần đầu vào
    // trang. Đây là chốt chặn để không ai vô tình khôi phục nó.
    expect(LANDING_COPY.vi.teacher.headline).toContain("Lớp của thầy cô");
    expect(LANDING_COPY.en.teacher.headline.toLowerCase()).toContain("your class");
    expect(JSON.stringify(LANDING_COPY)).not.toMatch(/Chào buổi|Good morning/);
  });

  it.each(LOCALES)("gives %s a distinct door label per lane", (locale) => {
    // Hai cửa mà cùng nhãn thì công tắc vô nghĩa.
    const copy = LANDING_COPY[locale];
    expect(copy.teacher.door).not.toBe(copy.student.door);
  });

  it.each(LOCALES)("speaks to the student in the %s student lane, not to the teacher", (locale) => {
    // Cả lý do dải này tồn tại: làn học sinh phải nói với NGƯỜI HỌC. Nếu ai đó
    // copy-paste copy giáo viên sang thì test này đỏ.
    const copy = LANDING_COPY[locale];
    expect(copy.student.headline).not.toBe(copy.teacher.headline);
    expect(copy.student.eyebrow).not.toBe(copy.teacher.eyebrow);
    expect(copy.student.rooms.map((r) => r.title)).not.toEqual(
      copy.teacher.rooms.map((r) => r.title),
    );
  });

  it.each(LOCALES)("promises the %s student they never pay", (locale) => {
    // Ghi danh khoá công khai luôn miễn phí và ghế nằm trong gói của giáo viên
    // (api/courses/[id]/enroll/route.ts). Con số đầu của làn học sinh là 0.
    expect(LANDING_COPY[locale].student.facts[0].value).toMatch(/^0/);
  });

  it.each(LOCALES)("labels the three %s teacher numbers without baking the counts in", (locale) => {
    // Con số đến từ `landing-stats.ts` (đếm từ DB). Nếu nó nằm trong câu chữ thì
    // sửa dữ liệu không sửa được trang.
    //
    // Chỉ cấm CON SỐ ĐANG DÙNG (20 môn · 6 cấp · 15 học sinh) chứ không cấm mọi
    // chữ số — "khung GDPT 2018" là tên chương trình, không phải số liệu.
    const forbidden: Record<string, string> = {
      subjectCount: "20",
      levelCount: "6",
      freeStudentCap: "15",
    };
    for (const fact of LANDING_COPY[locale].teacher.facts) {
      expect(fact.statKey, "a teacher number must come from the DB").toBeTruthy();
      const banned = forbidden[fact.statKey as string];
      expect(fact.label, `${locale}.${fact.statKey} hardcodes "${banned}"`).not.toMatch(
        new RegExp(`(^|\\D)${banned}(\\D|$)`),
      );
    }
  });

  it.each(LOCALES)("asks %s 'which class does this fit' only on the teacher lane", (locale) => {
    // Câu hỏi đó chỉ người cân nhắc MỞ LỚP mới hỏi; học sinh đi theo link thầy
    // cô gửi chứ không chọn nền tảng. Kiểu tuỳ chọn giữ quyết định này, test
    // này chốt nó lại.
    const copy = LANDING_COPY[locale];
    expect(copy.teacher.fits?.items).toHaveLength(4);
    expect(copy.student.fits).toBeUndefined();
  });

  it.each(LOCALES)("gives every %s audience card something to say", (locale) => {
    for (const fit of LANDING_COPY[locale].teacher.fits?.items ?? []) {
      expect(fit.points.length).toBeGreaterThan(0);
    }
  });

  it.each(LOCALES)("keeps the %s footer columns non-empty", (locale) => {
    const columns = LANDING_COPY[locale].shared.footerColumns;
    expect(columns.length).toBeGreaterThan(0);
    for (const column of columns) expect(column.links.length).toBeGreaterThan(0);
  });

  it.each(LOCALES)("gives every %s lane the same number of facts and rooms", (locale) => {
    // Hero dựng lưới ba cột và các phòng dựng lưới 2×2; lệch số ô thì một làn
    // thủng lưới.
    for (const lane of LANES) {
      expect(LANDING_COPY[locale][lane].facts).toHaveLength(3);
      expect(LANDING_COPY[locale][lane].rooms).toHaveLength(4);
    }
  });
});

describe("LANE_COLOR", () => {
  it("keeps the two lanes on two different brand colours", () => {
    expect(LANE_COLOR.teacher).toBe("primary");
    expect(LANE_COLOR.student).toBe("secondary");
  });

  it("covers every lane", () => {
    for (const lane of LANES) expect(LANE_COLOR[lane]).toBeTruthy();
  });
});

describe("factValue", () => {
  const stats = { subjectCount: 31, levelCount: 6, freeStudentCap: 15 };

  it("reads a counted number out of the stats, not out of the copy", () => {
    expect(factValue({ statKey: "subjectCount", label: "" }, stats)).toBe("31");
  });

  it("prefers the stat over a value left behind on the same entry", () => {
    expect(factValue({ statKey: "levelCount", value: "999", label: "" }, stats)).toBe("6");
  });

  it("uses the fixed value when the fact is not counted", () => {
    expect(factValue({ value: "0đ", label: "" }, stats)).toBe("0đ");
  });

  it("stays silent instead of printing undefined when copy gives neither", () => {
    expect(factValue({ label: "" }, stats)).toBe("");
  });

  it.each(["teacher", "student"] as LandingLane[])(
    "resolves every real %s fact to something printable",
    (lane) => {
      for (const fact of LANDING_COPY.vi[lane].facts) {
        expect(factValue(fact, stats)).not.toBe("");
      }
    },
  );
});
