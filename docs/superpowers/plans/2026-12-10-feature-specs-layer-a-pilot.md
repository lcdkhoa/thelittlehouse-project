# Feature Specs Layer A — Pilot (Classes & rosters) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Six as-is feature specs for the Classes & rosters domain, a starting `GLOSSARY.md`, and `npm run docs:specs:check`, which proves every piece of evidence in the specs exists.

**Architecture:** Specs are hand-written Markdown under `docs/product/features/` in a fixed template. A checker in `scripts/docs/spec-check.ts` parses them and resolves every evidence line against the repo (TypeScript compiler API for symbols and test names, `docs/changelogs.html` for decisions, `docs/api/permission-matrix.json` for endpoints).

**Tech Stack:** Markdown, TypeScript compiler API, `tsx`, vitest (`unit` project includes `scripts/**/*.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-10-feature-specs-layer-a-pilot-design.md` — read it whole first; §3 (template + evidence syntax) is normative.

## Global Constraints

- Read `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md`. Skills: `learning-platform`, `rbac`, `entitlements`, `database`, `legal-compliance` (`.agents/skills/`). Also read `docs/learning-platform-redesign.md` §1.2–§1.3 and grep the Decision Log for D-287…D-294, D-288, D-307, D-461.
- **As-is rule:** describe what the code does today. Where code disagrees with a D-### or the North Star, write an `OQ-NNN-k` open question; never "fix" behaviour in prose. Never describe behaviour you did not find in code or tests.
- Every scenario has ≥ 1 `test:` or `code:` evidence line in the exact syntax of spec §3. Prefer `test:`. Quote test names **verbatim** (they are often Vietnamese — keep them as is).
- Specs and glossary are **English**. Examples use obviously fake names (`Student A`, `teacher@example.test`), never real data.
- Roles are exactly `student`, `teacher-owner`, `co-teacher` (ACCEPTED), `admin`, plus `anonymous` when relevant. Each spec's Roles table covers all four main roles.
- Do not modify anything under `src/` or `prisma/`. Do not touch `docs/api/` (generated).
- Hard rules: no `.env*`, no DB commands, no merge/push/tag, no `deploy/*`, no `npm run format`, no `next dev`/`next build`. Prettier only on files you changed. Commits: author `lcdkhoa <lcdkhoa@hotmail.com>`, no `Co-Authored-By`, `git commit -F <file>`.
- Do not open GitHub issues; list open questions in the final digest.

## Review Focus

1. A `test:` line whose string appears in the file only inside a comment or an `expect(...)` message, not in an `it/test/describe` title — must fail (Task 1 test `test evidence must be a test title`).
2. A `code:` symbol that exists only as a local variable inside a function, not top-level — must fail (Task 1 test `code evidence must be top-level`).
3. A spec with a scenario under `## Scenarios` but missing `Then` — must fail (Task 1 test `scenario needs given-when-then`).
4. Endpoint written with a concrete id (`/api/classes/abc/members`) instead of the template path — must fail with a hint (Task 1 test `endpoint must match matrix path`).
5. Duplicate `S-`/`BR-`/`OQ-` id across or within files — must fail (Task 1 test `ids are unique`).

---

### Task 1: Checker, template, README

**Files:**

- Create: `scripts/docs/spec-check.ts`, `scripts/docs/spec-check.test.ts`, `docs/product/README.md`, `docs/product/features/_template.md`
- Modify: `package.json` (script `"docs:specs:check": "tsx scripts/docs/spec-check.ts"`)

**Interfaces:**

```ts
export interface SpecIssue {
  file: string;
  message: string;
}
export function checkSpecSource(file: string, source: string, ctx: CheckContext): SpecIssue[];
export interface CheckContext {
  repoRoot: string;
  decisionIds: ReadonlySet<string>; // from docs/changelogs.html
  endpoints: ReadonlySet<string>; // "METHOD /api/path" from permission-matrix.json
  hasTopLevelSymbol(path: string, symbol: string): boolean;
  hasTestTitle(path: string, title: string): boolean; // substring of an it/test/describe first-arg string literal or no-substitution template
  fileExists(path: string): boolean;
}
export function loadCheckContext(repoRoot: string): CheckContext;
export function checkAll(repoRoot: string): SpecIssue[]; // features/*.md except _template.md, plus GLOSSARY.md evidence lines
```

- `main`: print issues grouped by file, `N issue(s)` summary; exit code 1 if any, 0 with `All specs OK (<files> files, <scenarios> scenarios, <evidence> evidence lines)`.
- `README.md` (English): the as-is rule; the template (link `_template.md`); evidence syntax; roles; how to add a spec; `npm run docs:specs:check`; index table of F-specs (Task 3 fills it); note that the checker proves evidence exists, not that it supports the claim.
- [ ] **Step 1: Write failing tests** (inline spec strings, a fake `CheckContext`): `valid spec passes`; `missing section fails` (each of the 8 sections, in order); `roles table needs all four roles`; `scenario needs given-when-then`; `scenario needs test or code evidence`; `unknown role fails`; `test evidence must be a test title`; `code evidence must be top-level`; `decision must exist`; `endpoint must match matrix path` (message suggests `{id}` form); `ids are unique`; real-context smoke: `loadCheckContext(process.cwd())` finds `D-482`, `GET /api/classes/{id}/schedule`, top-level `listClasses` in `src/lib/class-roster.ts`, and test title fragment `khóa không có lớp nào` in `src/lib/class-roster.test.ts`.
- [ ] **Step 2:** `npx vitest run scripts/docs/spec-check.test.ts` — FAIL.
- [ ] **Step 3:** Implement. `hasTopLevelSymbol`: top-level function/class/variable/enum/type/interface declarations and `export { x }`. `hasTestTitle`: walk call expressions whose callee is `it`, `test`, `describe` or a member of them (`it.each`, `describe.skip`, …).
- [ ] **Step 4:** PASS. Mutation: make `hasTestTitle` search the whole file text → `test evidence must be a test title` RED; restore.
- [ ] **Step 5:** Commit `feat(docs): script kiểm bằng chứng feature spec + khuôn mẫu (tầng A)`.

### Task 2: Glossary

**Files:** Create `GLOSSARY.md`.

- Format per entry: `### <Term>` · definition (1–2 sentences) · `Code:` identifiers · `Source:` evidence lines in spec §3 syntax (checked by `checkAll`).
- Terms: at least Class, OPEN class, MANAGED class, Class status (ACTIVE / ENDED / whatever the enum really has), Roster, Class membership, Seat, Class invite, Co-teacher (ACCEPTED), Teacher invite, Owner transfer, Student code, Schedule override, Live session, Enrollment (as it relates to classes). Use the enum/model names from `prisma/schema.prisma`.
- [ ] **Step 1:** Write it. **Step 2:** `npm run docs:specs:check` → 0 issues for GLOSSARY.md. **Step 3:** Commit `docs: GLOSSARY.md khởi đầu với thuật ngữ lớp học`.

### Task 3: Six feature specs

**Files:** Create `docs/product/features/F-001-classes.md`, `F-002-roster-and-class-invites.md`, `F-003-class-student-codes.md`, `F-004-class-schedule.md`, `F-005-co-teachers-and-owner-transfer.md`, `F-006-live-sessions.md`; update the index in `docs/product/README.md`.

- Scope per feature: spec §4 table. For each, read the routes, the lib modules, **their tests**, the related UI under `src/app/teach/**` / `src/app/learning/**` for what each role sees, and the D-### entries. Cover every role branch and every distinct error the routes return (403/404/409/FEATURE_LOCKED …) that a user can hit.
- One commit per feature: `docs(product): F-00N <title> (as-is)`. After each, `npm run docs:specs:check` → 0 issues.
- [ ] **Step 1–6:** one feature per step, in ID order, each committed after the checker passes.
- [ ] **Step 7:** Index table in README (ID, title, domain, scenarios count, open questions count). Commit.

## Final digest (required)

Per feature: scenario count per role, rules count, open questions (each: id, one-line description, the D-### or file it contradicts). Any feature boundary you changed from spec §4 and why. Output of the final `npm run docs:specs:check`, `npx vitest run scripts/docs/spec-check.test.ts`, `npx tsc --noEmit`, `npx eslint scripts/docs`.
