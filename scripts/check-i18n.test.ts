import { describe, expect, it } from "vitest";
import {
  BANNED_VI_TERMS,
  bannedTerms,
  collectUsages,
  extractKeys,
  findBannedViViolations,
  findUnmappedKeys,
  resolveKey,
  scanCodeText,
  scanHelpHtml,
  shouldScanFile,
} from "./check-i18n";
import { vi as viCatalog } from "../src/i18n/messages/vi";

/**
 * `check-i18n.ts` là cổng chặn khoá i18n mồ côi. Nó vào CI được từ D-377, nên từ
 * giờ hành vi của nó là hợp đồng, không phải tiện ích chạy tay.
 *
 * Trước D-377 file này KHÔNG test được: phần quét chạy ở top level và gọi
 * `process.exit`, import vào là giết luôn worker. Đã tách thành `main()` + mấy hàm
 * thuần, `main()` chỉ chạy khi gọi trực tiếp bằng tsx.
 */
describe("shouldScanFile", () => {
  it("quét file nguồn .ts/.tsx", () => {
    expect(shouldScanFile("CourseCard.tsx")).toBe(true);
    expect(shouldScanFile("entitlements.ts")).toBe(true);
  });

  it("BỎ QUA file test — test dùng khoá giả với translator giả, không phải chữ người dùng thấy", () => {
    // `page-metadata.test.ts` truyền "nav.courses" vào một translator bịa
    // (`t: k => "T:" + k`); coi nó là khoá thiếu là báo động sai, và một báo động
    // sai đủ để cả cổng bị tắt đi.
    expect(shouldScanFile("page-metadata.test.ts")).toBe(false);
    expect(shouldScanFile("ProfileSection.test.tsx")).toBe(false);
  });

  it("bỏ qua file không phải TypeScript", () => {
    expect(shouldScanFile("style.css")).toBe(false);
    expect(shouldScanFile("teacher.html")).toBe(false);
    expect(shouldScanFile("icons-data.js")).toBe(false);
  });
});

describe("extractKeys", () => {
  it("bắt khoá dạng chuỗi trong t() và pageTitleFromKey()", () => {
    expect(extractKeys('const a = t("errors.generic");')).toEqual(["errors.generic"]);
    expect(extractKeys('pageTitleFromKey("courses.index.title")')).toEqual(["courses.index.title"]);
    expect(extractKeys("t('account.roleSwitch.changeRole')")).toEqual([
      "account.roleSwitch.changeRole",
    ]);
  });

  it("bỏ qua khoá động — không thể kiểm tĩnh, và đoán thì sinh báo động sai", () => {
    expect(extractKeys("t(`themes.names.${id}`)")).toEqual([]);
    expect(extractKeys("t(keyFromProps)")).toEqual([]);
  });

  it("không nhận chuỗi một tầng (phải có dấu chấm mới là khoá)", () => {
    expect(extractKeys('t("cancel")')).toEqual([]);
  });
});

describe("resolveKey", () => {
  it("trả về chuỗi khi khoá có thật", () => {
    expect(typeof resolveKey(viCatalog, "errors.generic")).toBe("string");
  });

  it("trả về undefined khi khoá không có", () => {
    expect(resolveKey(viCatalog, "errors.khongTonTai")).toBeUndefined();
  });

  it("nhánh giữa đường không phải object thì dừng, không ném", () => {
    expect(resolveKey(viCatalog, "errors.generic.sauNua")).toBeUndefined();
  });
});

describe("collectUsages", () => {
  // Chế độ hỏng tệ nhất của cổng này KHÔNG phải báo sai — mà là quét ra 0 khoá rồi
  // báo "✓ All keys resolve": regex vỡ, đổi đuôi file, đổi đường dẫn SRC đều dẫn
  // tới đó và không ai thấy gì. Ngưỡng dưới đây chặn đúng chuyện đó.
  it("quét ra hàng nghìn khoá thật — cổng im lặng không quét gì là vô dụng", () => {
    expect(collectUsages().size).toBeGreaterThan(1000);
  });

  it("không hàng nào rỗng file — mỗi khoá phải truy được về nơi dùng", () => {
    const empty = [...collectUsages().entries()].filter(([, files]) => files.length === 0);
    expect(empty).toEqual([]);
  });
});

describe("findUnmappedKeys — chính cái CI chặn", () => {
  it("toàn bộ src/ không còn khoá nào mồ côi ở vi hoặc en", () => {
    const missing = findUnmappedKeys();
    expect(
      missing.map((m) => `${m.key} (${m.files.join(", ")})`),
      "khoá i18n mồ côi ⇒ người dùng thấy chuỗi thô",
    ).toEqual([]);
  });
});

