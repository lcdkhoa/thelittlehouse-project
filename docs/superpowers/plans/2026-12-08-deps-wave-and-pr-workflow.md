# Deps wave + PR workflow — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> In this repo the roles are fixed (CLAUDE.md "Roles", `docs/agent-handbook/CONTROLLER.md`): tasks
> marked **agy** go to the implementer, tasks marked **Controller** are done by the Claude session.
> Implementer agents read `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` before Task 0.

**Goal:** Make CI a reliable PR gate, adopt "every change via PR, owner merges", reach `npm audit` = 0, and land the safe dependency updates.

**Architecture:** One small PR per risk unit, each cut from the latest `master` and merged by the owner in the spec's order. Dependabot PRs that are already green are reused. Major bumps are selective.

**Tech Stack:** GitHub Actions, npm `overrides`, Dependabot, vitest 4→5, exceljs 4.4.0.

**Spec:** `docs/superpowers/specs/2026-12-08-deps-wave-and-pr-workflow-design.md`

## Global Constraints

- Every change reaches `master` through a PR. **The owner presses Merge.** Nobody merges, pushes to `master`, tags, or touches `deploy/*`.
- Each PR is branched from the latest `origin/master`. Merge order: PR-0 → PR-A → PR-B → #17 → #10 → (#11, #7) → PR-C.
- Do not upgrade: `prisma`/`@prisma/*` to 8, `typescript` to ≥ 7, `@types/node` to ≥ 25 (runtime is Node 24).
- Never run `npm audit fix --force` (it downgrades exceljs to 1.7.0). Never run `npm run format`. Run `npx prettier --write <changed files>` only.
- Never lower `coverage-baseline.json` or the vitest thresholds.
- Never read `.env*`. Never run DB-writing commands (`db:migrate:deploy`, `db:push`, seeds).
- Commits: author `lcdkhoa <lcdkhoa@hotmail.com>`, no `Co-Authored-By:` trailer, multi-line messages via `git commit -F <file>`.
- New docs written in this wave: English for CLAUDE.md/AGENTS.md text (they are English); the Decision Log entry follows the log's existing language mix.

## Review Focus

1. **xlsx output still opens after the archiver/unzipper override.** No test writes a real buffer today (`writeBuffer` is only called in `src/app/api/courses/[id]/gradebook/export/route.ts:79`). A teacher would expect the downloaded file to open in Excel → Task 3 adds a round-trip test.
2. **Sharded CI silently runs fewer tests.** A wrong `--shard` expression could skip files and still be green → Task 1 compares the sum of per-shard file counts with the unsharded count.
3. **A test that only passes thanks to file order** may break when it lands in another shard → Task 1 runs all 4 shards locally before pushing.
4. **The editor page after #17** (Tiptap 3.31→3.35, React 19.3.1): the React #185 loop from D-477 must not return → Task 4 opens `/teach/…/edit` in a real browser and checks the console.
5. **Dependabot reopening closed majors** without `ignore` rules → Task 2 adds them; Task 7 confirms no new PR for those versions after the next run.

---

### Task 0: Commit spec + plan (FIX_BASE) — Controller

**Files:** `docs/superpowers/specs/2026-12-08-deps-wave-and-pr-workflow-design.md`, this plan, `docs/backlog-tinh-nang.md` (2 entries already written).

- [ ] **Step 1:** On branch `chore/deps-wave-pr-workflow`, `git add` the 3 files, commit `docs: spec + plan đợt nâng gói và quy trình PR`. Record the hash as `FIX_BASE`.
- [ ] **Step 2:** Push the branch (no PR yet; PR-A opens in Task 2).

### Task 1: PR-0 — shard vitest in CI — **agy**

**Files:**

- Modify: `.github/workflows/ci.yml`

**Interfaces:**

- Produces: jobs `checks` and `test (shard N/4)` on `pull_request: [master]` and `push: [master, "deploy/**"]` (triggers unchanged).

