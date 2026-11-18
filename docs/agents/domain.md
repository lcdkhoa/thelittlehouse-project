# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root (single-context repo).
- **The Decision Log, `docs/changelogs.html`**: this repo's record of decisions (`D-01` onward). It
  replaces `docs/adr/`: there is no ADR directory, and you must not create one. The file is ~100k
  tokens, so never read it whole: `grep` a specific `D-###` or a keyword for the area you work in,
  or read the last ~20 lines for recent entries. Data lives in its `DECISIONS[]` array, one object
  per line.
- **`docs/learning-platform-redesign.md`** (the North Star) and the product-model note at the top
  of `CLAUDE.md` / `AGENTS.md` (Moodle teaching model + Coursera learner skin + SaaS commercials;
  Moodle wins when they disagree).

If `GLOSSARY.md` doesn't exist, **proceed silently**. Don't flag its absence; don't suggest creating
it upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and
`/improve-codebase-architecture`) creates it lazily when terms actually get resolved.

## File structure

```
/
├── GLOSSARY.md            ← created lazily
├── docs/
│   ├── changelogs.html    ← Decision Log (DECISIONS[] array) — the ADR equivalent
│   └── learning-platform-redesign.md
└── src/
```

## Recording a decision

Where a skill says "write an ADR", append a new `D-<n>` object to the end of `DECISIONS[]` in
`docs/changelogs.html` instead, by editing the `];` tail (shape and rules: **Session close-out** in
`CLAUDE.md`). To reverse an old decision, add a replacement entry with `"reverses": true`; never edit
history.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag decision conflicts

If your output contradicts an existing Decision Log entry, surface it explicitly rather than silently overriding:

> _Contradicts D-288 (seats = members of ACTIVE MANAGED classes), but worth reopening because…_
