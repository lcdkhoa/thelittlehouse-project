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
