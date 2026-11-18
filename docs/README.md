# docs/ — what each file is and how far to trust it

Reviewed 2026-11-16 (D-455). When a document and the code disagree, the code wins; then the
Decision Log; then the North Star. Rules an agent must follow are in **skills**, not here.

## Skills (the rules)

| Skill               | Covers                                                           |
| ------------------- | ---------------------------------------------------------------- |
| `learning-platform` | Product model (Moodle core, Coursera skin, SaaS), where truth is |
| `database`          | Schema, migrations, queries, transactions, scripts               |
| `rbac`              | Guards, API routes, trust boundary, webhooks, rate limits        |
| `auth`              | Sessions, sign-in, `User` fields, public paths, auth email       |
| `component-reuse`   | Shared components, tokens, forms, size limits                    |
| `entitlements`      | Tiers, feature registry, billing, gated capabilities             |
| `icon-design`       | Icon grid and metaphors                                          |
| `verify`            | Running the app and measuring the real UI                        |

Claude Code reads them from `.claude/skills/`; other agents from `.agents/skills/`. The two
directories hold the same text for the six shared skills.

## Documents

| File                               | What it is                                              | State on 2026-11-16                                                                                       |
| ---------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `changelogs.html`                  | Decision Log, `DECISIONS[]`, D-01 → D-455               | **Authoritative.** Append only.                                                                           |
| `learning-platform-redesign.md`    | North Star: product model, content model, roadmap       | **Current.** §7.2 added (platform direction). Spec paths in §7 tables are historical.                     |
| `auth.md`                          | Auth and RBAC design record                             | **Current.** §2, §3, §5 rewritten against code; §9 (security posture) added. §8 is history.               |
| `agent-handbook/CONTROLLER.md`     | How the controller delegates and reviews                | **Current.**                                                                                              |
| `agent-handbook/ANTIGRAVITY.md`    | Operating handbook for non-Claude implementers          | **Current.**                                                                                              |
| `agent-handbook/PROJECT_MEMORY.md` | Project state and owner decisions for non-Claude agents | **Current** (§1 updated).                                                                                 |
| `agents/*.md`                      | Issue tracker, triage labels, domain-doc setup          | Current (D-454).                                                                                          |
| `HANDOFF.md`                       | Bring-up and reading order                              | **Current** (rewritten).                                                                                  |
| `design_philosophy.md`             | Nhà Nhỏ design system                                   | **Partly stale.** Banner at the top lists what changed: light-only, brand files moved, `FieldLabel` gone. |
| `ENV_SETUP.md`                     | Environment variables                                   | **Partly stale.** Microsoft OAuth removed, cron note corrected; other Vercel wording not re-checked.      |
| `BLOCK_EDITOR.md`                  | Tiptap editor: files, nodes, conventions                | Not re-verified line by line (last content change 2026-07-01).                                            |
| `editor-rich-content.md`           | Math, symbols, colour in the editor — epic record       | Historical record of a finished epic.                                                                     |
| `notifications.md`                 | Notification model and delivery                         | **Partly stale.** Banner: cron runs from the Oracle host, not Vercel.                                     |
| `enrollment.md`                    | Enrollment reference (Vietnamese)                       | **Stale in places.** Written before the class epic; banner lists the changes.                             |
| `testing-strategy.md`              | Test pyramid and tooling                                | **Partly stale.** Banner: thresholds are 90% floor / ~70% for new code; roadmap sections are history.     |
| `design-system-v2-proposal.md`     | The three candidate directions before Nhà Nhỏ           | Historical (marked so in the file).                                                                       |
| `backlog-tinh-nang.md`             | Idea queue for teaching features                        | A wish list from 2026-07-28, not a commitment.                                                            |

## Specs and plans

New work: `docs/superpowers/specs/<date>-<topic>-design.md` and
`docs/superpowers/plans/<date>-<topic>.md`.

Everything under `docs/superpowers/` dated before 2026-11-16, the Vietnamese blueprint set
(`docs/html/`, `docs/md/`) and `docs/ux/` — 231 files — were removed from the tree in D-455. They
are in git history: `git show 0043196f:<path>`, or list them with
`git ls-tree -r --name-only 0043196f docs/superpowers`.

Code comments in `src/` and `prisma/` still name some of those paths. Read them as pointers into
history.
