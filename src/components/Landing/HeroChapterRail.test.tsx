import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import HeroChapterRail, { type HeroRailData } from "./HeroChapterRail";

const data: HeroRailData = {
  courseSlug: "hoa-hoc-10",
  courseTitle: { vi: "Hoá học 10", en: "Chemistry 10" },
  moduleTitle: { vi: "Bảng tuần hoàn", en: "The periodic table" },
  moduleIndex: 3,
  lessonCount: 7,
  lessons: [
    {
      id: "l1",
      title: { vi: "Cấu tạo nguyên tử", en: "Atomic structure" },
      type: "VIDEO",
      durationMinutes: 8,
    },
    { id: "l2", title: "Số hiệu & khối lượng", type: "READING", durationMinutes: 6 },
    { id: "l3", title: "Chu kỳ và nhóm", type: "READING", durationMinutes: null },
    { id: "l4", title: "Kiểm tra 10 câu", type: "QUIZ", durationMinutes: 10 },
  ],
};

const renderRail = (d: HeroRailData | null, locale: "vi" | "en" = "vi") =>
  render(
    <LocaleProvider initialLocale={locale}>
      <HeroChapterRail
        data={d}
        chapterLabel={locale === "vi" ? "Chương" : "Chapter"}
        lessonsLabel={locale === "vi" ? "bài" : "lessons"}
      />
    </LocaleProvider>,
  );

describe("HeroChapterRail", () => {
  it("renders the real chapter with its lessons", () => {
    renderRail(data);
    expect(screen.getByText(/Chương 3 · Bảng tuần hoàn/)).toBeInTheDocument();
    expect(screen.getByText("Cấu tạo nguyên tử")).toBeInTheDocument();
    expect(screen.getByText("7 bài")).toBeInTheDocument();
  });

  it("renders nothing at all when the catalog has no course to show", () => {
    // Hero vẫn phải dựng được bằng chữ + ba con số. Một thẻ rỗng có viền là
    // trạng thái tệ hơn không có thẻ.
    const { container } = renderRail(null);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the chapter has no lessons yet", () => {
    const { container } = renderRail({ ...data, lessons: [], lessonCount: 0 });
    expect(container).toBeEmptyDOMElement();
  });

  it("resolves LocalizedString instead of indexing it", () => {
    // Index thẳng một `{vi,en}` sẽ in "[object Object]" — đây là bẫy repo-wide
    // mà `resolveLocale` tồn tại để chặn.
    renderRail(data, "en");
    expect(screen.getByText(/Chapter 3 · The periodic table/)).toBeInTheDocument();
    expect(screen.getByText("Atomic structure")).toBeInTheDocument();
    expect(screen.queryByText(/\[object Object\]/)).not.toBeInTheDocument();
  });

  it("keeps a plain-string title working alongside localized ones", () => {
    renderRail(data);
    expect(screen.getByText("Số hiệu & khối lượng")).toBeInTheDocument();
  });

  it("stays silent about a duration that was never set", () => {
    renderRail(data);
    expect(screen.getByText("8′")).toBeInTheDocument();
    expect(screen.queryByText(/null/)).not.toBeInTheDocument();
    expect(screen.queryByText("0′")).not.toBeInTheDocument();
  });

  it("links to the public course page, never into the player a guest cannot open", () => {
    renderRail(data);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/courses/hoa-hoc-10");
    expect(link.getAttribute("href")).not.toContain("/learn");
  });
});
