# Security S1 — admin and account hardening (#110 #114 #100 #109 #113) — implementation plan

Owner decision 2026-12-14 (security triage, option a): fix the layer-A security issues in three PRs
S1 → S2 → S3. This is S1. Decision Log: D-495. Skills: `rbac`, `auth` (agents: `.agents/skills/`).

## Why

Measured on `master` `25f7cac2`:

- **#110** `PATCH /api/admin/users/{id}` changes the email of any user, another admin included
  (`emailVerified` is kept, D-474 1b). `POST /api/admin/users/{id}/reset-password` then mails the reset
  link to the new address. Admin A takes over admin B. D-474(b) blocks only `set-password` for admins.
- **#114** `admin()` (`src/lib/auth-server.ts` ~745) mounts `/api/auth/admin/*` on
  `/api/auth/[...all]`. `disabledPaths` is unset. An admin calling them directly skips
  `AdminAuditLog`, the self/last-admin checks, `CANNOT_SET_ADMIN_PASSWORD`, and our zod schemas
  (`/admin/update-user` can write a perpetual `tier`, `isDemo`, `role`).
- **#100** Better Auth `/api/auth/change-password` is reachable. It skips `PASSWORD_UNCHANGED` and does
  not clear `mustChangePassword` / `tempPasswordExpiresAt` (D-474).
- **#109** Better Auth `/api/auth/update-user` is reachable. It accepts `name`, `phone`, `gender`,
  `themePreset`, `patternIntensity` with no bounds, bypassing `updateProfileSchema` /
  `updateThemeSchema`.
- **#113** `POST /api/admin/users/{id}/sessions/revoke` passes the body's `sessionToken` straight to
  `auth.api.revokeUserSession`. It never checks that the token belongs to `{id}`; the audit row names
  `{id}` anyway. `/admin/users/[id]/page.tsx` ~61 sends raw session tokens to the client.

Key fact for #114/#100/#109: `disabledPaths` is checked only in the HTTP router's `onRequest`
(`node_modules/better-auth/dist/api/index.mjs:169-171`, path normalised by
`node_modules/@better-auth/core/dist/utils/url.mjs:18` to the part after `/api/auth`). In-process
`auth.api.*` calls do not go through the router. Our routes (`/api/account/password`,
`/api/account/profile`, `/api/account/theme`, `/api/account/avatar`, every `/api/admin/users/*`
route) call `auth.api.*` in process, so they keep working. `grep` finds no client call to
`authClient.updateUser`, `authClient.changePassword` or `authClient.admin.*` other than
`impersonateUser` (`UserActionsPanel.tsx` ~439) and `stopImpersonating`
(`src/components/ImpersonationBanner/index.tsx` ~27).

## Scope

- **In:** the five issues above; `.max(254)` on `adminUpdateUserSchema.email` (rbac rule 4, same
  schema we touch).
- **Out:** `/admin/impersonate-user` and `/admin/stop-impersonating` stay enabled (UI uses them;
  impersonation is audited by `src/lib/impersonation-audit.ts`). `/change-email`, `/delete-user` are not
  enabled in config — leave them. Rate limit on `/api/account/password` is #99 (S3). Do not touch S2/S3
  issues.

## Tasks

### Task 1 — `disabledPaths` for raw Better Auth endpoints (#114, #100, #109)

File: `src/lib/auth-server.ts`.

- Add an exported constant `DISABLED_AUTH_PATHS` (readonly string array) and pass it as
  `disabledPaths` in the `betterAuth({...})` options. Contents, exactly:
  `/admin/ban-user`, `/admin/create-user`, `/admin/get-user`, `/admin/has-permission`,
  `/admin/list-user-sessions`, `/admin/list-users`, `/admin/remove-user`,
  `/admin/revoke-user-session`, `/admin/revoke-user-sessions`, `/admin/set-role`,
  `/admin/set-user-password`, `/admin/unban-user`, `/admin/update-user`, `/change-password`,
  `/update-user`.
  (The admin list is every `createAuthEndpoint("/admin/…")` in
  `node_modules/better-auth/dist/plugins/admin/routes.mjs` except the two impersonation paths.)
- Comment above it: why (D-495, issues), the `index.mjs:169-171` citation, and the rule "our routes
  call these through `auth.api.*` in process, which the router never sees".
- Tests in `src/lib/auth-server.test.ts` (it already imports the real `auth` with Prisma mocked). Use the
  real handler: `await auth.handler(new Request(<baseURL>/api/auth<path>, { method: "POST", body: "{}",
headers: { "content-type": "application/json", origin: <baseURL> } }))`.
  - (a) every path in `DISABLED_AUTH_PATHS` ⇒ status 404 (one `it.each`);
  - (b) `/admin/impersonate-user` and `/admin/stop-impersonating` ⇒ status **not** 404 (no session ⇒
    401 or similar; assert `!== 404`);
  - (c) `/sign-in/email` ⇒ not 404 (guard against disabling the whole router);
  - (d) a pin that the list equals the admin-plugin endpoint set minus the two impersonation paths,
    plus `/change-password` and `/update-user` — read the endpoint keys from `auth.api` is not
    possible for paths, so pin the literal list and assert its length (15) and no duplicates.
    Show (a) RED before adding `disabledPaths`.
- Update `docs/auth.md` (admin section near lines 84-85): raw Better Auth admin/user-update/
  change-password endpoints are disabled over HTTP; all such actions go through our audited routes.

