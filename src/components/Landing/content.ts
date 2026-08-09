import type { Locale } from "@/contexts/LocaleContext";

/** Default mascot loop clip. */
export const DEFAULT_CLIP = "/clips/hi.webm";

// ── Copy ──────────────────────────────────────────────────────────────────────
// Bảng copy của bề mặt marketing (D-354 pha 5). Giữ ở đây chứ không ở
// `src/i18n/messages/*` vì đây là văn bản của MỘT component, và cả hai ngôn ngữ
// đứng cạnh nhau giúp không bao giờ ship một nửa bản dịch.
//
// Lời chào theo giờ + đồng hồ đã bị gỡ cùng với hero cũ: hero mới nói sản phẩm
// làm gì, còn "Chào buổi sáng" thì không nói gì với người lần đầu vào trang.

interface LandingStrings {
  /** Nhãn nhỏ trên tiêu đề. */
  eyebrow: string;
  /** Tiêu đề chính, tách hai vế để vế sau nhấn mạnh được. */
  headline: string;
  headlineEmphasis: string;
  subline: string;
  /** CTA chính — mở lớp (đăng ký). */
  ctaPrimary: string;
  /** CTA phụ — xem thư viện khoá học. */
  ctaSecondary: string;
  /** Nhãn ba con số; con số tự nó đến từ dữ liệu thật (`landing-stats.ts`). */
  statSubjects: string;
  statLevels: string;
  statFreeStudents: string;
  /** Nhãn của rãnh chương trên hero. */
  chapter: string;
  lessons: string;
  /** Dải giới thiệu có mascot, ngay dưới hero. */
  introTitle: string;
  introBody: string;
}

export const LANDING_COPY: Record<Locale, LandingStrings> = {
  en: {
    eyebrow: "For teachers running their own class",
    headline: "Your class,",
    headlineEmphasis: "on your own platform.",
    subline:
      "Write lessons, set tests, mark work and follow every student — all in one place. Students join with a link; there is nothing to install.",
    ctaPrimary: "Open a class for free",
    ctaSecondary: "Browse the course library",
    statSubjects: "subjects on the 2018 national curriculum",
    statLevels: "levels — primary school through working adults",
    statFreeStudents: "students free, no card needed",
    chapter: "Chapter",
    lessons: "lessons",
    introTitle: "A small house for your teaching",
    introBody:
      "Lessons, tests, marking and progress live under one roof — so you spend your evening teaching, not chasing spreadsheets.",
  },
  vi: {
    eyebrow: "Dành cho thầy cô tự mở lớp",
    headline: "Lớp của thầy cô,",
    headlineEmphasis: "trên nền tảng của thầy cô.",
    subline:
      "Soạn bài, ra đề, chấm điểm và theo dõi từng học sinh — trong một chỗ. Học sinh vào học bằng đường link, không cần cài gì.",
    ctaPrimary: "Mở lớp miễn phí",
    ctaSecondary: "Xem thư viện khoá học",
    statSubjects: "môn theo khung GDPT 2018",
    statLevels: "cấp — tiểu học đến người đi làm",
    statFreeStudents: "học sinh miễn phí, không cần thẻ",
    chapter: "Chương",
    lessons: "bài",
    introTitle: "Một ngôi nhà nhỏ cho việc dạy của thầy cô",
    introBody:
      "Bài giảng, đề kiểm tra, điểm số và tiến độ nằm chung một mái — để buổi tối của thầy cô dành cho việc dạy, không phải cho bảng tính.",
  },
};
