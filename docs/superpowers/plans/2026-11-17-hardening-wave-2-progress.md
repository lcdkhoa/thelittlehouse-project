# Progress — hardening wave 2 (D-457)

## Update 2026-11-18 (main machine) — supersedes "Not done yet" below

- Browser check (spec §5) on `/` and `/terms`: done; found Z1 (zod `allowsEval` probe ⇒ one
  `script-src eval` report per page), fixed by `src/instrumentation-client.ts`; after the fix 0 reports.
  **Still open (R2-4):** a `?share=` player page with a YouTube VIDEO lesson and a quiz page with
  MathLive — no link available (controller cannot read the DB). Measure before tagging.
- Review Opus/high, 4 lenses, 3 rounds: closed. Fix commits `a87ad825..edee6358` (9 commits).
  Deferred to wave 3: R1-6, R1-8 (`ctaUrl` `//host` open redirect; unquoted CSS `url()` for
  `coverImage`), R1-9, R1-7 algorithm redesign, R2-5. Details and measurements: D-457 notes.
- Implementer this session: opencode + NVIDIA NIM `nemotron-3-ultra-550b-a55b` (owner preference to
  cut token cost). Briefs and its report: `.superpowers/sdd/2026-11-17-hardening-wave-2/`
  (`brief-review-r1.md`, `brief-review-r1b.md`, `brief-review-r2.md`, `report-review-r1.md`; git-ignored).
- Owner decisions pending: upgrade Next 16.4.3 (build fails once on `SecurityFatalError` every
  session, passes on retry); apply wave-1 migration `20261116120000_fk_indexes`; merge wave 1 then
  wave 2 into `master`; R2-4 player measurement.

> Committed copy of the git-ignored ledger `.superpowers/sdd/2026-11-17-hardening-wave-2/progress.md`,
> so another machine can continue. Snapshot: 2026-11-17, branch HEAD `5b2d386f` (before this doc).

## Status

- Tasks 1–6 of the plan: **done and committed** (H1–H5 + gates). Controller re-ran the targeted
  tests and three mutations (all red as expected).
- Branch `fix/hardening-wave-2` is **stacked on `fix/hardening-wave-1`** (wave 1 is also unmerged).
- **Not done yet** (next machine, in this order):
  1. Controller browser check of H4 (spec §5): `npm run build && npm run start`, then on `/`,
     `/terms` and a `?share=` player page: every `<script>` has a `nonce` equal to the one in the
     `Content-Security-Policy-Report-Only` response header; the console shows no Report-Only
     violation from our own scripts (YouTube IFrame API on a VIDEO lesson included). Paste the
     result into D-457 notes.
  2. Independent review, one Opus/high subagent, 4 lenses (Tech Lead, PM, BA, QA), input
     `git diff fix/hardening-wave-1...fix/hardening-wave-2` + spec + plan; max 3 rounds
     (`docs/agent-handbook/CONTROLLER.md` §5). Fixes go to the implementer, not the controller.
  3. Owner decisions: Next 16.4.3 security advisory (`npm run build` failed once with
     `SecurityFatalError`, passed on retry) — upgrade Next before tagging?; apply wave-1 migration
     `20261116120000_fk_indexes`; merge wave 1 then wave 2 into `master`.
- Wave 3 candidates: enforce `script-src` after reading production reports; migrate raw MUI imports
  in batches (baseline 108 files / 136 imports); enums after the owner runs spec §6 SQL.

## Ledger (verbatim)

# Ledger — hardening wave 2 (D-457)

- Branch: fix/hardening-wave-2 (stacked on fix/hardening-wave-1 @ 947a2551)
- FIX_BASE: a05738d4 (spec + plan)
- Controller: Claude Opus 5.5 (session 2026-11-17)
- Implementer: Claude Haiku subagent, effort medium — owner's D-456 exception (agy quota resets ~2026-11-21; OrcaRouter absent on this machine)
- Baseline (from wave 1, HEAD bc005049): npm test 900/902 files, 10597/10599 tests; 2 pre-existing red: no-hardcoded-brand, observability "dữ liệu quá lớn".

## Entries

## Task 1 — H1 safeHref on authored/live links — commit b10fa5b2