describe("bannedTerms (D-433)", () => {
  it("BANNED_VI_TERMS chứa các biểu thức cho từ cấm", () => {
    expect(BANNED_VI_TERMS.length).toBeGreaterThan(0);
  });

  it("bắt đúng các từ cấm độc lập", () => {
    expect(bannedTerms("Khóa học")).toContain("Khóa");
    expect(bannedTerms("Khoá học")).toEqual([]);
    expect(bannedTerms("Trợ giảng")).toContain("Trợ giảng");
    expect(bannedTerms("Học viên lớp")).toContain("Học viên");
    expect(bannedTerms("đồng giảng khóa mới")).toEqual(
      expect.arrayContaining(["đồng giảng", "khóa"]),
    );
    expect(bannedTerms("tinh thần Momentum")).toContain("Momentum");
  });

  it("bỏ qua biến chèn trong {...}", () => {
    expect(bannedTerms("dừng ở {module}")).toEqual([]);
    expect(bannedTerms("{modules} module")).toContain("module");
  });
});

describe("scanHelpHtml fixtures (D-433 review)", () => {
  it("bắt từ cấm trong khối <!-- meta ... --> (title-vi, description-vi)", () => {
    const html = `<!-- meta
title-vi: Khóa học mới
description-vi: Mô tả ngắn gọn
-->
<section data-locale="vi">
  <p>Nội dung sạch</p>
</section>`;
    const res = scanHelpHtml(html, "test.html");
    expect(res.violations.length).toBe(1);
    expect(res.violations[0].terms).toContain("Khóa");
    expect(res.violations[0].source).toContain("meta title-vi");
  });

  it("bắt từ cấm trong section data-locale='vi'", () => {
    const html = `<!-- meta
title-vi: Khoá học chuẩn
description-vi: Mô tả chuẩn
-->
<section class="help-section" id="intro" data-locale="vi">
  <p>Chào mừng Học viên mới tham gia.</p>
</section>`;
    const res = scanHelpHtml(html, "test.html");
    expect(res.violations.length).toBe(1);
    expect(res.violations[0].terms).toContain("Học viên");
  });

  it("bỏ qua từ cấm trong section data-locale='en'", () => {
    const html = `<!-- meta
title-vi: Khoá học chuẩn
description-vi: Mô tả chuẩn
-->
<section data-locale="vi">
  <p>Nội dung chuẩn không có từ cấm.</p>
</section>
<section data-locale="en">
  <p>This is a module for all enrolled learners and assistants.</p>
</section>`;
    const res = scanHelpHtml(html, "test.html");
    expect(res.violations).toEqual([]);
  });

  it("bỏ qua từ cấm nằm trong thuộc tính href, src, class, id", () => {
    const html = `<!-- meta
title-vi: Khoá học chuẩn
description-vi: Mô tả chuẩn
-->
<section data-locale="vi">
  <a href="/courses/khoa-hoc-1">Liên kết</a>
  <img src="/images/tro-giang.png" alt="Ảnh chân dung" />
  <div class="module-item" id="hoc-vien-card">Chữ hiển thị sạch.</div>
</section>`;
    const res = scanHelpHtml(html, "test.html");
    expect(res.violations).toEqual([]);
  });

  it("báo lỗi khi 0 section data-locale='vi' tồn tại trong file", () => {
    const html = `<!-- meta
title-vi: Khoá học chuẩn
description-vi: Mô tả chuẩn
-->
<section data-locale="en">
  <p>Only English section.</p>
</section>`;
    expect(() => scanHelpHtml(html, "test.html")).toThrow(/section data-locale="vi"/);
  });
});

describe("scanCodeText fixtures (D-433 cert & code scan)", () => {
  it("bắt từ cấm có dấu trong chuỗi mã nguồn", () => {
    const code = `const a = "Khóa học chất lượng";\nconst b = "Học viên xuất sắc";`;
    const res = scanCodeText(code, "sample.ts");
    expect(res.violations.length).toBe(2);
    expect(res.violations[0].terms).toContain("Khóa");
    expect(res.violations[1].terms).toContain("Học viên");
  });

  it("bỏ qua comment dòng đơn, khối comment và comment cuối dòng", () => {
    const code = `// Khóa học cũ\n/* Học viên lớp cũ */\nconst x = "Khoá học chuẩn"; // trợ giảng cũ`;
    const res = scanCodeText(code, "sample.ts");
    expect(res.violations).toEqual([]);
  });
});

describe("findBannedViViolations cổng trực tiếp", () => {
  it("quét đủ mọi nguồn (kèm chứng chỉ), số section help vi >= 15 và 0 vi phạm", () => {
    const res = findBannedViViolations();
    expect(res.stats.helpViSections).toBeGreaterThanOrEqual(15);
    expect(res.stats.helpFiles).toBe(15);
    expect(res.stats.emailFiles).toBeGreaterThan(0);
    expect(res.stats.certFiles).toBeGreaterThan(0);
    expect(res.stats.viCatalogStrings).toBeGreaterThan(1000);
    expect(res.violations).toEqual([]);
  });
});
