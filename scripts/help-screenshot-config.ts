/**
 * Screenshot configuration for all 15 Help guide chapters.
 *
 * Each entry describes:
 *  - `url`         — the page to navigate to
 *  - `filename`    — output path under `public/images/help/vi/<role>/<chapter>/<filename>`
 *  - `waitFor`     — CSS selector to wait for before shooting (defaults to `body`)
 *  - `actions`     — playwright actions to run BEFORE shooting (click, fill, etc.)
 *  - `annotations` — elements to auto-detect and highlight (visual heuristic: bright CTA
 *                    buttons are detected by role="button" with high-contrast color)
 *
 * Note on "self-detect" annotations:
 *  The capture script highlights elements by computing their bounding rect and drawing
 *  a coloured box + numbered badge. When `annotations` is omitted, prominent interactive
 *  elements on the page are auto-detected by computing CSS `background-color` luminance.
 */

export type Action =
  | { type: "click"; selector: string }
  | { type: "fill"; selector: string; value: string }
  | { type: "wait"; ms: number }
  | { type: "waitForSelector"; selector: string }
  | { type: "hover"; selector: string }
  | { type: "keyboard"; key: string };

export interface AnnotationTarget {
  /** CSS selector to locate the element on the page. */
  selector: string;
  /** Short label shown next to the highlight box (1, 2, 3 …). */
  label?: string;
}

export interface ScreenshotConfig {
  url: string;
  filename: string;
  /** Playwright role — determines which account logs in. */
  role: "teacher" | "student";
  waitFor?: string;
  actions?: Action[];
  /**
   * Elements to annotate. Leave empty for auto-detect (the script finds all
   * visible `button` and `a[href]` elements inside `.MuiPaper-root, main`).
   */
  annotations?: AnnotationTarget[];
  /** Viewport width (default: 1440) */
  viewportWidth?: number;
  /** Viewport height (default: 900) */
  viewportHeight?: number;
}

// ─── Teacher account ──────────────────────────────────────────────────────────
// giaovien06@ngoinhanho.com.vn / qzG15Z9KkPL6

export interface HelpDemoContext {
  courseId: string;
  courseSlug: string;
  readingLessonId: string;
  quizLessonId: string;
  assignmentLessonId: string;
  videoLessonId: string;
  certificateCode: string;
}