- [ ] **Step 1: Measure the baseline.** Run `npx vitest list --filesOnly | wc -l` (or `vitest run --reporter=json` file count if `list` is unavailable) and record the total file count `T`.
- [ ] **Step 2: Check the shard partition.** For N in 1..4 run `npx vitest list --filesOnly --shard=N/4 | wc -l`. Expected: the four counts sum to `T`, no count is 0.
- [ ] **Step 3: Run each shard for real.** `npx vitest run --shard=N/4` for N = 1..4. Expected: all four green. Record the wall time of each.
- [ ] **Step 4: Edit `ci.yml`.**
  - Job `checks`: checkout, setup-node 24 + npm cache, `npm ci`, `lint`, `typecheck`, `test:i18n`, `npm audit --omit=dev --audit-level=high` (keep the existing comments that explain R-19/D-466 and why audit is not in `deploy-oracle.yml`).
  - Job `test`: `strategy: { fail-fast: false, matrix: { shard: [1, 2, 3, 4] } }`, name `test (shard ${{ matrix.shard }}/4)`, same env block (`DATABASE_URL`/`DIRECT_URL` fake values), `npm ci`, `npx vitest run --shard=${{ matrix.shard }}/4`, `timeout-minutes: 20`.
  - Replace the "~6 phút" comment with the measured numbers from Step 3 and the reason (2026-12-08: single job hit the 30-min timeout).
  - Rewrite the comment above `push:` that says the repo does not use PRs: PRs are now the normal path (owner rule 2026-12-08); `push: master` stays as the post-merge gate.
- [ ] **Step 5: Verify.** `npx prettier --check .github/workflows/ci.yml`. Then (Controller) push branch `ci/shard-vitest`, `gh pr create --base master`, and wait for checks. Expected: `checks` + 4 `test` jobs green, every `test` job < 15 min.
- [ ] **Step 6: Commit** `ci: chia vitest thành 4 shard song song, tách job checks`.

### Task 2: PR-A — PR workflow in the docs + Dependabot ignores — Controller

**Files:**

- Modify: `CLAUDE.md` (line 249 and the **Git commits** bullet in Conventions), `AGENTS.md` (regenerate from CLAUDE.md: title line, intro line, skill-directory prefix)
- Modify: `.github/dependabot.yml`
- Modify: `docs/changelogs.html` (append D-478 at the `];` tail)

- [ ] **Step 1: CLAUDE.md.** Line 249 becomes: `ci.yml` runs on every PR to `master` and on `push: master`; every change reaches `master` through a PR; the owner presses Merge. In **Git commits**, after "create a work branch first", add: push it and open a PR with `gh pr create`; never merge it yourself.
- [ ] **Step 2: AGENTS.md** regenerated so `diff <(tail -n +3 CLAUDE.md) <(tail -n +3 AGENTS.md)` shows only the skill-directory prefix lines.
- [ ] **Step 3: dependabot.yml.** Replace the header comment (PRs are the normal path; owner merges). Under the npm entry add:
  ```yaml
  ignore:
    - dependency-name: "typescript"
      versions: [">=7"]
    - dependency-name: "@types/node"
      versions: [">=25"]
    - dependency-name: "prisma"
      versions: [">=8"]
    - dependency-name: "@prisma/*"
      versions: [">=8"]
  ```