- Files: src/components/content/ExternalEmbed.tsx(+.test.tsx), src/app/my-learning/components/today/UpcomingList.tsx(+.test), src/app/my-learning/schedule/components/ScheduleList.tsx(+.test), src/app/teach/components/classroom/LiveSessionsPanel.tsx(+.test; branches test untouched), src/app/teach/components/today/TeacherToday.tsx(+.test).
- RED (before fix): `×` liveUrl/url javascript: href tests in all 5 files; "Tests 5 failed | 62 passed (67)" (https guard tests already green, as designed).
- GREEN (after fix): "Test Files 6 passed (6) / Tests 79 passed (79)" (6 files incl. LiveSessionsPanel.branches).
- Ruling: ExternalEmbed.test.tsx already existed, so it was extended, not created. LiveSessionsPanel join test added to LiveSessionsPanel.test.tsx (SESSION fixture); no change to the branches file.
- Ruling: the spec says the "open in new tab" link in ExternalEmbed; the javascript: URL never reaches iframe (resolveEmbedSource null) so the blocked card renders the link with href "#".
- Risk: React 19 already neutralises javascript: hrefs in some builds; safeHref also covers "//host" and whitespace-obfuscated forms. Not tested beyond javascript:.
- Risk: git warns "LF will be replaced by CRLF" for these files (eol config); diff is 3 lines per source file, no churn.
- Risk: Python not installed on this machine; edits done with node.

## Task 2 — H2 httpUrl() in validation — commit 8fc6a719

- `grep -n "\.url(" src/lib/validation.ts` (before change): 87 profile image [SWAPPED, key kept] · 149 bgImage [SWAPPED] · 438 videoUrl [SWAPPED] · 442 audioUrl [SWAPPED] · 506 mediaUrl [SWAPPED, .max(2048) kept] · 523 pair media {url,kind} [SWAPPED, .max kept] · 1347 discussion imageUrl [SWAPPED] · 1489 live-session url `.url("A valid URL is required").max(2048).refine(https)` [LEFT, per spec] · helper's own `.url(message)` (new, line ~47). No other hit.
- Files: src/lib/validation.ts (+27/-7), src/lib/validation.http-url.test.ts (new, 12 tests).
- RED step 1 (helper absent): "TypeError: httpUrl is not a function — Tests no tests" (whole file fails at collection).
- RED step 2 (helper added, fields not swapped): "Tests 7 failed | 5 passed (12)" — the 5 helper tests green, all 7 per-field tests red because `javascript:` is accepted.
- GREEN (after swap): `validation.http-url.test.ts` + `src/lib/validation*` + `course-backup*` = "Test Files 10 passed (10) / Tests 295 passed (295)".
- Validation-importing suites (32 files, `grep -rl 'validation"' src --include=*.test.*`): "Test Files 32 passed (32) / Tests 919 passed (919)".
- `npm run typecheck` (after `rm -rf .next/dev/types`): exit 0.
- Ruling: `.refine()` after `.url()` returns the same ZodString type in zod 4.6.7, so `.max()` chains after `httpUrl()` with no reordering. Verified by the typecheck and the "chains .max()" test.
- Ruling: `imageUrl` previously had no `.trim()`; httpUrl trims, so a padded value now parses and returns trimmed. Intended side effect, no route depends on the padding.
- Ruling: `mediaUrl` has no standalone exported schema, so it is tested via `z.object(mediaFields)`; pair media via exported `questionDataSchema` (pairMediaSchema is private).
- Ruling: `bgImage` is tested via `courseUpdateSchema` (courseCreateShape is not exported directly).
- Risk: for non-URL text, the `.url(message)` and `.refine` both fire, so the same i18n key can appear twice in issues. Field UI shows the first; not a visible bug, not changed.
- Risk: field-level i18n key for profile image is kept; other fields use the default English message as before.

## Task 3 — H3 in-process rate-limit fallback — commit 8e25c53f

