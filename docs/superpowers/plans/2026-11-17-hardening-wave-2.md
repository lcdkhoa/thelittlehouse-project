# Plan — hardening wave 2

Spec: `docs/superpowers/specs/2026-11-17-hardening-wave-2-design.md` (the spec wins on conflict).
Branch: `fix/hardening-wave-2` (stacked on `fix/hardening-wave-1`).
Ledger: `.superpowers/sdd/2026-11-17-hardening-wave-2/progress.md` (git-ignored; the controller
copies the final state into `docs/superpowers/plans/2026-11-17-hardening-wave-2-progress.md`).

**Read before Task 1:** `docs/agent-handbook/PROJECT_MEMORY.md`, `AGENTS.md`, the spec, this plan,
and `.agents/skills/rbac/SKILL.md`, `.agents/skills/component-reuse/SKILL.md`.

Rules for every task:

- TDD: write the test, run it, see it **red for the right reason**, then the code, then green.
- `npx prettier --write <only the files you changed>`. Never `npm run format`.
- `git branch --show-current` must print `fix/hardening-wave-2` before each commit. Stage an
  explicit file list; never `git add -A` or `git add .`. Author `lcdkhoa <lcdkhoa@hotmail.com>`, **no `Co-Authored-By` trailer**.
- Never read or print `.env*`. Never run `db:migrate:deploy`, `db:push`, seed, or any script that
  writes the database. Never `next dev`, merge, push, or tag.
- One commit per task. Append to the ledger after each commit: commit hash, files, the red line
  you saw, the green line, any `Ruling:` and any risk you noticed.

Baseline (before Task 1): the wave-1 baseline is `npm test` 900/902 files, 10597/10599 tests, the
2 red are pre-existing (`no-hardcoded-brand`, `observability … dữ liệu quá lớn`). Do not re-run it.

---

## Task 1 — H1: safe href on authored links

Files: `src/components/content/ExternalEmbed.tsx`, `UpcomingList.tsx`, `ScheduleList.tsx`,
`LiveSessionsPanel.tsx`, `TeacherToday.tsx` (full paths in spec §4 H1) and their tests (find each
with `ls <dir>/<Name>*.test.tsx`; create `ExternalEmbed.test.tsx` if none exists).

1. Tests: render `ExternalEmbed` with `url="javascript:alert(1)"` ⇒ the "open in new tab" link has
   `getAttribute("href") === "#"`; with `url="https://example.com/x"` (not on the allowlist) ⇒ the
   link keeps that href. For each live-session component, one test with a `javascript:` URL ⇒ the
   join control's `href` is `"#"`, and one with `https://meet.example.com/x` ⇒ unchanged. Reuse
   each existing test file's render helper and mocks. Red.
2. Wrap each `href` in `safeHref(...)` from `@/utils/safe-href`. Green.
3. Run the five test files.
4. Commit: `fix(content): safeHref on embed fallback and live-session links (D-457 H1)`.

## Task 2 — H2: `httpUrl()` in validation

Files: `src/lib/validation.ts`, its test file (`ls src/lib/validation*.test.ts`).

1. `grep -n "\.url(" src/lib/validation.ts` — paste every hit into the ledger.
2. Tests for the helper: `https://a.b/c`, `http://a.b` pass; `javascript:alert(1)`,
   `data:text/html,x`, `ftp://a.b`, `not a url` fail; whitespace is trimmed. Then one test per
   field listed in spec §4 H2 through its real schema: `javascript:alert(1)` fails, an `https` URL
   passes, and `null` still passes where the field is `.nullable()`. Red.
3. Implement `httpUrl` per spec and swap the seven fields. Keep each field's message, `.max`,
   `.nullable`, `.optional` as today. Green.
4. Run `npx vitest run src/lib/validation src/lib/course-backup` and every route test whose file
   imports one of the changed schemas (`grep -rl "profileUpdateSchema\|<schema names you touched>" src/app/api --include=*.test.ts`).
5. Commit: `fix(validation): URL fields accept only http and https (D-457 H2)`.

## Task 3 — H3: in-process rate-limit fallback

Files: create `src/lib/memory-rate-limit.ts`, `src/lib/memory-rate-limit.test.ts`; modify
`src/lib/rate-limit.ts`, `src/lib/rate-limit.test.ts`, `src/lib/env-requirements.ts` (+ its test
if a test asserts the old `breaks` text).

1. `memory-rate-limit.test.ts` with an injected clock: `limit` hits pass, the next fails; after the
   window slides past the first hit, one more passes; keys are independent; a rejected hit is not
   stored (after the window, exactly `limit` pass again); `claim` true then false, true again after
   `ttlSec`; with `maxKeys: 3`, inserting a 4th key keeps `size() <= 3` and drops expired keys
   before live ones. Red.
2. Implement per spec §4 H3. Green.
3. `rate-limit.test.ts`: change the "without Upstash configured" cases to pin the fallback —
   `enforceRateLimit` called `limit` times resolves, the next rejects with `RateLimitError`;
   different `name` with the same identifier does not share the count; `claimIdempotencyKey`
   returns true then false. The "with Upstash" cases stay as they are. Red, then wire the fallback
   in `rate-limit.ts`. Green.
4. Update the two `breaks` strings in `env-requirements.ts` per spec. Run
   `npx vitest run src/lib/rate-limit src/lib/memory-rate-limit src/lib/env-requirements`.
5. Commit: `feat(rate-limit): in-process fallback when Upstash is absent (D-457 H3)`.

