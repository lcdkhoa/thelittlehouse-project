import { describe, expect, it } from "vitest";
import { formatLegalDate } from "./format";
import { LEGAL_COPY, LEGAL_EFFECTIVE_DATE, type LegalDocument } from "./content";

/** Điều khoản dịch vụ + Chính sách bảo mật (D-388). */

const LOCALES = ["vi", "en"] as const;
const DOCS = ["terms", "privacy"] as const;

const doc = (locale: (typeof LOCALES)[number], key: (typeof DOCS)[number]): LegalDocument =>
  LEGAL_COPY[locale][key];

describe("LEGAL_COPY", () => {
  it.each(LOCALES)("ships a complete %s copy set — no empty clause", (locale) => {
    for (const key of DOCS) {
      const d = doc(locale, key);
      expect(d.title.trim()).not.toBe("");
      expect(d.intro.trim()).not.toBe("");
      for (const section of d.sections) {
        expect(section.heading.trim(), `${locale}.${key}.${section.number}`).not.toBe("");
        expect(section.paragraphs.length).toBeGreaterThan(0);
        for (const p of [...section.paragraphs, ...(section.bullets ?? [])]) {
          expect(p.trim(), `${locale}.${key}.${section.number}`).not.toBe("");
        }
      }
    }
  });

  it.each(DOCS)("keeps both locales of %s at the same clause structure", (key) => {
    // Một điều khoản có ở bản này mà thiếu ở bản kia là rủi ro PHÁP LÝ, không
    // phải lỗi hiển thị: hai bên đọc hai bản khác nhau rồi ký cùng một hợp đồng.
    const vi = doc("vi", key);
    const en = doc("en", key);
    expect(vi.sections.map((s) => s.number)).toEqual(en.sections.map((s) => s.number));
    expect(vi.sections.map((s) => s.paragraphs.length)).toEqual(
      en.sections.map((s) => s.paragraphs.length),
    );
    expect(vi.sections.map((s) => s.bullets?.length ?? 0)).toEqual(
      en.sections.map((s) => s.bullets?.length ?? 0),
    );
  });

  it.each(DOCS)("numbers the clauses of %s from 1 with no gaps", (key) => {
    // Số điều là thứ người ta dẫn chiếu khi tranh chấp; nhảy số hoặc trùng số
    // làm hỏng chính việc đó.
    for (const locale of LOCALES) {
      const numbers = doc(locale, key).sections.map((s) => s.number);
      expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    }
  });

  it("actually writes each language, rather than shipping one language twice", () => {
    expect(LEGAL_COPY.vi.terms.title).not.toBe(LEGAL_COPY.en.terms.title);
    expect(LEGAL_COPY.vi.privacy.intro).not.toBe(LEGAL_COPY.en.privacy.intro);
  });

  it("disclaims liability for teacher content in both languages", () => {
    // Đây là điều owner yêu cầu rõ (2026-08-15). Nếu ai đó viết lại điều khoản
    // và làm rơi mất nó, test này đỏ.
    const vi = JSON.stringify(LEGAL_COPY.vi.terms);
    const en = JSON.stringify(LEGAL_COPY.en.terms);
    expect(vi).toMatch(/KHÔNG chịu trách nhiệm về Nội dung của Giáo viên/);
    expect(en).toMatch(/NO liability for Teacher Content/);
  });

  it("says a certificate is not a state diploma, in both languages", () => {
    expect(JSON.stringify(LEGAL_COPY.vi.terms)).toMatch(/KHÔNG phải văn bằng/);
    expect(JSON.stringify(LEGAL_COPY.en.terms)).toMatch(/NOT a national diploma/);
  });

  it("promises learners pay the platform nothing, matching what the landing says", () => {
    expect(JSON.stringify(LEGAL_COPY.vi.terms)).toMatch(/Học viên không phải trả/);
    expect(JSON.stringify(LEGAL_COPY.en.terms)).toMatch(/Learners pay the platform nothing/);
  });

  it("discloses the 7-day grace period in clause 9 in both languages with matching paragraph counts", () => {
    const vi9 = LEGAL_COPY.vi.terms.sections.find((s) => s.number === 9);
    const en9 = LEGAL_COPY.en.terms.sections.find((s) => s.number === 9);
    expect(vi9).toBeDefined();
    expect(en9).toBeDefined();
    expect(vi9!.paragraphs.length).toBe(en9!.paragraphs.length);
    const viText = vi9!.paragraphs.join(" ");
    const enText = en9!.paragraphs.join(" ");
    expect(viText).toMatch(/ân hạn/);
    expect(viText).toMatch(/ngày thứ 7/);
    expect(enText).toMatch(/grace period/i);
  });

  it("bumps LEGAL_EFFECTIVE_DATE past 2026-08-15 for the D-472 update", () => {
    expect(LEGAL_EFFECTIVE_DATE).not.toBe("2026-08-15");
  });

  it("states that we do not sell personal data, in both languages", () => {
    expect(JSON.stringify(LEGAL_COPY.vi.privacy)).toMatch(/không bán dữ liệu cá nhân/i);
    expect(JSON.stringify(LEGAL_COPY.en.privacy)).toMatch(/do not sell personal data/i);
  });
});

describe("formatLegalDate", () => {
  it("writes the effective date the Vietnamese way", () => {
    expect(formatLegalDate("2026-08-15", "vi")).toMatch(/15/);
    expect(formatLegalDate("2026-08-15", "vi")).toMatch(/2026/);
  });

  it("writes the effective date the English way", () => {
    expect(formatLegalDate("2026-08-15", "en")).toMatch(/August/);
  });

  it("never shifts the date by a day, whatever timezone the reader sits in", () => {
    // `new Date("2026-08-15")` là nửa đêm UTC: máy ở múi giờ âm in ra ngày 14.
    // Ngày hiệu lực của một văn bản pháp lý không được đổi theo chỗ ngồi.
    for (const locale of LOCALES) {
      expect(formatLegalDate("2026-01-01", locale)).toMatch(/2026/);
      expect(formatLegalDate("2026-01-01", locale)).not.toMatch(/2025/);
    }
  });

  it("prints the raw string rather than an Invalid Date when given junk", () => {
    expect(formatLegalDate("khong-phai-ngay", "vi")).toBe("khong-phai-ngay");
    expect(formatLegalDate("", "en")).toBe("");
  });

  it("can format the real effective date the documents ship with", () => {
    expect(formatLegalDate(LEGAL_EFFECTIVE_DATE, "vi")).not.toBe(LEGAL_EFFECTIVE_DATE);
  });
});
