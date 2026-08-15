import { describe, expect, it } from "vitest";
import { FOOTER_COPY, type FooterLinkId } from "./content";

/** Bảng copy của chân trang (D-390, tách khỏi Landing). */

const LOCALES = ["vi", "en"] as const;

describe("FOOTER_COPY", () => {
  it.each(LOCALES)("ships a complete %s copy set — no empty label", (locale) => {
    const copy = FOOTER_COPY[locale];
    for (const [key, value] of Object.entries(copy)) {
      if (typeof value === "string") expect(value.trim(), `${locale}.${key}`).not.toBe("");
    }
    expect(copy.columns.length).toBeGreaterThan(0);
    for (const column of copy.columns) {
      expect(column.heading.trim()).not.toBe("");
      expect(column.links.length).toBeGreaterThan(0);
      for (const link of column.links) expect(link.label.trim()).not.toBe("");
    }
  });

  it("keeps both locales at the same column and link structure", () => {
    // Một cột có ở bản này mà thiếu ở bản kia ⇒ hai ngôn ngữ điều hướng khác nhau.
    const shape = (locale: (typeof LOCALES)[number]) =>
      FOOTER_COPY[locale].columns.map((c) => c.links.map((l) => l.id));
    expect(shape("vi")).toEqual(shape("en"));
  });

  it("actually writes each language", () => {
    expect(FOOTER_COPY.vi.tagline).not.toBe(FOOTER_COPY.en.tagline);
    expect(FOOTER_COPY.vi.terms).not.toBe(FOOTER_COPY.en.terms);
  });

  it("never repeats a link id inside one column", () => {
    for (const locale of LOCALES) {
      for (const column of FOOTER_COPY[locale].columns) {
        const ids = column.links.map((l) => l.id);
        expect(new Set(ids).size, `${locale}.${column.heading}`).toBe(ids.length);
      }
    }
  });

  it("always offers the way in and the way to read the terms", () => {
    // Hai đường này là lý do chân trang tồn tại ở mọi trang: tạo tài khoản, và
    // đọc được điều khoản từ bất cứ đâu.
    const ids = new Set<FooterLinkId>(
      FOOTER_COPY.vi.columns.flatMap((c) => c.links.map((l) => l.id)),
    );
    expect(ids.has("signup")).toBe(true);
    expect(ids.has("login")).toBe(true);
  });
});