### Task 2 — admin cannot change another admin's email (#110)

Files: `src/app/api/admin/users/[id]/route.ts` (PATCH), `src/lib/validation.ts`, i18n.

- `adminUpdateUserSchema.email` gains `.max(254, "errors.field.emailTooLong")` — check that key exists in
  `src/i18n/messages/{vi,en}.ts`; if not, add it in both.
- PATCH: select `role` on `target`. If `target.role === "admin"` AND `target.id !== admin.id` AND
  `data.email !== undefined` AND `data.email !== target.email.toLowerCase()` ⇒
  `throw new DomainError("CANNOT_CHANGE_ADMIN_EMAIL", 403, "email")`. Same email (the profile form sends
  name + email together) ⇒ allowed, so renaming another admin still works.
- i18n: `CANNOT_CHANGE_ADMIN_EMAIL` in both `vi.ts` and `en.ts`, next to `CANNOT_SET_ADMIN_PASSWORD`.
  en: "Cannot change the email of another administrator account." vi: "Không thể đổi email của tài
  khoản quản trị khác."
- Tests (`route.test.ts`): (a) admin edits another admin's email ⇒ 403, code
  `CANNOT_CHANGE_ADMIN_EMAIL`, field `email`, `adminUpdateUser` not reached (assert via the DB/user
  state or the response, plus no audit row); (b) admin edits another admin's name with the same email
  (different case too) ⇒ 200; (c) admin edits own email ⇒ 200; (d) admin edits a teacher's/student's
  email ⇒ 200; (e) email of 255 chars ⇒ 400. RED first for (a).

### Task 3 — admin cannot send a reset link for another admin (#110)

File: `src/app/api/admin/users/[id]/reset-password/route.ts`, i18n.

- Select `role` on `target`. If `target.role === "admin"` AND `id !== admin.id` ⇒
  `throw new DomainError("CANNOT_RESET_ADMIN_PASSWORD", 403)`. Own account ⇒ allowed.
- i18n both locales. en: "Cannot send a password reset for another administrator account." vi: "Không
  thể gửi link đặt lại mật khẩu cho tài khoản quản trị khác."
- Tests: another admin ⇒ 403 + no `requestPasswordReset` effect + no audit row; self ⇒ 200;
  teacher/student ⇒ 200 (existing tests may cover; keep them). RED first.

### Task 4 — UI: disable the two controls for another admin

File: `src/app/admin/users/[id]/UserActionsPanel.tsx`.

- When `user.role === "admin" && !isSelf`: the email `ModernTextField` is `disabled` with a helper text
  (i18n key, both locales, e.g. `admin.detail.adminEmailLocked`), and the reset-password button is
  `disabled` (same pattern as the set-password button at ~560, `disabled={busy || isSelf ||
user.role === "admin"}`). Read `src/components/ModernTextField/ModernTextField.stories.tsx` and
  `src/components/ModernButton/ModernButton.stories.tsx` first.
- The server error still routes through the existing tier-1/tier-2 handling if it ever arrives.
- Tests in `UserActionsPanel.test.tsx`: another admin ⇒ email field disabled + reset disabled; self
  admin ⇒ both enabled; teacher target ⇒ both enabled.

### Task 5 — session revoke by id, verified against `{id}` (#113)

Files: `src/app/api/admin/users/[id]/sessions/revoke/route.ts`, `src/app/admin/users/[id]/page.tsx`,
`UserActionsPanel.tsx`.

- Sessions live in Redis (secondary storage); there is no Prisma row to look up. Resolve through
  `auth.api.listUserSessions({ body: { userId: id }, headers: req.headers })` (in process, unaffected by
  Task 1).
- Body schema becomes `{ sessionId: z.string().min(1).max(200) }`. Order: params → `requireAdmin` →
  zod → `target` lookup (404) → list `{id}`'s sessions → find `s.id === sessionId`; not found ⇒
  `jsonError(404, "Session not found")` and **no** audit row → `revokeUserSession({ body: {
sessionToken: found.token } })` → audit (add `detail: { sessionId }`).
- `page.tsx`: map sessions to `{ id: s.id, userAgent, createdAt }` — no `token` field reaches the
  client. `UserActionsPanel`: type, `key`, busy key and `revoke(s.id)` use `id`; body `{ sessionId }`.
- Tests (`route.test.ts` for revoke, create if missing): (a) session id of `{id}` ⇒ 200, revoked with
  that session's token, audit row; (b) session id that belongs to another user (not in `{id}`'s list)
  ⇒ 404, nothing revoked, no audit; (c) unknown user ⇒ 404; (d) non-admin ⇒ 403; signed out ⇒ 401;
  (e) missing / over-long `sessionId` ⇒ 400. Page/panel: a test that the props passed to the panel
  carry no `token` key (or the panel test fixture uses `id` and revoke posts `{ sessionId }`). RED first
  for (b).

## Gates (implementer runs, controller re-runs)

`npx vitest run <changed test files>`, `npx tsc --noEmit`, `npm run lint`, `npm run test:i18n`,
`npx prettier --write <changed files>` only. Controller: mutation per new
test, full vitest, `npm run build`, `npm run docs:check` (routes changed ⇒ regenerate with `npm run docs:api` and run `npm run docs:specs:check`
and update the affected `docs/product/features/` specs F-041, F-045,
F-047, F-048, F-049: remove the closed OQs).
