# Security B3 — device limit, slug existence, DRAFT share link, audit label — implementation plan

Owner decision 2026-12-14 (security triage, option b): B1 → B2 → **B3**, one PR each. Decision Log:
**D-500** (partly reverses D-147). Skills: `auth`, `rbac`, `entitlements`, `learning-platform` —
agents: `.agents/skills/`.

Issues: #102 (device limit: no admin exemption; bad limit deletes every session; impersonation evicts
the target), #67 (course overview redirect reveals PRIVATE/DRAFT slug existence), #70 (share link L2
opens the player shell of a DRAFT course for a non-team teacher), #156 (audit action
`user.set_password` has no vi/en label).

Owner answers 2026-12-14:

- **#102 = fix all three.** `admin` role has no device limit. A limit that is not a number or is
  below 1 counts as 1, so the session just created is never deleted. An impersonation session neither
  counts toward the target's limit nor evicts the target's real sessions.
- **#67 = uniform response.** A signed-out visitor on **any** slug they cannot view — including a slug
  that does not exist — goes to `/login?next=…`. After sign-in, a nonexistent or forbidden slug is 404
  (unchanged). This reverses the "nonexistent slug ⇒ 404 for anonymous" half of D-147.
- **#70 = DRAFT notice for everyone outside the team.** The DRAFT check runs before both L1 and L2, so
  a non-team teacher with a valid DRAFT share token sees `ShareLinkNotice kind="draft"`. The PRIVATE
  invited-teacher exception (L2, D-391) is unchanged.

Legal gate (`legal-compliance` trigger table): no row matches — no personal data is collected, shown,
exported or deleted differently; nothing to warn.

## Why (measured on `master` `f5ce162a`)

- **#102** `src/lib/auth-server.ts:550-558` (`databaseHooks.session.create.after`):
  `getLimitForTier(tier, FEATURES.DEVICE_LIMIT)` resolves with `isAdmin: false`, and the hook never
  reads `user.role` (already selected at :544). `getLimitForTier` returns `0` for a non-number value
  ⇒ `sessions.length > 0` ⇒ every session, the new one included, is deleted. The hook counts every
  session from `ia.listSessions` (Better Auth returns full session objects, `impersonatedBy` included —
  `node_modules/better-auth/dist/db/internal-adapter.mjs:225-258`), so an admin's `impersonateUser`
  session (created through this hook with `impersonatedBy` = admin id) evicts the target's oldest
  real session.
- **#67** `src/app/courses/[slug]/page.tsx:83-94`: when `getCourseOverviewData` returns null and there
  is no user, the page queries `prisma.course.findUnique({ where: { slug } })` and redirects to login
  only when the course exists; otherwise 404. The comment says "no existence leak", which is false.
- **#70** `src/app/courses/[slug]/learn/page.tsx:72-91`: the DRAFT notice sits inside
  `if (canEnrollByRole(user))`; a `teacher` skips it and gets `shareGranted = true`, and
  `getCoursePlayerData` then skips `canViewContent` ⇒ the player shell (outline, lesson titles) of a
  DRAFT course. Lesson APIs still 404 (`getLessonGate`).
- **#156** `src/configs/admin-audit-actions.ts:63` lists `user.set_password`; `admin.audits.actionLabels`
  in `src/i18n/messages/{vi,en}.ts` (~L1128 in en) has no `user_set_password` ⇒ raw key on
  `/admin/audits`.

## Scope

