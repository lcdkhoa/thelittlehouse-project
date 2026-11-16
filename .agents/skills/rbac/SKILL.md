---
name: rbac
description: Use when adding or changing an API route, a server action, a page loader that returns data, a role or ownership check, a co-teacher or admin power, a guest `?share=` path, a webhook, a cron endpoint, a rate limit, or anything that renders text a user typed. Also use when a request returns 401/403/404 unexpectedly, or when one role sees what another role should not.
---

# RBAC and the trust boundary

The server decides. A client check (`useAuth`, `<AuthGuard>`, a hidden button) is display only.
Authorization has **two independent axes**, and a request must pass both:

| Axis        | Question                       | Chokepoint                                                |
| ----------- | ------------------------------ | --------------------------------------------------------- |
| Role + row  | May this user act on this row? | `src/lib/auth.ts`                                         |
| Entitlement | Does the plan include this?    | `src/lib/entitlements.ts` — load the `entitlements` skill |

## Roles

`admin` > `teacher` > `student`, stored on `User.role`. Two more positions come from rows, not from
the role column: **course owner** (`Course.ownerId`) and **co-teacher** (`CourseTeacher` with
`status = "ACCEPTED"`). A guest is a visitor with a valid `?share=` token and no session.

| Capability                                                                                 | student | teacher (other course) | co-teacher | owner | admin |
| ------------------------------------------------------------------------------------------ | ------- | ---------------------- | ---------- | ----- | ----- |
| Read a course they may view                                                                | ✅      | ✅                     | ✅         | ✅    | ✅    |
| Enroll, track progress, attempt, submit                                                    | ✅      | ❌ `assertLearner`     | ❌         | ❌    | ✅    |
| Create/update/delete course-tree content                                                   | ❌      | ❌                     | ✅         | ✅    | ✅    |
| Owner-only: delete course, visibility, invites, co-teachers, certificate, backup, transfer | ❌      | ❌                     | ❌         | ✅    | ✅    |
| Manage users, plans, orders                                                                | ❌      | ❌                     | ❌         | ❌    | ✅    |

Admin bypasses ownership and tier checks everywhere. One exception: accepting an owner transfer is
invitee-only, with no admin bypass (D-263).

## Guard catalog — use these, do not write a new check inline

| Guard                                                                  | Use for                                                        |
| ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| `requirePermission(req, action, resource, { courseId })`               | Any write under a course. Owner or accepted co-teacher passes. |
| `… { courseId, requireOwner: true }`                                   | Owner-only powers.                                             |
| `… { ownerId: row.ownerId }`                                           | Writes on rows outside a course (bank question, series, note). |
| `requireAuth(req)`                                                     | Any signed-in user; then check the row yourself.               |
| `requireAdmin(req)` + `logAdminAction` (`src/lib/admin-audit.ts`)      | Everything under `/api/admin/*`.                               |
| `assertLearner(user)`                                                  | Learner-only writes (enroll, progress, attempt, submission).   |
| `getCourseViewAccess`, `getLessonGate` (`src/lib/course-access.ts`)    | Every read of course or lesson data.                           |
| `requireCertOwner`, `requireProctorOwner`, `requireCourseBackupAccess` | Their feature; each bundles owner + tier.                      |
| `canDownloadAttachment`, `canManageAsset`                              | Files and media.                                               |
| `verifyShareToken` (`src/lib/share-access.ts`)                         | Guest access through `?share=`.                                |
| `isCourseTeacher(userId, courseId)`                                    | Read-side "is on the teaching team".                           |

Pages use `<AuthGuard roles={[…]}>` in the segment `layout.tsx`. `src/proxy.ts` only checks that a
session cookie exists; it authorizes nothing.

## Rules for every route handler

1. **Shape.** `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`. The
   whole body sits in `try { … } catch (e) { return handleApiError(e, "<METHOD> <path>", req) }`.
   Order inside: parse params → **guard** → zod parse → entitlement → DB → `jsonOk`.
2. **A guard runs before the first query that returns or changes user data.** Loading the row to
   learn its `courseId` is the one query allowed before the guard; select only the id columns.
3. **`requirePermission(req, "read", …)` checks nothing.** It returns the context and lets everyone
   through, signed in or not. A GET that returns non-public data must also call `requireAuth`,
   `getCourseViewAccess`, `getLessonGate` or a guard from the catalog.
