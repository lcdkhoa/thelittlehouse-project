import type { Locale } from "@/contexts/LocaleContext";
import type { LandingStats } from "@/lib/landing-stats";

/** Default mascot loop clip. */
export const DEFAULT_CLIP = "/clips/hi.webm";

// ── Hai làn ───────────────────────────────────────────────────────────────────
// Landing cũ chỉ nói với giáo viên; học sinh tới trang này không thấy gì về mình
// (D-387). Trang giờ giữ NGUYÊN một sản phẩm nhưng cho khách chọn phía để nhìn:
// `teacher` (người trả tiền) mặc định, `student` là cánh cửa còn lại.
//
// Công tắc KHÔNG chỉ đổi chữ. Ba chỗ đổi hẳn nội dung: thẻ bằng chứng ở hero
// (sổ điểm ↔ chương đang học), danh sách tính năng, và dải tiền — phía học sinh
// không có bảng giá vì học sinh không bao giờ trả tiền cho nền tảng
// (`api/courses/[id]/enroll/route.ts`: ghi danh khoá công khai luôn miễn phí;
// ghế chỉ bị tiêu khi giáo viên nhận học viên vào lớp MANAGED).
export type LandingLane = "teacher" | "student";

export const LANES: LandingLane[] = ["teacher", "student"];

/**
 * Màu nhấn của từng làn, theo tên khoá trong `theme.palette` — thông cho thầy cô,
 * son cho học sinh. Cả hai đã có sẵn trong bộ màu thương hiệu; đây KHÔNG phải màu
 * mới, và vì đọc qua palette nên nó vẫn đổi theo skin người dùng chọn (D-181).
 */
export const LANE_COLOR: Record<LandingLane, "primary" | "secondary"> = {
  teacher: "primary",
  student: "secondary",
};

// ── Copy ──────────────────────────────────────────────────────────────────────
// Bảng copy của bề mặt marketing (D-354 pha 5, mở rộng hai làn ở D-387). Giữ ở
// đây chứ không ở `src/i18n/messages/*` vì đây là văn bản của MỘT bề mặt, và cả
// hai ngôn ngữ đứng cạnh nhau giúp không bao giờ ship một nửa bản dịch.
//
// Lời chào theo giờ + đồng hồ đã bị gỡ cùng hero cũ: hero nói sản phẩm làm gì,
// còn "Chào buổi sáng" thì không nói gì với người lần đầu vào trang.

/** Một con số dưới hero. `statKey` ⇒ lấy từ DB; `value` ⇒ hằng số của làn đó. */
export interface LandingFact {
  /** Khoá trong `LandingStats`; có mặt thì con số đến từ DB, không viết cứng. */
  statKey?: keyof LandingStats;
  /** Con số cố định (làn học sinh: "0đ" / "1" / "2"). Bỏ qua nếu có `statKey`. */
  value?: string;
  label: string;
}

/**
 * Một kiểu lớp trong dải "Hợp với lớp nào?" (D-388). Mỗi ô phải bám vào năng lực
 * CÓ THẬT trong sản phẩm. Cố ý KHÔNG có ô "trường học" hay "doanh nghiệp": sản
 * phẩm không có khái niệm tổ chức, không có trang quản trị cấp trường — hứa thứ
 * đó là bán cái chưa dựng.
 */
export interface LandingFit {
  /** Khoá icon; component ánh xạ sang glyph. */
  icon: "teacher" | "school" | "group" | "certificate";
  title: string;
  /** Hai dòng: mỗi dòng một việc người đó làm được. */
  points: string[];
}

export interface LandingRoom {
  /** Nhãn nhỏ in hoa — nói việc đó thuộc nhóm nào. */
  tag: string;
  title: string;
  body: string;
}