- Files: src/lib/memory-rate-limit.ts (new, no server-only), src/lib/memory-rate-limit.test.ts (new, 11 tests), src/lib/rate-limit.ts (fallback wired, Redis path unchanged), src/lib/rate-limit.test.ts (3 unconfigured cases rewritten to pin the fallback; Upstash cases untouched), src/lib/env-requirements.ts (2 Upstash breaks texts, Vietnamese).
- RED 1 (memory-rate-limit, module absent): "Error: Cannot find module './memory-rate-limit'" — "Tests no tests".
- RED 2 (rate-limit fallback cases, before wiring): "Tests 3 failed | 8 passed (11)" — "promise resolved "undefined" instead of rejecting" ×2, "expected true to be false" ×1.
- GREEN: memory-rate-limit.test.ts "Tests 11 passed (11)"; rate-limit.test.ts "Tests 11 passed (11)"; `rate-limit memory-rate-limit env-requirements` "Test Files 3 passed (3) / Tests 39 passed (39)".
- Mutation A (rejected hit stored): "Tests 2 failed | 9 passed (11)" — caught. Restored, green.
- Mutation B (expired-first pass removed): first version of the test SURVIVED (11 passed) because the expired key was also the oldest insert. Fixed the test (live key inserted first, expired key second) ⇒ mutation B now "× drops expired entries before live ones when full — Tests 1 failed | 10 passed". Restored, green. Logged as a test-quality fix within the task.
- Broader: every test file that sits beside a rate-limit importer (180 files, incl. all route tests that do NOT mock "@/lib/rate-limit"): "Test Files 180 passed (180) / Tests 3100 passed (3100)".
- `npm run typecheck` (after rm -rf .next/dev/types): exit 0. `npx eslint` on the 5 files: exit 0.
- Ruling: the in-process store keys are prefixed `h:` (hit) and `c:` (claim) so a rate-limit name can never collide with an idempotency key. Spec §4 H3 did not say so.
- Ruling: `claim` renewal of an expired key deletes and re-inserts it, so it becomes the newest slot (spec silent).
- Ruling: `env-requirements.test.ts` asserts only the observability breaks text, not the Upstash ones, so it needed no change. Redis-setup line reference in the rate-limit breaks text updated to `src/lib/rate-limit.ts:23-29`.
- Ruling: `enforceRateLimit` with Redis unset now throws RateLimitError. Spec-compliant; flagged as risk below.
- Risk (dev/test): without Upstash, a developer hitting a rate-limited route repeatedly now gets 429 locally. Previously a no-op.
- Risk (behaviour): `claimIdempotencyKey` has one caller, `src/app/api/notifications/route.ts:44` (broadcast idempotency). Without Upstash, a repeated broadcast key is now refused in that environment. Production has Upstash, so no change there, but it is a change for no-Upstash environments.
- Risk (stale comments, NOT edited, outside file list): `src/app/api/lessons/[id]/notes/route.test.ts:8` and `src/app/api/modules/[id]/unlock/route.test.ts:9` say rate-limit is a no-op without Upstash. Still true for tests only if the count stays under the limit; both files pass. Owner may want the comment corrected.
- Risk: per-process state. Two app instances each get their own budget, and a restart resets it. Documented in the breaks text.
- Risk: memory bound is maxKeys (50 000) keys; each hit key stores at most `limit` timestamps. Not measured under load.

## Task 4 — H4 script nonce, Report-Only, report endpoint — commit 4a077f01

- Files: src/lib/csp.ts (+buildScriptPolicy), src/lib/csp.test.ts (+snapshot of buildContentSecurityPolicy, byte-identical), src/lib/csp-nonce.ts (new), src/lib/csp-nonce.test.ts (new), src/proxy.ts (nonce + Report-Only on final pass-through only), src/proxy.test.ts (+8 H4 cases, mock headers added), src/app/api/csp-report/route.ts (new), src/app/api/csp-report/route.test.ts (new, 16 tests).
- RED 1 (csp): "Tests 3 failed | 15 passed (18)" — buildScriptPolicy is not a function. Caveat: the 4 throw-on-bad-nonce cases passed for the wrong reason (TypeError also satisfies toThrow). Accepted as a red-for-wrong-reason; the success-path cases are the real red.
- RED 1b (csp-nonce, module absent): "Cannot find module './csp-nonce'".
- GREEN 1: "Test Files 2 passed (2) / Tests 20 passed (20)".
- Mutation M1 (csp.ts: always add 'unsafe-eval'): "Tests 2 failed | 16 passed (18)" — caught. Restored (grep "opts.dev ?" count 1).
- RED 2 (proxy): "Tests 4 failed | 41 passed (45)" — the 4 pass-through header cases. The 3 redirect cases (www, payment, login) pass before the fix by design: they guard "no header on redirects".
- GREEN 2: src/proxy src/lib/csp: "Test Files 3 passed (3) / Tests 65 passed (65)".
- Mutation M2 (proxy: response.headers.set disabled): "Tests 2 failed | 43 passed (45)" — caught. Restored, diff = intended (+14/-1).
- RED 3 (route): "Cannot find module '/src/app/api/csp-report/route'".
- GREEN 3: "Test Files 1 passed (1) / Tests 16 passed (16)".
- Mutation M3 (route: logged blocked replaced by a string with query + "SECRET"): "Tests 6 failed | 10 passed (16)" — caught. Restored.
- Targeted run after prettier + eslint: "Test Files 4 passed (4) / Tests 81 passed (81)"; eslint on the 8 files exit 0.
- npm run build attempt 1: EXIT 1 — NOT a code error: Next 16.4.3 build-time "SecurityFatalError: Your version of Next.js is affected by a known security vulnerability" (advisory bulk lookup; package.json unchanged on this branch). Next printed "Retry the same command to continue". Attempt 2 (same command, unchanged tree): EXIT 0; log last lines "ƒ Proxy (Middleware)" / "ƒ (Dynamic) server-rendered on demand"; /api/csp-report route-table grep count = 1 (the message itself is not printed at build time; it is a runtime log).
- Ruling: spec says `logEvent` from "@/lib/observability"; it is a directory with index.ts — import path unchanged.
- Ruling: route catches every error from enforceRateLimit (not only RateLimitError) and returns 204. Spec says "always 204"; a store failure is therefore silent. Accepted.
- Ruling: route returns 204 with no log when the body parses but matches no known shape (spec silent; treated as "malformed").
- Ruling: checked CSP test with `script-src` absent in buildContentSecurityPolicy still holds (no change to enforced CSP).
- Risk: Next 16.4.3 security advisory — the build failed once on it. The owner should look at the Next version (not changed here; out of scope of the wave). Not bypassed.
- Risk: the report-only header is set on every dynamic pass-through response, including API-less pages; static assets are excluded by the matcher. Not measured in a browser yet (controller check per spec §5).
- Risk: the route's 204 hides rate-limit and store failures from the sender (intended), and from operators (no log). Acceptable for a report sink.
- Risk: the shape check accepts `"csp-report"` objects with only some keys; directive falls back to "unknown" when missing or not a bare token.

