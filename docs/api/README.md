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

- Regenerate all artifacts: `npm run docs:api` (`docs/api/erd/` is generator-owned — the generator deletes any file there that it did not write in the current run; `README.md` and `viewer.html` are preserved).
- Check for drift and spec errors: `npm run docs:check` (regenerates `docs/api`, checks for content drift ignoring CRLF and runs `docs:specs:check`; exits `0` when clean, `1` on drift or spec issues, `2` on generator/git failure; fix: run `npm run docs:api` and commit the result).
- View `openapi.json` locally: `npm run docs:api:view` (binds `127.0.0.1:4010`; **local only — never deploy or expose on production**, as it maps the entire API surface)

## Reading the `Auth` column

| Value | Meaning |
| --- | --- |
| `required` | At least one `enforcesAuth` gate is called unconditionally in the handler body (or top-level `try`, wrapper, or unconditional same-file helper). |
| `conditional` | An `enforcesAuth` gate appears only inside a branch (`if`, ternary, callback). |
| `public` | Annotated in `ROUTE_ANNOTATIONS` as intentionally public. |
| `alternative` | Annotated in `ROUTE_ANNOTATIONS` as authenticated by a non-session mechanism (e.g., webhook signature). |
| `none detected` | No `enforcesAuth` gate was detected at handler-body level. Does **not** prove the route is unauthenticated if auth is delegated to an imported helper. |

## Role & ownership model (`src/lib/auth.ts`)

- **`requirePermission` with `courseId` scope**: allows the course owner or an `ACCEPTED` co-teacher.
- **`requirePermission` with `requireOwner` or `ownerId`**: allows the owner only.
- **`admin` role**: bypasses ownership and tier checks.
- **`student` role**: has only the `read` capability in `ROLE_CAPABILITIES` (write actions are rejected with 403).
- **`required` from `requireAuth`**: means "signed in" only — role and row-level ownership checks happen inside the handler body and appear in the **Checks** column.
- **Inventory, not proof**: this matrix reflects static handler-body analysis only.

## Route annotations

Route annotations live in `ROUTE_ANNOTATIONS` in `scripts/docs/api-guards.ts`. Candidate annotations are proposed from code inspection and approved by the controller/owner before being added.
