# 🔐 Authentication & Authorization

> Concrete spec for the auth system. Parent: [`learning-platform-redesign.md`](./learning-platform-redesign.md)
> (decisions D-04, D-06–D-11). Update both when auth decisions change.
>
> **Rules an agent must follow live in two skills: `auth` (sessions, sign-in, `User` fields) and
> `rbac` (guards, routes, trust boundary).** This file is the design record behind them. Last
> checked against code: 2026-11-16 (D-455).

## 1. Stack

| Concern       | Choice                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Library       | **Better Auth** (self-hosted, TS-first)                                                               |
| DB adapter    | Better Auth **Prisma adapter** → existing Postgres (`littlehouse` schema)                             |
| Session store | DB sessions; **Upstash Redis** as secondary storage (caching, rate limit, future device/QR tokens)    |
| Email         | Provider-agnostic adapter (`src/lib/email/`) — console (dev) / Resend (prod), `EMAIL_PROVIDER` switch |
| Methods       | Email+password, Google OAuth, Magic link (Microsoft OAuth removed — D-326)                            |
| Roles         | `admin` > `teacher` > `student` (Better Auth **admin plugin**)                                        |
| Registration  | Open self-serve, **email verification required**; role chosen at signup (student/teacher)             |
| Also built    | **QR login** (scan-to-approve cross-device) + per-tier device limits — see §7                         |

## 2. Data model (Prisma, `littlehouse` schema)

`prisma/schema.prisma` is the authority; this section only records what is not obvious from it.

- Better Auth owns `User`, `Account`, `Session`, `Verification`. Field names follow its Prisma
  shape; after changing auth plugins, regenerate with `npx @better-auth/cli generate` and re-add
  `@@schema` / `@@map` / relations by hand.
- **`User.role` is a `String?` with default `"student"`, not an enum** — the admin plugin's
  convention. The app narrows it to `admin | teacher | student` in `normalizeRole`
  (`src/lib/auth.ts`). `User.tier` is a string for the same reason (it is a `Plan.key`).
- Session-carried extras declared in `user.additionalFields` (`src/lib/auth-server.ts`): `role`,
  `roleChosenAt`, `tier`, `tierExpiresAt`, `brandId`, `isDemo`, `demoFirstLoginAt`,
  `themePreset`, `patternIntensity`, `termsAcceptedAt`, `termsVersion`, `mustChangePassword`,
  `tempPasswordExpiresAt`, `phone`, `dateOfBirth`, `gender`. All are `input: false` except the
  profile fields and the two theme fields. `session.additionalFields` declares
  `forcePasswordChange` (`boolean`, `input: false`, default `false`).
- `User.email` is unique across the whole table — one account per email for every brand.
- `Session.impersonatedBy` marks an admin impersonation; `Session.forcePasswordChange` marks a
  password sign-in created with an admin-issued temporary password; `banned` / `banReason` /
  `banExpires` come from the admin plugin.
- `DeviceLoginRequest` (QR login) and `LoginEvent` (sign-in history) are ours.

## 3. RBAC

Capability matrix (enforced server-side). "Owner" and "co-teacher" are positions on a course
(`Course.ownerId`, `CourseTeacher.status = "ACCEPTED"`), not values of `User.role`:

| Action / resource                                                                           | student            | teacher (not on the course) | co-teacher | owner | admin |
| ------------------------------------------------------------------------------------------- | ------------------ | --------------------------- | ---------- | ----- | ----- |
| read a course they may view                                                                 | ✅ (+ gate checks) | ✅                          | ✅         | ✅    | ✅    |
| enroll / progress / attempt / submit                                                        | ✅                 | ❌ (`assertLearner`, D-150) | ❌         | ❌    | ✅    |
| create/update/delete course-tree content                                                    | ❌                 | ❌                          | ✅         | ✅    | ✅    |
| owner-only powers (delete, visibility, invites, co-teachers, certificate, backup, transfer) | ❌                 | ❌                          | ❌         | ✅    | ✅    |
| manage users, plans, orders                                                                 | ❌                 | ❌                          | ❌         | ❌    | ✅    |
| post discussion messages                                                                    | ✅                 | ✅                          | ✅         | ✅    | ✅    |

