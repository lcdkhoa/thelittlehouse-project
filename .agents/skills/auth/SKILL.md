---
name: auth
description: Use when touching sign-in, sign-up, sign-out, sessions, cookies, email verification, password reset, magic link, Google OAuth, QR device login, device limits, the role-choice gate, `src/proxy.ts` public paths, `AuthGuard`, `AuthContext`, auth emails, or any field on `User` that the session carries. Also use when a user looks signed out on one host, a page redirects in a loop, or a changed role or tier does not show until the next sign-in.
---

# Authentication and sessions

Better Auth is the only owner of credentials and sessions. Our code configures it in one file and
reads the session through two functions. Who may do what is a different question — load the `rbac`
skill for that.

## Where the truth is

| Need                              | Source                                                                            |
| --------------------------------- | --------------------------------------------------------------------------------- |
| Server config, hooks, plugins     | `src/lib/auth-server.ts`                                                          |
| Read the session on the server    | `getAuthContext(req)` / `getCurrentUser()` in `src/lib/auth.ts`                   |
| Browser client                    | `src/lib/auth-client.ts`, wrapped by `src/contexts/AuthContext.tsx`               |
| Route gate (cookie presence only) | `src/proxy.ts` — `PUBLIC_PATHS` + `isPublicPath`                                  |
| Page gate (authoritative)         | `<AuthGuard>` in `src/components/AuthGuard/`                                      |
| Post-login destination            | `homeFor(role)` in `src/lib/home-for.ts`; `?next=` through `src/lib/safe-next.ts` |
| Email sending                     | `sendEmail` in `src/lib/email/` (console / Resend)                                |
| Design notes and history          | `docs/auth.md`                                                                    |

Methods: email + password, Google OAuth, magic link (sign-in only — `disableSignUp`, D-464), QR device
link (plugin `device-link-claim` mints a new session per device, D-464). Microsoft
OAuth was removed in D-326 and usernames in D-313; do not add them back. Email verification is
required, so sign-up creates **no** session. Verification must prove the sign-up password (D-466): the mail links to
`/verify-email/confirm`, which posts `/api/account/verify-email`; a direct HTTP `GET
/api/auth/verify-email` is blocked in `hooks.before` (302 to the confirm page with a token). Details:
`docs/auth.md` §4.

## Rules

### Sessions

1. **Read the session only through `getAuthContext(req)` (route handlers) or `getCurrentUser()`
   (server components).** Both drop banned users and normalise the role. No direct
   `auth.api.getSession` elsewhere, and no reading the session cookie by hand.
2. **`getSession` is served from a Redis snapshot, not from Postgres.** A Prisma write to a
   session-visible `User` field needs `await refreshUserSessionCache(userId)` after the commit, in
   that order. Missing it produces stale tiers and redirect loops.
3. **`cookieCache` stays disabled** and the session lasts 7 days. Do not change either without a
   Decision Log entry.
4. **Never flush Redis.** Session cleanup uses `scripts/purge-auth-sessions.ts` (dry-run by
   default), which leaves `idem:*` payment keys and `rl:*` counters alone.

### Fields on `User`

5. **Every server-controlled field is declared `input: false`** in `user.additionalFields`: `tier`,
   `tierExpiresAt`, `brandId`, `roleChosenAt`, `isDemo`, `demoFirstLoginAt`, `termsAcceptedAt`,
   `termsVersion`. A new field is `input: false` unless the user is meant to set it freely from the
   browser (`themePreset`, `patternIntensity` are the only two).
6. **`role` is never self-assigned to `admin`.** Sign-up sends `intendedRole`; the
   `user.create.before` hook clamps it to `student` or `teacher`. Admin comes from the seed or the
   admin role route.
7. **Role is written with Prisma, not `auth.api.updateUser`.** The admin plugin marks `role`
   `input: false`, so `updateUser` always throws `FIELD_NOT_ALLOWED`. `POST /api/account/role`
   writes `role` + `roleChosenAt` with Prisma, then refreshes the session cache.
8. **A value the server must trust is derived on the server**: brand from the `Host` header against
   the registry, terms timestamp from the server clock, role from the clamp. Never from the body.

### Routes and pages

