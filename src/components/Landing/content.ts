import type { Locale } from "@/contexts/LocaleContext";
import type { LandingStats } from "@/lib/landing-stats";

/** Default mascot loop clip. */
export const DEFAULT_CLIP = "/clips/hi.webm";

export type LandingLane = "teacher" | "student";

export const LANES: LandingLane[] = ["teacher", "student"];

/**
 * Màu nhấn của từng làn theo theme token:
 * - `primary` (thông) cho giáo viên
 * - `secondary` (son) cho học sinh
 */
export const LANE_COLOR: Record<LandingLane, "primary" | "secondary"> = {
  teacher: "primary",
  student: "secondary",
};

export interface WeekMilestone {
  when: string;
  title: string;
  body: string;
}

export interface TeacherCopy {
  h1: string;
  sub: string;
  cta: string;
  cta2: string;
  proof: string;
  sheetLabel: string;
  paperClass: string;
  paperTitle: string;
  toMark: string;
  missing: string;
  seatLine: string;
  weekTitle: string;
  week: WeekMilestone[];
  moneyTitle: string;
  moneySub: string;
  compare: string;
  closeTitle: string;
  closeBody: string;
}

export interface StudentCopy {
  h1: string;
  sub: string;
  cta: string;
  cta2: string;
  proof: string;
  sheetLabel: string;
  paperClassShort: string;
  paperTitle: string;
  step1: string;
  step2: string;
  remark: string;
  weekTitle: string;
  week: WeekMilestone[];
  moneyTitle: string;
  moneySub: string;
  closeTitle: string;
  closeBody: string;
}

export interface SharedCopy {
  doors: string;
  doorTeacher: string;
  doorStudent: string;
  navLabel: string;
  navCourses: string;
  navPricing: string;
  langLabel: string;
  signIn: string;
  coursesTitle: string;
  coursesAll: string;
  fHelp: string;
  fTerms: string;
  fPrivacy: string;
  ctaTeacherHome: string;
  ctaStudentHome: string;
  ctaAdminHome: string;
  planSeats: string;
  planFree: string;
  planPerMonth: string;
}

export interface LandingStrings {
  shared: SharedCopy;
  teacher: TeacherCopy;
  student: StudentCopy;
}