## Task 5 — H5 wrapped-primitive ratchet

- Files: scripts/check-mui-wrapped.ts (new), scripts/check-mui-wrapped.test.ts (new, 21 tests), scripts/mui-wrapped-baseline.json (new), package.json (+test:mui-wrapped), .claude/skills/component-reuse/SKILL.md + .agents/skills/component-reuse/SKILL.md (identical checklist line, after the style-literals line; diff verified empty).
- RED: "Test Files 1 failed" — "Cannot find module" (module absent; the test file did match a vitest project). Logic was then implemented in one pass; the 20 cases were green on first run after two escape-character fixes (see below).
- GREEN: "Tests 20 passed (20)"; after two added type-import cases and a dead-code removal: "Tests 21 passed (21)".
- Mutations (restored, `diff` against backup = identical):
  - M-A drop Modern* exclusion ⇒ "Tests 2 failed | 18 passed (20)" caught.
  - M-B drop statement-level `import type` skip ⇒ first run SURVIVED (`import type { ButtonProps }` is excluded by name anyway). Added `import type { Chip }` ⇒ 0 and `import { type Chip, Dialog }` ⇒ 1. Re-run: "Tests 1 failed | 20 passed (21)" caught.
  - M-C loosen clause regex to `[\s\S]*?` ⇒ "Tests 1 failed | 19 passed (20)" caught (after the side-effect test was changed to use a subpath default import; the earlier version could not catch it).
  - M-D ignore `as` alias ⇒ "Tests 1 failed | 19 passed (20)" caught.
  - M-E new-file rule disabled ⇒ "Tests 1 failed | 19 passed (20)" caught.
  - M-F drop inline `type` specifier skip ⇒ SURVIVED: equivalent mutant (`type X` never equals a primitive name). Removed the dead check, kept the behavioural test.
