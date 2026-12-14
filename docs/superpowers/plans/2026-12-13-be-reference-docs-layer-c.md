# BE Reference Docs Layer C — Docs Drift Gate Implementation Plan

> **For agentic workers:** implementer = agy (repo rule D-435/D-440). Read `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` before Task 1. Steps use checkbox (`- [ ]`) syntax. One commit per task.

**Goal:** `npm run docs:check` fails when the committed `docs/api` differs from what the code generates or when a feature spec is broken; a post-merge workflow runs it on `master`; agents run it before every PR that can cause drift.

**Architecture:** One script `scripts/docs/check.ts` with a pure core (`parsePorcelainZ`, `findDrift`, `runDocsCheck` taking injected deps) and a thin `main` that wires the real generator (`generateAll` + `runOpenApiGenCli` from `scripts/docs/generate.ts`), git (`execFileSync`), and the spec checker (`checkAllWithStats` from `scripts/docs/spec-check.ts`). A new workflow `.github/workflows/docs-check.yml` runs it on push to `master`.

**Tech Stack:** TypeScript run by `tsx`, vitest, `node:child_process`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-13-be-reference-docs-layer-c-design.md` (owner approved 2026-12-13, approach A).

## Global Constraints

- No `pull_request` trigger anywhere (D-484). `deploy-oracle.yml` and `ci.yml` stay unchanged.
- The script never commits and never restores `docs/api`; it only reports.
- Drift is judged against `HEAD`, ignoring CR at end of line (Windows working copies are CRLF; the generator writes LF).
- Untracked files under `docs/api` (including inside new directories) count as drift.
- `docs:specs:check` runs even when drift is found, so one run reports both.
- Exit codes: `0` clean · `1` drift and/or spec issues · `2` the generator or git threw.
- Do not read or print `.env*`; no DB commands; no `next dev`; no `npm run format`; no push/merge/tag; prettier only on changed files; no helper scripts in `.docs-tmp/`. Author `lcdkhoa <lcdkhoa@hotmail.com>`, no Co-Authored-By trailer.

## Review Focus

1. **Clean tree on Windows** — after `npm run docs:api` on a clean checkout, `git status` lists 4 CRLF-only `M` files; `docs:check` must exit 0 (Task 1: `findDrift` test with `contentDiffers → false`; Task 1 Step 6 real run).
2. **New generated file in a new directory** (e.g. a new ERD domain) — must be reported, not collapsed or missed (Task 1: `--untracked-files=all` + `??` test).
3. **Generator deleted a stale file** — `D` must be drift without calling `contentDiffers` (Task 1 test).
4. **Path with a space or non-ASCII** — porcelain without `-z` quotes it; parse NUL-separated output (Task 1 test).
5. **Generator throws** (e.g. `next-openapi-gen` crash) — exit 2 with the error printed, never a silent 0 (Task 1 test).

---

### Task 1: `docs:check` script

**Files:**

- Create: `scripts/docs/check.ts`
- Test: `scripts/docs/check.test.ts`
- Modify: `package.json` (scripts: add `"docs:check": "tsx scripts/docs/check.ts"` after `docs:specs:check`)
- Modify: `docs/api/README.md` (section **Commands**: one bullet for `npm run docs:check` — what it does, exit codes, "fix: run `npm run docs:api` and commit the result")

**Interfaces:**

- Produces:
  - `export interface PorcelainEntry { code: string; path: string }` — `code` is the 2-char XY status.
  - `export function parsePorcelainZ(output: string): PorcelainEntry[]` — input is `git status --porcelain=v1 -z --untracked-files=all -- docs/api`. Entries are NUL-separated `XY<space>path`; a rename/copy (`R`/`C` in X) is followed by one extra NUL-separated field (the source path), which is consumed and ignored. Empty input ⇒ `[]`.
  - `export type DriftKind = "modified" | "deleted" | "untracked" | "other"`
  - `export interface DriftEntry { path: string; kind: DriftKind }`
  - `export function findDrift(entries: PorcelainEntry[], contentDiffers: (path: string) => boolean): DriftEntry[]` — `??` ⇒ `untracked`; `D` in X or Y ⇒ `deleted`; `M` in X or Y (and no `D`) ⇒ `modified` **only if** `contentDiffers(path)`; anything else (`A`, `R`, `C`, `U`, `T`) ⇒ `other`. `contentDiffers` is called only for `M` entries. Output sorted by `path`.
  - `export interface DocsCheckDeps { generate: () => void; gitStatus: () => string; contentDiffers: (path: string) => boolean; specCheck: () => { issues: { file: string; message: string }[]; filesChecked: number; scenarios: number; evidenceLines: number }; log: (msg: string) => void; error: (msg: string) => void }`
  - `export function runDocsCheck(deps: DocsCheckDeps): 0 | 1 | 2`
- Consumes: `generateAll`, `runOpenApiGenCli` (`scripts/docs/generate.ts`); `checkAllWithStats` (`scripts/docs/spec-check.ts`); `SpecIssue` shape `{ file, message }`.

- [ ] **Step 1: Write the failing tests** in `scripts/docs/check.test.ts` (fakes only — no real git, no generator):
  - `parsePorcelainZ`:
    - `""` ⇒ `[]`
    - `" M docs/api/gaps.md\0?? docs/api/erd/new domain.md\0"` ⇒ `[{code:" M",path:"docs/api/gaps.md"},{code:"??",path:"docs/api/erd/new domain.md"}]` (space kept)
    - `"R  docs/api/b.md\0docs/api/a.md\0 D docs/api/c.md\0"` ⇒ 2 entries: `{code:"R ",path:"docs/api/b.md"}`, `{code:" D",path:"docs/api/c.md"}`
  - `findDrift`:
    - `[{code:" M",path:"docs/api/gaps.md"}]` with `contentDiffers → false` ⇒ `[]` (CRLF-only)
    - same with `contentDiffers → true` ⇒ `[{path:"docs/api/gaps.md",kind:"modified"}]`
    - `"MM"` and `"M "` codes behave like `" M"`
    - `[{code:"??",path:"docs/api/erd/x.md"}]` ⇒ `untracked`; `[{code:" D",...}]` and `[{code:"D ",...}]` ⇒ `deleted`; in both, a `contentDiffers` spy is **not called**
    - `[{code:"A ",...}]` ⇒ `other`
    - output order is by path regardless of input order
  - `runDocsCheck` (record calls to `generate`, `log`, `error`):
    - clean: `gitStatus → ""`, spec OK ⇒ returns `0`; `log` receives a line containing `docs/api is up to date` and the spec summary `All specs OK (`
    - drift only ⇒ returns `1`; `error` output contains each drifted path, its kind, and the text `npm run docs:api`; `specCheck` **was still called**
    - spec issues only ⇒ returns `1`; `error` output contains each `file` and `message`
    - drift + spec issues ⇒ returns `1`; both reported
    - `generate` throws `new Error("boom")` ⇒ returns `2`; `error` output contains `boom`; `gitStatus` not called
    - `gitStatus` throws ⇒ returns `2`
    - call order: `generate` before `gitStatus`

- [ ] **Step 2: Run, see RED**
      Run: `npx vitest run scripts/docs/check.test.ts`
      Expected: FAIL (module `./check` not found). Paste the RED line in the ledger.

- [ ] **Step 3: Implement** `scripts/docs/check.ts` with the interfaces above.
  - `main()` (guarded by the same `isMainModule` pattern as `generate.ts:300-303`): `repoRoot = process.cwd()`;
    - `generate` = `generateAll({ repoRoot, outDir: path.join(repoRoot, "docs", "api"), runOpenApiGen: runOpenApiGenCli })`
    - `gitStatus` = `execFileSync("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "docs/api"], { cwd: repoRoot, encoding: "utf8" })`
    - `contentDiffers(p)` = run `git diff HEAD --ignore-cr-at-eol --quiet -- <p>`; exit 0 ⇒ `false`, exit 1 ⇒ `true`, any other exit ⇒ rethrow (so `runDocsCheck` returns 2)
    - `specCheck` = `checkAllWithStats(repoRoot)`
    - `process.exit(runDocsCheck(deps))`
  - Importing `check.ts` must not run anything (the test imports it).

- [ ] **Step 4: Run, see GREEN**
      Run: `npx vitest run scripts/docs`
      Expected: all files pass (was 12 files / 136 tests at master `8c13705d` + PR #146).

- [ ] **Step 5: Mutation proof** (edit, run Step 4's command, paste the RED line, `git checkout -- scripts/docs/check.ts`):
  - M1: in `findDrift`, treat every `M` as drift without calling `contentDiffers` ⇒ the CRLF-only test goes RED.
  - M2: in `runDocsCheck`, skip `specCheck` when drift is found ⇒ the "drift only … specCheck was still called" test goes RED.
  - M3: in `parsePorcelainZ`, do not consume the extra field after `R` ⇒ the rename test goes RED.
  - M4: in `runDocsCheck`, return `1` instead of `2` when `generate` throws ⇒ RED.

- [ ] **Step 6: Real runs (Windows, this machine)** — paste each output.
  - Clean: `npm run docs:check` ⇒ exit 0, prints `docs/api is up to date` and `All specs OK (`. Afterwards `git checkout -- docs/api` (CRLF-only rewrites).
  - Hand edit is overwritten: add a line to `docs/api/gaps.md` without committing, run ⇒ exit 0 (the generator rewrites it). `git checkout -- docs/api`.
  - Real drift: delete one `requirePermission(` / `requireAuth(` call in any route under `src/app/api/` (do not commit), run ⇒ exit 1 naming `docs/api/permission-matrix.json` as `modified`. Restore: `git checkout -- src docs/api`; `git status` must be clean.

- [ ] **Step 7: Gates + commit**
      `npx vitest run scripts/docs` · `npm run docs:specs:check` · `npx tsc --noEmit` · `npm run lint` · `npm run test:new-files`. `npx prettier --write` on the 4 changed files.
  ```bash
  git add scripts/docs/check.ts scripts/docs/check.test.ts package.json docs/api/README.md
  git commit -m "feat(docs): docs:check drift gate script (layer C)"
  ```

---

### Task 2: post-merge workflow

**Files:**

- Create: `.github/workflows/docs-check.yml`

**Interfaces:**

- Consumes: `npm run docs:check` (Task 1).

- [ ] **Step 1: Write the workflow.** Copy the structure of the `checks` job in `.github/workflows/ci.yml` (checkout `@v7`, setup-node `@v7` with `node-version: "24"` + `cache: npm`, job-level fake `DATABASE_URL`/`DIRECT_URL` with the same comment about `prisma generate` in postinstall, `npm ci`). Then one step `npm run docs:check`.
  - `name: Docs drift`
  - `on.push.branches: [master]`, `on.push.paths`: `src/**`, `prisma/schema.prisma`, `scripts/docs/**`, `docs/api/**`, `docs/product/**`, `GLOSSARY.md`, `package.json`, `package-lock.json`; plus `workflow_dispatch:`
  - `concurrency: { group: docs-check-${{ github.ref }}, cancel-in-progress: true }`
  - Header comment (Vietnamese, like `ci.yml`): why a separate workflow (`ci.yml` has `paths-ignore: docs/**`, specs live in `docs/product/**`), no `pull_request` trigger (D-484), not in deploy (hotfix must not be blocked), D-494.
- [ ] **Step 2: Validate syntax.** Run `npx --yes yaml-lint .github/workflows/docs-check.yml` **only if** it is already in `node_modules`; otherwise `node -e "require('yaml').parse(require('fs').readFileSync('.github/workflows/docs-check.yml','utf8'))"` if `yaml` resolves; otherwise report `NOT RUN` — the controller dispatches the workflow on the branch.
- [ ] **Step 3: Commit** `ci(docs): post-merge docs drift workflow (layer C)`.

---

### Task 3: handbook, root instructions, status lines

**Files:**

- Modify: `docs/agent-handbook/ANTIGRAVITY.md` §6 gate table — add row `G10 | npm run docs:check | exit 0` and one sentence under the table: required when the branch touches `src/app/api/**`, `src/lib/**`, `prisma/schema.prisma`, `scripts/docs/**` or `docs/product/**`; a red G10 from drift ⇒ run `npm run docs:api`, review the diff, commit it in the same branch.
- Modify: `docs/agent-handbook/CONTROLLER.md` §4 — one bullet: controller re-runs `npm run docs:check` before opening the PR.
- Modify: `CLAUDE.md` section **Testing**, paragraph **Deploy gate (D-393)** — append one sentence: `docs-check.yml` runs `npm run docs:check` on push to `master` (paths include `docs/**`, unlike `ci.yml`) and only alarms; run it locally before a PR that touches API routes, gates, the schema, `scripts/docs/` or `docs/product/` (D-494).
- Modify: `AGENTS.md` — the identical sentence at the same place (the two files must stay identical in content).
- Modify: `docs/superpowers/specs/2026-12-10-be-reference-docs-layer-b-design.md` §8 — append "Tầng C: xong, xem D-494 và `docs/superpowers/specs/2026-12-13-be-reference-docs-layer-c-design.md`."
- Modify: `docs/superpowers/plans/2026-12-10-feature-specs-layer-a-rollout.md` Status line — replace "Next: scanner nits #30, then layer C (CI drift gate)." with "Scanner nits #30 done (PR #145); layer C done (D-494)."

- [ ] **Step 1:** Make the edits. `npx prettier --write` on each changed `.md` file **except** `CLAUDE.md`/`AGENTS.md` if prettier rewrites unrelated lines there (then revert and edit by hand).
- [ ] **Step 2:** `git diff --stat` shows only the 6 files above; `git diff CLAUDE.md AGENTS.md` shows the same added sentence in both.
- [ ] **Step 3:** `npm run docs:check` ⇒ exit 0. Commit `docs: wire docs:check into handbook and root instructions (layer C)`.

**Not in this plan:** the Decision Log entry D-494 — the controller writes it after review.
