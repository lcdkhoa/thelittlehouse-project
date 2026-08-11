/**
 * Every "<locale>/<group>/<id>" screenshot that actually exists under
 * public/images/help, so HelpImage can fall back from a missing locale's image to
 * the Vietnamese one without a client-side 404 round-trip.
 *
 * ⚠️ KHÔNG còn tự sinh nữa (D-377). `5459e28e` đã xoá cả bộ script help
 * (`generate-help-image-exists.ts`, `capture-help-screenshots.ts`,
 * `help-demo-seed.ts`…) và `npm run help:manifest` đã được xoá khỏi package.json vì
 * nó chỉ có thể lỗi. File này giờ **bảo trì tay**: thêm/xoá ảnh trong
 * public/images/help thì phải sửa danh sách dưới đây.
 *
 * Đừng sợ quên: `imageExists.generated.test.ts` so danh sách này với ảnh thật trên
 * đĩa và đỏ khi lệch. Lệch mà không ai biết thì hoặc học viên thấy ảnh 404, hoặc
 * ảnh đúng locale bị bỏ qua để rơi về bản tiếng Việt.
 */
export const IMAGE_EXISTS = new Set<string>([
  "vi/student/certificates/my-certificates",
  "vi/student/certificates/profile-settings",
  "vi/student/certificates/verify-cert",
  "vi/student/classroom/announcements",
  "vi/student/classroom/lesson-discussion",
  "vi/student/classroom/live-sessions",
  "vi/student/getStarted/catalog-browse",
  "vi/student/getStarted/enroll-course",
  "vi/student/getStarted/my-learning",
  "vi/student/learning/notes-drawer",
  "vi/student/learning/player-rail",
  "vi/student/learning/progress-check",
  "vi/student/learning/video-player",
  "vi/student/quiz/assignment-submit",
  "vi/student/quiz/quiz-results",
  "vi/student/quiz/quiz-runner",
  "vi/student/quiz/quiz-start-proctor",
  "vi/teacher/appearance/accent-color-picker",
  "vi/teacher/appearance/background-settings",
  "vi/teacher/appearance/theme-skin-selection",
  "vi/teacher/authoring/add-module-dialog",
  "vi/teacher/authoring/block-editor-toolbar",
  "vi/teacher/authoring/choose-lesson-type",
  "vi/teacher/authoring/course-content-panel",
  "vi/teacher/backup/backup-download",
  "vi/teacher/backup/backup-panel",
  "vi/teacher/backup/backup-restore",
  "vi/teacher/billing/payment-vietqr",
  "vi/teacher/billing/pricing-page",
  "vi/teacher/billing/subscription-status",
  "vi/teacher/certificates/certificate-customize",
  "vi/teacher/certificates/certificate-settings",
  "vi/teacher/certificates/issued-list",
  "vi/teacher/classroom/announcements-create",
  "vi/teacher/classroom/announcements-tab",
  "vi/teacher/classroom/co-teacher-invite",
  "vi/teacher/classroom/co-teachers-tab",
  "vi/teacher/classroom/live-sessions-create",
  "vi/teacher/classroom/live-sessions-history",
  "vi/teacher/getStarted/create-course-basics",
  "vi/teacher/getStarted/invite-dialog",
  "vi/teacher/getStarted/invite-tab",
  "vi/teacher/getStarted/save-course",
  "vi/teacher/getStarted/teach-dashboard",
  "vi/teacher/getStarted/visibility-settings",
  "vi/teacher/grading/assignment-settings",
  "vi/teacher/grading/gradebook-overview",
  "vi/teacher/grading/grading-panel",
  "vi/teacher/grading/submission-list",
  "vi/teacher/multimedia/media-insert",
  "vi/teacher/multimedia/media-library",
  "vi/teacher/multimedia/media-upload",
  "vi/teacher/multimedia/video-checkpoint-settings",
  "vi/teacher/multimedia/video-embed-source",
  "vi/teacher/quiz/quiz-editor-question-types",
  "vi/teacher/quiz/quiz-integrity-report",
  "vi/teacher/quiz/quiz-proctoring-settings",
  "vi/teacher/quiz/quiz-shuffle-settings",
  "vi/teacher/quiz/quiz-time-limit",
]);