- Two escape bugs in my heredoc writes (single backslashes in `replace(/\/g,…)` and in one test string) were caught by vitest parse errors and fixed by Edit. Not a logic issue.
- Baseline: `npx tsx scripts/check-mui-wrapped.ts --update` ⇒ exit 0; baseline = 108 files, 136 imports.
- Totals per primitive (baseline): Button 62, Chip 17, TextField 7, Switch 0, Dialog 3, Table 12, Tabs 0, Alert 1, Snackbar 0, Tooltip 34.
- Cross-check: single-line `import { … Button … } from "@mui/material"` grep (non-test, non-Modern) = 43 lines, matching the spec's 43. The spec's other single-line numbers are not re-derived.
- `npm run test:mui-wrapped` ⇒ exit 0 ("✓ Không có import trực tiếp primitive MUI mới so với mốc.").
- End-to-end probe: temp file src/app/zz-mui-probe.tsx with `import { Chip }` ⇒ exit 1 (count 137, Chip 18); file deleted; clean run ⇒ exit 0.
- Ruling: spec says `--update`; style-literals uses `--write-baseline`. Followed the spec (`--update`).
- Ruling: the spec's "after the style-literals line" — that line also carries input-labels and lint; the new bullet is placed directly after it.
- Ruling: baseline stores total counts per file (not per primitive); per-primitive totals are printed by the script (`primitiveTotals`).
- Ruling: `import * as M from "@mui/material"` is not counted (not in the spec list; a namespace import of MUI is not used as a primitive import in the spec's scope). Recorded as a known gap.
- Risk: a commented-out import line is counted (regex has no comment strip). Would only add noise, never hide a real import.
- Risk: `import { Button } from "@mui/material"` inside a multi-line JSDoc example would count; none found in the baseline check (not verified exhaustively).

## Task 6 — chore + gates

- Chore commit c881c0b1 `test: correct stale rate-limit comments after D-457 H3` — notes/route.test.ts (rate-limit left real, in-process fallback; POST count under limit) and unlock/route.test.ts (rate-limit mocked here). Comment-only. 2 files, 33 tests green. Prettier reports the two files as "style issues": whole-file diff from CRLF/LF (prettier output differs on every line); the working copy is LF per git warnings; not caused by this comment change, not reformatted.
- Ruling: the spec wording "mocked here" is true for unlock only; notes leaves rate-limit real, so its comment says so.
- Gate: lint → `npm run lint` exit 0 (eslint . silent pass).
- Gate: typecheck (rm -rf .next/dev/types) → `tsc --noEmit` exit 0.
- Gate: test:i18n → exit 0; "✓ All keys resolve to a string in BOTH vi and en." / "✓ No banned terms found…".
- Gate: test:input-labels → exit 0; "Scanned 583 .tsx files… Group-name debt: 4." / "✓ Every watched input carries an accessible name."
- Gate: test:new-files → exit 0 "✓ every new source file ships a test." CAVEAT: the script checks uncommitted files only (memory D-305); on a clean tree this is weak evidence. Recorded as such.
- Gate: test:layout-guard → exit 0 "✓ không đụng file chịu lực layout." (no listed file touched by this branch).
- Gate: test:style-literals → exit 0 "Quét được 81 file ... radius: 60, fontSize: 86, shadow: 25" / "✓ Không có hồi quy".
- Gate: test:fk-indexes → exit 0 "Mọi foreign key đều có index."
- Gate: test:mui-wrapped → exit 0 "Quét được 108 file ... 136 primitive: Button 62, Chip 17, TextField 7, Switch 0, Dialog 3, Table 12, Tabs 0, Alert 1, Snackbar 0, Tooltip 34." / "✓ Không có import trực tiếp primitive MUI mới".
- Coverage, subset run (`--coverage.include` for the four new files): the GLOBAL 90% floor fails on a subset run ("Coverage for lines (72.31%) does not meet global threshold (90%)"). Expected; per-file numbers are what the gate asks for:
  - src/lib/memory-rate-limit.ts: stmts 97.67, branches 92.59, funcs 100, lines 100.
  - src/app/api/csp-report/route.ts: stmts 92, branches 84.09, funcs 100, lines 100.
  - src/lib/csp-nonce.ts: stmts 6/6 (100%), no branches (100% by convention).
  - scripts/check-mui-wrapped.ts: branches 94.73% (54/57) after refactor (run()) — was 63.15% before (CLI main() uncovered).
- Refactor during Task 6 (red→green): main() split into run({rootDir, baselinePath, isUpdate}) returning {code,log,errors}, main() is a thin wrapper. New tests (scanRepo on a temp fixture; run() on temp dirs; never the committed baseline): red "run is not a function" (6 failed), green "29 passed (29)". Mutations: M-G first `code: 1` → 0 (no-baseline path) ⇒ "1 failed | 28 passed (29)" caught; M-H drop --update hint ⇒ "1 failed | 28 passed (29)" caught. Both restored, diff identical.
- Gate: npm test (full, started 07:57, ~12 min) → "Test Files 2 failed | 905 passed (907)" / "Tests 2 failed | 10694 passed (10696)". The 2 red are exactly the pre-existing ones: src/brands/no-hardcoded-brand.test.ts and src/lib/observability/index.test.ts ("vẫn ghi JSON hợp lệ khi dữ liệu quá lớn"). No timeouts. Baseline (wave 1): 900/902 files, 10597/10599 tests; now +5 files and +97 tests from this wave.
- Gate: npm run build → attempt 1 EXIT 1 with Next 16.4.3 `SecurityFatalError` (advisory check, not a code error; package.json unchanged on the branch). Attempt 2 (same tree): EXIT 0. Same pattern as Task 4 (fail, then pass). Owner should look at the Next version; not bypassed, not upgraded here.
- Working tree after build: clean (next-env.d.ts restored via git checkout).
