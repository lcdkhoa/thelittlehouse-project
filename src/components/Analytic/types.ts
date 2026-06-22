// ─── Google Analytics 4 — event catalog ──────────────────────────────────────
// Single source of truth cho tên event GA4 của dự án (learning / EdTech).
// Dùng kèm `logGA4Event(GA4Event.X, params)` và các helper `track*` trong utils.ts.
//
// Quy ước GA4: tên event snake_case, ≤ 40 ký tự; tham số ≤ 25/event, tên ≤ 40 ký tự,
// giá trị string ≤ 100 ký tự. Đặt tên param mô tả "người dùng làm gì", không theo
// cách hệ thống lưu trữ.
// ─────────────────────────────────────────────────────────────────────────────

export enum GA4Event {
  // ── GA4 tự động thu thập / Enhanced Measurement (tham chiếu) ────────────────
  SESSION_START = "session_start",
  FIRST_VISIT = "first_visit",
  USER_ENGAGEMENT = "user_engagement",
  PAGE_VIEW = "page_view",
  SCROLL = "scroll",
  CLICK = "click",
  VIEW_SEARCH_RESULTS = "view_search_results",
  VIDEO_START = "video_start",
  VIDEO_PROGRESS = "video_progress",
  VIDEO_COMPLETE = "video_complete",
  FILE_DOWNLOAD = "file_download",

  // ── GA4 recommended (engagement / content) ──────────────────────────────────
  SEARCH = "search",
  SHARE = "share",
  SELECT_CONTENT = "select_content",

  // ── UI hiện tại của app ─────────────────────────────────────────────────────
  TAB_CHANGE = "tab_change",
  FILTER_TOGGLE = "filter_toggle",
  CLEAR_FILTERS = "clear_filters",
  BREADCRUMB_CLICK = "breadcrumb_click",
  OUTBOUND_CLICK = "outbound_click",
  SOCIAL_CLICK = "social_click",
  THEME_TOGGLE = "theme_toggle",
  FAVORITE_TOGGLE = "favorite_toggle",

  // ── Tương tác bài học (đang dùng) ───────────────────────────────────────────
  TOC_CLICK = "toc_click",
  CODE_COPY = "code_copy",
  LANGUAGE_SWITCH = "language_switch",
  LEARNING_SHARE_COPY = "learning_share_copy",

  // ── KHUNG EVENT GIÁO DỤC (cho tương lai) ────────────────────────────────────
  // Chưa wire vào UI — định nghĩa sẵn để khi tính năng tương ứng ra đời chỉ việc
  // gọi helper `track*` trong utils.ts. Đặt tên theo vòng đời học tập.

  // Vòng đời bài học
  LESSON_VIEW = "lesson_view", // mở trang bài học
  LESSON_START = "lesson_start", // bắt đầu học (cuộn/đọc lần đầu)
  LESSON_PROGRESS = "lesson_progress", // mốc tiến độ (25/50/75%)
  LESSON_COMPLETE = "lesson_complete", // hoàn thành bài
  READING_PROGRESS = "reading_progress", // độ sâu cuộn nội dung dài

  // Kiểm tra / quiz
  QUIZ_START = "quiz_start",
  QUIZ_ANSWER = "quiz_answer", // trả lời 1 câu
  QUIZ_SUBMIT = "quiz_submit", // nộp bài
  QUIZ_COMPLETE = "quiz_complete", // có kết quả
  QUIZ_RETRY = "quiz_retry",

  // Công cụ học tập
  BOOKMARK_ADD = "bookmark_add",
  BOOKMARK_REMOVE = "bookmark_remove",
  NOTE_CREATE = "note_create",
  HIGHLIGHT_CREATE = "highlight_create",
  GLOSSARY_LOOKUP = "glossary_lookup",
  LEARNING_SEARCH = "learning_search",

  // Lộ trình / khóa học / chứng nhận
  COURSE_ENROLL = "course_enroll",
  PATH_START = "path_start",
  PATH_COMPLETE = "path_complete",
  CERTIFICATE_EARN = "certificate_earn",
}

// ─── Tham số event ────────────────────────────────────────────────────────────

/** Map tham số tự do (fallback) cho `logGA4Event`. */
export interface GA4EventParams {
  [key: string]: string | number | boolean | undefined;
}

/** Loại nội dung học tập — mở rộng dần khi có thêm dạng nội dung. */
export type LearningContentType = "lesson" | "quiz" | "path" | "course" | "glossary";

/** Locale hiển thị tại thời điểm phát sinh event (nội dung song ngữ). */
export type ContentLocale = "vi" | "en";

/** Tham số nền tảng dùng chung cho mọi event nội dung học tập. */
export interface BaseContentParams extends GA4EventParams {
  /** Slug/id của nội dung, vd "/learning/sample". */
  content_id: string;
  content_type?: LearningContentType;
  title?: string;
  category?: string;
  locale?: ContentLocale;
}

/** Bài học: view / start / complete. */
export interface LessonEventParams extends BaseContentParams {
  /** Thời gian đọc ước tính (phút), nếu có. */
  estimated_minutes?: number;
}

/** Mốc tiến độ đọc / hoàn thành bài (phần trăm 0–100). */
export interface ProgressParams extends BaseContentParams {
  /** 0–100; với LESSON_PROGRESS nên là mốc 25/50/75/100. */
  percent: number;
  /** Số giây người dùng đã ở trên nội dung, nếu đo được. */
  elapsed_seconds?: number;
}

/** Bắt đầu / nộp quiz. */
export interface QuizEventParams extends GA4EventParams {
  quiz_id: string;
  lesson_id?: string;
  title?: string;
  question_count?: number;
}

/** Trả lời một câu hỏi quiz. */
export interface QuizAnswerParams extends GA4EventParams {
  quiz_id: string;
  question_id: string;
  is_correct: boolean;
  attempt?: number;
}

/** Kết quả quiz sau khi nộp. */
export interface QuizResultParams extends GA4EventParams {
  quiz_id: string;
  score: number; // số câu đúng
  total: number; // tổng số câu
  passed?: boolean;
  duration_seconds?: number;
}

/** Bookmark / ghi chú / highlight. */
export interface LearningAidParams extends BaseContentParams {
  /** Vị trí trong nội dung (vd heading id), nếu có. */
  anchor?: string;
}

/** Tìm kiếm trong khu vực học tập. */
export interface SearchParams extends GA4EventParams {
  search_term: string;
  result_count?: number;
}

/** Chia sẻ nội dung. */
export interface ShareParams extends BaseContentParams {
  /** "copy_link" | "facebook" | "x" | ... */
  method?: string;
}
