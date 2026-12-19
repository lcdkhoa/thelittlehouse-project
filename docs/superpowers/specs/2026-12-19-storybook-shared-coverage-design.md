# Storybook shared-component coverage — design (D-502)

Status: approved by the owner 2026-12-19 (4 decisions below). Follows D-480
(`2026-12-09-storybook-living-style-guide-design.md`).

## 1. Problem

D-480 defined "shared component" as every `src/components/Modern*` folder. The coverage gate in
`src/components/stories.test.tsx` enforces a story for exactly those folders, and all 30 have one.
The `component-reuse` skill, however, also sends agents to small shared components outside that
definition. They have no story, so an agent has no reference for their states:

| Component (today)              | Importing files | Areas | Lines |
| ------------------------------ | --------------: | ----: | ----: |
| `MarginRow`                    |              11 |     7 |    78 |
| `StubCard`                     |               6 |     4 |   131 |
| `LessonTypeIcon`               |               6 |     2 |   123 |
| `NumberBadge`                  |               5 |     2 |    41 |
| `GroupCard`                    |               4 |     2 |    54 |
| `StatStrip` (+ `Stat`)         |               2 |     1 |    70 |
| `SaveStatus`                   |               2 |     2 |    41 |
| `OrderStatusChip`              |               2 |     2 |    39 |
| `CampaignBadge`                |               2 |     2 |    83 |
| `PlanIcon`                     |               1 |     1 |    23 |
| `SectionNav`                   |               1 |     1 |   124 |
| `UpgradeModal`                 |               1 |     1 |    57 |
| `Buttons/ModernCopyButton.tsx` |               5 |     4 |    91 |

Measured 2026-12-19 on master `44e99083`. `FeatureGate` has **no production consumer** (only its own
test), but the `component-reuse` and `entitlements` skills and `docs/auth.md` still recommend it.
The a11y addon (D-480) has never been run.

## 2. Owner decisions (2026-12-19)

1. **Rename the 13 to `Modern*`**, following the D-480 precedent for the 4 primitives. That keeps a
   single definition of "shared", and the existing gate picks them up with no code change.
2. **Scope = the 13 above.** Out of scope: `AppShell` (layout load-bearing), `Media/*` (call APIs),
   `BlockEditor`, `Header`, `Landing`, `Auth`, `quiz`, `content`, `HelpGuide`, `Notifications`,
   `PaymentOutcome`, `Legal`, `Footer`, `ClientWrapper`, `ThemeRegistry`, `ImpersonationBanner`,
   `UnenrollDialog`, `AuthGuard`, `Buttons/ActionButton`, `Buttons/ButtonWithLink`.
3. **a11y: measure + file issues.** Run axe once over every story in a real browser, report the
   results in the Decision Log, and open one issue per root cause. No CI gate in this PR.
4. **Delete `FeatureGate`** and its test, and remove every pointer to it.

## 3. Design

### 3.1 Rename map

| Old                                                           | New                                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------- |
| `src/components/MarginRow/`                                   | `src/components/ModernMarginRow/`                                |
| `src/components/StubCard/`                                    | `src/components/ModernStubCard/`                                 |
| `src/components/GroupCard/`                                   | `src/components/ModernGroupCard/`                                |
| `src/components/NumberBadge/`                                 | `src/components/ModernNumberBadge/`                              |
| `src/components/StatStrip/`                                   | `src/components/ModernStatStrip/`                                |
| `src/components/SaveStatus/`                                  | `src/components/ModernSaveStatus/`                               |
| `src/components/OrderStatusChip/`                             | `src/components/ModernOrderStatusChip/`                          |
| `src/components/LessonTypeIcon/`                              | `src/components/ModernLessonTypeIcon/`                           |
| `src/components/PlanIcon/`                                    | `src/components/ModernPlanIcon/`                                 |
| `src/components/SectionNav/`                                  | `src/components/ModernSectionNav/`                               |
| `src/components/CampaignBadge/`                               | `src/components/ModernCampaignBadge/`                            |
| `src/components/UpgradeModal/`                                | `src/components/ModernUpgradeModal/`                             |
| `src/components/Buttons/ModernCopyButton.tsx` (+ `.test.tsx`) | `src/components/ModernCopyButton/index.tsx` (+ `index.test.tsx`) |

- `git mv` keeps history. The rename changes no behaviour, props or markup.
- The `export default` function takes the folder name (`MarginRow` → `ModernMarginRow`). Exported
  `*Props` types take the prefix too (`MarginRowProps` → `ModernMarginRowProps`, `StubCardProps`,
  `CampaignBadgeProps`). Every other named export keeps its name: `Stat`, `StubTone`,
  `SectionNavItem`, `LESSON_TYPE_META`. Renaming those adds churn and buys nothing.