- The chokepoint is **`requirePermission(req, action, resource, opts)`** in `src/lib/auth.ts`. What it
  actually does, read from the code:
  - `action === "read"` returns immediately — **no session required, nothing checked**. Every GET
    that returns non-public data must add its own guard (`requireAuth`, `getCourseViewAccess`,
    `getLessonGate`, …).
  - Writes need a session and `can(role, action)`; the matrix is **per action only**. The
    `resource` argument is not read (the parameter is `_resource`) — it documents intent.
  - `opts.courseId` ⇒ team-aware: owner or accepted co-teacher; with `requireOwner: true`, owner
    only. This is the form for every course-tree resource (63 of 68 call sites).
  - `opts.ownerId` ⇒ legacy per-row ownership for rows outside a course.
  - **`update`/`delete` fail closed (D-455 F7):** no `courseId`/`ownerId` key ⇒ 403 "Ownership
    scope required"; `ownerId` `null`/`undefined` ⇒ 403, so a course whose owner was deleted
    (`Course.ownerId` is `onDelete: SetNull`) is admin-only on the four `ownerId`-scoped routes
    (`courses/[id]` DELETE, `courses/[id]/invites` GET/POST, `…/invites/[inviteId]` DELETE). An
    accepted co-teacher keeps access through `courseId`-scoped routes. `create` with no options is
    still allowed for top-level rows (`POST /api/courses`, `POST /api/series`).
- `Resource` union today: `learning`, `course`, `class`, `series`, `module`, `section`, `lesson`,
  `quiz`, `bank_question`, `comment_template`, `assignment`, `submission`, `discussion`, `note`,
  `notification`, `user`.
- Feature-specific guards wrap the chokepoint: `requireCertOwner`, `requireProctorOwner`,
  `requireCourseBackupAccess`, `canDownloadAttachment`, `canManageAsset`. The full catalog is in
  the `rbac` skill.
- **Admin-only user management (D-42).** `requirePermission`'s `can()` is action-only and grants teachers write,
  so it can't express "admin-only". User-management routes (`/api/admin/*`) use **`requireAdmin(req)`** instead
  (throws `AuthError(403)` unless `role === "admin"`); the Better Auth admin endpoints they call via `auth.api.*`
  re-check the admin role from forwarded headers (defense in depth). Raw Better Auth `/api/auth/admin/*`
  (except `/admin/impersonate-user` and `/admin/stop-impersonating`), `/api/auth/change-password`, and
  `/api/auth/update-user` endpoints are disabled over HTTP (`DISABLED_AUTH_PATHS` in `src/lib/auth-server.ts`,
  D-495); all such actions go through our audited routes. Every action is recorded in `AdminAuditLog`
  (`src/lib/admin-audit.ts`). Guardrails: no self role-change/ban, no demoting the last admin, no impersonating an admin.
  - **Password resets vs. admin-issued temporary passwords (D-474):** the admin can trigger
    `auth.api.requestPasswordReset` (reuses the email adapter), **or** issue a 7-day temporary
    password via `POST /api/admin/users/[id]/set-password` (`auth.api.setUserPassword`, shown once
    to the admin, never logged or stored in audit details). Target `role === "admin"` (including
    self) returns `403 CANNOT_SET_ADMIN_PASSWORD`. For real users (`isDemo: false`), issuing sets
    `User.mustChangePassword = true` + `tempPasswordExpiresAt = now + 7 days` (`TEMP_PASSWORD_TTL_DAYS`)
    and revokes all existing sessions; for demo accounts (`isDemo: true`), it only updates the
    password with no flags or session revocation. Issuing a temporary password never modifies
    `emailVerified`.
  - **Impersonation runs client-side** (`authClient.admin.impersonateUser`): the impersonation cookie is only set
    when the call flows through the Better Auth Next handler (`nextCookies`). The UI records `impersonate.start`
    via `POST /api/admin/audit` first (while still admin), then swaps the session; `<ImpersonationBanner>` (global)
    offers "stop".