- [ ] **Step 4: Decision Log D-478.** Decision: every change via PR, owner merges (reverses the "merges are local" convention of D-466's ci.yml comment and CLAUDE.md:249); deps wave scope and order from the spec; no Prisma 8 / TS 7 / `@types/node` ≥ 25. Notes: measured 6 vulns under exceljs, CI timeout finding, `deploy-oracle.yml` has `npm test` commented out so the CLAUDE.md "red tests block deploy" sentence is stale (not fixed here). Tags `["Process", "CI", "Dependencies"]`. Then evaluate the array (memory: append ⇒ `eval` the array again) to prove the file still parses.
- [ ] **Step 5: Verify.** `npx prettier --check CLAUDE.md AGENTS.md .github/dependabot.yml`. Push, `gh pr create --base master`. CI green.
- [ ] **Step 6: Commit** `docs: quy trình PR (owner merge) + Dependabot ignore major — D-478`.

### Task 3: PR-B — patch exceljs transitive vulns with overrides — **agy**

Skills to load: none topical (no DB, no UI). Branch `chore/audit-exceljs-overrides` from latest master.

**Files:**

- Create: `src/lib/excel-zip-roundtrip.test.ts`
- Modify: `package.json` (`overrides.exceljs`, keep the existing `uuid` override), `package-lock.json`

**Interfaces:**

- Consumes: `applySheetStyling(sheet: ExcelJS.Worksheet)` from `src/lib/classroom-excel.ts:103`.

- [ ] **Step 1: Write the guard test** `src/lib/excel-zip-roundtrip.test.ts`, test name `"xlsx written by exceljs reads back with values, styling and frozen panes"`:
  - Build `new ExcelJS.Workbook()`, sheet `"Grades"` with `views: [{ state: "frozen", ySplit: 1, xSplit: 4 }]`, header row + one row containing `"Nguyễn Văn Ả"` and `9.5`, call `applySheetStyling(sheet)`.
  - `const buf = await wb.xlsx.writeBuffer()`; then `const back = new ExcelJS.Workbook(); await back.xlsx.load(buf)`.
  - Assert: `back.worksheets.map(w => w.name)` equals `["Grades"]`; cell B2 / the row-2 cells equal `"Nguyễn Văn Ả"` and `9.5`; `back.getWorksheet("Grades")!.views[0]` has `state: "frozen"`, `ySplit: 1`, `xSplit: 4`; header row `font.bold` is `true` if `applySheetStyling` sets it (read the function to pick the exact styled property).
- [ ] **Step 2: Run it on current deps.** `npx vitest run src/lib/excel-zip-roundtrip.test.ts`. Expected: PASS (it is a guard, not a bug reproduction).
- [ ] **Step 3: Prove it can fail.** Temporarily truncate `buf` (`buf.slice(0, 100)`) before `load`. Expected: FAIL. Revert.
- [ ] **Step 4: Add overrides** under `overrides.exceljs` for `unzipper`, `archiver`, and `glob` (nested `archiver-utils` → `glob` if needed) at the lowest versions that clear the advisories. Candidate ceilings measured 2026-12-08: `unzipper` 0.12.5, `archiver` 8.0.0. Prefer `archiver` 7.x if 8 breaks the round-trip. `npm install`.
- [ ] **Step 5: Verify.**
  - `npm audit --omit=dev --audit-level=high` → exit 0; `npm audit` → `found 0 vulnerabilities` (if a moderate remains, report its path instead of forcing).
  - `npx vitest run src/lib/excel-zip-roundtrip.test.ts src/lib/classroom-excel.test.ts src/lib/classroom-excel-research.test.ts src/lib/research-export` → PASS.
  - `npm ls unzipper archiver glob` → only the overridden versions under `exceljs`.
  - `npm run typecheck`, `npm run lint` → green.
- [ ] **Step 6: Commit** `fix(deps): vá unzipper/archiver/glob dưới exceljs bằng overrides`.
- [ ] **Step 7 (Controller):** audit with `agy-trace`, rerun Step 5, independent reviewer, push, `gh pr create`, CI green, report ready.

### Task 4: Dependabot #17 (46 minor/patch) — Controller

- [ ] **Step 1:** After PR-B is merged, comment `@dependabot rebase` on #17 (or `@dependabot recreate` if the lockfile conflicts). Wait for CI green on the new shard layout.
- [ ] **Step 2:** `gh pr checkout 17`, `npm ci`, `npm run build` → success.
- [ ] **Step 3:** `npm run test:layout` (load `.env.local` per memory D-468) → all green. Paste the measurements into the PR as a comment.
- [ ] **Step 4:** Start the built app, open a lesson edit page under `/teach`, type in the editor for 10 s, read the console: no `Minified React error #185`, no `Maximum update depth`.
- [ ] **Step 5:** `npm audit --omit=dev --audit-level=high` → exit 0. Comment "ready" on the PR with Steps 2–5 results.

### Task 5: Dependabot #10 (node-html-parser 9) — Controller

- [ ] **Step 1:** `@dependabot rebase`; CI green.
- [ ] **Step 2:** `grep -rn "node-html-parser" src scripts` → for each caller, run its sibling test. Expected: PASS. Comment "ready".

### Task 6: Dependabot #11 (eslint 10) and #7 (setup-node 7) — **agy**

- [ ] **Step 1:** `gh run view --log-failed` for each PR's latest run; write the root cause into the PR as a comment.
- [ ] **Step 2 (#11):** If the failure is a peer-dependency conflict with `eslint-config-next` 16.x, close #11 with that reason and add `ignore: eslint >=10` + `@eslint/js >=10` to `dependabot.yml` in a small PR. Otherwise fix on the PR branch until `npm ci && npm run lint` is green with no rule disabled to get there.
- [ ] **Step 3 (#7):** After PR-0, rebase. If green, bump `actions/checkout` to the version Dependabot proposes in the same PR or a follow-up, so the Node 20 deprecation warning disappears from the CI log. If red, report the failing step.
- [ ] **Step 4 (Controller):** audit, review, report ready or closed.

### Task 7: Close #9 and #12 — Controller

- [ ] **Step 1:** After PR-A is merged, `gh pr close 9 -c "<reason: TS 7 not adopted until Next 16 + typescript-eslint support is confirmed; see D-478>"` and `gh pr close 12 -c "<reason: runtime is Node 24; see D-478>"`.
- [ ] **Step 2:** After the next weekly Dependabot run, `gh pr list --author app/dependabot` shows no PR for `typescript` ≥ 7, `@types/node` ≥ 25, `prisma` ≥ 8.

### Task 8: PR-C — test stack majors — **agy**

Branch `chore/test-stack-major` from latest master (after #17).

**Files:** `package.json`, `package-lock.json`, `vitest.config.ts` and test setup files only if the new majors require it.

- [ ] **Step 1:** Bump together: `vitest` 5, `@vitest/coverage-v8` 5, `jsdom` 31, `@testing-library/jest-dom` 8. Read each changelog's breaking-change list first; list in the PR body which ones apply here.
- [ ] **Step 2:** `npm test` (all 4 shards locally) → green with the same test-file count `T` from Task 1 (± files added since).
- [ ] **Step 3:** `npm run test:coverage` then `npm run test:coverage:ratchet` → no metric below `coverage-baseline.json`.
- [ ] **Step 4:** `npm run typecheck`, `npm run lint` → green.
- [ ] **Step 5: Commit** `chore(deps): vitest 5 + coverage-v8 5 + jsdom 31 + jest-dom 8`.
- [ ] **Step 6 (Controller):** audit, reviewer, push, PR, CI green, report ready.

### Task 9: Close-out — Controller

- [ ] **Step 1:** In one last small PR, append Decision Log D-479 (milestone): what merged, final `npm audit` output, `npm outdated` count, CI shard timings, what was closed and why.
- [ ] **Step 2:** Update memory (`pr-workflow-rule-2026-12-08.md`, `design-system-and-spec-docs-direction.md`): wave done; next is project 2 (BE docs) + project 3 (Storybook spike on the new stack). Note `test:visual` + `playwright.visual.config.ts` already exist — input for the Storybook visual-regression design.
