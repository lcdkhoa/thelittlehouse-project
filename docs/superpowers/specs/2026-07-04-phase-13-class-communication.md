# Phase 13 — Class & communication (announcements, co-teachers, live sessions) — design spec

**Date:** 2026-07-04 · **Decision Log:** D-135 · **Status:** approved direction, not yet implemented
**Sell-to:** teachers. Fits the owner-chosen **multi-teacher marketplace** model.

Three independent slices; build in this order (each is shippable alone).

## 13a. Per-course announcements

**Problem:** a teacher cannot message their enrolled students; the notification system only does
USER (one recipient) and ALL (admin broadcast) audiences.

**Design — extend the existing notification infra** (fan-out-on-read, receipts, realtime bell —
`docs/notifications.md`, D-43/44/45):

- `enum NotificationAudience` += **`COURSE`** (prisma/schema.prisma:758); `Notification` gains
  `courseId String?` (+FK cascade, `@@index([courseId, publishAt])`). A COURSE notification is
  visible to users with an active `Enrollment` in that course (and the owner/co-teachers).
- Read-path change: the bell's list/count queries add a branch for COURSE audience joined through
  the caller's enrollments. Receipts work unchanged.
- `POST /api/courses/[id]/announcements` — owner/co-teacher via `requirePermission`; body
  `{ title, body, ctaUrl? (internal-path validation reused), publishAt? }`; type TRANSACTIONAL
  (course announcements are not marketing; no opt-in filter). Rate-limit per course (reuse
  `enforceRateLimit`, e.g. 10/hour) to prevent bell spam.
- `GET /api/courses/[id]/announcements` — teacher's sent history (ModernTable).
- **Gates:** creating announcements is **free** (baseline communication). Optional Ultra add-on
  `announcement_email` (boolean, default false, category Teaching): also emails enrolled students
  via the `src/lib/email/` adapter (batched, respects nothing extra v1 — transactional). Enforce
  with `requireFeature` only when `sendEmail=true` is requested.
- UI: "Thông báo lớp" tab in `/teach/[courseId]` (compose + history); students just see the bell.

## 13b. Co-teachers (trợ giảng)

**Problem:** `Course.ownerId` is a single user (schema.prisma:347); every ownership check in
`src/lib/auth.ts` (`requirePermission` per-row ownership) knows only owner-or-admin. Real classes
have assistants.

**Design:**

- **`CourseTeacher`**: `id, courseId (FK cascade), userId (FK cascade), invitedById, status
TeacherInviteStatus @default(PENDING) // PENDING|ACCEPTED|DECLINED, createdAt, updatedAt,
@@unique([courseId, userId])`. Invite by email of an existing **teacher-role** user (no
  pre-signup backfill v1 — simpler than CourseInvite's). Invite → USER notification with
  accept/decline CTA.
- **Permission model (the core of this slice):** add a helper in `src/lib/auth.ts` —
  `isCourseTeacher(userId, courseId)` = owner OR accepted CourseTeacher — and route the per-row
  ownership check for resources `course|module|section|lesson|quiz|assignment|discussion` through
  it. **Owner-only (co-teacher may NOT):** delete course, change `visibility`, manage
  invites/co-teachers, edit `CourseSetting`/cert config, transfer ownership. Co-teacher MAY:
  author modules/sections/lessons/quizzes/assignments, grade submissions, moderate discussion,
  send announcements. Encode as an explicit allowlist (e.g. `opts.requireOwner` flag on
  `requirePermission` call sites) — do not silently widen every check.
- Enrollment-cap and other **owner-tier** gates keep resolving on the owner (unchanged).
- API: `GET/POST /api/courses/[id]/teachers`, `DELETE /api/courses/[id]/teachers/[userId]`
  (owner), `POST /api/teacher-invites/[id]/respond` (invitee).
- **Gate:** `co_teachers_per_course` — number, unit "người", default (free) **0**, premium **1**,
  ultra **5**, category Teaching; `requireWithin` on invite create (count PENDING+ACCEPTED),
  resolved on the **owner's** tier.
- UI: "Trợ giảng" section in course settings (invite by email, list, remove); `/teach` dashboard
  lists courses where I'm co-teacher (badge "Trợ giảng").

## 13c. Live session schedule

**Problem:** no way to schedule a live meeting (Zoom/Meet/anything with a URL) and remind the class.

**Design (calendar + link only — we never host video):**

- **`LiveSession`**: `id, courseId (FK cascade), title, url String // validated https, note String?,
startsAt DateTime, durationMinutes Int @default(60), createdById, createdAt, updatedAt,
@@index([courseId, startsAt])`.
- **Reminder without a new cron:** on create/update, upsert a COURSE-audience notification (13a)
  with `publishAt = startsAt - 30min` ("Buổi học trực tuyến sắp bắt đầu", ctaUrl = course player
  URL — external meeting URL stays behind the course page, not in the bell, preserving the
  internal-path rule). The existing `publishAt` visibility gating (schema.prisma:781) makes it
  appear on time — zero new infrastructure. Deleting/rescheduling the session updates/deletes the
  linked notification (`Notification.data = { liveSessionId }` for lookup).
- API: `GET/POST /api/courses/[id]/sessions`, `PATCH/DELETE /api/sessions/[id]` — owner/co-teacher
  writes, enrolled students read. zod: https-only URL, future `startsAt`.
- **Gate:** `live_sessions` — boolean, default false, premium **true**, ultra **true**, category
  Teaching; `requireFeature` on session create/update (owner tier). Students always see scheduled
  sessions regardless of their own tier.
- UI: "Lịch học" panel in the player sidebar + teach tab (upcoming list, join button when within
  ±duration of `startsAt`); depends on 13a's COURSE audience for reminders.

## Registry summary (add to `FEATURE_REGISTRY` + seed + check-feature-sync + i18n vi/en)

| key                      | type             | free  | premium | ultra | category |
| ------------------------ | ---------------- | ----- | ------- | ----- | -------- |
| `announcement_email`     | boolean          | false | false   | true  | Teaching |
| `co_teachers_per_course` | number ("người") | 0     | 1       | 5     | Teaching |
| `live_sessions`          | boolean          | false | true    | true  | Teaching |

## Build order & notes

1. 13a (COURSE audience is a prerequisite for 13c reminders).
2. 13b — touches `auth.ts` ownership at many call sites: sweep every `requirePermission` call,
   classify owner-only vs teacher-team, add tests-by-hand list to the PR description.
3. 13c.
4. Blueprint impact: 13b changes the RBAC model → update blueprint doc **03 (RBAC)** (md + html)
   once at the end of the slice, per the update policy. Decision Log entries per slice.
