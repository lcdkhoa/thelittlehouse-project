# Storybook Shared-Component Coverage Implementation Plan

> **For agentic workers:** implementer = OrcaRouter if a free model answers, else agy (D-435/D-440).
> Read `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` before Task 1. Load the
> `component-reuse` skill (`.agents/skills/component-reuse/`). Steps use checkbox (`- [ ]`) syntax.
> One commit per task. Tasks 5 and 6 belong to the controller.

**Goal:** the 13 small shared components outside the `Modern*` gate are renamed to `Modern*` and get
stories; `FeatureGate` (dead) is deleted; the a11y of every story is measured once.

**Architecture:** no new code paths. `git mv` + import rewrite puts the 13 folders under the
existing coverage gate in `src/components/stories.test.tsx`, which turns red until each has a
story. The stories follow the D-480 conventions. The a11y run is a throwaway Playwright + axe
script against `storybook-static/`.

**Tech Stack:** Storybook 11.0.3 (`@storybook/nextjs-vite`), vitest 5 + jsdom, MUI 9, Playwright
1.65, axe-core 4.14.

**Spec:** `docs/superpowers/specs/2026-12-19-storybook-shared-coverage-design.md` (owner approved
2026-12-19). Reference conventions: `docs/superpowers/specs/2026-12-09-storybook-living-style-guide-design.md` §5.2–§5.3.

## Global Constraints

- Rename map, export names and kept named exports are exactly as spec §3.1. **No behaviour, prop or
  markup change** in any renamed component.
- Baseline JSON files: change keys only, never counts.
- Story rules (D-480 §5.2): file `src/components/<Name>/<Name>.stories.tsx`; `title`
  `<Group>/<Name>` with the group from spec §3.2; `Playground` + one story per state listed in the
  task; one-line English JSDoc per story; Vietnamese sample text; no hex/px literals; no network;
  hooks only inside named components; callbacks `fn()` from `storybook/test`.
- No product file may be changed to suit a story.
- Do not read or print `.env*`; no DB commands; no `next dev`; no `npm run format`; no push, merge or
  tag; prettier only on changed files; no helper scripts in `.docs-tmp/`.
- Author `lcdkhoa <lcdkhoa@hotmail.com>`, no Co-Authored-By trailer.

## Review Focus

1. **A stale mock path stays green.** A `vi.mock("@/components/<Old>")` left behind mocks nothing,
   and the test may pass against the real component. Task 2's `rg` check covers mock strings too.
2. **Time-dependent story.** `ModernCampaignBadge` runs a 1 s `setInterval` once `endsAt` is set.
   The story must not depend on a fixed date (compute `endsAt` from `Date.now()` inside a named
   component), and the smoke test must stay free of `console.error` (an `act()` warning counts).
   Covered in Task 3.
3. **A story shows a value the product never produces.** `EXPIRED` is not an order status (spec
   §3.2), and `requiredPlan: null` with `feature: null` does not occur in `ModernUpgradeModal`
   (EntitlementProvider sets `feature`). Tasks 3–4 list the exact states.
4. **Pathname-dependent active state.** `ModernSectionNav` highlights via `usePathname`. In vitest
   the global mock returns `"/"`; in Storybook use `parameters.nextjs.navigation.pathname`. The
   story must show an active item in Storybook without changing the component (Task 4).
5. **Portal content.** `ModernUpgradeModal` renders in a portal; the smoke test already checks
   `document.body`, and the story must be `open: true` (Task 4).

---

### Task 1: Delete `FeatureGate`

**Files:**