- **`Course.ownerId` is no longer immutable (D-263).** It has exactly one write path: the owner-transfer
  flow (`POST /api/courses/[id]/transfer` → `POST /api/owner-transfers/[id]/respond`), owner-only with the
  usual admin bypass on the send side, and **invitee-only with no admin bypass** on the accept side (an
  admin must not accept a course into someone else's account and quota). Consequence for every
  owner-tier gate (`requireFeatureForTier`, `useOwnerFeature`): its answer changes the moment ownership
  changes — a course that could issue certificates yesterday may not today. The transfer preflight
  (`src/lib/owner-transfer-core.ts`) is what makes that change visible before it happens.
- **Course visibility (D-41).** `Course.visibility` (DRAFT/PRIVATE/PUBLIC) replaces `published`. PRIVATE is
  invite-only — `canViewOverview`/`canViewContent`/`getCourseViewAccess`/`getLessonGate` in `src/lib/course-access.ts` grant access to
  owner/admin, an invited email (`CourseInvite`), or an enrolled learner; everyone else gets 404.
- Client: `AuthContext` (`src/contexts/AuthContext.tsx`) wraps `authClient.useSession()` / `signOut()`. A client
  check is display only; the server decides.

## 3a. RBAC vs tier-based entitlement

These are two orthogonal access-control axes — a request must satisfy **both** to succeed:

| Axis                       | Chokepoint                                                                                                                       | Matrix                                    | Controls                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| **Role-based RBAC**        | `requirePermission(req, action, resource)` in `src/lib/auth.ts`                                                                  | Capability matrix (§3 above)              | What a role may **do** — create/edit/delete content, manage users, etc. |
| **Tier-based entitlement** | `requireFeature(req, featureKey)` (actor tier) / `requireFeatureForTier` (course-owner tier, D-219) in `src/lib/entitlements.ts` | `PlanFeature` matrix (DB-driven, 60s TTL) | Which **features** a subscription plan unlocks — independent of role.   |

A request can pass RBAC (correct role/ownership) but fail entitlement (plan does not include the feature), and vice versa. For example: a `teacher` role can create lesson content (RBAC ✅), but uploading video is a premium feature — if the teacher's tier is `free`, the feature gate returns a `FeatureError` (403 `FEATURE_LOCKED`) even though the role check passed (entitlement ❌).

Client-side equivalents: `requirePermission` → `useAuth()` / `AuthGuard`; `requireFeature` → `useFeature()` / `<ModernPremiumFeature>` (`src/components/ModernPremiumFeature/`). The `admin` role bypasses tier checks entirely. See **D-97** in `docs/changelogs.html` (Decision Log).

### Session cache & direct-DB user mutations (D-122)

With Upstash secondary storage configured, Better Auth serves `getSession` from a `{ session, user }` snapshot in Redis written at sign-in (`internalAdapter.findSession` never re-reads Postgres; disabling `cookieCache` does not change this). Consequence: **any code that mutates session-visible user fields (`tier`, `tierExpiresAt`, `role`, …) via Prisma directly must call `refreshUserSessionCache(userId)` (`src/lib/session-cache.ts`) after its transaction commits**, or every active session of that user keeps returning the stale value until the session expires (up to 7 days), even across full page reloads. Updates that go through Better Auth's own APIs (e.g. `auth.api.adminUpdateUser`) refresh the snapshot automatically. Current callers: the admin order-confirm route, the MoMo/VNPay IPN route, `downgradeByCredit`, and the subscription-expiry cron.

### Role-choice gate for OAuth accounts (D-326)

`role` is `@default("student")`, so it **cannot** distinguish "chose student" from "was never asked" — which is exactly the OAuth case (the Google callback carries no `intendedRole`, so a paying teacher would be silently filed as a student). The milestone column `User.roleChosenAt` (nullable) answers that one question:

- **Email+password signup** → the form asked, so `databaseHooks.user.create.before` stamps `roleChosenAt = new Date()` whenever `intendedRole` is _present_ (even `admin`, which is still clamped to `student` — the form did ask).
- **OAuth signup** → no `intendedRole` → `null`.
- `SocialButtons` sends `newUserCallbackURL: "/onboarding/role"`, so Better Auth routes only **new** users there (`callback.mjs:172` picks it when `result.isRegister`); failures go to `errorCallbackURL: "/login"` with `?error=<code>`.
- `<AuthGuard>` calls `needsRoleChoice(user)` (`src/components/AuthGuard/needsRoleChoice.ts`) and redirects to `/onboarding/role`, so closing the tab mid-gate just re-triggers it. **The check sits BEFORE the `roles` check** — an OAuth account carries `role="student"`, so the other order would bounce a Google-signup teacher from `/teach` to `/courses` and they'd never reach the gate. `admin` is exempt to avoid a **lock-out** (the role route refuses to demote an admin, so a stamped-null admin could never satisfy the gate) — this is not a D-196-style bypass.
- `/onboarding` deliberately does **not** wrap `<AuthGuard>` (that would redirect the gate to itself); its layout checks the session directly.
- The gate is **not** enforced on API routes or public pages, on purpose: it is a commercial/UX prompt, and the role stays `student`, so there is no privilege escalation.

**`POST /api/account/role` must NOT go through `auth.api.updateUser`.** That call **always** throws `FIELD_NOT_ALLOWED: "role is not allowed to be set"`: the admin plugin declares `user.role` as `input: false` (`better-auth/dist/plugins/admin/schema.mjs`) and `getFields` spreads plugin schemas _after_ `options.user.additionalFields` (`db/schema.mjs:12-21`), so the plugin's `input: false` wins; `parseInputData`'s `action: "update"` branch has no `defaultValue` to substitute and raises instead (`db/schema.mjs:59-77`). Verified by calling the real `parseUserInput` against this repo's own options. The route had this bug from the day it was written and nobody noticed because it had **no callers** until D-326 — and its test passed because it mocked `auth.api.updateUser`. Better Auth's only sanctioned role-write is `auth.api.setRole`, which is admin-only (`/api/admin/users/[id]/role`), so self-service must use Prisma.

So the route does one `prisma.user.update` (both `role` and `roleChosenAt`; admin gets the stamp only) and then calls `refreshUserSessionCache(user.id)` — mandatory and in that order, because `findSession` serves the cached `user` and a Prisma-only write would leave `roleChosenAt: null` in the snapshot, i.e. an infinite redirect back to the gate. Tests lock both the field set and the ordering.

**Rollout caveat (the same Redis snapshot, from the other side).** The migration backfills `roleChosenAt = createdAt` for existing rows, but that does **not** help sessions already in Redis: `findSession` serves the cached `user` object and `filterOutputFields` never adds a missing key, so pre-deploy snapshots yield `undefined` and every signed-in user would be pushed into the gate. Fix: after deploying, run `npx tsx scripts/purge-auth-sessions.ts --apply` (dry-run by default) — it walks Better Auth's own `active-sessions-<userId>` index and **never touches `idem:*`** (payment idempotency keys, 24h TTL, `src/lib/rate-limit.ts`) or `rl:*`. Never flush the whole Redis database.

### Forced temporary-password gate (D-474)

- `databaseHooks.session.create.before` (`src/lib/auth-server.ts`, delegating to
  `decideTempPasswordSession` in `src/lib/temp-password.ts`) inspects `User.mustChangePassword`,
  `tempPasswordExpiresAt`, and `isDemo` **only** on the two password-proven paths
  (`isPasswordSessionPath`): `/sign-in/email`, and `/verify-email` — the email-verification auto
  sign-in (`autoSignInAfterVerification: true`), which `/api/account/verify-email` reaches only after
  checking the password (D-466) — and only when `session.impersonatedBy` is absent. Because
  `signInEmail` (`better-auth/dist/api/routes/sign-in.mjs:331-352`) verifies the password and
  `emailVerified` before calling `createSession`, an unauthenticated caller with a wrong password gets
  the generic invalid-credentials error and cannot probe expiry status. On `/verify-email`, Better
  Auth marks the email verified before `createSession`, so an expired temp password still verifies the
  email but yields no session; `/api/account/verify-email` forwards `TEMP_PASSWORD_EXPIRED`.
- If `tempPasswordExpiresAt <= now`, `create.before` throws `FORBIDDEN` (`TEMP_PASSWORD_EXPIRED`),
  which `LoginForm` maps to `errors.domain.TEMP_PASSWORD_EXPIRED`. Otherwise it returns
  `{ data: { forcePasswordChange: true } }` to stamp the session (persisted through Redis snapshots).
  Google OAuth, magic link, QR device-link, and admin impersonation sessions are never flagged.
- `<AuthGuard>` checks `needsPasswordChange(user)` (`src/components/AuthGuard/needsPasswordChange.ts`,
  false whenever `impersonatedBy` is set) **after** the session check and **before** `needsRoleChoice`,
  redirecting to `/onboarding/password?next=<x-pathname>`.
- `/onboarding/password` (`ForcedPasswordForm`, reusing `ChangePasswordSection` inside `AuthShell`)
  submits `POST /api/account/password`, which rejects `newPassword === currentPassword` (`400
PASSWORD_UNCHANGED`), delegates to `auth.api.changePassword` (minting a fresh unflagged session),
  clears `mustChangePassword` + `tempPasswordExpiresAt`, and calls `refreshUserSessionCache(userId)`.
  Completing an email password reset (`emailAndPassword.onPasswordReset`) also clears both columns.

## 4. Flows

- **Sign up:** name, email, password, **role radio (student/teacher)** → create user with chosen role → send verification email (adapter) → unverified users blocked from gated content until verified.
  - Role is accepted as a signup input via `user.additionalFields.role` and **clamped server-side** in `databaseHooks.user.create.before` (any value other than `teacher` → `student`; `admin` is never self-assignable). It is set at creation time because email verification means signup yields **no session** for a follow-up authenticated call.
  - `POST /api/account/role` (auth required) lets a signed-in user switch student↔teacher later; it rejects anything but those two and won't demote an admin. It also **stamps `roleChosenAt`** — see the role-choice gate below.
- **Sign in:** email+password / Google / magic link. (Microsoft OAuth was removed outright in D-326 — not disabled by env.)
- **Magic link & verification & reset:** Better Auth generates token → our email adapter sends a localized (vi/en) message.
- **Email verification proves the sign-up password (D-466, S1).** The link in the verification mail
  opens `/verify-email/confirm?token=…[&next=…]`, never Better Auth's `GET /api/auth/verify-email`.
  The page decodes the address from the signed token (`inspectVerifyToken`,
  `src/lib/verify-token-email.ts`; `?email=` is never trusted): `valid` ⇒ email shown read-only +
  password field; `expired` (signature checked, `exp` passed) ⇒ "link invalid" + resend to that
  address; `invalid` ⇒ "link invalid" + an email box to resend. The form posts
  `POST /api/account/verify-email` (rate limits: 30 / 15 min per IP — school NAT — and 5 / 15 min per
  address), which checks the credential password, then calls `auth.api.verifyEmail` in-process with
  only UA / IP / `lh_did` (never the caller's session cookie) so Better Auth creates the session.
  A direct HTTP `GET /api/auth/verify-email` is stopped in `hooks.before`: with a token ⇒ 302 to the
  confirm page (keeping a safe `callbackURL` as `next`); without ⇒ 400 `VERIFY_LINK_MOVED`. Someone
  who did not set the password uses "Set a new password" (reset proves the mailbox and sets
  `emailVerified`). The sign-up mail carries the request time + a coarse device label (omitted when
  the UA is unrecognised); a resend mail carries neither. Known gap: R-24 (issue #5).
- **Admin:** seeded via `db:seed` (env `ADMIN_EMAIL`); can promote/ban/impersonate (admin plugin). Not selectable at signup.
- **Sessions:** httpOnly cookie. **Access model = login-only with a small public read surface (D-147):** signed-out routes are `/` (landing), the auth pages (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`, `/link-device`, `/payment/result`), plus two regex-allowlisted read-only pages in `src/proxy.ts` — the course overview `^/courses/[^/]+$` and the instructor profile `^/instructor/[^/]+$` (row-level access is then enforced server-side: PRIVATE/DRAFT courses 404 to unauthorized viewers via `getCourseOverviewData`/`courseListWhere`). Everything else (`/courses` index, the player `/courses/[slug]/learn`, `/account`, `/teach/*`) requires a session — the regexes' `[^/]+` cannot span a `/`, so those stay gated.
  - **The public surface has grown since D-147.** The authority is `PUBLIC_PATHS` + `isPublicPath` in `src/proxy.ts`. As of 2026-11-16 it also includes `/pricing`, `/help` and `/help/[slug]`, `/terms`, `/privacy`, `/verify` and `/verify/[code]` (D-388), the catalog `/courses`, `/courses/category/[slug]`, `/courses/level/[level]` (D-443), the two landings `/teaching` and `/learning` (D-444), `sitemap.xml`, `robots.txt`. `/api/*` is outside the proxy matcher entirely.
  - **Two-layer guard.** (1) `src/proxy.ts` middleware does an edge-safe **optimistic** check (`getSessionCookie`): a protected path with no session cookie → 307 to `/login?next=<path>`. It also forwards the path as the `x-pathname` request header. (2) `<AuthGuard>` (`src/components/AuthGuard/`, a server component used in route `layout.tsx` — or wrapped inline by a page, as the `/courses` listing does since its segment layout no longer guards) is the **authoritative** check — `getCurrentUser()` validates the session (catches expired/forged cookies) and enforces `roles` (e.g. `["teacher","admin"]` for `/teach`), redirecting to `/login?next=…` or `/courses`. So a guarded page never renders or ships data to a signed-out visitor. The player's guard lives at `src/app/courses/[slug]/learn/layout.tsx`.
  - **Logout** (`HeaderAuth`, `/account`, the D-326 role gate) → `signOut()` then redirect to `/` (the landing). **Login** honors a safe in-app `?next=` (open-redirect-guarded) as the post-login destination.
    - **Always go through `useAuth().signOut()`, never `authClient.signOut()` directly, and always navigate afterwards** (D-327). The context call marks an "intentional sign-out" flag (`src/lib/signout-intent.ts`) that `SessionSentinel` reads; skipping it makes the sentinel race the sign-out's own navigation. Skipping the navigation is worse: the session is gone but no new request is made, so the server layout never gets a chance to redirect and the user sits on a page for an account that no longer exists (the exact bug reported on the role gate).
  - **Third layer — `SessionSentinel` (client, D-327).** `AuthGuard` only runs when the server renders a request, so a session that dies _while the user is on the page_ (sign-out in another tab, expiry, eviction by the per-tier device limit) leaves them parked on stale content with every later action silently 401ing. `AuthGuard` mounts `<SessionSentinel/>` next to `children`, so every guarded segment is covered from one place (the `/onboarding` layout mounts it too, since it deliberately doesn't use `AuthGuard`). It `router.replace`s to `/login` only when **all three** hold: `!isPending`, `error == null` (Better Auth keeps the previous `data` and only sets `error` on a failed fetch, so a null+error means "offline", not "signed out"), and no intentional sign-out is in flight.

## 5. Email adapter (`src/lib/email/`)

```
types.ts        EmailMessage { to, subject, html, text? }; EmailProvider { send(msg): Promise<void> }
index.ts        sendEmail(); EMAIL_PROVIDER env → provider singleton; default "console" (dev), "resend" (prod)
providers/
  console.ts    logs to console (prints verify/magic links for local dev)
  resend.ts     Resend SDK; needs RESEND_API_KEY + EMAIL_FROM
templates.ts    verification, magic link, reset password, account-exists, plus admin/billing mails —
                each takes (locale, brand): vi + en, branded by the request host (D-154)
```

There is no SMTP provider. Better Auth config calls `email.send(...)` from `sendVerificationEmail`, `sendMagicLink`, `sendResetPassword`.

## 6. Env (add to `.env.sample` / `.env.local`)

```
BETTER_AUTH_SECRET=          # required, random 32+ chars
BETTER_AUTH_URL=             # e.g. http://localhost:3000
GOOGLE_CLIENT_ID=  GOOGLE_CLIENT_SECRET=
# Public mirror so the client knows whether to render the OAuth button:
NEXT_PUBLIC_AUTH_GOOGLE=      # "true" when configured
EMAIL_PROVIDER=console       # console | resend | smtp
EMAIL_FROM=                  # verified sender, e.g. "Ngôi Nhà Nhỏ <no-reply@…>"
RESEND_API_KEY=              # when EMAIL_PROVIDER=resend
UPSTASH_REDIS_REST_URL=  UPSTASH_REDIS_REST_TOKEN=
ADMIN_EMAIL=                 # seeded admin account
```

## 7. QR login / device limits — IMPLEMENTED (was Phase 6 groundwork)

This is now built (the section previously said "not built now" — stale):

- **Scan-to-approve:** `DeviceLoginRequest` model + `POST /api/device-link` (desktop creates a short-lived
  request, renders the QR), `GET /api/device-link/[requestId]` (poll — status only, never a token),
  `POST /api/device-link/[requestId]/approve` (authenticated phone approves; no token in the body; refused for an
  impersonated session) and `POST /api/auth/device-link/claim` (Better Auth plugin
  `src/lib/auth-plugins/device-link-claim.ts`). Pages under `/link-device`.
- **New session per device (D-464, H1):** the claim endpoint checks the `pollSecret` cookie, flips
  `APPROVED → CONSUMED` atomically, then creates a **new** session for the approver with
  `internalAdapter.createSession` inside the Better Auth endpoint context. Before D-464 the flow used Better
  Auth's `oneTimeToken` plugin, which handed the approving phone's **own** session to the new device (shared
  session, invisible in the device list, survived a password change) — that plugin is removed.
- **Device limits:** the per-tier `device_limit` value (measured in the DB 2026-11-22: free 1 / premium 3 /
  ultra 3) is enforced in the `session.create.after` hook (`src/lib/auth-server.ts`) via
  `getLimitForTier(tier, device_limit)`. A QR claim counts like any sign-in: on free tier it signs the
  approving phone out.
- `Session.userAgent`/`ipAddress` are populated for device listing.

**Token binding (SEC-H3, done 2026-07-02 — superseded by D-464, kept as history):** the poll endpoint returned the one-time login token **only**
to the device that created the request, matched via a `pollSecret` httpOnly cookie (column
`DeviceLoginRequest.pollSecret`) — knowing the QR `requestId` alone yielded device info (since D-486 only `status`; device info goes to a
signed-in caller) but never the token. The token is **single-use**: on delivery the request is atomically flipped to `CONSUMED` and the
token cleared. The approval screen now shows the requesting device's **IP** and a warning ("only approve
if this is your own device") so a phished user can recognise an unfamiliar request.

## 8. Migration / rollout (historical — completed in Phase 1)

1. Add Better Auth tables + `Role` enum via Prisma migration (replaces old `User`/`Role`; map old `ownerId` FKs).
2. Seed admin from `ADMIN_EMAIL`.
3. Wire `requirePermission` + `AuthContext`; flip `AUTH.enabled`.
4. Guard editor/account routes.
5. Existing content gets `ownerId` = seeded admin during the course-model migration (Phase 2/4).

## 9. Security posture (reviewed 2026-11-16, D-455)

Read from code, not from a penetration test.

**In place.** Origin not exposed (Cloudflare Tunnel, app bound to loopback, non-root container) ·
email verification required · no account enumeration on sign-up · role clamp, admin never
self-assigned · server-controlled `User` fields are `input: false` · per-tier device limit ·
5/min limit on credential paths · HMAC + constant-time compare + freshness window on the VietQR
webhook · gateway signature + idempotency on MoMo/VNPay IPN · no `$queryRawUnsafe` anywhere ·
private files served by presigned URL after an access check · `AdminAuditLog`.

**Status of the 2026-11-16 gaps.** Items marked _fixed_ landed with branch `fix/hardening-wave-1`
(spec `docs/superpowers/specs/2026-11-16-hardening-wave-1-design.md`). The DB indexes from the same
wave are in migration `20261116120000_fk_indexes`, which the owner applies.

| #                                           | Gap                                                                                                  | Where                                                                                    |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1 _fixed_                                   | Stored XSS: GROUP `stimulus` is saved unsanitised and rendered with `dangerouslySetInnerHTML`        | `src/lib/validation.ts` (`groupDataSchema`), `src/app/courses/components/GroupField.tsx` |
| 2 _part_ (headers fixed; `script-src` open) | CSP has only `frame-src` + `frame-ancestors`; the app sets no HSTS / `nosniff` / `Referrer-Policy`   | `src/lib/csp.ts`, `next.config.ts`                                                       |
| 3 _fixed_                                   | Three routes key on the first `X-Forwarded-For` entry (client-controlled) instead of `clientIp(req)` | `device-link`, `payments/checkout`, `payments/vietqr/webhook`                            |
| 4 _fixed_                                   | VietQR webhook logs raw body and signature header                                                    | `payments/vietqr/webhook/route.ts`                                                       |
| 5 _fixed_                                   | Ownership check passes when a caller gives neither `courseId` nor `ownerId`                          | `requirePermission`                                                                      |
| 6 _fixed_ (root only)                       | Lesson body schema is `z.unknown()`; link `href` rendered without a scheme check                     | `lessonContentSchema`, `renderDoc.tsx`                                                   |
| 7 _fixed_                                   | Cron secret compared with `!==`                                                                      | `src/app/api/cron/*`                                                                     |
| 8 open                                      | `enforceRateLimit` is a no-op when Upstash env vars are missing                                      | `src/lib/rate-limit.ts`                                                                  |

**Not verified from the repo.** Supabase RLS / API exposure for the `littlehouse` schema (the anon
key ships to the browser for Realtime) · which headers Cloudflare adds at the edge · `npm audit`.

**Blocks a self-serve white-label platform** (owner intent 2026-11-16, no decision yet): email unique
across brands, `trustedOrigins` and the brand registry fixed at boot, Google OAuth redirect URIs for
one domain, no tenant or organisation roles.