export const LANDING_COPY: Record<Locale, LandingStrings> = {
  vi: {
    shared: {
      doors: "Chọn phía của bạn",
      doorTeacher: "Tôi là giáo viên",
      doorStudent: "Tôi là học sinh",
      navLabel: "Điều hướng chính",
      navCourses: "Thư viện khoá học",
      navPricing: "Bảng giá",
      langLabel: "Ngôn ngữ",
      signIn: "Đăng nhập",
      coursesTitle: "Khoá học đang mở",
      coursesAll: "Xem cả thư viện",
      fHelp: "Hướng dẫn",
      fTerms: "Điều khoản",
      fPrivacy: "Bảo mật",
      ctaTeacherHome: "Vào Bàn giáo viên",
      ctaStudentHome: "Vào Hôm nay",
      ctaAdminHome: "Vào trang quản trị",
      planSeats: "ghế",
      planFree: "Miễn phí",
      planPerMonth: "đ / tháng",
    },
    teacher: {
      h1: "Tối thứ Ba,\n32 bài chờ chấm.",
      sub: "Soạn bài, ra đề, chấm điểm và theo dõi từng học sinh trong một chỗ. Học sinh vào học bằng đường link, không cần cài gì.",
      cta: "Mở lớp miễn phí",
      cta2: "Xem thư viện khoá học",
      proof:
        "Miễn phí cho {n} học sinh, không cần thẻ. Có sẵn {subjects} môn theo khung GDPT 2018.",
      sheetLabel: "Sổ chấm của lớp 9A2",
      paperClass: "Toán 9, lớp 9A2",
      paperTitle: "Bài tập 3: Hệ phương trình",
      toMark: "Chờ chấm",
      missing: "Chưa nộp",
      seatLine: "{used}/{cap} ghế đang dùng",
      weekTitle: "Một tuần dạy học, trong một cuốn sổ.",
      week: [
        {
          when: "Thứ Hai",
          title: "Soạn bài",
          body: "Chữ, ảnh, video, bảng và công thức toán xếp thành bài trong một trang. Bài tự lưu trong lúc gõ.",
        },
        {
          when: "Thứ Ba",
          title: "Ra đề",
          body: "Viết câu hỏi một lần, dùng lại giữa các khoá. Trộn đề, đặt giờ làm bài, khoá chương bằng mật khẩu hoặc lịch.",
        },
        {
          when: "Thứ Năm",
          title: "Chấm bài",
          body: "Chấm theo tiêu chí, viết lời phê vào lề bài. Học sinh nhận lại đúng bài của mình.",
        },
        {
          when: "Thứ Bảy",
          title: "Tổng kết",
          body: "Xem em nào tụt lại. Xuất sổ điểm ra Excel khi trường cần báo cáo.",
        },
      ],
      moneyTitle: "Trả tiền theo số ghế, không theo số người xem.",
      moneySub:
        "Khoá học mở cho bao nhiêu người xem cũng được. Ghế chỉ được tính khi thầy cô nhận học sinh vào lớp có sổ điểm.",
      compare: "So sánh chi tiết các gói",
      closeTitle: "Mở lớp đầu tiên ngay tối nay.",
      closeBody: "Tạo tài khoản, dựng một khoá, gửi link cho học sinh.",
    },
    student: {
      h1: "Mở link\nlà vào học.",
      sub: "Bài giảng, bài kiểm tra, điểm và lời phê của thầy cô nằm cùng một chỗ. Không cần cài gì, điện thoại cũng học được.",
      cta: "Tìm khoá học",
      cta2: "Tôi đã có tài khoản",
      proof: "Học sinh không trả gì cho nền tảng, ở bất kỳ lớp nào.",
      sheetLabel: "Bài làm đã chấm của Minh Hà",
      paperClassShort: "lớp 9A2",
      paperTitle: "Bài tập 3: Hệ phương trình",
      step1: "Từ (1): x = 7 − 2y",
      step2: "Vậy y = 2, x = 3",
      remark: "Cách thế gọn. Lần sau thử lại nghiệm nhé.",
      weekTitle: "Một ngày học của bạn.",
      week: [
        {
          when: "Giờ ra chơi",
          title: "Xem bài trên điện thoại",
          body: "Video ngắn có câu hỏi chen giữa. Tiến độ tự lưu, tối mở máy tính vẫn học tiếp đúng chỗ.",
        },
        {
          when: "Tối",
          title: "Làm bài",
          body: "Biết rõ hạn nộp từng bài. Công thức toán và hoá hiện đúng ngay trên trang.",
        },
        {
          when: "Khi có điểm",
          title: "Đọc lời phê",
          body: "Chấm xong là hiện đáp án đúng cho mọi dạng câu hỏi, kèm lời phê của thầy cô.",
        },
        {
          when: "Cuối khoá",
          title: "Nhận chứng chỉ",
          body: "Chứng chỉ có mã QR, ai quét cũng kiểm chứng được.",
        },
      ],
      moneyTitle: "Bạn không phải trả đồng nào.",
      moneySub: "Nền tảng thu tiền của thầy cô mở lớp, không thu của người học.",
      closeTitle: "Bắt đầu từ bài học đầu tiên.",
      closeBody: "Chọn một khoá công khai và học ngay hôm nay.",
    },
  },
  en: {
    shared: {
      doors: "Choose your side",
      doorTeacher: "I teach",
      doorStudent: "I study",
      navLabel: "Main navigation",
      navCourses: "Course library",
      navPricing: "Pricing",
      langLabel: "Language",
      signIn: "Sign in",
      coursesTitle: "Courses open now",
      coursesAll: "Browse the library",
      fHelp: "Help",
      fTerms: "Terms",
      fPrivacy: "Privacy",
      ctaTeacherHome: "Go to Teacher Desk",
      ctaStudentHome: "Go to Today",
      ctaAdminHome: "Go to Admin",
      planSeats: "seats",
      planFree: "Free",
      planPerMonth: "₫ / month",
    },
    teacher: {
      h1: "Tuesday night.\n32 papers to mark.",
      sub: "Write lessons, set tests, mark work and follow every student in one place. Students join with a link; there is nothing to install.",
      cta: "Open a class for free",
      cta2: "Browse the course library",
      proof:
        "Free for {n} students, no card needed. {subjects} subjects on the 2018 national curriculum.",
      sheetLabel: "Marking sheet for class 9A2",
      paperClass: "Maths 9, class 9A2",
      paperTitle: "Assignment 3: Simultaneous equations",
      toMark: "To mark",
      missing: "Missing",
      seatLine: "{used} of {cap} seats in use",
      weekTitle: "A week of teaching, in one notebook.",
      week: [
        {
          when: "Monday",
          title: "Write the lesson",
          body: "Text, images, video, tables and maths formulas on one page. Everything saves as you type.",
        },
        {
          when: "Tuesday",
          title: "Set the test",
          body: "Write a question once, reuse it across courses. Shuffle papers, set a time limit, lock a chapter by password or schedule.",
        },
        {
          when: "Thursday",
          title: "Mark the work",
          body: "Mark against criteria and write your remark in the margin. Each student gets their own paper back.",
        },
        {
          when: "Saturday",
          title: "Wrap up",
          body: "See who is falling behind. Export the gradebook to Excel when the school asks.",
        },
      ],
      moneyTitle: "You pay for seats, not for viewers.",
      moneySub:
        "A course can be open to any number of viewers. A seat counts only when you admit a student to a class with a gradebook.",
      compare: "Compare plans in detail",
      closeTitle: "Open your first class tonight.",
      closeBody: "Create an account, build one course, send the link to your students.",
    },
    student: {
      h1: "Open the link.\nYou are in class.",
      sub: "Lessons, tests, marks and your teacher's remarks in one place. Nothing to install; a phone is enough.",
      cta: "Find a course",
      cta2: "I already have an account",
      proof: "Students pay the platform nothing, in any class.",
      sheetLabel: "Minh Hà's marked paper",
      paperClassShort: "class 9A2",
      paperTitle: "Assignment 3: Simultaneous equations",
      step1: "From (1): x = 7 − 2y",
      step2: "So y = 2, x = 3",
      remark: "Neat substitution. Next time, check your answer.",
      weekTitle: "A day of study.",
      week: [
        {
          when: "At break",
          title: "Watch on your phone",
          body: "Short videos with questions inside. Progress saves itself, so you pick up in the same spot tonight.",
        },
        {
          when: "Evening",
          title: "Do the work",
          body: "Every deadline is clear. Maths and chemistry render properly on the page.",
        },
        {
          when: "When it is marked",
          title: "Read the remark",
          body: "You get the answer key for every question type, plus your teacher's remark.",
        },
        {
          when: "End of course",
          title: "Get a certificate",
          body: "It carries a QR code that anyone can scan to verify.",
        },
      ],
      moneyTitle: "You do not pay a thing.",
      moneySub: "The platform charges the teachers who open classes, never the people learning.",
      closeTitle: "Start with the first lesson.",
      closeBody: "Pick a public course and study today.",
    },
  },
};

/** Điền số liệu thực tế vào câu bằng chứng (D-444). */
export function formatProof(template: string, stats: LandingStats): string {
  return template
    .replace("{n}", String(stats.freeStudentCap))
    .replace("{subjects}", String(stats.subjectCount));
}

/** Điền số ghế thực tế vào dòng sổ điểm (D-444). */
export function formatSeatLine(template: string, used: number, cap: number): string {
  return template.replace("{used}", String(used)).replace("{cap}", String(cap));
}