4. **`update` and `delete` always pass `courseId` or `ownerId`.** Since D-455 F7 the guard fails
   closed: no scope key ⇒ 403 "Ownership scope required"; `ownerId` that is `null`/`undefined` ⇒ 403
   (a row with no owner is admin-only). The call with no options is correct only for `create` of a
   new top-level row that the caller will own (`POST /api/courses`, `POST /api/series`).
5. **Take the row id from the URL and the owner from the database.** Never read `ownerId`,
   `courseId`, `userId`, `role` or `tier` from the request body to decide access.
6. **A row the viewer may not know about returns 404, not 403.** No session and a session would
   help ⇒ 401. Known row, action refused ⇒ 403.
7. **Learner-only writes call `assertLearner(user)`**, including upload-URL routes that precede the
   write. Simulation mode (`simulate=1`, D-349) sends no write to the server.
8. **A new privileged or abusable endpoint has a rate limit**: `enforceRateLimit(user.id, …)` for
   signed-in callers, `enforceRateLimit("<name>:" + clientIp(req), …)` for guests.
   **`clientIp(req)` from `src/lib/client-ip.ts` is the only way to read the caller's IP.** The first
   entry of `X-Forwarded-For` is whatever the client typed.
9. **Webhooks and IPNs** verify a signature over the raw body with `crypto.timingSafeEqual`, check
   freshness, and are idempotent (the order's own status, or `claimIdempotencyKey`). **Cron routes**
   require `Authorization: Bearer ${CRON_SECRET}` and refuse when the secret is unset.
10. **Logs carry ids and outcomes, never** request bodies, signatures, tokens, passwords, emails of
    third parties, or payment payloads. Use `logEvent` / `reportError` (`src/lib/observability`).

## Rules for anything a user typed

1. **No `dangerouslySetInnerHTML` with a string that came from a user, a database row, an import
   file or a backup.** Lesson bodies render through `renderDoc`; quiz and inline text through
   `MathText`. Allowed sources for raw HTML are compile-time only: KaTeX output, files in
   `src/app/help/content/`, i18n strings, a `<style>` constant.
2. **A URL from a user is checked before it reaches `href`, `src` or `iframe`.** Allow `http:`,
   `https:`, `mailto:` for links; embeds go through `src/configs/embed-allowlist.ts`, which also
   feeds the CSP `frame-src`.
3. **Uploads** are validated on the server by type and size, stored under a key the server builds,
   and served through a presigned URL after an access check — never a guessable public path for
   private material.
4. **Zod bounds every string and array** (`.max()`), and every `Json` payload has a real schema.

## Tests (D-213)

A route whose behaviour differs by role has a test for **each** of: student, teacher who is not on
the course, co-teacher `ACCEPTED`, owner, admin, and signed-out — plus guest when `?share=` applies.
Assert status and payload, not mock calls. Two roles that must agree share one test that runs both.

## Before you finish

- [ ] Every handler has a guard before data access, and GETs do not rely on `"read"`.
- [ ] `update`/`delete` pass `courseId` or `ownerId`; owner-only powers pass `requireOwner: true`.
- [ ] Hidden rows return 404.
- [ ] IP read through `clientIp(req)`; rate limit on new guest-reachable or expensive endpoints.
- [ ] No user-authored string reaches `dangerouslySetInnerHTML`, `href` or `src` unchecked.
- [ ] One test per role.
- [ ] New role, resource, or guard ⇒ update `docs/auth.md` §3 and the Decision Log.

## Not built — do not assume

- **`resource` is not enforced.** `requirePermission` ignores it; the capability matrix is per
  action only. It documents intent and nothing more.
- **No organisation or centre roles.** There is no tenant, no "centre admin", and a co-teacher has
  no finer permissions than accepted or not. Needing one is a design decision for the owner
  (`D-455`), not something to improvise in a route.

## Existing debt is not precedent

Measured 2026-11-16 (`D-455`); fixes are tracked in
`docs/superpowers/specs/2026-11-16-hardening-wave-1-design.md`.

- The CSP has `frame-src` and `frame-ancestors` only; no `script-src` (needs nonce plumbing).
- URLs typed by users render without a scheme check outside `renderDoc`: live-session links
  (`ClassWorkPanel`, `TeacherToday`, `ScheduleList`, `LiveSessionsPanel` — zod allows https only),
  and submission / attachment links (`AssignmentSubmit`, `AttachmentList`,
  `SubmissionContentView`) — unchecked. Use `safeHref` (`src/utils/safe-href.ts`) when you touch them.
- `src/proxy.ts` logs the first `X-Forwarded-For` entry in the visit log (logging only).
- `enforceRateLimit` does nothing when the Upstash env vars are missing.
