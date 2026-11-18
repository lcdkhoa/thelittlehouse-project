# HANDOFF — start here on a new machine or a new session

> Rewritten 2026-11-16 (D-455). The earlier version was a 2026-07-12 snapshot with continuation
> prompts for work that has since shipped or been dropped; it is in git history
> (`git show 0043196f:docs/HANDOFF.md`). This file holds only what stays true between sessions.
> **Current state lives in `docs/agent-handbook/PROJECT_MEMORY.md` §1**, not here.

## 1. Bring-up

```bash
git clone <origin> && cd thelittlehouse-project
npm ci
cp .env.sample .env.local     # fill in real values — see docs/ENV_SETUP.md
npm run db:generate           # Prisma client types
npm run memory:restore        # Claude Code only: unpack .memory-backup/memory.zip (D-385)
npm run dev                   # http://localhost:3000
```

- `.env.local` points at the **real, shared** database. No command that writes it
  (`db:migrate:deploy`, `db:seed`, `db:backfill:*`) without the owner's go-ahead.
- `npm run build` failing on stale route types ⇒ delete `.next` and rebuild.
- Before leaving a machine: `npm run memory:pack`, then commit.

## 2. Reading order

1. `CLAUDE.md` (Claude Code) or `AGENTS.md` (every other agent) — the rules. Identical content.
2. `docs/agent-handbook/PROJECT_MEMORY.md` — state, owner decisions, environment traps.
3. `docs/learning-platform-redesign.md` — product model and roadmap (the North Star).
4. The topic skill for the layer you will touch: `database`, `rbac`, `auth`, `component-reuse`
   (also `learning-platform`, `entitlements`, `icon-design`, `verify`).
5. The relevant entries of `docs/changelogs.html` — `grep` a `D-###`; never read the whole file.

`docs/README.md` lists every document and how far it can be trusted.

## 3. How work moves

- Claude is the **controller**: writes spec and plan, delegates, verifies, records decisions.
  Product code is written by the implementer (OrcaRouter, otherwise agy). Mechanism:
  `docs/agent-handbook/CONTROLLER.md`; implementer handbook: `docs/agent-handbook/ANTIGRAVITY.md`.
- New specs go in `docs/superpowers/specs/`, plans in `docs/superpowers/plans/`.
- Work happens on a branch cut from `master`. `deploy/*` branches belong to the owner.
- Deploy fires on a tag matching `*-v*` or `workflow_dispatch`; pushing a branch deploys nothing.
- A session with significant changes ends with a Decision Log entry and a memory update.

## 4. Open direction

The owner's stated goal (2026-11-16) is a self-serve white-label platform for teachers and tutoring
centres. It is an intent, not yet a decision. The measured gap is in the North Star §7.2; the only
specified step is hardening wave 1 (`docs/superpowers/specs/2026-11-16-hardening-wave-1-design.md`).
