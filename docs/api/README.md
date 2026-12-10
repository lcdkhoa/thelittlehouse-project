# Little House Backend Reference Docs (Layer B)

Generated from source code only by `npm run docs:api`.

> **Limit:** Static, handler-body level analysis. Helpers imported from other modules are not followed. This is an inventory, not proof of authorization.

## Files in this directory

| File | Description |
| --- | --- |
| `permission-matrix.md` | Human-readable permission matrix grouped by first path segment |
| `permission-matrix.json` | Machine-readable permission matrix (used by Layer A/C) |
| `erd/index.md` | Index of business domains and model counts |
| `erd/<domain>.md` | Mermaid `erDiagram`, cross-domain relation list, and field tables per domain |
| `openapi.json` | OpenAPI 3.1 specification enriched with `x-lh-auth`, `x-lh-gates`, `x-lh-checks`, and error envelope |
| `gaps.md` | Inventory of handlers without detected auth gates, conditional auth, missing schemas, and OpenAPI diagnostics |
| `viewer.html` | Local-only Scalar API Reference viewer |

- `/api/auth/*` — provided by Better Auth, see [docs/auth.md](../auth.md).

## Commands

- Regenerate all artifacts: `npm run docs:api`
- View `openapi.json` locally: `npm run docs:api:view` (binds `127.0.0.1:4010`; **local only — never deploy or expose on production**, as it maps the entire API surface)

## Reading the `Auth` column

| Value | Meaning |
| --- | --- |
| `required` | At least one `enforcesAuth` gate is called unconditionally in the handler body (or top-level `try`, wrapper, or unconditional same-file helper). |
| `conditional` | An `enforcesAuth` gate appears only inside a branch (`if`, ternary, callback). |
| `public` | Annotated in `ROUTE_ANNOTATIONS` as intentionally public. |
| `alternative` | Annotated in `ROUTE_ANNOTATIONS` as authenticated by a non-session mechanism (e.g., webhook signature). |
| `none detected` | No `enforcesAuth` gate was detected at handler-body level. Does **not** prove the route is unauthenticated if auth is delegated to an imported helper. |

## Route annotations

Route annotations live in `ROUTE_ANNOTATIONS` in `scripts/docs/api-guards.ts`. Candidate annotations are proposed from code inspection and approved by the controller/owner before being added.