- Delete: `src/components/FeatureGate/index.tsx`, `src/components/FeatureGate/index.test.tsx`
- Modify: `scripts/mui-wrapped-baseline.json` (remove the `src/components/FeatureGate/index.tsx` key)
- Modify: `src/components/UpgradeModal/index.tsx` (doc comment line 9: drop "a FeatureGate badge
  click or"; the modal opens on a `FEATURE_LOCKED` response through EntitlementProvider)
- Modify: comments in `src/components/BlockEditor/Toolbar.test.tsx:17` and
  `src/app/account/theme/ThemeGallery.test.tsx:232` (name `ModernPremiumFeature`/`useFeature`
  instead)
- Modify: `docs/auth.md:126` (`requireFeature` → `useFeature()` + `ModernPremiumFeature`)
- Modify: `docs/product/features/F-053-effective-tier-and-gate-mechanism.md` (remove the
  `FeatureGate` client surface and its evidence lines; keep every other line as is)

- [ ] **Step 1:** `rg -n "FeatureGate" src e2e scripts docs/auth.md docs/product` — the hits must be
      exactly the files above. Any other hit ⇒ stop and report.
- [ ] **Step 2:** Make the deletions and edits.
- [ ] **Step 3:** Run `npm run typecheck && npm run lint && npm run test:mui-wrapped && npm run docs:specs:check`.
      Expected: all exit 0.
- [ ] **Step 4:** Run `npx vitest run src/contexts src/components/UpgradeModal src/components/BlockEditor/Toolbar.test.tsx src/app/account/theme`.
      Expected: PASS.
- [ ] **Step 5:** Commit `refactor(ui): delete unused FeatureGate (D-502)`.

### Task 2: Rename the 13 to `Modern*`

**Files:** the 13 moves in spec §3.1, plus every importer. Measured on 2026-12-19, references
outside the component's own folder: MarginRow 11, StubCard 6, GroupCard 5, NumberBadge 6,
StatStrip 5, SaveStatus 2, OrderStatusChip 2, LessonTypeIcon 6, PlanIcon 1, SectionNav 1,
CampaignBadge 3, UpgradeModal 6, Buttons/ModernCopyButton 5. Also:
`scripts/mui-wrapped-baseline.json`, `scripts/style-literals-baseline.json`,
`docs/product/features/F-053-…md`, `F-058-discounts.md`. Leave `scripts/check-mui-wrapped.test.ts`
untouched.

**Interfaces — Produces:** default exports `ModernMarginRow`, `ModernStubCard`, `ModernGroupCard`,
`ModernNumberBadge`, `ModernStatStrip`, `ModernSaveStatus`, `ModernOrderStatusChip`,
`ModernLessonTypeIcon`, `ModernPlanIcon`, `ModernSectionNav`, `ModernCampaignBadge`,
`ModernUpgradeModal`, `ModernCopyButton`. Types `ModernMarginRowProps`, `ModernStubCardProps`,
`ModernCampaignBadgeProps`. Unchanged named exports: `Stat`, `StubTone`, `SectionNavItem`,
`LESSON_TYPE_META`.

- [ ] **Step 1:** `git mv` each folder (and the CopyButton file + test into
      `src/components/ModernCopyButton/index.tsx` / `index.test.tsx`). Rename the default function
      and the three Props types. Rewrite every import, relative import and `vi.mock(...)` string.
- [ ] **Step 2:** `style-literals-baseline.json`: re-key GroupCard, NumberBadge, StatStrip (same
      counts). `mui-wrapped-baseline.json`: delete the keys `src/components/Buttons/ModernCopyButton.tsx`,
      `src/components/CampaignBadge/index.tsx`, `src/components/UpgradeModal/index.tsx` (Modern*
      folders are not scanned — spec §3.1). Update the evidence paths in F-053 and F-058.
- [ ] **Step 3:** Verify zero leftovers. Both must print nothing:
      `rg -w "MarginRow|StubCard|GroupCard|NumberBadge|StatStrip|SaveStatus|OrderStatusChip|LessonTypeIcon|PlanIcon|SectionNav|CampaignBadge|UpgradeModal|MarginRowProps|StubCardProps|CampaignBadgeProps" src e2e scripts .storybook docs/product`
      and `rg "Buttons/ModernCopyButton" src e2e scripts docs/product`.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm run test:mui-wrapped && npm run test:style-literals && npm run docs:specs:check`.
      Expected: all exit 0.
- [ ] **Step 5:** Run the full `npx vitest run`. Expected: only two red tests. One is
      `stories harness › every Modern* component has a story`, listing **exactly** the 13 new
      folder names. The other is the known Windows-CRLF `src/brands/no-hardcoded-brand.test.ts`.
      This is the failing test for Tasks 3–4.
- [ ] **Step 6:** Commit `refactor(ui): rename 13 shared components to Modern* (D-502)`. This
      commit holds renames and path edits only.

### Task 3: Stories — Layout + Data (9 components)

**Files:** create `<Name>.stories.tsx` beside each `index.tsx`.

**Interfaces — Consumes:** Task 2 names.

| Component               | Title                        | Stories (beyond `Playground`)                                                                                       |
| ----------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `ModernMarginRow`       | `Layout/ModernMarginRow`     | `WithAction`, `WarningTone`, `AsList` (3 rows, `component="li"` inside a `<Box component="ul">`)                    |
| `ModernStubCard`        | `Layout/ModernStubCard`      | `Plain`, `FoilPremium`, `FoilUltra`, `StampSuccess`, `StampWarning`, `StampError`                                   |
| `ModernGroupCard`       | `Layout/ModernGroupCard`     | `WithHint`                                                                                                          |
| `ModernStatStrip`       | `Layout/ModernStatStrip`     | `AllPalettes` (one `Stat` per `StatPalette` value, icons from `@/components/icons`)                                 |
| `ModernNumberBadge`     | `Data/ModernNumberBadge`     | `LargeNumber` (`n: 128`)                                                                                            |
| `ModernOrderStatusChip` | `Data/ModernOrderStatusChip` | `Paid`, `Pending`, `Canceled`, `Failed` — the values of `ORDER_STATUSES` only                                       |
| `ModernLessonTypeIcon`  | `Data/ModernLessonTypeIcon`  | `AllTypes` (the 6 keys of `LESSON_TYPE_META`), `NoTile` (`tile: false`)                                             |
| `ModernPlanIcon`        | `Data/ModernPlanIcon`        | `Free`, `Premium`, `Ultra`                                                                                          |
| `ModernCampaignBadge`   | `Data/ModernCampaignBadge`   | `NoEndDate`, `Countdown` (`endsAt` = now + 3 days, computed in a named component), `Ended` (`endsAt` = now − 1 day) |

- [ ] **Step 1:** Write the 9 story files.
- [ ] **Step 2:** Run `npx vitest run src/components/stories.test.tsx`. Expected: the
      coverage test still lists only the 4 folders of Task 4; every new smoke test passes with no
      `console.error`.
- [ ] **Step 3:** Run `npm run lint && npm run test:style-literals`. Expected: exit 0.
- [ ] **Step 4:** Commit `docs(storybook): stories for layout and data primitives (D-502)`.

### Task 4: Stories — Feedback, Navigation, Overlays, Actions (4 components)

| Component            | Title                         | Stories (beyond `Playground`)                                                                                                                            |
| -------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ModernSaveStatus`   | `Feedback/ModernSaveStatus`   | `Dirty`, `Saved` (`savedAt` = an ISO time), `Clean` (`dirty: false`, no `savedAt`)                                                                       |
| `ModernSectionNav`   | `Navigation/ModernSectionNav` | `WithIcons`, `ShortLabels`. Items under `/admin/*`; `parameters.nextjs.navigation.pathname` = the second item's `href`                                   |
| `ModernUpgradeModal` | `Overlays/ModernUpgradeModal` | `Open` (`open: true`, `feature: "quiz_media"`, `requiredPlan: { key: "premium", name: "Premium" }`), `WithoutPlan` (`requiredPlan: null`, `feature` set) |
| `ModernCopyButton`   | `Actions/ModernCopyButton`    | `IconOnly`, `WithLabel` (`label` set)                                                                                                                    |

- [ ] **Step 1:** Write the 4 story files.
- [ ] **Step 2:** Run `npx vitest run src/components/stories.test.tsx`. Expected: **all pass**,
      coverage test green with 43 folders.
- [ ] **Step 3:** Run `npm run typecheck && npm run lint && npm run test:style-literals && npm run test:input-labels && npm run build-storybook`.
      Expected: all exit 0.
- [ ] **Step 4:** Run the full `npx vitest run`. Expected: only `no-hardcoded-brand` is red.
- [ ] **Step 5:** Commit `docs(storybook): stories for feedback, nav, overlay, copy button (D-502)`.

### Task 5 (controller): agent docs

Start this task after PR #163 (D-501) merges, so the skill text does not conflict:
`git rebase master` first.

- `component-reuse` skill (`.claude/skills/` then the `.agents/skills/` mirror via the prefix sed):
  rename the catalog entries; the "Hide or lock by plan" row becomes `ModernPremiumFeature`,
  `ModernUpgradeModal`; add the 13 to the D-480 story rule wording if it names folders.
- `entitlements` skill: the client line drops `<FeatureGate>`.
- `component-reuse` debt list: `ModernCampaignBadge`, `ModernUpgradeModal`, `ModernCopyButton`
  import raw MUI `Chip`/`Button`/`Tooltip` and are outside the `test:mui-wrapped` ratchet since
  D-502.
- `docs/design_philosophy.md`: rename mentions.
- Verify: `rg -w "<old names>|FeatureGate" .claude .agents CLAUDE.md AGENTS.md docs/design_philosophy.md` = 0 lines.
- Commit `docs(agents): component catalog follows Modern* rename (D-502)`.

### Task 6 (controller): a11y measurement, review, Decision Log, PR

- [ ] Audit the implementer: `agy-trace --audit`, `git diff FIX_BASE`, removed `it(` check, and
      re-run the gates. Mutation check: delete one new story file ⇒ the coverage test goes red
      naming that folder; restore it.
- [ ] a11y run per spec §3.3. Save the raw JSON to `design-review.local/a11y-<date>.json`, which is
      not committed. Open one issue per root cause, labelled `needs-triage`.
- [ ] Reviewer: an `opus`/`high` subagent with four lenses, against spec + plan. Max 3 rounds.
- [ ] D-502 in `docs/changelogs.html`: the decisions, the a11y summary and the issue numbers.
      Update memory, open the PR with `gh pr create --base master`, and leave the merge to the owner.
