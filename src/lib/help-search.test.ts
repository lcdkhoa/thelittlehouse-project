import { describe, expect, it } from "vitest";
import { normalize, searchHelp } from "./help-search";
import type { HelpSearchEntry } from "./help-content";

const entries: HelpSearchEntry[] = [
  {
    locale: "vi",
    slug: "certificates",
    sectionId: "cap-chung-chi",
    groupTitle: "Chứng chỉ",
    sectionTitle: "Cấp chứng chỉ hoàn thành",
    text: "Học viên nhận chứng chỉ khi hoàn thành khóa học.",
  },
  {
    locale: "vi",
    slug: "billing",
    sectionId: "nang-cap",
    groupTitle: "Thanh toán",
    sectionTitle: "Nâng cấp gói",
    text: "Đăng nhập rồi mở trang nâng cấp để chọn gói Premium.",
  },
  {
    locale: "en",
    slug: "quiz",
    sectionId: "question-bank",
    groupTitle: "Quizzes",
    sectionTitle: "Shared question bank",
    text: "Import questions from a Word file.",
  },
];

describe("normalize", () => {
  it("folds Vietnamese diacritics and preserves length for index mapping", () => {
    expect(normalize("Chứng chỉ")).toBe("chung chi");
    expect(normalize("Chứng chỉ")).toHaveLength("Chứng chỉ".length);
  });

  it("folds đ to d — NFD leaves it undecomposed", () => {
    expect(normalize("Đăng nhập")).toBe("dang nhap");
  });
});

describe("searchHelp", () => {
  it("matches without diacritics", () => {
    const results = searchHelp(entries, "chung chi", "vi");
    expect(results.map((r) => r.sectionId)).toEqual(["cap-chung-chi"]);
  });

  it("matches with diacritics too", () => {
    expect(searchHelp(entries, "chứng chỉ", "vi")[0].sectionId).toBe("cap-chung-chi");
  });

  it("only searches the active locale", () => {
    expect(searchHelp(entries, "question", "vi")).toEqual([]);
    expect(searchHelp(entries, "question", "en")[0].sectionId).toBe("question-bank");
  });

  it("ranks a section-title match above a body-text match", () => {
    const results = searchHelp(entries, "nang cap", "vi");
    expect(results[0].sectionTitle).toBe("Nâng cấp gói");
  });

  it("returns a body snippet with the highlight range when the match is in the text", () => {
    const [result] = searchHelp(entries, "word file", "en");
    expect(result.snippet).toContain("Word file");
    expect(
      result.snippet.slice(
        result.highlight!.start,
        result.highlight!.start + result.highlight!.length,
      ),
    ).toBe("Word file");
  });

  it("has no highlight range when the match was in a title", () => {
    expect(searchHelp(entries, "shared", "en")[0].highlight).toBeNull();
  });

  it("returns nothing for a blank or one-character query", () => {
    expect(searchHelp(entries, "  ", "en")).toEqual([]);
    expect(searchHelp(entries, "q", "en")).toEqual([]);
  });

  it("caps the number of results", () => {
    expect(searchHelp(entries, "n", "vi", 1).length).toBeLessThanOrEqual(1);
  });

  it("keeps the highlight range non-negative and inside the snippet when the match is longer than the snippet window", () => {
    const longPhrase =
      "day la mot cau rat dai duoc su dung de kiem tra truong hop " +
      "chuoi khop dai hon ca cua so trich doan mac dinh cua ket qua tim kiem";
    expect(longPhrase.length).toBeGreaterThan(120);

    const longEntries: HelpSearchEntry[] = [
      {
        locale: "vi",
        slug: "long-match",
        sectionId: "long-match",
        groupTitle: "Nhóm dài",
        sectionTitle: "Tiêu đề khác",
        text: `Mở đầu. ${longPhrase} Kết thúc.`,
      },
    ];

    const [result] = searchHelp(longEntries, longPhrase, "vi");
    expect(result).toBeDefined();
    expect(result.highlight).not.toBeNull();
    const { start, length } = result.highlight!;
    expect(start).toBeGreaterThanOrEqual(0);
    expect(start + length).toBeLessThanOrEqual(result.snippet.length);

    const highlighted = result.snippet.slice(start, start + length);
    expect(longPhrase.startsWith(highlighted)).toBe(true);
    expect(highlighted.length).toBeGreaterThan(0);
  });

  it("matches and highlights correctly when the source text is in NFD (decomposed) form", () => {
    // Build the NFD (decomposed) form programmatically from a known NFC string — e.g.
    // "e" + U+0301 instead of the precomposed "é" — rather than hand-typing combining
    // marks, which is error-prone to eyeball correctly.
    const nfcText = "Chứng chỉ khi hoàn thành khóa học.";
    const nfdText = nfcText.normalize("NFD");
    expect(nfdText).not.toBe(nfcText);
    expect(nfdText.normalize("NFC")).toBe(nfcText);

    const nfdEntries: HelpSearchEntry[] = [
      {
        locale: "vi",
        slug: "nfd-entry",
        sectionId: "nfd-entry",
        groupTitle: "NFD group",
        sectionTitle: "NFD title",
        text: nfdText,
      },
    ];

    const results = searchHelp(nfdEntries, "chung chi", "vi");
    expect(results).toHaveLength(1);
    const [result] = results;
    expect(result.highlight).not.toBeNull();
    const { start, length } = result.highlight!;
    expect(start).toBeGreaterThanOrEqual(0);

    const highlighted = result.snippet.slice(start, start + length);
    // The matched text should fold (diacritic-insensitive) to the query.
    expect(normalize(highlighted)).toBe("chung chi");
  });
});