export function getTeacherConfigs(ctx: HelpDemoContext): ScreenshotConfig[] {
  const { courseId, readingLessonId, quizLessonId, assignmentLessonId, videoLessonId } = ctx;

  return [
    // ── getStarted ──────────────────────────────────────────────────────────────
    {
      url: "/teach",
      filename: "teacher/getStarted/teach-dashboard.png",
      role: "teacher",
      waitFor: "main",
      annotations: [{ selector: 'button:has-text("Tạo khóa học"), [data-testid="create-course-button"]', label: "1" }],
    },
    {
      url: "/teach",
      filename: "teacher/getStarted/create-course-basics.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Tạo khóa học"), [data-testid="create-course-button"]' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
      annotations: [
        { selector: 'input[name="title"], input[placeholder*="tên"], input[id*="title"]', label: "1" },
        { selector: 'textarea[name="description"], textarea[placeholder*="mô tả"]', label: "2" },
      ],
    },
    {
      url: "/teach",
      filename: "teacher/getStarted/visibility-settings.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Tạo khóa học"), [data-testid="create-course-button"]' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
      annotations: [{ selector: '.MuiSelect-select, select[name="visibility"]', label: "1" }],
    },
    {
      url: "/teach",
      filename: "teacher/getStarted/save-course.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Tạo khóa học"), [data-testid="create-course-button"]' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
      annotations: [{ selector: 'button[type="submit"], button:has-text("Tạo khóa học"), button:has-text("Lưu")', label: "1" }],
    },
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/getStarted/invite-tab.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Danh sách học viên"), button:has-text("Lớp học"), button:has-text("Học sinh"), [data-testid="tab-roster"]' },
      ],
    },
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/getStarted/invite-dialog.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Mời học sinh"), button:has-text("Thêm học sinh"), button:has-text("Thêm học viên")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },

    // ── authoring ───────────────────────────────────────────────────────────────
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/authoring/add-module-dialog.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Thêm chương"), button:has-text("Tạo module"), button:has-text("Thêm module")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/authoring/choose-lesson-type.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Thêm bài học"), button:has-text("Tạo bài học")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: `/teach/lessons/${readingLessonId}`,
      filename: "teacher/authoring/block-editor-toolbar.png",
      role: "teacher",
      waitFor: ".ProseMirror, [data-editor], main",
    },
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/authoring/course-content-panel.png",
      role: "teacher",
      waitFor: "main",
    },

    // ── quiz ────────────────────────────────────────────────────────────────────
    {
      url: `/teach/lessons/${quizLessonId}`,
      filename: "teacher/quiz/quiz-time-limit.png",
      role: "teacher",
      waitFor: "main",
    },
    {
      url: `/teach/lessons/${quizLessonId}`,
      filename: "teacher/quiz/quiz-shuffle-settings.png",
      role: "teacher",
      waitFor: "main",
    },
    {
      url: `/teach/lessons/${quizLessonId}`,
      filename: "teacher/quiz/quiz-editor-question-types.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Thêm câu hỏi")' },
        { type: "waitForSelector", selector: 'menu, [role="menu"], dialog' },
      ],
    },
    {
      url: `/teach/lessons/${quizLessonId}`,
      filename: "teacher/quiz/quiz-proctoring-settings.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Giám sát"), button:has-text("Cài đặt"), [role="tab"]:has-text("Giám sát")' },
      ],
    },
    {
      url: `/teach/lessons/${quizLessonId}`,
      filename: "teacher/quiz/quiz-integrity-report.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Báo cáo"), button:has-text("Kết quả"), [role="tab"]:has-text("Báo cáo")' },
      ],
    },

    // ── grading ─────────────────────────────────────────────────────────────────
    {
      url: `/teach/lessons/${assignmentLessonId}`,
      filename: "teacher/grading/assignment-settings.png",
      role: "teacher",
      waitFor: "main",
    },
    {
      url: `/teach/lessons/${assignmentLessonId}/submissions`,
      filename: "teacher/grading/submission-list.png",
      role: "teacher",
      waitFor: "main",
    },
    {
      url: `/teach/lessons/${assignmentLessonId}/submissions`,
      filename: "teacher/grading/grading-panel.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Chấm điểm"), tr button' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"], .MuiDrawer-root' },
      ],
    },
    {
      url: `/teach/courses/${courseId}/gradebook`,
      filename: "teacher/grading/gradebook-overview.png",
      role: "teacher",
      waitFor: "main",
    },

    // ── multimedia ──────────────────────────────────────────────────────────────
    {
      url: "/teach/multimedia",
      filename: "teacher/multimedia/media-library.png",
      role: "teacher",
      waitFor: "main",
    },
    {
      url: "/teach/multimedia",
      filename: "teacher/multimedia/media-upload.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Tải lên"), button:has-text("Thêm file")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: `/teach/lessons/${readingLessonId}`,
      filename: "teacher/multimedia/media-insert.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button[title*="ảnh"], button[title*="thư viện"], button:has-text("Thêm ảnh")' },
      ],
    },
    {
      url: `/teach/lessons/${videoLessonId}`,
      filename: "teacher/multimedia/video-embed-source.png",
      role: "teacher",
      waitFor: "main",
    },
    {
      url: `/teach/lessons/${videoLessonId}`,
      filename: "teacher/multimedia/video-checkpoint-settings.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Điểm dừng"), button:has-text("Checkpoint"), [role="tab"]:has-text("Điểm dừng")' },
      ],
    },

    // ── classroom ───────────────────────────────────────────────────────────────
    {
      url: "/teach/classroom",
      filename: "teacher/classroom/announcements-tab.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Thông báo"), [role="tab"]:has-text("Thông báo")' },
      ],
    },
    {
      url: "/teach/classroom",
      filename: "teacher/classroom/announcements-create.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Tạo thông báo"), button:has-text("Thông báo mới")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: "/teach/classroom",
      filename: "teacher/classroom/co-teachers-tab.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Trợ giảng"), [role="tab"]:has-text("Trợ giảng")' },
      ],
    },
    {
      url: "/teach/classroom",
      filename: "teacher/classroom/co-teacher-invite.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Trợ giảng"), [role="tab"]:has-text("Trợ giảng")' },
        { type: "click", selector: 'button:has-text("Mời trợ giảng")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: "/teach/classroom",
      filename: "teacher/classroom/live-sessions-create.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Buổi trực tuyến"), [role="tab"]:has-text("Trực tuyến")' },
        { type: "click", selector: 'button:has-text("Tạo buổi học"), button:has-text("Tạo mới")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: "/teach/classroom",
      filename: "teacher/classroom/live-sessions-history.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Buổi trực tuyến"), [role="tab"]:has-text("Trực tuyến")' },
      ],
    },

    // ── certificates ─────────────────────────────────────────────────────────────
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/certificates/certificate-settings.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Chứng chỉ"), [role="tab"]:has-text("Chứng chỉ")' },
      ],
    },
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/certificates/certificate-customize.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Chứng chỉ"), [role="tab"]:has-text("Chứng chỉ")' },
        { type: "click", selector: 'button:has-text("Tùy chỉnh mẫu"), button:has-text("Xem mẫu")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/certificates/issued-list.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Chứng chỉ"), [role="tab"]:has-text("Chứng chỉ")' },
        { type: "click", selector: 'button:has-text("Danh sách đã cấp")' },
      ],
    },

    // ── appearance ──────────────────────────────────────────────────────────────
    {
      url: "/teach",
      filename: "teacher/appearance/accent-color-picker.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button[aria-label*="account"], button[aria-label*="user"], .MuiAvatar-root' },
        { type: "click", selector: 'li:has-text("Giao diện"), li:has-text("Theme"), li:has-text("Màu chủ đạo")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: "/teach",
      filename: "teacher/appearance/theme-skin-selection.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button[aria-label*="account"], button[aria-label*="user"], .MuiAvatar-root' },
        { type: "click", selector: 'li:has-text("Giao diện"), li:has-text("Theme")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
    {
      url: "/teach",
      filename: "teacher/appearance/background-settings.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button[aria-label*="account"], button[aria-label*="user"], .MuiAvatar-root' },
        { type: "click", selector: 'li:has-text("Giao diện"), li:has-text("Theme")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },

    // ── billing ─────────────────────────────────────────────────────────────────
    {
      url: "/pricing",
      filename: "teacher/billing/pricing-page.png",
      role: "teacher",
      waitFor: "main",
      annotations: [{ selector: 'button:has-text("Nâng cấp"), button:has-text("Chọn gói")', label: "1" }],
    },
    {
      url: "/payment?plan=ultra&interval=MONTH",
      filename: "teacher/billing/payment-vietqr.png",
      role: "teacher",
      waitFor: "main",
    },
    {
      url: "/account/subscription",
      filename: "teacher/billing/subscription-status.png",
      role: "teacher",
      waitFor: "main",
    },

    // ── backup ──────────────────────────────────────────────────────────────────
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/backup/backup-panel.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Cài đặt"), [role="tab"]:has-text("Cài đặt"), button:has-text("Sao lưu")' },
      ],
    },
    {
      url: `/teach/courses/${courseId}`,
      filename: "teacher/backup/backup-download.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Cài đặt"), [role="tab"]:has-text("Cài đặt"), button:has-text("Sao lưu")' },
      ],
      annotations: [{ selector: 'button:has-text("Tải sao lưu"), button:has-text("Tải bản sao lưu"), button:has-text("Xuất")' }],
    },
    {
      url: "/teach",
      filename: "teacher/backup/backup-restore.png",
      role: "teacher",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Khôi phục khóa học"), button:has-text("Khôi phục"), button:has-text("Restore")' },
        { type: "waitForSelector", selector: 'dialog, [role="dialog"]' },
      ],
    },
  ];
}

