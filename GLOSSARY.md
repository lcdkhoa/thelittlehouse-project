# Glossary

Domain terminology for `littlehouse-project`, starting with **Classes & rosters**. Every entry links to its code representation and source evidence.

### Class

A cohort running a `Course` (`Course` is the syllabus; `Class` is a running cohort with its own roster, schedule, and gradebook). One course has one `OPEN` class and zero or more `MANAGED` classes.

Code: `Class`, `ClassKind`, `ClassStatus`

Source:

- decision: D-287
- code: src/lib/class-roster.ts#listClasses

### OPEN class

The auto-created self-study class (`ClassKind.OPEN`, `Course.openClassId`) that every course receives upon creation. Self-enrollments land here and consume zero seats.

Code: `ClassKind.OPEN`, `Course.openClassId`, `Class.title = null`

Source:

- decision: D-287
- decision: D-288
- code: src/lib/class-roster.ts#listClasses

### MANAGED class

A teacher-created cohort (`ClassKind.MANAGED`) with its own roster, gradebook, and optional schedule overrides. Active members of `ACTIVE` `MANAGED` classes count toward the course owner's seat limits.

Code: `ClassKind.MANAGED`, `createManagedClass`

Source:

- decision: D-287
- decision: D-288
- code: src/lib/class-lifecycle.ts#createManagedClass

### Class status

