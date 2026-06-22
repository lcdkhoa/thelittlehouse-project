import ReactGA from "react-ga4";

import {
  GA4Event,
  type GA4EventParams,
  type LessonEventParams,
  type ProgressParams,
  type QuizEventParams,
  type QuizAnswerParams,
  type QuizResultParams,
  type LearningAidParams,
  type SearchParams,
  type ShareParams,
} from "./types";

// ─── Cấu hình ────────────────────────────────────────────────────────────────
// Measurement ID lấy từ env theo từng môi trường (KHÔNG hardcode). Đặt
// NEXT_PUBLIC_GA_MEASUREMENT_ID trong .env.local cho property GA4 của dự án này.
export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";

/** Bật analytics chỉ khi có measurement ID. */
export const analyticsEnabled = GA_MEASUREMENT_ID.length > 0;

// Ở môi trường không phải production, dùng testMode để KHÔNG gửi hit thật lên GA
// (vẫn gọi được hàm để debug). Chỉ production mới gửi dữ liệu thật.
const isProduction = process.env.NODE_ENV === "production";

let _initialized = false;

export const initGA = (): void => {
  if (_initialized) return;
  if (!analyticsEnabled) {
    if (!isProduction) {
      console.info(
        "[Analytics] NEXT_PUBLIC_GA_MEASUREMENT_ID chưa được set — analytics tắt.",
      );
    }
    return;
  }
  ReactGA.initialize(GA_MEASUREMENT_ID, { testMode: !isProduction });
  _initialized = true;
};

const isReady = (): boolean => _initialized && analyticsEnabled;

export const logPageView = (): void => {
  if (!isReady()) return;
  ReactGA.send({ hitType: "pageview", page: window.location.pathname });
};

/** Legacy UA-style event (category / action / label). Giữ để tương thích cũ. */
export const logEvent = (category: string, action: string, label?: string): void => {
  if (!isReady()) return;
  ReactGA.event({ category, action, label });
};

/**
 * GA4-style event với tên event + map tham số. Dùng cho mọi tracking mới,
 * tham chiếu enum `GA4Event`.
 *
 * @example
 * logGA4Event(GA4Event.LANGUAGE_SWITCH, { from: "vi", to: "en" });
 */
export const logGA4Event = (eventName: string, params?: GA4EventParams): void => {
  if (!isReady()) return;
  ReactGA.event(eventName, params);
};

// ─── Helper giáo dục (KHUNG cho tương lai) ────────────────────────────────────
// Wrapper có kiểu quanh `logGA4Event`. Mỗi feature học tập khi ra đời chỉ cần gọi
// helper tương ứng với param đúng kiểu — không phải nhớ tên event chuỗi.
// Tất cả đều no-op khi analytics tắt, nên gọi sớm cũng an toàn.

// Vòng đời bài học
export const trackLessonView = (p: LessonEventParams): void =>
  logGA4Event(GA4Event.LESSON_VIEW, p);
export const trackLessonStart = (p: LessonEventParams): void =>
  logGA4Event(GA4Event.LESSON_START, p);
export const trackLessonComplete = (p: LessonEventParams): void =>
  logGA4Event(GA4Event.LESSON_COMPLETE, p);

/** Mốc tiến độ bài học (nên gọi tại 25/50/75/100%). */
export const trackLessonProgress = (p: ProgressParams): void =>
  logGA4Event(GA4Event.LESSON_PROGRESS, p);

/** Độ sâu cuộn cho nội dung dài. */
export const trackReadingProgress = (p: ProgressParams): void =>
  logGA4Event(GA4Event.READING_PROGRESS, p);

// Quiz / kiểm tra
export const trackQuizStart = (p: QuizEventParams): void =>
  logGA4Event(GA4Event.QUIZ_START, p);
export const trackQuizAnswer = (p: QuizAnswerParams): void =>
  logGA4Event(GA4Event.QUIZ_ANSWER, p);
export const trackQuizSubmit = (p: QuizEventParams): void =>
  logGA4Event(GA4Event.QUIZ_SUBMIT, p);
export const trackQuizComplete = (p: QuizResultParams): void =>
  logGA4Event(GA4Event.QUIZ_COMPLETE, p);
export const trackQuizRetry = (p: QuizEventParams): void =>
  logGA4Event(GA4Event.QUIZ_RETRY, p);

// Công cụ học tập
export const trackBookmarkAdd = (p: LearningAidParams): void =>
  logGA4Event(GA4Event.BOOKMARK_ADD, p);
export const trackBookmarkRemove = (p: LearningAidParams): void =>
  logGA4Event(GA4Event.BOOKMARK_REMOVE, p);
export const trackNoteCreate = (p: LearningAidParams): void =>
  logGA4Event(GA4Event.NOTE_CREATE, p);
export const trackHighlightCreate = (p: LearningAidParams): void =>
  logGA4Event(GA4Event.HIGHLIGHT_CREATE, p);
export const trackGlossaryLookup = (p: LearningAidParams): void =>
  logGA4Event(GA4Event.GLOSSARY_LOOKUP, p);

// Tìm kiếm & chia sẻ trong khu vực học tập
export const trackLearningSearch = (p: SearchParams): void =>
  logGA4Event(GA4Event.LEARNING_SEARCH, p);
export const trackContentShare = (p: ShareParams): void =>
  logGA4Event(GA4Event.SHARE, p);

// Lộ trình / khóa học / chứng nhận
export const trackCourseEnroll = (p: GA4EventParams): void =>
  logGA4Event(GA4Event.COURSE_ENROLL, p);
export const trackPathStart = (p: GA4EventParams): void =>
  logGA4Event(GA4Event.PATH_START, p);
export const trackPathComplete = (p: GA4EventParams): void =>
  logGA4Event(GA4Event.PATH_COMPLETE, p);
export const trackCertificateEarn = (p: GA4EventParams): void =>
  logGA4Event(GA4Event.CERTIFICATE_EARN, p);