export function getStudentConfigs(ctx: HelpDemoContext): ScreenshotConfig[] {
  const { courseSlug, videoLessonId, quizLessonId, assignmentLessonId, readingLessonId, certificateCode } = ctx;

  return [
    // ── getStarted ──────────────────────────────────────────────────────────────
    {
      url: "/courses",
      filename: "student/getStarted/catalog-browse.png",
      role: "student",
      waitFor: "main",
      annotations: [{ selector: 'input[type="search"], [data-testid="search-input"]', label: "1" }],
    },
    {
      url: `/courses/${courseSlug}`,
      filename: "student/getStarted/enroll-course.png",
      role: "student",
      waitFor: "main",
      annotations: [{ selector: 'button:has-text("Đăng ký học"), button:has-text("Học ngay"), button:has-text("Vào học")', label: "1" }],
    },
    {
      url: "/my-learning",
      filename: "student/getStarted/my-learning.png",
      role: "student",
      waitFor: "main",
    },

    // ── learning ────────────────────────────────────────────────────────────────
    {
      url: `/courses/${courseSlug}/learn`,
      filename: "student/learning/player-rail.png",
      role: "student",
      waitFor: "main",
    },
    {
      url: `/courses/${courseSlug}/learn`,
      filename: "student/learning/progress-check.png",
      role: "student",
      waitFor: "main",
      annotations: [{ selector: 'button:has-text("Hoàn thành"), button:has-text("Đã hoàn thành")', label: "1" }],
    },
    {
      url: `/courses/${courseSlug}/learn?lesson=${videoLessonId}`,
      filename: "student/learning/video-player.png",
      role: "student",
      waitFor: "main",
    },
    {
      url: `/courses/${courseSlug}/learn`,
      filename: "student/learning/notes-drawer.png",
      role: "student",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Ghi chú"), button[aria-label*="note"]' },
        { type: "waitForSelector", selector: '.MuiDrawer-root, [role="dialog"]' },
      ],
    },

    // ── quiz ────────────────────────────────────────────────────────────────────
    {
      url: `/courses/${courseSlug}/learn?lesson=${quizLessonId}`,
      filename: "student/quiz/quiz-runner.png",
      role: "student",
      waitFor: "main",
    },
    {
      url: `/courses/${courseSlug}/learn?lesson=${quizLessonId}`,
      filename: "student/quiz/quiz-start-proctor.png",
      role: "student",
      waitFor: "main",
    },
    {
      url: `/courses/${courseSlug}/learn?lesson=${quizLessonId}`,
      filename: "student/quiz/quiz-results.png",
      role: "student",
      waitFor: "main",
    },
    {
      url: `/courses/${courseSlug}/learn?lesson=${assignmentLessonId}`,
      filename: "student/quiz/assignment-submit.png",
      role: "student",
      waitFor: "main",
    },

    // ── classroom ───────────────────────────────────────────────────────────────
    {
      url: `/courses/${courseSlug}`,
      filename: "student/classroom/announcements.png",
      role: "student",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Thông báo"), [role="tab"]:has-text("Thông báo")' },
      ],
    },
    {
      url: `/courses/${courseSlug}/learn?lesson=${readingLessonId}`,
      filename: "student/classroom/lesson-discussion.png",
      role: "student",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Thảo luận"), [role="tab"]:has-text("Thảo luận")' },
      ],
    },
    {
      url: `/courses/${courseSlug}`,
      filename: "student/classroom/live-sessions.png",
      role: "student",
      waitFor: "main",
      actions: [
        { type: "click", selector: 'button:has-text("Buổi trực tuyến"), [role="tab"]:has-text("Trực tuyến")' },
      ],
    },

    // ── certificates ─────────────────────────────────────────────────────────────
    {
      url: "/account/certificates",
      filename: "student/certificates/my-certificates.png",
      role: "student",
      waitFor: "main",
    },
    {
      url: `/verify/${certificateCode}`,
      filename: "student/certificates/verify-cert.png",
      role: "student",
      waitFor: "main",
    },
    {
      url: "/account",
      filename: "student/certificates/profile-settings.png",
      role: "student",
      waitFor: "main",
      annotations: [{ selector: 'input[name="name"], input[id*="name"]', label: "1" }],
    },
  ];
}