9. **A new signed-out page is added to `PUBLIC_PATHS` or `isPublicPath` in `src/proxy.ts`**, with a
   comment that says why it is safe, and its loader still enforces row-level access. A pattern uses
   `[^/]+` so it cannot span a `/`.
10. **A new signed-in area wraps its `layout.tsx` in `<AuthGuard roles={…}>`.** The proxy check is
    only an early redirect; `AuthGuard` validates the session, runs the role-choice gate, then
    checks roles — in that order (D-326). `/onboarding` is the one area that must not use it.
11. **API routes are outside the proxy matcher.** Nothing protects `/api/*` except the guard inside
    the handler. Better Auth endpoints that our own routes wrap (admin writes, `/change-password`,
    `/update-user`) are in `DISABLED_AUTH_PATHS` (`auth-server.ts`, D-495): 404 over HTTP, while
    in-process `auth.api.*` calls still work. A new plugin endpoint that bypasses our guards or audit
    log goes on that list.
12. **Post-auth navigation lands on `/`** and the server picks `homeFor(role)` (D-437). A `?next=`
    value goes through `safe-next.ts` before use.

### Client

13. **Sign out with `useAuth().signOut()` and navigate afterwards.** Calling `authClient.signOut()`
    directly skips the intentional-sign-out flag that `SessionSentinel` reads, and skipping the
    navigation leaves the user on a page for a session that no longer exists (D-327).
14. **Components that read the session render a neutral default until mounted**, to avoid a
    hydration mismatch.

### Email and hosts

15. **Send mail through `sendEmail` with a template from `src/lib/email/templates.ts`.** No provider
    SDK call anywhere else. Templates take a locale and a brand.
16. **An origin is trusted only if it comes from the brand registry or `BETTER_AUTH_URL`**, plus the
    `www.` counterpart. Links in auth emails are rewritten to the request host only when a
    non-default brand claims that host. Never build a link from an unvalidated `Host` header.
17. **`www.` redirects to the apex** in `src/proxy.ts`, because the session cookie is host-scoped.

### Abuse controls

18. **Rate limits on credential paths stay** (5/min sign-in and sign-up, 3/min password reset). The
    reset limit comes from Better Auth's default rule on `/request-password-reset`; our
    `"/forget-password"` custom rule matches no endpoint (F-041 BR-041-3). A new unauthenticated
    auth-like endpoint gets its own limit keyed on `clientIp(req)`.
19. **Duplicate sign-up returns the same response as a new one** (no account enumeration). The
    existing owner is told by email through `onExistingUserSignUp`. Keep both halves.
20. **Device limit** is the `device_limit` feature, enforced in `session.create.after` through the
    pure rule `sessionsToEvict` (`src/lib/device-limit.ts`, D-500): admin is exempt; a limit below 1
    or not a number counts as 1; the session just created is never evicted; impersonation sessions
    (`impersonatedBy`) neither count nor evict, and are not login events.

## Changing `auth-server.ts`

- Read the installed Better Auth source in `node_modules/better-auth/dist/` for the hook or plugin
  you touch, and cite the file in a comment. Behaviour differs between versions.
- `nextCookies()` stays the **last** plugin.
- A new plugin on the server needs its client twin in `src/lib/auth-client.ts`.
- A test that mocks `auth.api.*` proves nothing about Better Auth's own validation; where the
  behaviour under test is Better Auth's, call the real function with this repo's options.
- Update `docs/auth.md` in the same change.

## Before you finish

- [ ] New `User` field: `input: false` unless deliberately user-writable; session cache refreshed on
      direct writes.
- [ ] New page: public path listed with a reason, or `AuthGuard` in the layout.
- [ ] Sign-out path uses `useAuth().signOut()` and navigates.
- [ ] No provider SDK, no hand-built origin, no raw cookie parsing.
- [ ] Tested signed-out, each role, and banned.

## Not built — do not assume

- **One account per email across all brands.** `User.email` is globally unique.
- **Trusted origins and the brand list are fixed at boot** from code (`src/brands/registry.ts`). A
  host added at runtime cannot sign in.
- **Google OAuth redirect URIs exist for the default brand's domain only** (`flags.socialLogin`).

A self-serve white-label platform needs all three changed (`D-455`). That is an owner decision, not
a task to start from a route.