- **In:** the four issues exactly as the tasks say.
- **Out (record in D-500, do not touch):** the `/courses/<slug>/learn` page already redirects every
  signed-out visitor to login (`learn/page.tsx:~64`), so it has no oracle; `GET /api/courses/...`
  routes (not in #67); a rate limit on the overview page.

## Tasks

### Task 1 — pure eviction rule (#102)

New `src/lib/device-limit.ts` (no `server-only` needed: pure) + sibling `device-limit.test.ts`:

```ts
export type LiveSession = { token: string; createdAt: Date | string; impersonatedBy?: string | null };

/** Tokens to delete after `currentToken` was created. Pure; see D-500. */
export function sessionsToEvict(
  sessions: LiveSession[],
  opts: { limit: number; isAdmin: boolean; currentToken: string },
): string[];
```

Rules, in order:

1. `isAdmin` ⇒ `[]`.
2. Effective limit = `Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 1`.
3. Only **real** sessions count: `!s.impersonatedBy`.
4. When real sessions exceed the limit, evict the oldest real sessions (sort by `createdAt` ascending)
   so that `limit` remain — but **never** `currentToken`; if `currentToken` would be among the oldest,
   skip it and take the next oldest.
5. Return tokens only (no duplicates).

Tests (each rule, plus): limit 2 with 3 real ⇒ oldest 1 evicted; limit `0`, `NaN`, `-1`, `1.7` ⇒ treated
as 1 / 1 / 1 / 1 and the current token survives; impersonation sessions are never returned and never
counted; admin with 20 sessions ⇒ `[]`; `createdAt` as ISO string and as `Date` both sort; current
token oldest (clock skew) ⇒ still kept.

### Task 2 — the hook uses the rule (#102)

`src/lib/auth-server.ts` `session.create.after`:

- When the new `session.impersonatedBy` is set ⇒ skip the device-limit block entirely (keep the rest
  of the hook as it is; the demo-clock code already excludes impersonation).
- Otherwise: `const stale = sessionsToEvict(await ia.listSessions(session.userId), { limit, isAdmin:
  user?.role === "admin", currentToken: session.token })`; call `ia.deleteSessions(stale)` only when
  `stale.length > 0`.
- Widen the local `listSessions` type to include `impersonatedBy?: string | null`.

Tests in `src/lib/auth-server.test.ts`, next to the existing `databaseHooks.user.create.before` suite
(reuse how it reaches the hook config): admin with more sessions than the free limit ⇒
`deleteSessions` not called; student over limit ⇒ the oldest real token deleted, the new token not;
limit resolves to `0` ⇒ only older sessions deleted, never the new one; new session with
`impersonatedBy` ⇒ `listSessions` / `deleteSessions` not called; the target's real login with an
impersonation session present ⇒ the impersonation session is not counted.

### Task 3 — uniform overview response for signed-out visitors (#67)

`src/app/courses/[slug]/page.tsx`: when `!data && !user` ⇒ `redirect(\`/login?next=${encodeURIComponent(\`/courses/${slug}\`)}\`)`
with **no** `prisma.course.findUnique`. Remove the now-unused `prisma` import. Rewrite the comment:
signed-out visitors get the same redirect for every non-viewable slug, existing or not (D-500, #67);
signed-in users without access get 404.

Tests (`src/app/courses/[slug]/page.test.tsx`): signed out + nonexistent slug ⇒ redirect to login (was
404) and no `course.findUnique` call; signed out + existing PRIVATE/DRAFT ⇒ same redirect; signed in +
nonexistent ⇒ 404; signed in + forbidden ⇒ 404; PUBLIC + signed out ⇒ overview renders. Update the
existing "?share= HỎNG không phiên ⇒ … redirect login nếu khoá tồn tại" test to the new rule (do not
delete it; adjust name and assertion).

### Task 4 — DRAFT notice before L1 and L2 (#70)

`src/app/courses/[slug]/learn/page.tsx`: inside `if (!alreadyIn)`, move
`if (shared.visibility === "DRAFT") return <ShareLinkNotice kind="draft" />;` **above**
`if (canEnrollByRole(user))`, and update the L2/L3 comments (L3 now covers every non-team viewer).

Tests (`src/app/courses/[slug]/learn/page.test.tsx`): non-team `teacher` + valid DRAFT token ⇒
`NOTICE:draft` and `getCoursePlayerData` **not** called; non-team `teacher` + valid PRIVATE token ⇒
player with `shareGranted: true` (pins D-391, unchanged); student + DRAFT ⇒ `NOTICE:draft`
(unchanged); owner / co-teacher ACCEPTED / admin with a DRAFT token (`alreadyIn`) ⇒ player, no notice.

### Task 5 — audit label (#156)

`src/i18n/messages/vi.ts` and `en.ts` `admin.audits.actionLabels`: add `user_set_password` next to its
`user_*` siblings — vi "Đặt mật khẩu tạm", en "Set temporary password" (the route sets a
temporary password: it imports `tempPasswordExpiry`).

Test (`src/configs/admin-audit-actions.test.ts`): every `ADMIN_AUDIT_ACTIONS` entry has a non-empty
string at `admin.audits.actionLabels[actionLabelKey(action)]` in **both** `vi` and `en` (import the
message objects). Must go red without the new label.

## Docs (later brief — not the code brief)

`docs/api` via `npm run docs:api` if it changes; `docs/product/features/` F-042 (OQ-042-1 closed,
S-042-7), F-026 (OQ-026-2 closed), F-030 (OQ-030-2 closed), any audit-log spec listing labels;
`npm run docs:check` 0. D-500 entry (`reverses: true` for the D-147 half).

## Release notes

No migration, no env change. Not a layout-guard file. Sessions: nothing is revoked at deploy; the new
rule applies from the next sign-in.