interface LaneStrings {
  /** Nhãn trên công tắc hai cửa. */
  door: string;
  eyebrow: string;
  /** Tiêu đề chính, tách hai vế để vế sau nhấn mạnh được. */
  headline: string;
  headlineEmphasis: string;
  subline: string;
  ctaPrimary: string;
  ctaSecondary: string;
  facts: LandingFact[];
  /** Dòng chân thẻ bằng chứng bên phải hero. */
  proofFoot: string;
  roomsHeading: string;
  roomsSubheading: string;
  rooms: LandingRoom[];
  featuredSubheading: string;
  /**
   * Dải "Hợp với lớp nào?". CÓ CHỦ Ý là tuỳ chọn: chỉ làn giáo viên khai nó
   * (D-388). Câu hỏi "cái này có hợp với tôi không" chỉ người cân nhắc MỞ LỚP
   * mới hỏi — học sinh đi theo link thầy cô gửi, họ không chọn nền tảng. Kiểu
   * tuỳ chọn ở đây chính là chỗ ghi lại quyết định đó, không phải sự lười.
   */
  fits?: {
    heading: string;
    subheading: string;
    items: LandingFit[];
    /** Câu nhắc một số công cụ ở trên thuộc gói trả phí. */
    note: string;
  };
  moneyHeading: string;
  moneySubheading: string;
  closingHeading: string;
  closingBody: string;
  closingButton: string;
}

interface SharedStrings {
  /** `aria-label` của nhóm công tắc. */
  doorsLabel: string;
  /** Nhãn của rãnh chương trên hero. */
  chapter: string;
  lessons: string;
  /** Thẻ bằng chứng phía giáo viên — sổ điểm đang chấm. */
  gradebookClass: string;
  gradebookTitle: string;
  gradebookDue: string;
  gradebookGraded: string;
  gradebookWaiting: string;
  gradebookMissing: string;
  /** Dải chữ ký "một đường link, hai phía". */
  spineHeading: string;
  spineSubheading: string;
  spineTeacherTag: string;
  spineTeacherTitle: string;
  spineTeacherBody: string;
  /** Hai việc thầy cô làm ở phía mình — NHÃN HÀNH ĐỘNG, không phải dữ liệu lớp. */
  spineTeacherActions: string[];
  spineStudentTag: string;
  spineStudentTitle: string;
  spineStudentBody: string;
  spineTruths: { title: string; body: string }[];
  featuredHeading: string;
  featuredViewAll: string;
  /** Số ghế của một gói, lấy từ `max_active_students`. */
  planSeats: string;
  planFree: string;
  planPerMonth: string;
  planCompare: string;
  /** Chân trang (D-388). Nhãn ở đây, đường dẫn ở `LandingFooter` — một nơi. */
  footerTagline: string;
  footerContactLabel: string;
  footerSocialsSoon: string;
  footerColumns: { heading: string; links: { id: FooterLinkId; label: string }[] }[];
  footerRights: string;
  footerTerms: string;
  footerPrivacy: string;
}

