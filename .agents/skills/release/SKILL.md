---
name: release
description: Use when deploying, releasing, tagging a version, merging master into deploy/oracle, or running npm run release:prep. Carries the deploy trigger and the mandatory release order (D-475).
---

# Release (littlehouse-project)

The `deploy/*` branch rules stay in `CLAUDE.md` → Conventions.

**Deploy.** Oracle Cloud (Docker Compose) via GitHub Actions, fired by a **tag matching `*-v*`**
(e.g. `prod-v1.12.0-2026`) or `workflow_dispatch` — **pushing a branch never deploys**. The workflow
SSHes in and runs `deploy/deploy.sh <ref>`, which passes the ref as `NEXT_PUBLIC_APP_VERSION` (the
version in the avatar menu).

**Release order (D-475).** Write the session's Decision Log + memory first, then on `master` run
`npm run release:prep`: it packs memory into `.memory-backup/` and commits the snapshot, so another
machine's `npm run memory:restore` gets it. Then merge `master` → `deploy/oracle`, tag the merge
commit, and push **master + deploy/oracle + the tag** together. Never tag without the pack. This
is the one sanctioned commit made directly on `master` (the work-branch rule in Conventions does not
apply): `release:prep` commits only `.memory-backup/{memory.zip,manifest.json}` by pathspec.

**Before the tag.** Run a clean `npm run build` on `master`. If a file listed in
`scripts/check-layout-guard.ts` changed since the previous tag, run `npm run test:layout` (D-393) —
the `layout-smoke` job after deploy only alarms.

**Migrations are not in the deploy.** `deploy/deploy.sh` applies none. A release that carries a
migration tells the owner to run `npm run db:migrate:deploy`, before or after the deploy as its
Decision Log entry says (a backfill that old code would undo runs after). The release is closed
only when the owner confirms it ran.

**After the push.** Watch the `Deploy to Oracle` run for the tag (`gh run list`): `verify`,
`deploy` and `layout-smoke` must all be green.
