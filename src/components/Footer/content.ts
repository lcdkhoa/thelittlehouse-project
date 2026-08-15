import type { Locale } from "@/contexts/LocaleContext";

// ─── Copy của chân trang (D-390) ─────────────────────────────────────────────
// Tách khỏi `src/components/Landing/content.ts` khi chân trang thôi là của
// riêng landing và trở thành chrome của cả app (owner chốt 2026-08-15).
//
// Giữ ở đây chứ không ở `src/i18n/messages/*` vì cùng lý do với bảng copy của
// landing: đây là văn bản của MỘT bề mặt, và hai ngôn ngữ đứng cạnh nhau thì
// không bao giờ ship được một nửa bản dịch.

/**
 * Mỗi đường trong chân trang có một id; component giữ bảng id → href để đường
 * dẫn chỉ viết MỘT lần, không nhân đôi theo ngôn ngữ rồi lệch nhau.
 */
export type FooterLinkId =
  | "courses"
  | "pricing"
  | "signup"
  | "verify"
  | "help"
  | "helpTeacher"
  | "helpStudent"
  | "login"
  | "subscription";

export interface FooterStrings {
  tagline: string;
  contactLabel: string;
  /** Chú thích cho kênh mạng xã hội chưa có URL. */
  socialsSoon: string;
  columns: { heading: string; links: { id: FooterLinkId; label: string }[] }[];
  rights: string;
  terms: string;
  privacy: string;
}

export const FOOTER_COPY: Record<Locale, FooterStrings> = {
  en: {
    tagline:
      "A place for teachers to run their own class: write lessons, set tests, mark work and follow every student, all in one place.",
    contactLabel: "Contact",
    socialsSoon: "Coming soon",
    columns: [
      {
        heading: "Product",
        links: [
          { id: "courses", label: "Course library" },
          { id: "pricing", label: "Pricing" },
          { id: "signup", label: "Open a class for free" },
          { id: "verify", label: "Check a certificate" },
        ],
      },
      {
        heading: "Guides",
        links: [
          { id: "help", label: "Help centre" },
          { id: "helpTeacher", label: "Getting started — teachers" },
          { id: "helpStudent", label: "Getting started — students" },
        ],
      },
      {
        heading: "Account",
        links: [
          { id: "login", label: "Sign in" },
          { id: "signup", label: "Create an account" },
          { id: "subscription", label: "My plan" },
        ],
      },
    ],
    rights: "Ngôi Nhà Nhỏ",
    terms: "Terms of service",
    privacy: "Privacy policy",
  },
  vi: {
    tagline:
      "Nền tảng để thầy cô tự mở lớp: soạn bài, ra đề, chấm điểm và theo dõi từng học sinh trong một chỗ.",
    contactLabel: "Liên hệ",
    socialsSoon: "Sắp có",
    columns: [
      {
        heading: "Sản phẩm",
        links: [
          { id: "courses", label: "Thư viện khoá học" },
          { id: "pricing", label: "Bảng giá" },
          { id: "signup", label: "Mở lớp miễn phí" },
          { id: "verify", label: "Tra cứu chứng chỉ" },
        ],
      },
      {
        heading: "Hướng dẫn",
        links: [
          { id: "help", label: "Trung tâm hướng dẫn" },
          { id: "helpTeacher", label: "Bắt đầu — thầy cô" },
          { id: "helpStudent", label: "Bắt đầu — học sinh" },
        ],
      },
      {
        heading: "Tài khoản",
        links: [
          { id: "login", label: "Đăng nhập" },
          { id: "signup", label: "Tạo tài khoản" },
          { id: "subscription", label: "Gói của tôi" },
        ],
      },
    ],
    rights: "Ngôi Nhà Nhỏ",
    terms: "Điều khoản dịch vụ",
    privacy: "Chính sách bảo mật",
  },
};
