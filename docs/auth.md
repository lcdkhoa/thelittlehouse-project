# 🔐 Authentication & Authorization

> Concrete spec for the auth system. Parent: [`learning-platform-redesign.md`](./learning-platform-redesign.md)
> (decisions D-04, D-06–D-11). Update both when auth decisions change.

## 1. Stack

| Concern       | Choice                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Library       | **Better Auth** (self-hosted, TS-first)                                                               |
| DB adapter    | Better Auth **Prisma adapter** → existing Postgres (`littlehouse` schema)                             |
| Session store | DB sessions; **Upstash Redis** as secondary storage (caching, rate limit, future device/QR tokens)    |
| Email         | Provider-agnostic adapter (`src/lib/email/`) — console (dev) / Resend (prod), `EMAIL_PROVIDER` switch |
| Methods       | Email+password, Google OAuth, Microsoft OAuth, Magic link                                             |
| Roles         | `admin` > `teacher` > `student` (Better Auth **admin plugin**)                                        |
| Registration  | Open self-serve, **email verification required**; role chosen at signup (student/teacher)             |
| Deferred      | **QR login** (scan-to-approve cross-device) + device management + per-tier limits → Phase 6           |

## 2. Data model (Prisma, `littlehouse` schema)

Better Auth owns its core tables; we extend `User` with `role`. Replaces the current placeholder
`User`/`Role(ADMIN|EDITOR|VIEWER)`.

```prisma
enum Role { admin  teacher  student  @@schema("littlehouse") }

model User {
  id            String    @id @default(cuid())
  name          String
  email         String    @unique
  emailVerified Boolean   @default(false)
  image         String?
  role          Role      @default(student)   // chosen at signup; admin seeded/promoted
  banned        Boolean   @default(false)      // admin plugin
  banReason     String?
  banExpires    DateTime?
  accounts      Account[]
  sessions      Session[]
  // platform relations (added in later phases):
  // courses Course[]  enrollments Enrollment[]  progress LessonProgress[]  messages DiscussionMessage[]
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
  @@map("users") @@schema("littlehouse")
}

model Account {       // OAuth + credential accounts
  id String @id @default(cuid())
  userId String
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  accountId String
  providerId String                 // "credential" | "google" | "microsoft"
  accessToken String?  refreshToken String?  idToken String?
  accessTokenExpiresAt DateTime?  refreshTokenExpiresAt DateTime?  scope String?
  password String?                  // hashed (credential provider)
  createdAt DateTime @default(now())  updatedAt DateTime @updatedAt
  @@map("accounts") @@schema("littlehouse")
}

model Session {
  id String @id @default(cuid())
  userId String
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  token String @unique  expiresAt DateTime
  ipAddress String?  userAgent String?
  impersonatedBy String?            // admin plugin
  createdAt DateTime @default(now())  updatedAt DateTime @updatedAt
  @@map("sessions") @@schema("littlehouse")
}

model Verification {                // email verify, magic link, reset tokens
  id String @id @default(cuid())
  identifier String  value String  expiresAt DateTime
  createdAt DateTime @default(now())  updatedAt DateTime @updatedAt
  @@map("verifications") @@schema("littlehouse")
}
```

> Field names follow Better Auth's expected Prisma shape — confirm against the installed version's
> schema generator (`npx @better-auth/cli generate`) before migrating; adjust if upstream differs.

## 3. RBAC

Capability matrix (enforced server-side):

| Action / resource                           | student            | teacher         | admin |
| ------------------------------------------- | ------------------ | --------------- | ----- |
| read published course content               | ✅ (+ gate checks) | ✅              | ✅    |
| enroll / track own progress                 | ✅                 | ✅              | ✅    |
| create/update/delete **own** course content | ❌                 | ✅              | ✅    |
| edit **any** content / override ownership   | ❌                 | ❌              | ✅    |
| manage users (promote, ban, impersonate)    | ❌                 | ❌              | ✅    |
| post discussion messages                    | ✅                 | ✅              | ✅    |
| moderate/delete others' messages            | ❌                 | ✅ (own course) | ✅    |

- Enforcement chokepoint stays **`requirePermission(req, action, resource, opts)`** in `src/lib/auth.ts`.
  Replace the pass-through: resolve the Better Auth session → `AuthUser { id, role }`; throw `AuthError(401)`
  if write requires auth and none; `AuthError(403)` if role/ownership fails. Ownership via `opts.ownerId`.
