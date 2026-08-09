import { describe, expect, it } from "vitest";
import { SUBJECT_ICON_BY_SLUG, SUBJECT_ICONS, subjectIcon } from "./subjectIcons";

/** 20 môn thật đang có trong DB (đọc ngày 2026-08-09, `Category.slug`). */
const REAL_SLUGS = [
  "toan",
  "vat-ly",
  "hoa-hoc",
  "sinh-hoc",
  "khtn",
  "tin-hoc",
  "cong-nghe",
  "ngu-van",
  "lich-su",
  "dia-ly",
  "gdkt-pl",
  "gdcd",
  "ky-nang-song",
  "huong-nghiep",
  "lien-mon",
  "am-nhac",
  "my-thuat",
  "the-chat",
  "tieng-anh",
  "ngoai-ngu-khac",
];

describe("subjectIcon", () => {
  it("covers every subject that actually exists", () => {
    for (const slug of REAL_SLUGS) {
      expect(subjectIcon(slug), `no icon for "${slug}"`).not.toBeNull();
    }
  });

  it("prefers the stored key over the slug default", () => {
    // Cột `Category.icon` là chỗ admin đè lên mặc định; nếu slug thắng thì cột
    // đó chỉ là trang trí.
    const bySlug = subjectIcon("toan");
    const byKey = subjectIcon("toan", "flask");
    expect(byKey).toBe(SUBJECT_ICONS.flask);
    expect(byKey).not.toBe(bySlug);
  });

  it("ignores a stored key the code no longer knows and falls back to the slug", () => {
    // Gỡ một icon khỏi code trong khi DB còn khoá cũ là chuyện sẽ xảy ra; không
    // được vì thế mà mất luôn icon của môn.
    expect(subjectIcon("hoa-hoc", "beaker-3000")).toBe(SUBJECT_ICONS.flask);
  });

  it("returns null — not a wrong default — for a subject it does not know", () => {
    expect(subjectIcon("mon-hoc-moi-tinh")).toBeNull();
    expect(subjectIcon(null)).toBeNull();
    expect(subjectIcon(undefined)).toBeNull();
    expect(subjectIcon("")).toBeNull();
  });

  it("never maps a slug to a key that has no component", () => {
    for (const [slug, key] of Object.entries(SUBJECT_ICON_BY_SLUG)) {
      expect(SUBJECT_ICONS[key], `"${slug}" → "${key}" has no component`).toBeDefined();
    }
  });

  it("keeps a stored key valid only if it is in the published set", () => {
    // Tập khoá hợp lệ cho `Category.icon` chính là các khoá của SUBJECT_ICONS —
    // đây là hợp đồng cho bất kỳ UI admin nào sau này.
    const keys = Object.keys(SUBJECT_ICONS);
    expect(keys.length).toBeGreaterThanOrEqual(18);
    for (const key of keys) {
      expect(key, "an icon key must be storable in Category.icon as-is").toMatch(
        /^[a-z][a-z0-9-]*$/,
      );
      expect(typeof SUBJECT_ICONS[key], `${key} is not a component`).toBe("function");
    }
  });

  it("gives physics and integrated science the same atom, on purpose", () => {
    expect(subjectIcon("vat-ly")).toBe(subjectIcon("khtn"));
    expect(subjectIcon("tieng-anh")).toBe(subjectIcon("ngoai-ngu-khac"));
  });

  it("does not hand two unrelated subjects the same glyph by accident", () => {
    // Trùng có chủ ý chỉ ở hai cặp trên. Ngoài ra mỗi môn một hình, nếu không
    // thì bộ icon không giúp phân biệt được gì.
    const used = REAL_SLUGS.map((s) => subjectIcon(s));
    expect(new Set(used).size).toBe(REAL_SLUGS.length - 2);
  });
});
