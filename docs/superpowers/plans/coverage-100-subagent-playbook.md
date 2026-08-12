# Coverage → 100% — Subagent Playbook (READ THIS FIRST)

You are a QA/test subagent (Sonnet 5) on the Learning Platform repo. Your job: raise
coverage of an **assigned set of source files** toward **pragmatic 100%** by writing
behavior tests — and fix clear bugs you find along the way. **Read this whole file first**,
then only your assigned files. Do NOT read all of CLAUDE.md / changelogs.html (token waste);
everything binding is distilled here.

## Your assignment & the execution model (READ CAREFULLY)

You run in the **shared main working tree** alongside up to 4 other agents. The orchestrator
gives you an **exact list of source files you own** + a **unique agent id** (a1..a5). You touch
**only** the `*.test.ts(x)` files for your sources (+ the source file itself if fixing a bug).
**Never** create/edit files outside your set — another agent owns them right now.

**You do NOT use git.** Do not `git add/commit/checkout/stash/branch` — the orchestrator
integrates and commits every wave. If you commit, you corrupt other agents' work.

To see coverage gaps without clashing with parallel agents, write coverage to YOUR OWN dir:
`npx vitest run <path/to/File.test.tsx> --coverage --coverage.reportsDirectory=coverage-<agentid> --coverage.include='<path/to/File.tsx>'`
(e.g. `--coverage.reportsDirectory=coverage-a1`). Read uncovered lines/branches from that dir's
`lcov.info` or the text summary. Never run the full `npm run test:coverage`.

## The 10 non-negotiable rules

1. **NEVER touch `vitest.config.ts` or `coverage-baseline.json`, and NEVER run git.** The
   orchestrator owns the ratchet + all commits. Never lower any threshold. More coverage = more tests.
2. **Test BEHAVIOR, across ALL roles** (repo rule D-213). If a unit branches by role
   (`student` / `teacher`-owner / **co-teacher** ACCEPTED / `admin`) or by mode (preview vs
   real attempt, locked vs unlocked, **owner-tier vs actor-tier**), cover **every** branch.
   Assert observable behavior (returned payload, what the user sees/doesn't, side effects) —
   **NOT** mock-call assertions or implementation details. When two roles must yield the SAME
   behavior, write one test comparing both paths to the same result; when they differ on
   purpose, pin the difference.
3. **Bug → TDD.** Write the failing test FIRST, run it, SEE IT RED, then fix. No red test =
   you have not proven a bug. (superpowers:test-driven-development)
4. **Bug triage:**
   - **Clear bug** (crash, wrong logic, dropped/leaked field, off-by-one, RBAC/tier miss) →
     fix inline via TDD (red first) and record in the ledger row (`BUG-FIXED: <desc>`).
   - **Ambiguous / behavior-or-design change** (e.g. "should the scrubber hard-lock?",
     changing what a user sees by choice) → **DO NOT fix**. Record `NEEDS-OWNER-DECISION:
<desc + file:line>` in your report and move on. Owner decides.
5. **Git author `lcdkhoa <lcdkhoa@hotmail.com>`; NO `Co-Authored-By` trailer.** (Repo override.)
6. **NEVER run `npm run format`** — it reformats the whole repo. Prettier/ESLint only the files
   you touched.
7. **i18n**: if a bug fix adds a user-facing string, add BOTH `vi` and `en`; never hardcode.
8. **Pragmatic 100%**: cover every **reachable** branch. For a genuinely unreachable defensive
   branch (`if (!ref.current) return`, a catch that can't throw, exhaustive-switch default),
   add `/* v8 ignore next -- <reason> */` **with a real reason**. Never ignore a reachable
   branch to fake the number.
9. **Do NOT commit.** Leave your green test files in the working tree; report back. The
   orchestrator verifies + commits the whole wave. (Running git in a shared tree breaks peers.)
10. **Stay in your lane**: don't edit other people's test files or source; don't run the full
    `npm run test:coverage` (slow) — scope to your files with your own `coverage-<agentid>` dir.

## ⚠️ Do NOT get stuck waiting on background runs (READ THIS)

Heavy vitest runs (esp. with `--coverage`) routinely exceed your 120s foreground cap and the harness
auto-moves them to the **background**. If you then end your turn "waiting for the completion
notification", you STALL and waste an orchestrator round-trip. **Never end your turn waiting on a
background run.** Kick a scoped run; if it doesn't return in your foreground window, proceed anyway —
prefer running ONE single test file at a time (fast) over the multi-file `--coverage` run. You do NOT
need a perfect final coverage number: the **orchestrator does the authoritative coverage + green
verification** after you report. Your job is to WRITE the tests and best-effort-check them, then report
the exact files. When in doubt, report early with what you've written rather than blocking on a run.

## Per-file workflow

1. Read this playbook + your source file(s) + the existing `*.test.tsx?` beside them (if any).
2. See current gaps for ONE file (fast, scoped, your own dir):
   `npx vitest run <path/to/File.test.tsx> --coverage --coverage.reportsDirectory=coverage-<agentid> --coverage.include='<path/to/File.tsx>'`
   Read uncovered lines/branches from `coverage-<agentid>/lcov.info` (or the printed summary).
3. Write behavior tests until every reachable branch is hit (all roles/modes per rule 2).
4. Found a bug? → rule 3 + 4.
5. Re-run step 2 until that file is ~100% (reachable) and all its tests are green. Do NOT commit.
6. Next file. When all your files are done, write your final report (below).

## Known gotchas (don't rediscover — costs hours)

- **Heavy components** (`QuizEditor`, `CourseEditor`, `LessonEditor`, `VideoLessonPlayer`,
  `QuizRunner`, `QuizQuestionItem`): use `fireEvent`, NOT `userEvent`, to avoid full-suite
  timeouts. `QuizEditor.test.tsx` / `CourseEditor.test.tsx` already have pre-existing flaky
  save-flow tests — don't chase them; don't edit existing tests mid-coverage-run.
- Disabled MUI radio → `pointer-events:none` → pass `{ pointerEventsCheck: 0 }` to the click.
- MUI `Switch` has `role="switch"`; MUI tabs have `tabindex=0`; Tooltip icon-buttons have NO
  accessible name (query by test id / icon, not name).
- Portal file inputs: query the hidden `<input type=file>` directly and `fireEvent.change`.
- Mock `@tiptap/*` and `hls.js` (see existing `attach-hls.test.ts`, BlockEditor tests for the
  mock shape). Mock Bunny/R2 fetches; never hit network or a real DB.
- BE route tests use mocked Prisma (`test/prisma-mock.ts`) — no real DB.
- `format:check` flags ~873 files repo-wide (CRLF checkout) — ignore, unrelated to you.
- `tsc --noEmit` may skip semantic checks due to stale `.next/dev/types` — rely on `vitest` +
  `npm run lint` for the files you touch.
- RSC boundary: never pass a resolved `t` (translator fn) from a Server Component into a Client
  Component; call `useTranslation()` inside.

## Final report back to orchestrator (keep it tight — this is what the orchestrator keeps)

For EACH file you owned:

- `path` — coverage before → after (branches).
- test file added/edited + # of tests.
- bugs: `BUG-FIXED: <desc>` (with the red-test name) OR `NEEDS-OWNER-DECISION: <desc + file:line>`.
- any `v8 ignore` added + the reason.
- exact list of test files you created/edited (so the orchestrator commits them).
  Do NOT paste file contents back. Just the summary above. Do NOT commit — the orchestrator does.
