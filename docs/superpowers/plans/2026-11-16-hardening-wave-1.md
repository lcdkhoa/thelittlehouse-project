# Plan — hardening wave 1

Spec: `docs/superpowers/specs/2026-11-16-hardening-wave-1-design.md` (the spec wins on conflict).
Branch: `fix/hardening-wave-1`. Ledger: `.superpowers/sdd/2026-11-16-hardening-wave-1/progress.md`.

**Read before Task 1:** `docs/agent-handbook/PROJECT_MEMORY.md`, `AGENTS.md`, the spec, this plan,
and the skills `.agents/skills/rbac/SKILL.md` and `.agents/skills/database/SKILL.md`.

Rules for every task (from `docs/agent-handbook/ANTIGRAVITY.md`):

- TDD: write the test, run it, see it **red for the right reason**, then the code, then green.
- `npx prettier --write <only the files you changed>`. Never `npm run format`.
- `git branch --show-current` must print `fix/hardening-wave-1` before each commit. Stage an
  explicit file list. Author `lcdkhoa <lcdkhoa@hotmail.com>`, no `Co-Authored-By`.
- Never read or print `.env*`. Never run `db:migrate:deploy`, `db:push`, seed, or any script that
  writes the database. Never `next dev`, merge, push, or tag.
- One commit per task. Append to the ledger after each commit.

Baseline (before Task 1): `npm test` once; write the `Test Files` / `Tests` line into the ledger.

---

## Task 1 — F1: GROUP stimulus renders as text

Files:

- create `src/lib/stimulus-text.ts`, `src/lib/stimulus-text.test.ts`
- modify `src/app/courses/components/GroupField.tsx`
- modify/add tests in `src/app/courses/components/GroupField.test.tsx`

Steps:

1. `stimulus-text.test.ts` — cases (each its own `it`):
   - plain text with `\n` is returned unchanged (trimmed);
   - `<p>A</p><p>B</p>` → `"A\nB"`;
   - `A<br>B<br/>C<BR />D` → `"A\nB\nC\nD"`;
   - `<b>bold</b> text` → `"bold text"`;
   - `<script>alert(1)</script>Hi` → `"Hi"`; `<style>p{}</style>Hi` → `"Hi"`;
   - `<img src=x onerror=alert(1)>Hi` → `"Hi"`;
   - `&lt;b&gt; &amp; &quot;q&quot; &#39;s&#39;` → `<b> & "q" 's'`;
   - `&amp;lt;` → `&lt;` (decode `&amp;` last);
   - `"$x^2$"` keeps the dollars (math is untouched);
   - five newlines collapse to two; empty string → `""`.
     Run `npx vitest run src/lib/stimulus-text.test.ts` → red (module missing).
2. Implement `stimulusToText` per spec §4 F1. Green.
3. `GroupField.test.tsx` — add a `describe("stimulus is text, never HTML")`:
   - render with `stimulus='<img src=x onerror="window.__xss=1">Read <b>this</b>'`; assert
     `container.querySelector("img")` is `null`, `screen.getByText(/Read this/)` exists, and
     `window.__xss` is `undefined`;
   - render with `stimulus="Area is $x^2$"`; assert a `.rc-math` element exists inside the
     stimulus box (KaTeX ran) — this is the behaviour the editor preview already shows.
     Run → red (today the `img` is created and math is not rendered).
4. In `GroupField.tsx`, replace the `dangerouslySetInnerHTML` box content with
   `<MathText text={stimulusToText(stimulus)} />` (import `MathText` from
   `@/components/BlockEditor/render/MathText`). Keep the box `sx`. Green.
5. Run `npx vitest run src/app/courses/components/GroupField src/app/courses/components/QuizQuestionItem src/app/courses/components/VideoLessonPlayer.branches4.test.tsx`.
   Existing tests that pass `"<p>Passage</p>"` must still pass; if one asserted HTML structure,
   change it to assert the text and log a `Ruling:`.
6. `grep -rn "dangerouslySetInnerHTML" src --include=*.tsx | grep -v test` — record the list in the
   ledger; `GroupField.tsx` must be gone from it.
7. Commit: `fix(quiz): render GROUP stimulus as text, not HTML (D-455 F1)`.

## Task 2 — F2: safe link href

Files: create `src/utils/safe-href.ts`, `src/utils/safe-href.test.ts`; modify
`src/components/BlockEditor/render/renderDoc.tsx`; add a case to the nearest `renderDoc` test
(find it with `ls src/components/BlockEditor/render/*.test.tsx`).