The lifecycle state of a `Class`: `ACTIVE` (running, accepts members/invites, counts seats) or `ENDED` (closed; ending a class moves its active `Enrollment` rows back to the course's `OPEN` class while preserving `ClassMembership` history).

Code: `ClassStatus` (`ACTIVE`, `ENDED`), `endClass`

Source:

- decision: D-288
- code: src/lib/class-lifecycle.ts#endClass

### Roster

The list of students belonging to a `MANAGED` class, derived from `ClassMembership` rows rather than `Enrollment.classId` so ended classes retain their historical roster and gradebook.

Code: `ClassMembership`, `getClassMemberIds`

Source:

- decision: D-289
- code: src/lib/class-roster.ts#listClasses

### Class membership

An append-only attendance record (`ClassMembership`) linking `classId`, `courseId`, `ownerId`, and `userId` with `joinedAt` and nullable `leftAt`. Intentionally has no foreign keys so deleting a class or user never erases billing/history records.

Code: `ClassMembership` (`joinedAt`, `leftAt`)

Source:

- decision: D-287
- code: src/lib/class-lifecycle.ts#admitToClass

### Seat

One active student (`ClassMembership` with `leftAt = null`) in an `ACTIVE` `MANAGED` class. Seats are evaluated against the course owner's account cap (`getSeatStatus`) and per-class cap (`assertSeatsAvailable`).

Code: `getSeatStatus`, `assertSeatsAvailable`

Source:

- decision: D-288
- code: src/lib/class-seats.ts#getSeatStatus
- code: src/lib/class-seats.ts#assertSeatsAvailable

### Class invite

An email-based invitation (`ClassInvite`) to join a `MANAGED` class, created when a teacher admits an email not yet enrolled in the course. Accepting a `ClassInvite` enrolls the user if needed, moves them into the class, and consumes one seat.

Code: `ClassInvite`, `ClassInviteStatus` (`PENDING`, `ACCEPTED`, `DECLINED`), `acceptClassInvite`

Source:

- decision: D-288
- code: src/lib/class-invite-service.ts#acceptClassInvite

### Co-teacher (ACCEPTED)

A teacher-role user invited to a course via `CourseTeacher` whose invitation status is `TeacherInviteStatus.ACCEPTED`. Gains team authoring and teaching access via `isCourseTeacher` without owner-only powers (deleting the course, changing visibility, managing co-teachers, editing settings/certificates, or transferring ownership).

Code: `CourseTeacher`, `TeacherInviteStatus.ACCEPTED`, `isCourseTeacher`

Source:

- decision: D-139
- code: src/lib/auth.ts#isCourseTeacher

### Teacher invite

A pending, accepted, or declined co-teacher invitation (`CourseTeacher` + `TeacherInviteStatus`: `PENDING`, `ACCEPTED`, `DECLINED`) sent by a course owner (or admin) to an existing `teacher`-role user by email.

Code: `CourseTeacher`, `TeacherInviteStatus`

Source:

- decision: D-139
- endpoint: POST /api/courses/{id}/teachers

### Owner transfer

A two-step handover (`CourseOwnerTransfer`) of `Course.ownerId` from the current owner to another `teacher`-role user. At most one `PENDING` transfer exists per course; the recipient must accept (`acceptOwnerTransfer`), and the old owner may choose `keepAsCoTeacher`.

Code: `CourseOwnerTransfer`, `OwnerTransferStatus` (`PENDING`, `ACCEPTED`, `DECLINED`, `CANCELLED`, `EXPIRED`), `acceptOwnerTransfer`

Source:

- decision: D-263
- code: src/lib/owner-transfer.ts#acceptOwnerTransfer

### Student code

A per-class student identifier (`ClassStudentCode`, Moodle `idnumber`) set by the course owner or admin. Normalized via NFC + trim + uppercase (`codeNorm`) with uniqueness per `(classId, codeNorm)`; rows are retained when a student leaves so codes are not reused unless explicitly cleared.

Code: `ClassStudentCode` (`code`, `codeNorm`), `saveCodes`

Source:

- decision: D-461
- code: src/lib/student-code-service.ts#saveCodes

### Schedule override

A per-class override (`ClassScheduleOverride`) of a module, section, or lesson's availability window (`windowSet`, `availableFrom`, `availableUntil`), assignment due date (`dueSet`, `dueAt`, lesson-only), or access password (`passwordSet`, `passwordHash`).

Code: `ClassScheduleOverride`, `loadClassOverrides`, `loadViewerOverrides`

Source:

- code: src/lib/class-schedule.ts#loadClassOverrides
- code: src/lib/class-schedule.ts#loadViewerOverrides

### Live session

A scheduled synchronous meeting (`LiveSession`) belonging to a course and optionally scoped to a specific class (`classId`, `null` = whole course). Stores an external `https` join URL, start time, duration, and upserts a reminder `Notification`.

Code: `LiveSession`, `resolveSessionClassId`

Source:

- decision: D-139
- code: src/lib/live-session-class.ts#resolveSessionClassId

### Enrollment

A learner's registration in a `Course` (`Enrollment`), uniquely keyed by `(userId, courseId)` and always pointing to exactly one current `Class` (`classId`, `classJoinedAt`). Self-enrollment assigns the course's `OPEN` class; admission to a `MANAGED` class updates `classId`, and ending/removing returns `classId` to the `OPEN` class.

Code: `Enrollment` (`classId`, `classJoinedAt`, `completedAt`)

Source:

- decision: D-287
- code: src/lib/class-lifecycle.ts#removeFromClass

### Lesson progress

Per-learner status (`LessonProgress`, `ProgressStatus`: `IN_PROGRESS`, `COMPLETED`) and optional quiz `score` (written only by quiz submit) for a single `Lesson`, keyed by `(userId, lessonId)`. Course completion percentage (`computeCourseProgress`) counts only `optional: false` lessons.

Code: `LessonProgress`, `ProgressStatus` (`IN_PROGRESS`, `COMPLETED`), `computeCourseProgress`

Source:

- code: src/app/api/lessons/[id]/progress/route.ts#POST
- code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
- code: src/utils/course-progress.ts#computeCourseProgress

### Completion criteria

The rule (`Lesson.completionRule` / `CompletionRule`) and optional `completionThreshold` governing how a learner completes a lesson, mapped per `LessonType` by `rulesForType` (`MANUAL`, `SCROLL_END`, `MIN_TIME`, `WATCH_END`, `PASS_QUIZ`, `SUBMIT_ASSIGNMENT`) with defaults `WATCH_END_DEFAULT_PCT` (90%) and `MIN_TIME_DEFAULT_SEC` (30s).

Code: `rulesForType`, `CompletionRule`, `effectiveThreshold`, `WATCH_THRESHOLD_TOLERANCE_PCT`

Source:

- decision: D-282
- code: src/lib/lesson-completion.ts#rulesForType
- code: src/lib/lesson-completion.ts#effectiveThreshold

### Module gating

Server-enforced access control (`computeModuleLock`) on a `Module`, `Section`, or `Lesson` using an availability window (`availableFrom`, `availableUntil`) and/or password (`passwordHash`). Applies equally to all learners regardless of `ClassKind`, except that learners in a `MANAGED` class receive that class's schedule/password overrides (F-004), while teaching staff (`isOwnerOrAdmin`) bypass it unless simulating (`?simulate=1`).

Code: `computeModuleLock`, `ModuleLock`, `LockReason` (`schedule_before`, `schedule_after`, `password`)

Source:

- decision: D-17
- decision: D-307
- code: src/lib/module-gating.ts#computeModuleLock

### Access lock

The effective three-tier lock (`AccessLock`) evaluated outermost-first (`module` → `section` → `lesson`) by `computeAccessLock` inside `getLessonGate`, returning the outermost locked `LockScope` and `targetId`. Setting a new password or schedule date is gated on `module_access_lock` via `resolveLockWrite`.

Code: `AccessLock`, `LockScope` (`module`, `section`, `lesson`), `computeAccessLock`, `resolveLockWrite`

Source:

- decision: D-410
- code: src/lib/module-gating.ts#computeAccessLock
- code: src/lib/access-lock-write.ts#resolveLockWrite

### Unlock

A per-user record (`ModuleUnlock`, `SectionUnlock`, `LessonUnlock`) created by `handleUnlock` when a learner submits the matching password for a gated tier; unlocking a parent tier never unlocks a child tier, and staff using `?simulate=1` store unlocks in an httpOnly session cookie (`lh-sim-unlock-{courseId}`) instead of the database.

Code: `ModuleUnlock`, `SectionUnlock`, `LessonUnlock`, `handleUnlock`

Source:

- decision: D-410
- decision: D-413
- code: src/lib/access-unlock.ts#handleUnlock

### Video watch

An aggregated per-learner, per-`VIDEO`-lesson watch record (`VideoWatch`) tracking `durationSec`, rate-capped `maxWatchedSec` (`2×` elapsed time + 20s), `fullWatchedAt` (set once at 99% via `isFullyWatched`), and `rewatchCount`.

Code: `VideoWatch`, `applyWatchEvent`, `isFullyWatched`, `recordWatchEvent`

Source:

- decision: D-467
- code: src/lib/video-watch.ts#applyWatchEvent
- code: src/lib/video-watch-service.ts#recordWatchEvent

### Checkpoint

An in-video `Question` with `atSeconds` set, graded mid-playback via `POST /api/lessons/{id}/quiz/check` without revealing answer keys. Enrolled non-`teacher`, non-`admin` viewers' initial responses on `VIDEO` lessons are recorded once in `CheckpointFirstAnswer` keyed by `(userId, lessonId, ordinal)` via `checkpointOrdinal`.

Code: `CheckpointFirstAnswer`, `checkpointOrdinal`

Source:

- decision: D-467
- code: src/app/api/lessons/[id]/quiz/check/route.ts#POST
- code: src/lib/video-watch.ts#checkpointOrdinal

### Note / Highlight

A private learner annotation (`LessonNote`) scoped strictly to `userId` and denormalized with `courseId`: either a free-standing note, a reading/assignment text highlight (`anchor` + `color`), or a video timestamped note (`timestampSec`).

Code: `LessonNote` (`body`, `anchor`, `color`, `timestampSec`)

Source:

- code: src/app/api/lessons/[id]/notes/route.ts#POST
- code: src/app/api/notes/[id]/route.ts#PATCH

### Quiz

An auto-graded assessment (`Quiz`) attached 1:1 to a `Lesson` (`lessonId`), holding `Question` and `QuestionOption` rows, saved replace-all via `PUT /api/lessons/{id}/quiz` and graded server-side via `gradeQuestion`.

Code: `Quiz`, `Question`, `QuestionOption`, `gradeQuestion`

Source:

- decision: D-23
- decision: D-419
- code: src/app/api/lessons/[id]/quiz/route.ts#PUT
- code: src/lib/quiz-grade.ts#gradeQuestion

### Question type

The `QuestionType` enum governing question authoring, answer-key stripping, and grading: `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`, `FILL_BLANK`, `MATCHING`, `CHART`, `CLASSIFICATION`, `ORDERING`, and `GROUP`.

Code: `QuestionType`, `QuizMediaKind` (`IMAGE`, `VIDEO`, `AUDIO`)

Source:

- decision: D-254
- code: src/lib/validation.ts#QUESTION_TYPES
- code: src/lib/quiz-grade.ts#gradeQuestion

### Question pool

Per-attempt randomization (`Quiz.poolSize`, `Quiz.shuffleQuestions`, `Quiz.shuffleOptions`) gated on `quiz_random_pool` (owner tier) and drawn by `drawServed` into `QuizAttempt.servedQuestions` at `POST /api/lessons/{id}/quiz/start`.

Code: `Quiz.poolSize`, `Quiz.shuffleQuestions`, `Quiz.shuffleOptions`, `drawServed`, `isExamQuiz`

Source:

- decision: D-205
- code: src/lib/quiz-exam.ts#drawServed
- code: src/app/api/lessons/[id]/quiz/start/route.ts#POST

### Quiz attempt

A learner's submission record (`QuizAttempt`) for a `QUIZ` lesson, storing `score`, `passed`, `answers`, `questionResults`, `retakeReflection`, `durationSeconds`, and (for exam quizzes) `servedQuestions` and `startedAt` created at `start` and finalized at `submit`.

Code: `QuizAttempt` (`servedQuestions`, `startedAt`, `questionResults`, `integrity`)

Source:

- decision: D-220
- decision: D-225
- code: src/app/api/lessons/[id]/quiz/start/route.ts#POST
- code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST

### Retry cap

A teacher-authored limit (`Quiz.maxAttempts`, `null` = unlimited) on how many attempts a learner may make on a `QUIZ` lesson, enforced at `POST /api/lessons/{id}/quiz/start` (for exam quizzes) or `POST /api/lessons/{id}/quiz/submit` (for legacy quizzes) with 429 when exhausted.

Code: `Quiz.maxAttempts`

Source:

- decision: D-226
- code: src/app/api/lessons/[id]/quiz/start/route.ts#POST
- code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST

### Pass threshold

The minimum percentage score (`Quiz.passingScore`, 0–100, default `70`) required to pass a quiz (`score >= passingScore`); any passed `QUIZ` lesson becomes `COMPLETED` in `LessonProgress` regardless of `Quiz.required`.

Code: `Quiz.passingScore`, `Quiz.required`

Source:

- decision: D-23
- code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST

### Answer review

Per-question feedback (`lastAttempt.results` in `GET /api/lessons/{id}/quiz` and `results` from `POST /submit`) carrying `correct`, `correctOptionIds`/`correctBlanks`/`correctPairs`/`correctOrdering`, and `explanation`. `GET` reveals it only once the lesson is `COMPLETED` (non-exam); `POST /submit` returns it immediately on every graded submit regardless of pass/fail (`OQ-014-1`, whereas 409 `QUIZ_TIME_EXPIRED` carries no results), while `QuizRunner` hides review on failed required quizzes per D-228.

Code: `gradeQuestion`, `buildQuestionResults`

Source:

- decision: D-216
- decision: D-220
- decision: D-228
- code: src/app/api/lessons/[id]/quiz/route.ts#GET
- code: src/lib/quiz-question-results.ts#buildQuestionResults

### Audio play cap

A server-enforced limit (`Question.data.audioMaxPlays`, `0`/absent = unlimited) on how many times a learner may play a question's audio prompt, tracked in `QuizAudioPlay` keyed by `(userId, questionId, attemptKey)` with `playedAt` capped at `PLAY_TIMELINE_CAP` (12).

Code: `QuizAudioPlay`, `resolveAudioMaxPlays`, `attemptKeyOf`, `PLAY_TIMELINE_CAP`

Source:

- decision: D-250
- decision: D-252
- code: src/app/api/lessons/[id]/quiz/audio-play/route.ts#POST
- code: src/lib/quiz-audio-plays.ts#resolveAudioMaxPlays

### Question bank

A teacher's personal, cross-course repository of reusable questions (`BankQuestion`, `BankQuestionOption`), gated on actor-scoped `question_bank_size` and copied into quizzes via copy-on-use snapshots (`BankPickerDialog`) so later bank edits never mutate live quizzes.

Code: `BankQuestion`, `BankQuestionOption`

Source:

- decision: D-137
- code: src/app/api/bank/questions/route.ts#GET
- code: src/app/api/bank/questions/route.ts#POST

### Proctoring

Per-course exam integrity monitoring configured in `CourseProctorConfig` (`enabled`, `awayGraceSeconds`, `pledgeText`, gated on `quiz_proctoring` when enabling), armed on the learner client only while an attempt is active (`useQuizProctor`), and server-scored into `QuizAttempt.integrity` (`risk`: `low` / `medium` / `high`) via `summarizeIntegrity`.

Code: `CourseProctorConfig`, `requireProctorOwner`, `getProctorPolicy`, `summarizeIntegrity`, `useQuizProctor`

Source:

- decision: D-182
- decision: D-350
- code: src/lib/proctor-config.ts#requireProctorOwner
- code: src/lib/quiz-proctor.ts#summarizeIntegrity
- code: src/hooks/useQuizProctor.ts#useQuizProctor

### Assignment

A teacher-graded task (`Assignment`) attached 1:1 to a `Lesson` (`LessonType.ASSIGNMENT`), holding `maxPoints`, `dueAt`, `allowLate`, `askRevisionReason`, `submissionTypes` (`TEXT` / `FILE`), file limits (`maxFileSizeMB`, `maxFiles`), and either a `rubric` or multi-question `questions`.

Code: `Assignment`, `LessonType.ASSIGNMENT`, `assignmentSchema`

Source:

- decision: D-136
- decision: D-255
- code: src/app/api/lessons/[id]/assignment/route.ts#PUT
- code: src/lib/validation.ts#assignmentSchema

### Assignment question

One prompt inside `Assignment.questions` (up to `MAX_ASSIGNMENT_QUESTIONS = 20`) with `inputKind` in `ASSIGNMENT_INPUT_KINDS` (`"SHORT"`, `"LONG"`, or `"CHOICE"`), warning-only word/character bounds, public `context`/`hint`, and secret `sample`/`explanation` unlocked via `hintsUnlocked`; mutually exclusive with `Assignment.rubric` and always manually graded.

Code: `ASSIGNMENT_INPUT_KINDS`, `AssignmentQuestion`, `stripQuestionHints`, `hintsUnlocked`

Source:

- decision: D-256
- decision: D-420
- code: src/lib/assignment-questions.ts#ASSIGNMENT_INPUT_KINDS
- code: src/lib/assignment-questions.ts#hintsUnlocked

### Submission

A learner's current assignment hand-in (`Submission`), uniquely keyed by `(assignmentId, userId)` with lifecycle `SubmissionStatus` (`SUBMITTED`, `GRADED`, `RETURNED`), R2 body at `submissionContentKey` (`{ answers }` or legacy ProseMirror doc), and `attachments` descriptors.

Code: `Submission`, `SubmissionStatus` (`SUBMITTED`, `GRADED`, `RETURNED`), `submissionContentKey`

Source:

- decision: D-136
- code: src/app/api/lessons/[id]/submissions/route.ts#POST
- code: src/utils/submission-content.ts#submissionContentKey

### Submission version

An immutable snapshot (`SubmissionVersion`) created on every successful `POST /api/lessons/{id}/submissions` (`versionNo = max + 1`), pointing to an immutable R2 body key (`submissionVersionKey`), optional `revisionReason`, `attachments`, and a mirrored grade snapshot (`mirrorGradeToLatestVersion`).

Code: `SubmissionVersion`, `recordSubmissionVersion`, `mirrorGradeToLatestVersion`, `submissionVersionKey`

Source:

- decision: D-469
- code: src/lib/submission-versions.ts#recordSubmissionVersion
- code: src/lib/submission-versions.ts#mirrorGradeToLatestVersion
- code: src/utils/submission-content.ts#submissionVersionKey

### Grade / Score

An integer point score (`Submission.grade`, `0..Assignment.maxPoints`, with optional per-criterion or per-question `Submission.rubricScores` summing to `grade`) awarded by teaching staff via `PATCH /api/submissions/{id}` (required for both `GRADED` and `RETURNED` statuses, so a `RETURNED` submission also carries a `grade` — see `OQ-019-1`), or a percentage score (`QuizAttempt.score`, `LessonProgress.score`) for quizzes.

Code: `Submission.grade`, `Submission.rubricScores`, `submissionGradeSchema`

Source:

- decision: D-136
- decision: D-256
- code: src/app/api/submissions/[id]/route.ts#PATCH
- code: src/lib/validation.ts#submissionGradeSchema

### Feedback

Written teacher commentary (`Submission.feedback`, up to 5000 characters, mirrored to `SubmissionVersion.feedback`) attached when grading or returning a submission via `PATCH /api/submissions/{id}` and displayed to the learner in `AssignmentSubmit`.

Code: `Submission.feedback`, `SubmissionVersion.feedback`

Source:

- decision: D-136
- code: src/app/api/submissions/[id]/route.ts#PATCH
- code: src/app/courses/components/AssignmentSubmit.tsx#AssignmentSubmit

### Rubric

An optional grading breakdown (`Assignment.rubric`, `{ criteria: [{ title, description?, maxPoints }] }`) gated on the course owner's `grading_rubric` entitlement (`requireFeatureForTier`), whose unique criterion `maxPoints` must sum to `Assignment.maxPoints`; mutually exclusive with `Assignment.questions`.

Code: `Assignment.rubric`, `rubricSchema`, `FEATURES.GRADING_RUBRIC`

Source:

- decision: D-136
- decision: D-439
- code: src/app/api/lessons/[id]/assignment/route.ts#PUT
- code: src/lib/validation.ts#rubricSchema

### Comment template

A teacher or admin's personal reusable grading comment (`CommentTemplate`, max 50 per account, deduplicated per `(ownerId, text)` via `withAdvisoryLock`), strictly scoped to `ownerId === user.id` on read, create, and delete.

Code: `CommentTemplate`, `commentTemplateCreateSchema`

Source:

- decision: D-439
- code: src/app/api/comment-templates/route.ts#POST
- code: src/app/api/comment-templates/[id]/route.ts#DELETE

### Gradebook

The per-course students × graded-items (`QUIZ` best percentage and `ASSIGNMENT` points) matrix assembled by `buildGradebook`, served via `GET /api/courses/{id}/gradebook` (with proctoring fields stripped for non-staff) and rendered in `/teach/classroom/[courseId]/gradebook` (`GradebookView`).

Code: `buildGradebook`, `Gradebook`, `GradebookView`

Source:

- decision: D-136
- decision: D-440
- decision: D-442
- code: src/lib/gradebook.ts#buildGradebook
- code: src/app/teach/components/GradebookView.tsx#GradebookView

### Gradebook export

A single-`MANAGED`-class download via `GET /api/courses/{id}/gradebook/export` (gated on the course owner's `gradebook_export`, bypassed by `admin`) producing either UTF-8 BOM CSV (`gradebookToCsv`) or multi-sheet `.xlsx` (`buildClassroomWorkbook` + `addResearchExportSheets`, with `Asia/Ho_Chi_Minh` timestamps and `D-473` study-time columns).

Code: `gradebookToCsv`, `buildClassroomWorkbook`, `addResearchExportSheets`, `EXPORT_SHEET_IDS`

Source:

- decision: D-407
- decision: D-469
- decision: D-473
- code: src/app/api/courses/[id]/gradebook/export/route.ts#GET
- code: src/lib/classroom-excel.ts#buildClassroomWorkbook
- code: src/lib/export-sheets.ts#EXPORT_SHEET_IDS

### Integrity review

The teaching team's acknowledgement of flagged `QuizAttempt.integrity` alerts via `POST /api/lessons/{id}/integrity-review`, stamping `integrityReviewedAt` and `integrityReviewedById` on matching unreviewed `QUIZ` attempts.

Code: `QuizAttempt.integrityReviewedAt`, `QuizAttempt.integrityReviewedById`, `integrityReviewSchema`

Source:

- code: src/app/api/lessons/[id]/integrity-review/route.ts#POST
- code: src/lib/validation.ts#integrityReviewSchema

### Course

The top-level authored syllabus container (`Course`), owned by a teacher (`ownerId`), automatically paired with one `OPEN` self-study class (`openClassId`) at creation, and structured into `Module`s, optional `Section`s, and `Lesson`s.

Code: `Course`, `courseCreateSchema`, `courseUpdateSchema`

Source:

- decision: D-287
- code: src/app/api/courses/route.ts#POST
- code: src/app/api/courses/[id]/route.ts#PATCH

### Course setting

A signed-in user's personal player reading preferences (`CourseSetting`: `fontScale`, `contentWidth`, `focusMode`, `hideWidgets`) scoped to `(userId, courseId)`, seeded for new learners from the course owner's reading defaults (`courseDefaultsFromOwner`) without plan gates.

Code: `CourseSetting`, `courseSettingSchema`, `courseDefaultsFromOwner`

Source:

- code: src/app/api/courses/[id]/settings/route.ts#PUT
- code: src/lib/course-settings.ts#courseDefaultsFromOwner

### Module

An ordered top-level section of a `Course` (`Module`) that holds `Lesson`s and optional `Section` sub-modules, and supports password or schedule-window access locks (`module_access_lock`).

Code: `Module`, `moduleCreateSchema`, `moduleUpdateSchema`

Source:

- decision: D-410
- code: src/app/api/courses/[id]/modules/route.ts#POST
- code: src/app/api/modules/[id]/route.ts#PATCH

### Section

An optional titled sub-module (`Section`) inside a `Module` used to group lessons and optionally apply a middle-tier access lock; deleting a `Section` ungroups its lessons (`sectionId: null`) rather than deleting them.

Code: `Section`, `sectionCreateSchema`, `sectionUpdateSchema`

Source:

- decision: D-410
- code: src/app/api/modules/[id]/sections/route.ts#POST
- code: src/app/api/sections/[id]/route.ts#DELETE

### Lesson

A single typed learning unit (`Lesson`: `READING`, `VIDEO`, `AUDIO`, `QUIZ`, `DISCUSSION`, `ASSIGNMENT`) inside a `Module` (and optionally a `Section`), whose reading body lives as ProseMirror `doc` JSON in Cloudflare R2 (`courses/<courseId>/lessons/<lessonId>.json`).

Code: `Lesson`, `lessonCreateSchema`, `lessonUpdateSchema`, `lessonContentSchema`

Source:

- decision: D-455
- code: src/app/api/modules/[id]/lessons/route.ts#POST
- code: src/app/api/lessons/[id]/content/route.ts#PUT

### Lesson attachment

A downloadable file (`LessonAttachment`) attached to a course (`lessonId: null`) or a specific lesson, uploaded directly to R2 via presigned PUT within the course owner's `lesson_attachment_max_mb` and `storage_max_mb` limits and served through 302 presigned redirects (`GET /api/attachments/{id}/download`).

Code: `LessonAttachment`, `canDownloadAttachment`

Source:

- decision: D-329
- decision: D-331
- code: src/app/api/courses/[id]/attachments/route.ts#POST
- code: src/app/api/attachments/[id]/download/route.ts#GET

### Course edit log

An append-and-coalesce audit record (`CourseEditLog`, 10-minute coalesce window via `recordCourseEdit`, 365-day retention purged by cron) visible only to the `teacher-owner` and `admin` (`GET /api/courses/{id}/edit-log`).

Code: `CourseEditLog`, `recordCourseEdit`, `listCourseEditLog`, `purgeCourseEditLog`

Source:

- decision: D-476
- code: src/lib/course-edit-log.ts#recordCourseEdit
- code: src/app/api/courses/[id]/edit-log/route.ts#GET

### Course backup

An owner-or-admin-only JSON snapshot (`buildCourseBackup`) of a course's module/section/lesson tree, R2 lesson bodies, quizzes, assignments, and attachment metadata (export excludes learner data, `bunnyVideoId`/`audioTranscript`, and course-level metadata beyond `id` and `title`), gated on `COURSE_BACKUP_RESTORE` (Ultra, admin bypass) and restorable via `restoreCourseBackup` (preserving `Module`/`Section`/`Lesson` IDs, keeping `Assignment` IDs only on surviving lessons, deleting absent modules/lessons/assignments with their cascaded learner rows, and deleting and recreating `Quiz` questions/options and `LessonAttachment` rows).

Code: `buildCourseBackup`, `restoreCourseBackup`, `requireCourseBackupAccess`

Source:

- decision: D-155
- decision: D-487
- code: src/lib/course-backup-access.ts#requireCourseBackupAccess
- code: src/lib/course-backup-export.ts#buildCourseBackup
- code: src/lib/course-backup-restore.ts#restoreCourseBackup

### Category

A grouped subject taxonomy row (`Category`: `slug`, bilingual `name`/`groupName`, `group`, optional `icon`) used to classify courses and power `/courses/category/[slug]` browse pages.

Code: `Category`, `categoryBrowseHref`

Source:

- code: src/lib/browse-routes.ts#categoryBrowseHref
- code: src/app/courses/category/[slug]/page.tsx#CategoryBrowsePage

### Course overview

The public Coursera-style landing page (`/courses/[slug]`, `getCourseOverviewData`) displaying course metadata, syllabus titles/durations, instructor profile summary, series siblings, and enrollment CTA without exposing lesson bodies, media URLs, or `passwordHash`.

Code: `getCourseOverviewData`, `canViewOverview`, `CourseOverview`

Source:

- decision: D-147
- code: src/utils/get-course-overview.ts#getCourseOverviewData
- code: src/lib/course-access.ts#canViewOverview
- code: src/app/courses/components/overview/CourseOverview.tsx#CourseOverview

### Course series

A teacher-owned ordered shelf of related courses (`CourseSeries`) with a Vietnamese-safe `slug`, rendered as `SeriesCoursesTab` on `/courses/[slug]` when more than one course in the series is visible to the viewer.

Code: `CourseSeries`, `SeriesCoursesTab`

Source:

- decision: D-147
- code: src/app/api/series/route.ts#POST
- code: src/app/courses/components/overview/SeriesCoursesTab.tsx#SeriesCoursesTab

### Course favorite

A per-user bookmark (`CourseFavorite`, keyed by `(userId, courseId)`) toggled via `POST`/`DELETE /api/courses/{id}/favorite` and `ModernFavoriteButton`, guarded by `getCourseViewAccess` on create so hidden courses cannot be probed.

Code: `CourseFavorite`, `ModernFavoriteButton`

Source:

- decision: D-133
- code: src/app/api/courses/[id]/favorite/route.ts#POST
- code: src/components/ModernFavoriteButton/index.tsx#ModernFavoriteButton

### Course invite

An email-based allowlist entry (`CourseInvite`, keyed by `(courseId, email)`) managed by the course owner or admin for `PRIVATE` courses; grants `canViewOverview` (and `canViewContent` directly for non-team `teacher`s who cannot enroll).

Code: `CourseInvite`, `courseInviteSchema`

Source:

- decision: D-41
- code: src/app/api/courses/[id]/invites/route.ts#POST
- code: src/lib/course-access.ts#canViewContent

### Share link

An opaque 18-character hex `Course.shareToken` managed by the course owner or admin (`POST`/`DELETE /api/courses/{id}/share`). Since guest mode removal (D-465), `?share=` requires sign-in and routes enrollable learners through `ShareClaimGate` into the `OPEN` class while granting non-team `teacher`s read-only player access.

Code: `generateShareToken`, `resolveSharedCourse`, `verifyShareToken`, `ShareClaimGate`, `ShareLinkNotice`

Source:

- decision: D-391
- decision: D-465
- code: src/lib/share-access.ts#resolveSharedCourse
- code: src/app/courses/components/ShareClaimGate.tsx#ShareClaimGate

### Discussion message

A one-level threaded comment or reply (`DiscussionMessage`, optional `parentId`) on a lesson, supporting free-text (`body`), an optional single Cloudinary image attachment (`imageUrl`, ≤2 MB), or required structured field values (`fields` JSON validated against `Lesson.discussionFields` for non-staff top-level posts); authored without an edit window and moderatable by `admin` or `isCourseTeacher`.

Code: `DiscussionMessage`, `discussionMessageSchema`, `validateFieldValues`, `DiscussionThread`

Source:

- decision: D-89
- code: src/app/api/lessons/[id]/discussion/route.ts#POST
- code: src/app/api/discussion/[id]/route.ts#DELETE
- code: src/app/courses/components/DiscussionThread.tsx#DiscussionThread

### Course announcement

A class-scoped `Notification` (`type = "TRANSACTIONAL"`, `audience = "COURSE"`, `classId` required on new posts) created by teaching staff via `POST /api/courses/{id}/announcements`, fanned out on read to active and former `ClassMembership` holders of that class (with optional owner-tier-gated email delivery via `FEATURES.ANNOUNCEMENT_EMAIL`).

Code: `createCourseAnnouncement`, `listCourseAnnouncements`, `courseAnnouncementSchema`, `AnnouncementsManager`

Source:

- decision: D-139
- code: src/app/api/courses/[id]/announcements/route.ts#POST
- code: src/lib/notifications.ts#createCourseAnnouncement
- code: src/app/teach/components/classroom/AnnouncementsManager.tsx#AnnouncementsManager

### Notification

An in-app inbox item (`Notification`) typed by `NotificationType` (`TRANSACTIONAL`, `MARKETING`, `SYSTEM`) and targeted by `NotificationAudience` (`USER`, `ALL`, `COURSE`), fanned out on read via `getInbox` and purged only when `expiresAt` has passed (`cleanupExpiredNotifications`).

Code: `Notification`, `NotificationType`, `NotificationAudience`, `getInbox`, `createTransactionalNotification`

Source:

- decision: D-43
- code: src/lib/notifications.ts#getInbox
- code: src/lib/notifications.ts#createTransactionalNotification
- code: src/app/api/cron/notifications-cleanup/route.ts#GET

### Notification receipt

A per-user interaction record (`NotificationReceipt`, uniquely keyed by `(notificationId, userId)`) storing `readAt` and `dismissedAt` for fan-out-on-read notifications; absence of a receipt means unread and not dismissed.

Code: `NotificationReceipt`, `markRead`, `dismiss`, `markAllRead`

Source:

- decision: D-43
- code: src/lib/notifications.ts#markRead
- code: src/lib/notifications.ts#dismiss
- code: src/lib/notifications.ts#markAllRead

### Notification preference

Per-user marketing consent (`NotificationPreference.marketingOptIn`, boolean, defaulting to `false` when no row exists), enforced at read time in `getInbox` to hide `ALL`-audience `MARKETING` broadcasts unless opted in while leaving `SYSTEM` and `TRANSACTIONAL` items unaffected.

Code: `NotificationPreference`, `getPreference`, `setPreference`, `NotificationPreferencesSection`

Source:

- decision: D-43
- code: src/lib/notifications.ts#getPreference
- code: src/lib/notifications.ts#setPreference
- code: src/components/Auth/NotificationPreferencesSection.tsx#NotificationPreferencesSection

### Realtime token

A short-lived (1-hour TTL) HS256 JWT minted by `mintSupabaseToken` (`sub = userId`, `role = "authenticated"`, signed with `SUPABASE_JWT_SECRET`) via `GET /api/notifications/realtime-token` so `getSupabaseBrowser` can authenticate Supabase Realtime `postgres_changes` subscriptions in `HeaderNotificationBell`.

Code: `mintSupabaseToken`, `getSupabaseBrowser`

Source:

- decision: D-44
- code: src/lib/supabase-token.ts#mintSupabaseToken
- code: src/lib/supabase-browser.ts#getSupabaseBrowser
- code: src/app/api/notifications/realtime-token/route.ts#GET

### Certificate configuration

Per-course 1:1 settings (`CourseCertConfig`) controlling certificate issuance (`enabled`, `language`, `mode` `"builtin"` | `"custom"`, built-in `templateId`/`accentColor`/`logoKey`/`signatureKey`/`issuerName`/`issuerTitle`, and custom-mode `uploadKey`/`uploadType`/`anchors`), managed by the course owner or `admin` through `requireCertOwner` and `CertificateSettings`.

Code: `CourseCertConfig`, `requireCertOwner`, `CertificateSettings`, `CertAnchorEditor`

Source:

- decision: D-124
- code: src/lib/cert-config.ts#requireCertOwner
- code: src/app/api/courses/[id]/certificate/route.ts#PUT
- code: src/app/teach/components/CertificateSettings.tsx#CertificateSettings

### Certificate

A completion credential (`Certificate`, unique on `(userId, courseId)` and `code`, `onDelete: Cascade` on `User` and `Course`) issued once by `checkAndIssueCert` when `CourseCertConfig.enabled` is `true`, the course owner holds `FEATURES.COURSE_CERTIFICATE`, and a learner with a `MANAGED` `ClassMembership` completes 100% of required (`optional: false`) lessons, freezing `studentName`, `courseTitle`, `issuerName`, `language`, and an R2 PDF (`certs/issued/{id}.pdf`) against subsequent course edits.

Code: `Certificate`, `checkAndIssueCert`, `isCourseComplete`, `isEligibleForCertificate`

Source:

- decision: D-124
- decision: D-203
- code: src/lib/cert-service.ts#checkAndIssueCert
- code: src/app/api/account/certs/[courseId]/route.ts#GET

### Credential code

A public verification identifier formatted `LH-XXXX-XXXX` using a 32-character Crockford-like `ALPHABET` (omitting `I`, `L`, `O`, `U`), generated by `generateCertCode` and normalized on `/verify` by `normalizeCertCode` for lookup at `/verify/[code]`.

Code: `generateCertCode`, `normalizeCertCode`, `ALPHABET`, `CertificateLookup`, `VerifyPage`

Source:

- decision: D-124
- decision: D-388
- code: src/lib/cert-code.ts#generateCertCode
- code: src/lib/cert-code-format.ts#normalizeCertCode
- code: src/app/verify/[code]/page.tsx#VerifyPage

### Certificate revocation request

A teacher-submitted request (`CertRevocationRequest`, status `"pending"` | `"approved"` | `"rejected"`) created via `POST /api/courses/{id}/certificate/revoke-request` and resolved by an `admin` via `PATCH /api/admin/certificates/{code}/revoke` and `RevocationQueue` (marking `Certificate.revoked = true` on `"approve"` and logging to `AdminAuditLog`).

Code: `CertRevocationRequest`, `RevocationQueue`

Source:

- decision: D-124
- code: src/app/api/courses/[id]/certificate/revoke-request/route.ts#POST
- code: src/app/api/admin/certificates/[code]/revoke/route.ts#PATCH
- code: src/app/admin/certificates/RevocationQueue.tsx#RevocationQueue

### Role-choice gate

A mandatory post-login gate (`needsRoleChoice` in `AuthGuard`) for accounts with `User.roleChosenAt === null` (created via Google OAuth without `intendedRole`), redirecting non-admin users to `/onboarding/role` to accept terms if needed and choose `student` or `teacher`.

Code: `needsRoleChoice`, `ONBOARDING_ROLE_PATH`, `OnboardingRolePage`

Source:

- decision: D-326
- code: src/components/AuthGuard/needsRoleChoice.ts#needsRoleChoice
- code: src/app/onboarding/role/page.tsx#OnboardingRolePage

### Temporary-password gate

A forced password-change gate (`needsPasswordChange` in `AuthGuard`) triggered when `databaseHooks.session.create.before` (`decideTempPasswordSession`) flags `Session.forcePasswordChange = true` on `/sign-in/email` or `/verify-email` for a non-demo user with an active admin-issued temporary password, redirecting to `/onboarding/password` until changed.

Code: `needsPasswordChange`, `decideTempPasswordSession`, `ForcedPasswordForm`

Source:

- decision: D-474
- code: src/lib/temp-password.ts#decideTempPasswordSession
- code: src/components/AuthGuard/needsPasswordChange.ts#needsPasswordChange
- code: src/app/onboarding/password/ForcedPasswordForm.tsx#ForcedPasswordForm

### Device link

A cross-device QR sign-in flow backed by `DeviceLoginRequest` (`PENDING` → `APPROVED` → `CONSUMED`), binding the requesting browser via an `httpOnly` `dl_poll_{requestId}` cookie (`matchesPollSecret`) so an authenticated phone can approve `/api/device-link/{requestId}/approve` and the desktop can mint its own session via `POST /api/auth/device-link/claim` (`deviceLinkClaim`).

Code: `DeviceLoginRequest`, `deviceLinkClaim`, `matchesPollSecret`, `QrLogin`, `LinkDevicePage`

Source:

- decision: D-464
- decision: D-486
- code: src/lib/auth-plugins/device-link-claim.ts#handleDeviceLinkClaim
- code: src/app/api/device-link/route.ts#POST
- code: src/app/link-device/page.tsx#LinkDevicePage

### Device limit

A per-tier cap (`FEATURES.DEVICE_LIMIT`: `free` 1, `premium` 3, `ultra` 3) on concurrent active sessions per user, enforced in `databaseHooks.session.create.after` by evicting the oldest sessions via `internalAdapter.deleteSessions`.

Code: `FEATURES.DEVICE_LIMIT`, `DevicesSection`

Source:

- decision: D-99
- decision: D-269
- code: src/lib/auth-server.ts#auth
- code: src/components/Auth/DevicesSection.tsx#DevicesSection

### Login event

An audit row (`LoginEvent`) recorded in `databaseHooks.session.create.after` via `recordLoginEvent` for every non-impersonated sign-in (`ip`, `userAgent`, `deviceId` from `lh_did`, `method` from `loginMethodFromPath`), purged after 30 days by `runHealthCheck`.

Code: `LoginEvent`, `recordLoginEvent`, `loginMethodFromPath`, `DEVICE_COOKIE`

Source:

- code: src/lib/login-events.ts#recordLoginEvent
- code: src/lib/health/run-health-check.ts#runHealthCheck

### Session sentinel

A client-side watchdog (`SessionSentinel`, mounted by `AuthGuard` and `OnboardingLayout`) that redirects to `/login` via `router.replace` if the session disappears mid-page, except during loading, fetch error, or an intentional sign-out (`isIntentionalSignOut`).

Code: `SessionSentinel`, `beginIntentionalSignOut`, `isIntentionalSignOut`

Source:

- decision: D-327
- code: src/components/AuthGuard/SessionSentinel.tsx#SessionSentinel
- code: src/lib/signout-intent.ts#beginIntentionalSignOut

### Role-choice gate

An onboarding checkpoint (`needsRoleChoice` in `AuthGuard`) that redirects non-admin users with `User.roleChosenAt = null` (typically OAuth sign-ups) to `/onboarding/role` (`OnboardingLayout` + `OnboardingRolePage`) to pick `student` or `teacher` and accept terms if `termsAcceptedAt = null`.

Code: `needsRoleChoice`, `OnboardingLayout`, `OnboardingRolePage`, `OnboardingConsentProvider`

Source:

- decision: D-326
- decision: D-464
- code: src/components/AuthGuard/needsRoleChoice.ts#needsRoleChoice
- code: src/app/onboarding/layout.tsx#OnboardingLayout
- code: src/app/onboarding/role/page.tsx#OnboardingRolePage

### Role switch

Self-service switching between `student` and `teacher` via `RoleSwitchModal` and `POST /api/account/role` (`prisma.user.update` + `refreshUserSessionCache`), preserving enrollments, courses, classes, co-teacher rows, and subscription tier; `teacher → student` uses a 2-step 10-second countdown when `GET /api/account/role-stats` reports teaching data or fails.

Code: `RoleSwitchModal`, `selfRoleSchema`, `homeFor`

Source:

- decision: D-374
- decision: D-375
- decision: D-376
- code: src/app/api/account/role/route.ts#POST
- code: src/app/api/account/role-stats/route.ts#GET
- code: src/components/Auth/RoleSwitchModal.tsx#RoleSwitchModal

### Theme skin

An app-wide color, font, shadow, and shape preset (`User.themePreset`) paired with background pattern intensity (`User.patternIntensity`: `flat`, `soft`, `bold`), freely selectable by any role or tier on `/account/theme` (`ThemeGallery` + `PATCH /api/account/theme`) and overridden on course pages by the course owner's skin (`SkinThemeProvider`).

Code: `ThemeGallery`, `ThemeRegistry`, `SkinThemeProvider`, `updateThemeSchema`

Source:

- decision: D-181
- decision: D-356
- decision: D-360
- decision: D-364
- code: src/app/api/account/theme/route.ts#PATCH
- code: src/app/account/theme/ThemeGallery.tsx#ThemeGallery
- code: src/themes/SkinThemeProvider.tsx#SkinThemeProvider

### Impersonation

An admin-only Better Auth flow (`/api/auth/admin/impersonate-user` and `/api/auth/admin/stop-impersonating`) that swaps the admin's session for a 1-hour session with `impersonatedBy` set, audited server-side via `recordImpersonationAudit`, surfaced by `ImpersonationBanner`, and propagated into `getAuthContext` (`impersonatorId` in `CourseEditLog`, blocking QR approval).

Code: `ImpersonationBanner`, `recordImpersonationAudit`, `impersonatedBy`

Source:

- decision: D-466
- code: src/lib/impersonation-audit.ts#recordImpersonationAudit
- code: src/components/ImpersonationBanner/index.tsx#ImpersonationBanner
- code: src/lib/auth.ts#getAuthContext

### Demo account

A batch-created marketing/evaluation account (`User.isDemo = true`, `giaovien<NN>@ngoinhanho.com.vn` or `hocsinh<NN>@ngoinhanho.com.vn`, max 99 per role) created via `POST /api/admin/demo-accounts` and hidden by default in `/admin/users`. Demo teachers are created with a 14-day `ultra` window anchored at creation, but `user.create.before` persists them as `role: "student"` (`roleChosenAt: null`, `termsAcceptedAt: null`); first non-impersonated sign-in stamps `demoFirstLoginAt` with no Ultra re-anchor (`demoTeacherTierPatch` returns `null`) and sends the user to `/onboarding/role` (`OQ-050-1`). Demo accounts are never auto-banned when the 14 days expire (`D-470`).

Code: `demoTeacherTierPatch`, `nextDemoNumbers`, `CreateDemoAccountsDialog`

Source:

- decision: D-343
- decision: D-470
- code: src/app/api/admin/demo-accounts/route.ts#POST
- code: src/lib/demo-accounts.ts#demoTeacherTierPatch
- code: src/app/admin/users/CreateDemoAccountsDialog.tsx#CreateDemoAccountsDialog
- code: src/lib/auth-server.ts#auth
- code: src/components/AuthGuard/needsRoleChoice.ts#needsRoleChoice

### Admin audit log

An append-only audit record (`AdminAuditLog`, owned by Platform ops) written via `logAdminAction` and `recordImpersonationAudit` for admin mutations (includes `user.update`, `user.delete`, `user.ban`, `user.unban`, `user.login_warning`, `password.reset`, `user.set_password`, `role.set`, `sessions.revoke`, `sessions.revoke_all`, `user.create_demo_batch`, `impersonate.start`, `impersonate.stop`).

Code: `AdminAuditLog`, `logAdminAction`, `recordImpersonationAudit`

Source:

- decision: D-42
- decision: D-466
- code: src/lib/admin-audit.ts#logAdminAction
- code: src/lib/impersonation-audit.ts#recordImpersonationAudit

### Plan

A subscription tier (`Plan`, seeded as `"free"`, `"premium"`, `"ultra"`, and extensible by admins via `/admin/plans` — though `adminSetTierSchema` currently hard-codes those three keys) ordered by `rank` (`0`, `1`, `2`, …), with per-interval VND prices in `PlanPrice` (`MONTH`, `QUARTER`, `YEAR`) and per-feature values in `PlanFeature`.

Code: `Plan`, `PlanPrice`, `applyPlanPrices`

Source:

- decision: D-99
- decision: D-284
- code: src/lib/plan-prices.ts#applyPlanPrices

### Feature registry

The code-owned `FEATURE_REGISTRY` (`src/configs/features.ts`) declaring every gated capability's key, `valueType` (`boolean | number | enum`), fail-closed `default`, `FeatureCategory`, and optional `unit`/`options`, synced against seed and `vi.ts`/`en.ts` (`D-200`). DB `Feature` and `PlanFeature` rows store per-plan overrides and global `enabled` flags.

Code: `FEATURE_REGISTRY`, `FEATURES`, `Feature`, `PlanFeature`

Source:

- decision: D-99
- decision: D-200
- code: src/configs/features.ts#FEATURE_REGISTRY
- code: scripts/check-feature-sync.ts#registryKeys

### Effective tier

The plan key resolved from `User.tier` and `User.tierExpiresAt` via `effectiveTier` (`src/lib/subscription-core.ts`): active before `tierExpiresAt` and through the 7-day Vietnam-time grace period, then `"free"` (`D-472`). Authoring gates resolve on the course owner's effective tier (`requireFeatureForTier` + `OwnerEntitlementContext`, `D-219`) with opt-in `{ isAdmin: true }` (`D-487`).

Code: `effectiveTier`, `subscriptionPhase`, `requireFeatureForTier`, `OwnerEntitlementProvider`

Source:

- decision: D-219
- decision: D-472
- decision: D-487
- code: src/lib/subscription-core.ts#effectiveTier
- code: src/lib/entitlements.ts#requireFeatureForTier
- code: src/contexts/OwnerEntitlementContext.tsx#OwnerEntitlementProvider

### Grace period

The 7-day window (`GRACE_DAYS = 7`, ending `23:59:59.999` `Asia/Ho_Chi_Minh` on day `+7`, `D-472`) after `User.tierExpiresAt` during which a non-demo user keeps their paid tier while receiving `GRACE_START` / `GRACE_LAST` reminders before `expireDueSubscriptions` downgrades them to `"free"`.

Code: `GRACE_DAYS`, `graceEndsAt`, `graceCutoff`, `expireDueSubscriptions`

Source:

- decision: D-472
- code: src/lib/subscription-core.ts#graceEndsAt
- code: src/lib/subscription.ts#expireDueSubscriptions

### Subscription event

An append-only audit row (`SubscriptionEvent`) recording every tier/expiry transition (`GRANT`, `RENEW`, `UPGRADE`, `DOWNGRADE`, `EXPIRE`, `ADMIN` in `SUBSCRIPTION_EVENT_TYPES`), including admin grants (`PATCH /api/admin/users/{id}/tier`) and cron expiries.

Code: `SubscriptionEvent`, `SUBSCRIPTION_EVENT_TYPES`, `grantTierByAdmin`

Source:

- decision: D-184
- decision: D-460
- code: src/lib/status-values.ts#SUBSCRIPTION_EVENT_TYPES
- code: src/lib/subscription.ts#grantTierByAdmin

### Owner usage

Monthly per-owner video delivery metering (`OwnerUsage`, keyed by `(ownerId, period)` in UTC `"YYYY-MM"`) combined with live class-seat counts (`getSeatStatus`) and storage bytes (`usedBytesForOwner`) in `getUsageSummary` (`GET /api/teach/usage`, `/teach/usage`).

Code: `OwnerUsage`, `getUsageSummary`, `recordVideoPlay`

Source:

- decision: D-272
- decision: D-331
- code: src/lib/usage-metering.ts#getUsageSummary
- code: src/lib/usage-metering.ts#recordVideoPlay

### Order

A server-priced subscription purchase attempt (`Order`, `ORDER_STATUSES = PENDING | PAID | FAILED | CANCELED`) created by `POST /api/payments/checkout` with an `orderCode` (`LH<timestamp><4-digits>`), `provider` (`VIETQR` | `MOMO` | `VNPAY`), optional `Discount` snapshot (`originalAmount`, `discountAmount`, and `amount = originalAmount - discountAmount` when a discount applies; otherwise `originalAmount` is `null` and `discountAmount` is `0`), and `expiresAt` (`null` for `VIETQR`, `now + 15m` for gateways).

Code: `Order`, `ORDER_STATUSES`, `applySubscriptionForOrder`

Source:

- decision: D-114
- decision: D-117
- decision: D-460
- code: src/lib/status-values.ts#ORDER_STATUSES
- code: src/lib/subscription.ts#applySubscriptionForOrder

### Discount

A promo code (`kind: "CODE"`, uppercase) or auto-applied campaign (`kind: "AUTO"`, `code: null`) in `PERCENT` (`1–99`, optional `maxDiscountAmount`) or `FIXED` VND, clamped by `MIN_ORDER_TOTAL = 1000` VND with no stacking (best-for-buyer wins) and `redemptionCount` incremented at `PENDING → PAID`.

Code: `Discount`, `DISCOUNT_KINDS`, `DISCOUNT_TYPES`, `MIN_ORDER_TOTAL`, `resolveCheckoutDiscount`

Source:

- decision: D-153
- code: src/lib/discount-core.ts#MIN_ORDER_TOTAL
- code: src/lib/discounts.ts#resolveCheckoutDiscount

### Proration (time-proration)

Conversion of leftover paid-plan value into bonus days on an `UPGRADE` (`computeGrant`) or converted days on a self-service `DOWNGRADE` (`computeDowngrade`) using the canonical daily rate `MONTH price / 30` (`Math.floor((remainingDays * oldMonthly) / newMonthly)`), with no cash refunds.

Code: `computeGrant`, `computeDowngrade`, `canonicalDailyRate`, `downgradeByCredit`

Source:

- decision: D-104
- decision: D-105
- code: src/lib/subscription-core.ts#computeGrant
- code: src/lib/subscription-core.ts#computeDowngrade
- code: src/lib/subscription.ts#downgradeByCredit

### MediaAsset

A registered uploaded file (`VIDEO` on `BUNNY`, `AUDIO` on `R2`, `IMAGE` on `CLOUDINARY`) with lifecycle `MediaStatus` (`UPLOADING` | `READY` | `FAILED`), soft-delete trash state (`deletedAt`, `deletedById`, `purgeWarnedAt`), normalized `usageKey`, and optional audio transcript/ASR state.

Code: `MediaAsset`, `MediaKind`, `MediaProvider`, `MediaStatus`, `createMediaAsset`

Source:

- decision: D-198
- decision: D-351
- code: src/lib/media-assets.ts#createMediaAsset

### MediaBodyRef

An index row linking a lesson body (`BODY`), lesson quiz JSONB (`QUIZ`), or bank question JSONB (`BANK`) to a normalized `usageKey` and (via late binding) `MediaAsset.id`, so live usage counting (`countUsage`, `findUsage`) sees media embedded inside JSON payloads.

Code: `MediaBodyRef`, `syncBodyMediaRefs`, `mediaUsageKey`

Source:

- code: src/lib/media-body-refs.ts#syncBodyMediaRefs
- code: src/lib/media-usage-key.ts#mediaUsageKey

### Media trash (7-day soft delete)

Soft-deletion state on `MediaAsset` (`deletedAt != null`) where provider bits remain intact and continue counting toward `storage_max_mb` (`trashedBytesForOwner`) until restored or permanently purged (`DELETE ?permanent=1` or the day-5 warn / day-7+24h `GET /api/cron/media-purge` cron).

Code: `TRASH_RETENTION_DAYS`, `TRASH_WARN_DAYS`, `purgeAsset`, `trashedBytesForOwner`

Source:

- decision: D-351
- code: src/lib/media-trash.ts#purgeAsset
- code: src/lib/media-trash.ts#trashedBytesForOwner

### Audio transcript & ASR

File-level transcript text (`MediaAsset.transcript`, `transcriptSource = "manual" | "asr"`) plus background Cloudflare Workers AI (`@cf/openai/whisper-large-v3-turbo`) job state (`transcriptStatus`, `transcriptRequestedAt`, `transcriptError`, `transcriptVtt`), overridden per usage via `resolveTranscript` and gated on learners via `lessonLock` or `canSeeTranscript`.

Code: `resolveTranscript`, `canSeeTranscript`, `runTranscription`, `buildVtt`

Source:

- decision: D-251
- decision: D-395
- decision: D-403
- code: src/lib/audio-transcript.ts#resolveTranscript
- code: src/lib/asr-run.ts#runTranscription
- code: src/lib/asr-vtt.ts#buildVtt

### AdminAuditLog

Append-only, denormalized audit trail (`actorId`, `actorEmail`, `resource`, `targetId`, `targetLabel`, `action`, `detail`, `createdAt`) with no Prisma relations so records survive deletion of the actor, target user, or course. Written best-effort via `logAdminAction` (or transactionally in certificate revocation and owner transfer) and keyed against `ADMIN_AUDIT_ACTIONS` and `ADMIN_AUDIT_RESOURCES`.

Code: `AdminAuditLog`, `logAdminAction`, `ADMIN_AUDIT_ACTIONS`, `ADMIN_AUDIT_RESOURCES`, `recordImpersonationAudit`

Source:

- decision: D-42
- decision: D-156
- decision: D-466
- code: src/lib/admin-audit.ts#logAdminAction
- code: src/configs/admin-audit-actions.ts#ADMIN_AUDIT_ACTIONS
- code: src/lib/impersonation-audit.ts#recordImpersonationAudit

### CronRun

Execution log row (`name`, `startedAt`, `finishedAt`, `ok`, `httpStatus`, `durationMs`, `summary`, `error`) recorded by `withCronRun` for every invocation of the 7 registered cron jobs in `CRON_JOBS`. Evaluated by `evaluateCron` into `never` | `hung` | `failed` | `overdue` | `ok`, and purged after 30 days by `runHealthCheck`.

Code: `CronRun`, `withCronRun`, `isCronAuthorized`, `CRON_JOBS`, `evaluateCron`

Source:

- decision: D-448
- code: src/lib/cron/with-cron-run.ts#withCronRun
- code: src/lib/cron/cron-auth.ts#isCronAuthorized
- code: src/lib/cron/registry.ts#CRON_JOBS
- code: src/lib/cron/evaluate.ts#evaluateCron

### HealthSummary & Incident

Periodic snapshot produced by `runHealthCheck` (`GET /api/cron/health-check` every 15 minutes) covering DB connectivity (`pingDb`), `LOG_DIR` writeability/space (`checkLogDir`), all 7 cron states, `openIncidents` (`db`, `logdir`, `cron:<name>:<state>`), 24-hour `error.log` counts, and `ALERT_EMAILS` incident/bulletin dispatch.

Code: `HealthSummary`, `runHealthCheck`, `resolveLiveHealthSummary`, `diffIncidents`, `selectBulletin`

Source:

- decision: D-448
- code: src/lib/health/run-health-check.ts#runHealthCheck
- code: src/lib/health/incidents.ts#diffIncidents
- code: src/lib/health/bulletin.ts#selectBulletin

### ErrorIssue & Error fingerprint

DB triage state (`OPEN` | `RESOLVED` | `IGNORED`, `resolvedAt`, `resolvedVersion`, `lastNotifiedAt`) keyed by a 16-hex-char SHA-1 `errorFingerprint` computed from `source`, `name`, normalized message, and first app stack frame (or route). `deriveStatus` surfaces `"regressed"` when `error.log` receives an occurrence strictly after `resolvedAt`.

Code: `ErrorIssue`, `ErrorIssueStatus`, `errorFingerprint`, `deriveStatus`, `reportError`, `groupErrors`

Source:

- decision: D-448
- code: src/lib/observability/fingerprint.ts#errorFingerprint
- code: src/lib/observability/issue-status.ts#deriveStatus
- code: src/lib/observability/index.ts#reportError
- code: src/lib/observability/log-reader.ts#groupErrors

### Access log

Per-request JSON-lines log (`access.log` under `LOG_DIR`, rotated at 20 MB × 10; rotated `access.log.*` files older than 30 days are deleted by `deploy/crontab.oracle`, while the active `access.log` file is not deleted) recorded by `installAccessLog` (`http.Server.prototype.emit` hook) with redacted URLs, `/24` or `/48` masked IP, HMAC `ipHash`, and `userId`/`role`/`impBy` attached via `noteRequestUser`.

Code: `installAccessLog`, `noteRequestUser`, `buildAccessLine`, `shouldSkipPath`

Source:

- decision: D-462
- code: src/lib/observability/access-log.ts#installAccessLog
- code: src/lib/observability/access-log.ts#noteRequestUser

### CSP Report-Only

Per-request `Content-Security-Policy-Report-Only` header (`script-src 'nonce-<nonce>' 'strict-dynamic' ...; object-src 'none'; base-uri 'self'; report-uri /api/csp-report`) issued by `src/proxy.ts` alongside the enforced `frame-src`/`frame-ancestors` policy, with browser violation reports collected, rate-limited, sanitised, deduplicated, and logged to `app.log` by `POST /api/csp-report`.

Code: `buildContentSecurityPolicy`, `buildScriptPolicy`, `createNonce`

Source:

- decision: D-457
- code: src/lib/csp.ts#buildContentSecurityPolicy
- code: src/lib/csp.ts#buildScriptPolicy
- code: src/lib/csp-nonce.ts#createNonce
- endpoint: POST /api/csp-report