## Task 4 — H4: script nonce, Report-Only, report endpoint

Files: modify `src/lib/csp.ts` (+ its test), `src/proxy.ts`, `src/proxy.test.ts`; create
`src/lib/csp-nonce.ts` + `.test.ts`, `src/app/api/csp-report/route.ts` + `route.test.ts`.

1. `csp.test.ts`: `buildScriptPolicy("AAAAAAAAAAAAAAAAAAAAAA==", { dev: false })` equals exactly
   `script-src 'nonce-AAAAAAAAAAAAAAAAAAAAAA==' 'strict-dynamic' https: 'unsafe-inline'; object-src 'none'; base-uri 'self'; report-uri /api/csp-report`;
   `dev: true` adds ` 'unsafe-eval'` inside `script-src` only; a nonce `"a'b"` or `""` throws;
   `buildContentSecurityPolicy()` output is unchanged (snapshot the current string first).
   `csp-nonce.test.ts`: 24-char base64, matches the spec regex, two calls differ. Red, implement,
   green.
2. `proxy.test.ts`: on a normal page request, the options passed to the mocked `NextResponse.next`
   carry request header `content-security-policy-report-only` containing `'nonce-<n>'` and
   `x-nonce: <n>`, and the returned response has header `Content-Security-Policy-Report-Only`
   with the same `<n>`; two requests ⇒ different nonces; the `www.` redirect, the payment redirect
   and the login redirect carry **no** CSP header. Red, implement in `proxy.ts` per spec, green.
   Keep every existing proxy test green.
3. `csp-report/route.test.ts` (mock `@/lib/rate-limit` and `@/lib/observability`):
   legacy body ⇒ 204 and one `logEvent("warn","api","csp report-only violation", …)` whose fields
   are `{ directive: "script-src-elem", blocked: "https://evil.example", page: "/courses/x/learn" }`
   for `document-uri: "https://host/courses/x/learn?share=SECRET"` and
   `blocked-uri: "https://evil.example/a.js?q=1"`; Reporting-API array body ⇒ same; `inline` /
   `eval` keywords pass through as `blocked`; assert the serialized log call never contains
   `SECRET`, `?`, or a `script-sample` value; body > 8192 chars ⇒ 204, no log; malformed JSON ⇒ 204,
   no log; `RateLimitError` from the mock ⇒ 204, no log; GET ⇒ 405 (or the Next default for a
   missing handler — assert what the route actually returns). Red, implement, green.
4. Run `npx vitest run src/lib/csp src/lib/csp-nonce src/proxy src/app/api/csp-report`.
5. `npm run build` must succeed. Paste its last lines into the ledger.
6. Commit: `feat(security): per-request script nonce with Report-Only policy and report endpoint (D-457 H4)`.

## Task 5 — H5: wrapped-primitive ratchet

Files: create `scripts/check-mui-wrapped.ts`, `scripts/check-mui-wrapped.test.ts`,
`scripts/mui-wrapped-baseline.json`; modify `package.json`,
`.claude/skills/component-reuse/SKILL.md`, `.agents/skills/component-reuse/SKILL.md`.

1. Tests on inline sources: single-line `import { Box, Button } from "@mui/material"` ⇒ 1;
   multi-line block with `Button,\n  Tooltip as MuiTooltip,\n  Stack` ⇒ 2;
   `import Button from "@mui/material/Button"` ⇒ 1; `import type { ButtonProps } from "@mui/material"` ⇒ 0;
   `import { type ButtonProps, Chip } from "@mui/material"` ⇒ 1; `@mui/material/styles` ⇒ 0;
   `IconButton` / `ToggleButton` / `DialogContent` ⇒ 0 (whole-name match only); files under
   `src/components/ModernButton/` are not scanned; tests and `.d.ts` are not scanned. Regression
   logic: new file with count > 0 fails, count above baseline fails, count below passes. Red.
2. Implement by mirroring `scripts/check-style-literals.ts` (exported pure functions, `main()` only
   when run as entry, `--update` writes the baseline). Green.
3. `npx tsx scripts/check-mui-wrapped.ts --update` to write the baseline; then
   `npm run test:mui-wrapped` ⇒ exit 0. Paste the total count per primitive into the ledger.
4. Add the script to `package.json` next to `test:style-literals`, and the checklist line to both
   skill files (identical text).
5. Commit: `test(ui): ratchet raw imports of wrapped MUI primitives (D-457 H5)`.

## Task 6 — end-of-branch gates and report

Run and paste the real summary line of each into the ledger:
`npm run lint` · `npm run typecheck` (delete `.next/dev/types` first) · `npm run test:i18n` ·
`npm run test:input-labels` · `npm test` (only the 2 pre-existing red allowed) · `npm run build` ·
`npm run test:new-files` · `npm run test:layout-guard` · `npm run test:style-literals` ·
`npm run test:fk-indexes` · `npm run test:mui-wrapped` · coverage of the new files:
`npx vitest run --coverage --coverage.include=src/lib/memory-rate-limit.ts --coverage.include=src/lib/csp-nonce.ts --coverage.include=src/app/api/csp-report/route.ts --coverage.include=scripts/check-mui-wrapped.ts`
(branches ≥ 70%).

Final report (ledger + reply): `git log --oneline fix/hardening-wave-1..HEAD`, the gate table,
every `Ruling:`, every risk noticed, and the line `READY FOR EXTERNAL AUDIT`.