1. `safe-href.test.ts`: allowed — `https://a.b/c`, `http://a.b`, `mailto:x@y.z`, `/courses/x`,
   `#top`, `  https://a.b  ` (trimmed). Rejected → `"#"`: `javascript:alert(1)`,
   `JAVASCRIPT:alert(1)`, ` javascript:x`, `java\tscript:x`, `java\nscript:x`,
   `data:text/html,<b>`, `vbscript:x`, `//evil.com`, `""`, `undefined`, `42`, `{}`. Red.
2. Implement per spec §4 F2. Green.
3. `renderDoc` test: a doc with a link mark `href: "javascript:alert(1)"` renders an `<a>` whose
   `getAttribute("href")` is `"#"`; a link `https://example.com` keeps its href. Red, then change the
   link case to `href={safeHref(mark.attrs?.href)}`. Green.
4. Run all tests under `src/components/BlockEditor/render/`.
5. Commit: `fix(editor): allowlist link schemes in renderDoc (D-455 F2)`.

## Task 3 — F3: lesson body root

Files: `src/lib/validation.ts`; tests in `src/lib/validation.test.ts` (or the existing validation
test file — find it) and `src/app/api/lessons/[id]/content/route.test.ts`.

1. Validation tests: `{ content: { type: "doc", content: [] } }` parses and **keeps** unknown keys
   on the doc (passthrough); `{ content: { type: "doc" } }` parses; `{ content: "x" }`,
   `{ content: null }`, `{ content: { type: "paragraph" } }`, `{}` throw. Red.
2. Change `lessonContentSchema` per spec §4 F3. Green.
3. Route test: PUT with a non-doc body returns 400 and calls no R2 write (assert the write mock was
   not called **and** that a valid doc in a sibling test does call it, so the negative can fail).
4. Run `npx vitest run src/lib/validation src/app/api/lessons/[id]/content`.
5. Commit: `fix(api): require a doc root for lesson content (D-455 F3)`.

## Task 4 — F4 + F5: caller IP and webhook logs

Files: `src/app/api/device-link/route.ts`, `src/app/api/payments/checkout/route.ts`,
`src/app/api/payments/vietqr/webhook/route.ts` and their `route.test.ts` files.

1. Tests, one per route: request with `x-forwarded-for: "6.6.6.6, 1.2.3.4"` and no
   `cf-connecting-ip` ⇒ the rate-limit key (device-link, webhook) / gateway IP (checkout) uses
   `1.2.3.4`; with `cf-connecting-ip: "9.9.9.9"` ⇒ `9.9.9.9`. Device-link stores
   `ipAddress: null` when no IP header exists. Checkout passes `"127.0.0.1"` when no IP header
   exists. Red.
2. Replace the reads with `clientIp(req)` from `@/lib/client-ip` per spec §4 F4. Green.
3. Webhook test: spy on `console.log`; post a body with a bad signature and one with a valid
   signature; assert no `console.log` call argument contains the raw body string or the signature
   value. Red (the debug logs print both). Delete every `[vietqr-webhook][debug]` log. Green.
4. Run the three route test files.
5. Commit: `fix(api): read caller IP via clientIp, drop webhook debug logs (D-455 F4 F5)`.

## Task 5 — F6: constant-time cron auth

Files: create `src/lib/cron/cron-auth.ts`, `src/lib/cron/cron-auth.test.ts`; modify the six
`src/app/api/cron/*/route.ts`.

1. `cron-auth.test.ts`: secret unset ⇒ false; secret `""` ⇒ false; correct `Bearer <s>` ⇒ true;
   wrong secret, missing header, `bearer <s>` (case), `Bearer <s> ` (trailing space), secret
   without `Bearer ` ⇒ false. Use `vi.stubEnv` and restore. Red.
2. Implement per spec §4 F6 with `node:crypto` `createHash("sha256")` + `timingSafeEqual`. Green.
3. Replace the check in each cron route; keep each route's existing 401 response. Run each cron
   route's existing test file; they must stay green (they already cover 401 / 200).
4. Commit: `fix(cron): constant-time CRON_SECRET check (D-455 F6)`.

## Task 6 — F7: ownership fails closed

Files: `src/lib/auth.ts`, `src/lib/auth.test.ts` (or the existing `requirePermission` test file).

1. Before coding, list every `requirePermission(` call in `src/` (excluding tests) with its action
   and options into the ledger. Confirm every `update`/`delete` passes `courseId` or `ownerId`. If
   one does not, **stop and report** — do not change that route in this task.