- `scripts/style-literals-baseline.json`: the GroupCard, NumberBadge and StatStrip keys change
  their **key only**, never the count.
- `scripts/mui-wrapped-baseline.json`: **remove** the CopyButton, CampaignBadge and UpgradeModal
  keys. `shouldScan` (`scripts/check-mui-wrapped.ts:32`) skips every `src/components/Modern*/`
  file, so after the move these files are not scanned. **Accepted trade-off:** their 4 raw MUI
  imports (`Button` + `Tooltip` in CopyButton, `Chip` in CampaignBadge, `Button` in UpgradeModal)
  leave the ratchet. The debt list in the `component-reuse` skill
  records it. `scripts/check-mui-wrapped.test.ts:269` stays as it is: it tests the rule on a
  path, and `Buttons/` still exists.
- Feature specs cite these paths as evidence (F-053, F-058); `npm run docs:specs:check` fails until
  they are updated.
- Historical docs stay as written: the Decision Log, `docs/testing-strategy.md` and
  `docs/design-system-v2-proposal.md`.

### 3.2 Stories

D-480 §5.2 conventions apply unchanged: `Playground` + one story per meaningful state, a one-line
English JSDoc saying when to use the state, Vietnamese sample text, no hex/px, no network, hooks in
named components, `fn()` for callbacks. Groups:

| Group      | Components                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------- |
| Layout     | ModernMarginRow, ModernStubCard, ModernGroupCard, ModernStatStrip                                   |
| Data       | ModernNumberBadge, ModernOrderStatusChip, ModernLessonTypeIcon, ModernPlanIcon, ModernCampaignBadge |
| Feedback   | ModernSaveStatus                                                                                    |
| Navigation | ModernSectionNav                                                                                    |
| Overlays   | ModernUpgradeModal                                                                                  |
| Actions    | ModernCopyButton                                                                                    |

Anti-goal kept from D-480: a story never shows a value the product never produces. Example:
`OrderStatusChip` maps `EXPIRED`, but `ORDER_STATUSES` (`src/lib/status-values.ts`) has no
`EXPIRED`, so no story shows it.

### 3.3 a11y measurement (controller, not committed)

`npm run build-storybook`, then a throwaway Playwright script under `design-review.local/`
(gitignored). The script:

1. serves `storybook-static/` over HTTP;
2. reads every `type: "story"` entry from `index.json`;
3. opens `iframe.html?id=<id>&viewMode=story`;
4. injects `node_modules/axe-core/axe.min.js` (4.14.0, already installed through the addon);
5. runs `axe.run("#storybook-root")`.

Output: the violation count per rule and per component, at the impact levels the run reports. The
Decision Log entry carries the summary, and one GitHub issue per root cause (a shared component or
one rule) carries the details. jsdom is not used, because color-contrast needs real layout.

### 3.4 `FeatureGate` removal

Delete `src/components/FeatureGate/` (component + test). Update its pointers:

- `docs/auth.md:126` — client equivalent becomes `useFeature()` + `ModernPremiumFeature`;
- `component-reuse` and `entitlements` skills, both mirrors;
- the F-053 spec;
- the doc comment of `UpgradeModal`;
- the comments in `src/components/BlockEditor/Toolbar.test.tsx:17` and
  `src/app/account/theme/ThemeGallery.test.tsx:232`;
- the `mui-wrapped-baseline.json` key.

## 4. Acceptance

- `rg -w "MarginRow|StubCard|GroupCard|NumberBadge|StatStrip|SaveStatus|OrderStatusChip|LessonTypeIcon|PlanIcon|SectionNav|CampaignBadge|UpgradeModal|FeatureGate" src e2e scripts .storybook .claude .agents CLAUDE.md AGENTS.md docs/design_philosophy.md docs/auth.md docs/product`
  returns 0 lines. `-w` does not match inside `ModernMarginRow`. `rg "Buttons/ModernCopyButton"`
  over the same paths also returns 0.
- `src/components/stories.test.tsx` passes with 43 `Modern*` folders, each with a story.
- The following are green: typecheck, lint, the full vitest run (only the known Windows CRLF
  `no-hardcoded-brand` red), `test:mui-wrapped`, `test:style-literals`, `test:input-labels`,
  `docs:specs:check`, `docs:check` and `build-storybook`.
- No layout-guard file changes (`scripts/check-layout-guard.ts` lists none of these), so
  `test:layout` is not required.
- The a11y summary is in D-502 and the issues are filed.