- `Resource` expands from `"learning"` to course resources (`course`, `module`, `section`, `lesson`, `quiz`, `discussion`, `user`).
- **Admin-only user management (D-42).** `requirePermission`'s `can()` is action-only and grants teachers write,
  so it can't express "admin-only". User-management routes (`/api/admin/*`) use **`requireAdmin(req)`** instead
  (throws `AuthError(403)` unless `role === "admin"`); the Better Auth admin endpoints they call via `auth.api.*`
  re-check the admin role from forwarded headers (defense in depth). Every action is recorded in `AdminAuditLog`
  (`src/lib/admin-audit.ts`). Guardrails: no self role-change/ban, no demoting the last admin, no impersonating an admin.
  - **Password resets are sent, not set:** the admin triggers `auth.api.requestPasswordReset` (reuses the email
    adapter) — admins never see or set a password (`setUserPassword` is intentionally unused).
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
  invite-only — `canViewCourse`/`getCourseViewAccess`/`getLessonGate` in `src/lib/course-access.ts` grant access to
  owner/admin, an invited email (`CourseInvite`), or an enrolled learner; everyone else gets 404.
- Client: `AuthContext` (`src/contexts/AuthContext.tsx`) resolves the real session (replaces anonymous stub);
  `AUTH.enabled` flips true (`src/configs/constants.ts`).

## 3a. RBAC vs tier-based entitlement

These are two orthogonal access-control axes — a request must satisfy **both** to succeed:

| Axis                       | Chokepoint                                                      | Matrix                                    | Controls                                                                |
| -------------------------- | --------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| **Role-based RBAC**        | `requirePermission(req, action, resource)` in `src/lib/auth.ts` | Capability matrix (§3 above)              | What a role may **do** — create/edit/delete content, manage users, etc. |
| **Tier-based entitlement** | `requireFeature(featureKey, tier)` in `src/lib/entitlements.ts` | `PlanFeature` matrix (DB-driven, 60s TTL) | Which **features** a subscription plan unlocks — independent of role.   |

A request can pass RBAC (correct role/ownership) but fail entitlement (plan does not include the feature), and vice versa. For example: a `teacher` role can create lesson content (RBAC ✅), but uploading video is a premium feature — if the teacher's tier is `free`, `requireFeature("video_lessons", tier)` returns a `FeatureError` (403 `FEATURE_LOCKED`) even though the role check passed (entitlement ❌).

Client-side equivalents: `requirePermission` → `useAuth()` / `AuthGuard`; `requireFeature` → `useFeature()` / `<FeatureGate>` (`src/components/FeatureGate/`). The `admin` role bypasses tier checks entirely. See **D-97** in `docs/changelogs.html` (Decision Log).

### Session cache & direct-DB user mutations (D-122)

With Upstash secondary storage configured, Better Auth serves `getSession` from a `{ session, user }` snapshot in Redis written at sign-in (`internalAdapter.findSession` never re-reads Postgres; disabling `cookieCache` does not change this). Consequence: **any code that mutates session-visible user fields (`tier`, `tierExpiresAt`, `role`, …) via Prisma directly must call `refreshUserSessionCache(userId)` (`src/lib/session-cache.ts`) after its transaction commits**, or every active session of that user keeps returning the stale value until the session expires (up to 7 days), even across full page reloads. Updates that go through Better Auth's own APIs (e.g. `auth.api.adminUpdateUser`) refresh the snapshot automatically. Current callers: the admin order-confirm route, the MoMo/VNPay IPN route, `downgradeByCredit`, and the subscription-expiry cron.

## 4. Flows

- **Sign up:** name, email, password, **role radio (student/teacher)** → create user with chosen role → send verification email (adapter) → unverified users blocked from gated content until verified.
  - Role is accepted as a signup input via `user.additionalFields.role` and **clamped server-side** in `databaseHooks.user.create.before` (any value other than `teacher` → `student`; `admin` is never self-assignable). It is set at creation time because email verification means signup yields **no session** for a follow-up authenticated call.
  - `POST /api/account/role` (auth required) lets a signed-in user switch student↔teacher later; it rejects anything but those two and won't demote an admin.