/**
 * Mỗi đường trong chân trang có một id; `LandingFooter` giữ bảng id → href để
 * đường dẫn chỉ viết MỘT lần, không nhân đôi theo ngôn ngữ rồi lệch nhau.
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

export interface LandingStrings {
  shared: SharedStrings;
  teacher: LaneStrings;
  student: LaneStrings;
}

export const LANDING_COPY: Record<Locale, LandingStrings> = {
  en: {
    shared: {
      doorsLabel: "Choose your side",
      chapter: "Chapter",
      lessons: "lessons",
      gradebookClass: "Class 9A2 · Maths 9",
      gradebookTitle: "Assignment 3 · Simultaneous equations",
      gradebookDue: "due 20:00",
      gradebookGraded: "Marked 8.5",
      gradebookWaiting: "To mark",
      gradebookMissing: "Not handed in",
      spineHeading: "One link, two sides.",
      spineSubheading:
        "Teachers and students share one course but see it from two sides. You are standing on the lit side.",
      spineTeacherTag: "Teacher's side",
      spineTeacherTitle: "Build the course, then send the link",
      spineTeacherBody:
        "Write chapters and lessons, set the tests, open a class with a gradebook when you need to mark and take attendance.",
      spineTeacherActions: ["Open a class with a gradebook", "Admit students to the class"],
      spineStudentTag: "Student's side",
      spineStudentTitle: "Open the link, enrol, start",
      spineStudentBody:
        "Nothing to install, no class code to chase. Enrol and you are in; your progress saves itself.",
      spineTruths: [
        {
          title: "Enrolling on a public course is always free.",
          body: "Students start straight away — no teacher approval needed.",
        },
        {
          title: "A seat counts only inside a class with a gradebook.",
          body: "One seat is used when the teacher admits a student to that class.",
        },
        {
          title: "The money sits on the teacher's side.",
          body: "Students pay the platform nothing, in any class.",
        },
      ],
      featuredHeading: "Courses open now",
      featuredViewAll: "Browse all courses",
      planSeats: "student seats",
      planFree: "Free",
      planPerMonth: "/ month",
      planCompare: "Compare plans in detail",
      footerTagline:
        "A place for teachers to run their own class: write lessons, set tests, mark work and follow every student, all in one place.",
      footerContactLabel: "Contact",
      footerSocialsSoon: "Coming soon",
      footerColumns: [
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
      footerRights: "Ngôi Nhà Nhỏ",
      footerTerms: "Terms of service",
      footerPrivacy: "Privacy policy",
    },
    teacher: {
      door: "I teach",
      eyebrow: "For teachers running their own class",
      headline: "Your class,",
      headlineEmphasis: "on your own platform.",
      subline:
        "Write lessons, set tests, mark work and follow every student — all in one place. Students join with a link; there is nothing to install.",
      ctaPrimary: "Open a class for free",
      ctaSecondary: "Browse the course library",
      facts: [
        { statKey: "subjectCount", label: "subjects on the 2018 national curriculum" },
        { statKey: "levelCount", label: "levels — primary school through working adults" },
        { statKey: "freeStudentCap", label: "students free, no card needed" },
      ],
      proofFoot: "seats in use · Free plan",
      roomsHeading: "Enough kit for a real class.",
      roomsSubheading:
        "Not a marketing toolbox — this is what you reach for on a Tuesday night with 32 papers to mark.",
      rooms: [
        {
          tag: "Writing",
          title: "Block editor",
          body: "Text, images, video, tables and maths formulas — built into a lesson on one page, saved as you type.",
        },
        {
          tag: "Testing",
          title: "A question bank you reuse",
          body: "Write a question once, use it across courses. Shuffle papers, set a time limit, lock a chapter by password or schedule.",
        },
        {
          tag: "Marking",
          title: "Gradebook and rubrics",
          body: "Mark against criteria, send each student feedback, export the gradebook to CSV when the school asks.",
        },
        {
          tag: "Running it",
          title: "Classes, co-teachers, announcements",
          body: "Several classes on one course. Add a co-teacher, send an announcement, open a live session.",
        },
      ],
      featuredSubheading: "See how other teachers build a course before you build your first one.",
      fits: {
        heading: "Which class does this fit?",
        subheading: "The same kit, used differently by each kind of class.",
        items: [
          {
            icon: "teacher",
            title: "Teachers with their own students",
            points: [
              "Open your own class and send the link — nothing to install.",
              "Mark work and follow each student in one gradebook.",
            ],
          },
          {
            icon: "school",
            title: "Teachers at a school",
            points: [
              "Several classes on one course; open chapters on a schedule.",
              "Export the gradebook to CSV when the school asks for it.",
            ],
          },
          {
            icon: "group",
            title: "Small centres and teaching teams",
            points: [
              "Add a co-teacher to a course and share one question bank.",
              "Open a live session inside the course.",
            ],
          },
          {
            icon: "certificate",
            title: "Training working adults",
            points: [
              "Self-paced courses — learners start whenever they want.",
              "Finish and get a certificate with a QR code anyone can check.",
            ],
          },
        ],
        note: "Some of the tools above unlock on Premium and above — see the plans below.",
      },
      moneyHeading: "You pay for seats, not for viewers.",
      moneySubheading:
        "A course can be open to any number of viewers. A seat is used only when you admit a student to a class with a gradebook.",
      closingHeading: "Open your first class tonight.",
      closingBody:
        "Create an account, build one course, send the link to your students. No card, nothing to install.",
      closingButton: "Open a class for free",
    },
    student: {
      door: "I study",
      eyebrow: "For people who are studying",
      headline: "Your class is here.",
      headlineEmphasis: "Open the link and start.",
      subline:
        "Lessons, tests, marks and your own notes in one place. Nothing to install — a phone is enough.",
      ctaPrimary: "Find a course",
      ctaSecondary: "Create a free account",
      facts: [
        { value: "0₫", label: "students pay nothing, even in a class with a gradebook" },
        { value: "1", label: "account for every class you join" },
        { value: "2", label: "languages, Vietnamese and English, one tap apart" },
      ],
      proofFoot: "Open the link and study — the answer key shows as soon as it is marked.",
      roomsHeading: "Everything you need to finish what you started.",
      roomsSubheading:
        "Study, get tested, find out where you went wrong, and come away with something to show.",
      rooms: [
        {
          tag: "Study",
          title: "Lessons that answer back",
          body: "Video with questions in the middle of it, readings, discussion. Maths and chemistry render properly on the page.",
        },
        {
          tag: "Tests",
          title: "See where you went wrong",
          body: "Once it is marked you get the answer key for every question type — not just red on the answer you picked.",
        },
        {
          tag: "Progress",
          title: "Your own notes and highlights",
          body: "Highlight what matters, keep notes only you read, come back to exactly where you stopped.",
        },
        {
          tag: "Results",
          title: "A certificate anyone can check",
          body: "Finish the course and you get a certificate with a QR code — anyone can scan it and verify it.",
        },
      ],
      featuredSubheading: "Public courses — enrol and start, at no cost.",
      moneyHeading: "You do not pay a thing.",
      moneySubheading:
        "The platform charges the teachers who open classes, never the people learning.",
      closingHeading: "Start with the first lesson.",
      closingBody: "Pick a public course and study today. Free, and your progress is saved.",
      closingButton: "Browse the course library",
    },
  },
  vi: {
    shared: {
      doorsLabel: "Chọn phía của bạn",
      chapter: "Chương",
      lessons: "bài",
      gradebookClass: "Lớp 9A2 · Toán 9",
      gradebookTitle: "Bài tập 3 · Hệ phương trình",
      gradebookDue: "hạn 20:00",
      gradebookGraded: "Đã chấm 8,5",
      gradebookWaiting: "Chờ chấm",
      gradebookMissing: "Chưa nộp",
      spineHeading: "Một đường link, hai phía.",
      spineSubheading:
        "Thầy cô và học sinh dùng chung một khoá học, nhưng nhìn nó từ hai phía khác nhau. Bạn đang đứng ở phía sáng.",
      spineTeacherTag: "Phía thầy cô",
      spineTeacherTitle: "Dựng khoá, rồi gửi link đi",
      spineTeacherBody:
        "Soạn chương và bài, đặt đề kiểm tra, mở lớp có sổ điểm khi cần chấm và điểm danh.",
      spineTeacherActions: ["Mở lớp có sổ điểm", "Nhận học sinh vào lớp"],
      spineStudentTag: "Phía học sinh",
      spineStudentTitle: "Mở link, ghi danh, học ngay",
      spineStudentBody:
        "Không cài phần mềm, không mã lớp rắc rối. Ghi danh xong là vào học; tiến độ tự lưu.",
      spineTruths: [
        {
          title: "Ghi danh khoá học công khai luôn miễn phí.",
          body: "Học sinh vào học tự do ngay, không cần thầy cô duyệt.",
        },
        {
          title: "Ghế chỉ tính khi vào lớp có sổ điểm.",
          body: "Thầy cô nhận học sinh vào lớp thì mới dùng một ghế trong gói.",
        },
        {
          title: "Tiền nằm ở phía thầy cô.",
          body: "Học sinh không trả gì cho nền tảng, ở bất kỳ lớp nào.",
        },
      ],
      featuredHeading: "Khoá học đang mở",
      featuredViewAll: "Khám phá tất cả khoá học",
      planSeats: "ghế học sinh",
      planFree: "Miễn phí",
      planPerMonth: "/ tháng",
      planCompare: "So sánh chi tiết các gói",
      footerTagline:
        "Nền tảng để thầy cô tự mở lớp: soạn bài, ra đề, chấm điểm và theo dõi từng học sinh trong một chỗ.",
      footerContactLabel: "Liên hệ",
      footerSocialsSoon: "Sắp có",
      footerColumns: [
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
      footerRights: "Ngôi Nhà Nhỏ",
      footerTerms: "Điều khoản dịch vụ",
      footerPrivacy: "Chính sách bảo mật",
    },
    teacher: {
      door: "Tôi là giáo viên",
      eyebrow: "Dành cho thầy cô tự mở lớp",
      headline: "Lớp của thầy cô,",
      headlineEmphasis: "trên nền tảng của thầy cô.",
      subline:
        "Soạn bài, ra đề, chấm điểm và theo dõi từng học sinh — trong một chỗ. Học sinh vào học bằng đường link, không cần cài gì.",
      ctaPrimary: "Mở lớp miễn phí",
      ctaSecondary: "Xem thư viện khoá học",
      facts: [
        { statKey: "subjectCount", label: "môn theo khung GDPT 2018" },
        { statKey: "levelCount", label: "cấp — tiểu học đến người đi làm" },
        { statKey: "freeStudentCap", label: "học sinh miễn phí, không cần thẻ" },
      ],
      proofFoot: "ghế đang dùng · Gói Cơ bản",
      roomsHeading: "Đủ đồ nghề cho một lớp thật.",
      roomsSubheading:
        "Không phải bộ công cụ marketing — đây là những thứ thầy cô dùng vào tối thứ Ba khi phải chấm 32 bài.",
      rooms: [
        {
          tag: "Soạn bài",
          title: "Trình soạn theo khối",
          body: "Chữ, ảnh, video, bảng và công thức toán — xếp thành bài trong một trang, tự lưu.",
        },
        {
          tag: "Ra đề",
          title: "Ngân hàng câu hỏi dùng chung",
          body: "Viết một lần, dùng lại giữa các khoá. Trộn đề, đặt giờ làm bài, khoá chương bằng mật khẩu hoặc lịch.",
        },
        {
          tag: "Chấm bài",
          title: "Sổ điểm và rubric",
          body: "Chấm theo tiêu chí, trả phản hồi cho từng em, xuất sổ điểm ra CSV khi cần nộp trường.",
        },
        {
          tag: "Quản lớp",
          title: "Lớp, giáo viên phụ, thông báo",
          body: "Nhiều lớp trên cùng một khoá. Thêm giáo viên phụ, gửi thông báo, mở buổi học trực tiếp.",
        },
      ],
      featuredSubheading: "Xem thầy cô khác dựng khoá thế nào trước khi bạn dựng khoá đầu tiên.",
      fits: {
        heading: "Hợp với lớp nào?",
        subheading: "Cùng một bộ công cụ, nhưng mỗi kiểu lớp dùng nó theo một cách khác nhau.",
        items: [
          {
            icon: "teacher",
            title: "Thầy cô dạy thêm",
            points: [
              "Mở lớp riêng và gửi link cho học sinh — không cần cài gì.",
              "Chấm bài và theo dõi tiến độ từng em trong một sổ điểm.",
            ],
          },
          {
            icon: "school",
            title: "Thầy cô ở trường",
            points: [
              "Nhiều lớp trên cùng một khoá, mở chương theo lịch.",
              "Xuất sổ điểm ra CSV khi trường cần báo cáo.",
            ],
          },
          {
            icon: "group",
            title: "Nhóm thầy cô, trung tâm nhỏ",
            points: [
              "Thêm giáo viên phụ vào khoá, dùng chung ngân hàng câu hỏi.",
              "Mở buổi học trực tiếp ngay trong khoá.",
            ],
          },
          {
            icon: "certificate",
            title: "Dạy kỹ năng cho người đi làm",
            points: [
              "Khoá tự học — học viên vào bất cứ lúc nào, tiến độ tự lưu.",
              "Học xong có chứng chỉ mã QR, ai cũng quét kiểm chứng được.",
            ],
          },
        ],
        note: "Một số công cụ ở trên mở từ gói Nâng Cao trở lên — xem bảng giá bên dưới.",
      },
      moneyHeading: "Trả tiền theo số ghế, không theo số người xem.",
      moneySubheading:
        "Khoá học mở cho bao nhiêu người xem cũng được. Ghế chỉ bị dùng khi bạn nhận một học sinh vào lớp có sổ điểm.",
      closingHeading: "Mở lớp đầu tiên ngay tối nay.",
      closingBody:
        "Tạo tài khoản, dựng một khoá, gửi link cho học sinh. Không cần thẻ, không cần cài gì.",
      closingButton: "Mở lớp miễn phí",
    },
    student: {
      door: "Tôi là học sinh",
      eyebrow: "Dành cho người đang đi học",
      headline: "Lớp của bạn ở đây.",
      headlineEmphasis: "Mở link là vào học.",
      subline:
        "Bài giảng, đề kiểm tra, điểm và ghi chú của bạn nằm cùng một chỗ. Không cần cài gì — điện thoại cũng học được.",
      ctaPrimary: "Tìm khoá học",
      ctaSecondary: "Tạo tài khoản miễn phí",
      facts: [
        { value: "0đ", label: "học sinh luôn luôn miễn phí" },
        { value: "1", label: "một tài khoản dùng cho mọi khóa học" },
        { value: "2", label: "ngôn ngữ Việt – Anh, đổi bằng một chạm" },
      ],
      proofFoot: "Mở link là học được — chấm xong hiện luôn đáp án đúng.",
      roomsHeading: "Mọi thứ bạn cần để học cho tới nơi.",
      roomsSubheading: "Học, kiểm tra, biết mình sai ở đâu, rồi có thứ để mang đi khoe.",
      rooms: [
        {
          tag: "Học",
          title: "Bài học tương tác",
          body: "Video có câu hỏi chen giữa, bài đọc, thảo luận. Công thức toán và hoá hiện đúng ngay trên trang.",
        },
        {
          tag: "Kiểm tra",
          title: "Biết mình sai ở đâu",
          body: "Chấm xong là hiện đáp án đúng cho mọi dạng câu hỏi — không chỉ tô đỏ câu bạn chọn.",
        },
        {
          tag: "Theo dõi",
          title: "Tiến độ và ghi chú riêng",
          body: "Đánh dấu đoạn quan trọng, ghi chú riêng bạn đọc được, quay lại đúng chỗ đang dở.",
        },
        {
          tag: "Kết quả",
          title: "Chứng chỉ tra cứu được",
          body: "Học hết khoá thì nhận chứng chỉ có mã QR — người khác quét là kiểm chứng được.",
        },
      ],
      featuredSubheading: "Khoá công khai — ghi danh là học được ngay, không mất phí.",
      moneyHeading: "Bạn không phải trả đồng nào.",
      moneySubheading: "Nền tảng thu tiền của thầy cô mở lớp, không thu của người học.",
      closingHeading: "Bắt đầu từ bài học đầu tiên.",
      closingBody:
        "Chọn một khoá công khai và học ngay hôm nay. Miễn phí, và tiến độ của bạn được lưu lại.",
      closingButton: "Xem thư viện khoá học",
    },
  },
};

/**
 * Con số hiển thị cho một ô dưới hero. `statKey` ⇒ đếm từ DB (ba con số của làn
 * giáo viên phải đếm được — spec §4); không có thì dùng hằng số của làn đó.
 * Trả chuỗi rỗng khi copy thiếu cả hai, để chỗ đó im lặng thay vì in "undefined".
 */
export function factValue(fact: LandingFact, stats: LandingStats): string {
  if (fact.statKey) return String(stats[fact.statKey]);
  return fact.value ?? "";
}