2. Tests (assert the thrown `AuthError.status` and message, or the returned context). Mock the
   session per role; mock `prisma.course.findUnique` / `prisma.courseTeacher.findUnique` for the
   `courseId` branch.
   - `update` and `delete` with **no options**: teacher ⇒ 403 "Ownership scope required"; admin ⇒
     passes; student ⇒ 403 (capability); signed-out ⇒ 401.
   - `update`/`delete` with `ownerId: null`: teacher ⇒ 403; admin ⇒ passes.
   - `update`/`delete` with `ownerId: <self>` ⇒ passes; `ownerId: <other>` ⇒ 403.
   - `create` with no options and with `ownerId: <self>`: teacher ⇒ passes (unchanged).
   - `courseId` branch unchanged: owner ⇒ passes; co-teacher `ACCEPTED` ⇒ passes; co-teacher
     `PENDING` ⇒ 403; teacher not on course ⇒ 403; `requireOwner` with co-teacher ⇒ 403.
   - `read` with no session ⇒ returns `{ user: null }` (pins current behaviour).
     Red for the first two bullets.
3. Implement per spec §4 F7. Green. Run `npx vitest run src/lib/auth` and every route test that
   imports `requirePermission` (`grep -rl "requirePermission" src/app/api --include=*.test.ts`).
4. Commit: `fix(auth): requirePermission fails closed without an owner scope (D-455 F7)`.

## Task 7 — F8: security headers

Files: create `src/lib/security-headers.ts`, `src/lib/security-headers.test.ts`; modify
`next.config.ts`.

1. Test: `buildSecurityHeaders()` returns exactly the four keys in spec order, the CSP value equals
   `buildContentSecurityPolicy()`, HSTS is `max-age=31536000` and contains neither
   `includeSubDomains` nor `preload`. Red.
2. Implement with **relative** imports (`./csp`). In `next.config.ts` import
   `./src/lib/security-headers` and return `headers: buildSecurityHeaders()`. Green.
3. `npm run build` must succeed (the config is compiled separately). Record the result line.
4. Commit: `feat(security): HSTS, nosniff and Referrer-Policy headers (D-455 F8)`.

## Task 8 — F9 + F10: FK indexes and the check script

Files: create `scripts/check-fk-indexes.ts`, `scripts/check-fk-indexes.test.ts`,
`prisma/migrations/20261116120000_fk_indexes/migration.sql`; modify `prisma/schema.prisma`,
`package.json`.

1. `check-fk-indexes.test.ts` on inline schema strings, per spec §4 F10 (five cases), plus: the
   script's exported runner returns exit code 1 with violations and 0 without. Red.
2. Implement the script. Do not call `process.exit` at import time (export the logic; run `main()`
   only when the file is the entry point). Green.
3. `npx tsx scripts/check-fk-indexes.ts` on the real schema — it must list exactly the nine
   relations/columns of spec §4 F9 minus `Course.visibility` (which is not an FK). Paste the output
   into the ledger. If the list differs, stop and report.
4. Add the nine `@@index` lines to `prisma/schema.prisma`. Write the migration SQL by hand, header
   comment `-- FK + catalog indexes (D-455 F9). Additive only.`, one
   `CREATE INDEX "<table>_<column>_idx" ON "littlehouse"."<table>"("<column>");` per row.
5. `npm run db:generate` (no database write). `npx prisma validate`. Re-run the script ⇒ 0
   violations, exit 0.
6. Add `"test:fk-indexes": "tsx scripts/check-fk-indexes.ts"` to `package.json` next to the other
   `test:*` checks.
7. **Do not run `db:migrate:deploy`.**
8. Commit: `perf(db): index unindexed FKs and Course.visibility; add test:fk-indexes (D-455 F9 F10)`.

## Task 9 — end-of-branch gates and report

Run, and paste the real summary line of each into the ledger:

- G1 `npm run lint` · G2 `npm run typecheck` (delete `.next/dev/types` first) · G3
  `npm run test:i18n` · G4 `npm run test:input-labels` · G5 `npm test` (no new red vs baseline) ·
  G6 `npm run build` · G7 `npm run test:new-files` · G8 `npm run test:layout-guard` · G9 coverage
  of the new files: `npx vitest run --coverage --coverage.include=src/lib/stimulus-text.ts --coverage.include=src/utils/safe-href.ts --coverage.include=src/lib/cron/cron-auth.ts --coverage.include=src/lib/security-headers.ts --coverage.include=scripts/check-fk-indexes.ts`
  (branches ≥ 70%) · extra: `npm run test:style-literals`, `npm run test:fk-indexes`.

Final report (ledger + reply): `git log --oneline master..HEAD`, the gate table, every `Ruling:`,
every risk noted in self-QA, and the line `READY FOR EXTERNAL AUDIT`.