- **Sign in:** email+password / Google / Microsoft / magic link.
- **Magic link & verification & reset:** Better Auth generates token → our email adapter sends a localized (vi/en) message.
- **Admin:** seeded via `db:seed` (env `ADMIN_EMAIL`); can promote/ban/impersonate (admin plugin). Not selectable at signup.
- **Sessions:** httpOnly cookie. **Access model = login-only with a small public read surface (D-147):** signed-out routes are `/` (landing), the auth pages (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`, `/link-device`, `/payment/result`), plus two regex-allowlisted read-only pages in `src/proxy.ts` — the course overview `^/courses/[^/]+$` and the instructor profile `^/instructor/[^/]+$` (row-level access is then enforced server-side: PRIVATE/DRAFT courses 404 to unauthorized viewers via `getCourseOverviewData`/`courseListWhere`). Everything else (`/courses` index, the player `/courses/[slug]/learn`, `/account`, `/teach/*`) requires a session — the regexes' `[^/]+` cannot span a `/`, so those stay gated.
  - **Two-layer guard.** (1) `src/proxy.ts` middleware does an edge-safe **optimistic** check (`getSessionCookie`): a protected path with no session cookie → 307 to `/login?next=<path>`. It also forwards the path as the `x-pathname` request header. (2) `<AuthGuard>` (`src/components/AuthGuard/`, a server component used in route `layout.tsx` — or wrapped inline by a page, as the `/courses` listing does since its segment layout no longer guards) is the **authoritative** check — `getCurrentUser()` validates the session (catches expired/forged cookies) and enforces `roles` (e.g. `["teacher","admin"]` for `/teach`), redirecting to `/login?next=…` or `/courses`. So a guarded page never renders or ships data to a signed-out visitor. The player's guard lives at `src/app/courses/[slug]/learn/layout.tsx`.
  - **Logout** (`HeaderAuth`, `/account`) → `signOut()` then redirect to `/` (the landing). **Login** honors a safe in-app `?next=` (open-redirect-guarded) as the post-login destination.

## 5. Email adapter (`src/lib/email/`)

```
types.ts        EmailMessage { to, subject, html, text? }; EmailProvider { send(msg): Promise<void> }
index.ts        factory: EMAIL_PROVIDER env → provider singleton; default "console" (dev), "resend" (prod)
providers/
  console.ts    logs to console (prints verify/magic links for local dev)
  resend.ts     Resend SDK; needs RESEND_API_KEY + EMAIL_FROM
  smtp.ts       (later) nodemailer
templates/      verification, magic-link, reset-password — vi + en, Lumen-styled
```

Better Auth config calls `email.send(...)` from `sendVerificationEmail`, `sendMagicLink`, `sendResetPassword`.

## 6. Env (add to `.env.sample` / `.env.local`)

```
BETTER_AUTH_SECRET=          # required, random 32+ chars
BETTER_AUTH_URL=             # e.g. http://localhost:3000
GOOGLE_CLIENT_ID=  GOOGLE_CLIENT_SECRET=
MICROSOFT_CLIENT_ID=  MICROSOFT_CLIENT_SECRET=  MICROSOFT_TENANT_ID=
# Public mirrors so the client knows which OAuth buttons to render:
NEXT_PUBLIC_AUTH_GOOGLE=  NEXT_PUBLIC_AUTH_MICROSOFT=   # "true" when configured
EMAIL_PROVIDER=console       # console | resend | smtp
EMAIL_FROM=                  # verified sender, e.g. "Ngôi Nhà Nhỏ <no-reply@…>"
RESEND_API_KEY=              # when EMAIL_PROVIDER=resend
UPSTASH_REDIS_REST_URL=  UPSTASH_REDIS_REST_TOKEN=
ADMIN_EMAIL=                 # seeded admin account
```

## 7. QR login / device limits — IMPLEMENTED (was Phase 6 groundwork)

This is now built (the section previously said "not built now" — stale):

- **Scan-to-approve:** `DeviceLoginRequest` model + `POST /api/device-link` (desktop creates a short-lived
  request, renders the QR), `GET /api/device-link/[requestId]` (poll for the minted one-time token), and
  `POST /api/device-link/approve` (authenticated phone approves). Pages under `/link-device`. Built on
  Better Auth's `oneTimeToken` plugin.
- **Device limits:** the per-tier `device_limit` numeric feature (free 2 / premium 5 / ultra 10) is enforced
  in the `session.create.after` hook (`src/lib/auth-server.ts`) via `getLimitForTier(tier, device_limit)`.
- `Session.userAgent`/`ipAddress` are populated for device listing.

**Token binding (SEC-H3, done 2026-07-02):** the poll endpoint returns the one-time login token **only**
to the device that created the request, matched via a `pollSecret` httpOnly cookie (column
`DeviceLoginRequest.pollSecret`) — knowing the QR `requestId` alone yields device info but never the
token. The token is **single-use**: on delivery the request is atomically flipped to `CONSUMED` and the
token cleared. The approval screen now shows the requesting device's **IP** and a warning ("only approve
if this is your own device") so a phished user can recognise an unfamiliar request.

## 8. Migration / rollout

1. Add Better Auth tables + `Role` enum via Prisma migration (replaces old `User`/`Role`; map old `ownerId` FKs).
2. Seed admin from `ADMIN_EMAIL`.
3. Wire `requirePermission` + `AuthContext`; flip `AUTH.enabled`.
4. Guard editor/account routes.
5. Existing content gets `ownerId` = seeded admin during the course-model migration (Phase 2/4).
