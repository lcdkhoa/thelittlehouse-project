# Centralized Feature Management — Design Spec

**Date:** 2026-06-30
**Status:** Approved (brainstorming) → ready for implementation plan
**Scope owner:** Subscription/entitlement system for the Littlehouse course platform
**Builds on:** `docs/superpowers/specs/2026-06-29-subscription-feature-gating-design.md`

---

## 1. Problem & Goal

The existing entitlement system (the 2026-06-29 spec) gates features **boolean-only** — a plan
either has a feature or it doesn't (`PlanFeature.enabled` tick). Two real needs are unmet:

1. **Discoverability / centralization.** Gated capabilities are hard to inventory. Today only
   `rich_editor_math` flows through the central layer; the one quantitative limit that exists
   (`DEVICE_LIMITS = { free: 2, premium: 5, ultra: 10 }`) is **hardcoded in
   `src/lib/device-limit.ts`, outside the system**. There is no single place to read off "what
   are all the paid features and where in the code are they enforced".
2. **Parametric gating.** Conditions differ per tier as **values**, not just on/off — e.g. quiz
   retries free=5 / premium=10, video quality 720p vs 1080p, device count 2/5/10. The current
   boolean matrix cannot express this; the prior spec explicitly punted it ("quantitative limits
   NOT expressed as matrix cells").

**Goal:** Evolve the entitlement system into a **single typed feature catalog** that (a) is the
one source of truth in code for every gated capability, and (b) supports **boolean, numeric, and
enum** values that vary per plan, stored in the DB and admin-editable — while reusing the existing
cache / admin / audit / upgrade-modal infrastructure.

**Locked decisions (from brainstorming):**

| #   | Decision                   | Choice                                                                                                                                |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Value types to support     | **boolean + number + enum** (no free-form JSON)                                                                                       |
| 2   | Where per-tier values live | **DB, admin-editable** (keys + type + default stay in code for type-safety)                                                           |
| 3   | Data model                 | **Approach A** — extend the existing `PlanFeature` matrix into a _typed-value_ matrix (one table), not a separate `PlanLimit` table   |
| 4   | Scope                      | **Phase 1** framework + migrate `device-limit` as proof; **Phase 2** wire concrete gates (candidate list below, user confirms values) |

---

## 2. Architecture overview (5 layers)

```
Layer 1  Code registry      src/configs/features.ts   → SINGLE source of truth: key, type, default, metadata
Layer 2  DB values          Feature.valueType + PlanFeature.value (Approach A, admin-editable)
Layer 3  Typed accessors    server: requireFeature / getLimit / requireWithin / getFeatureValue
                            client: useFeature / useLimit / useFeatureValue
Layer 4  Migration + apply  replace device-limit.ts; add server gates to routes; remove ad-hoc tier reads
Layer 5  Auto display       /pricing + admin matrix render typed values from the catalog
```

The non-negotiable rule that makes the system "centralized": **no code reads `user.tier`
directly and no code gates on a raw string.** Every gate goes through a Layer-3 accessor with a
key from the Layer-1 registry. A `grep` for `FEATURES.` then finds 100% of enforcement sites.

---

## 3. Layer 1 — Code registry (`src/configs/features.ts`)

Replace the keys-only `FEATURES` const with a typed **registry**: each feature declared exactly
once, with its value type, fail-closed default, and light metadata. `FEATURES` (string keys) and
the `FeatureKey` union are _derived_ from it, so existing call sites keep working.

```ts
export type FeatureValueType = "boolean" | "number" | "enum";

interface FeatureDef {
  /** Stable key — mirrored as a Feature.key row in the DB. */
  key: string;
  type: FeatureValueType;
  /** Fail-closed value: used for anonymous users, unknown tier, or missing DB row.
   *  MUST equal the free/baseline value. boolean→false, number→free limit, enum→base option. */
  default: boolean | number | string;
  /** enum only — allowed values (DB value must be one of these). */
  options?: readonly string[];
  /** number only — display unit on /pricing (e.g. "lần", "khóa", "MB"). */
  unit?: string;
  category?: string;
}

export const FEATURE_REGISTRY = {
  rich_editor_math: {
    key: "rich_editor_math",
    type: "boolean",
    default: false,
    category: "authoring",
  },
  device_limit: {
    key: "device_limit",
    type: "number",
    default: 2,
    unit: "thiết bị",
    category: "account",
  },
  // Phase-2 candidates (added when confirmed) — examples:
  // quiz_retries:  { key: "quiz_retries",  type: "number", default: 5, unit: "lần", category: "learning" },
  // video_quality: { key: "video_quality", type: "enum",   default: "720p", options: ["720p","1080p"], category: "learning" },
} as const satisfies Record<string, FeatureDef>;

export const FEATURES = Object.fromEntries(
  Object.values(FEATURE_REGISTRY).map((f) => [f.key.toUpperCase(), f.key]),
) as { [K in keyof typeof FEATURE_REGISTRY as Uppercase<string & K>]: K };

export type FeatureKey = keyof typeof FEATURE_REGISTRY;
```

> **Why a registry, not just DB rows?** The DB is admin-editable runtime data; the registry is the
> compile-time contract. Code references `FEATURES.QUIZ_RETRIES`; TypeScript knows the type and
> the accessor returns the right shape. The registry is also the human-readable index — open one
> file, see every gated capability. Display-only catalog features (no code branch) may still live
> DB-only and need no registry entry, exactly as today.

---

## 4. Layer 2 — DB model (Approach A, schema `littlehouse`)

Extend `Feature` and `PlanFeature` (both already exist, `prisma/schema.prisma:90` / `:106`):

```prisma
model Feature {
  // ...existing fields (key, name, description, icon, category, order, enabled)...
  valueType   String   @default("boolean")  // "boolean" | "number" | "enum" — mirrors registry.type
  enumOptions String[] @default([])          // enum only; admin-editable allowed values
  unit        String?                         // number only; display unit
}

model PlanFeature {
  // ...existing fields (planId, featureId, enabled)...
  value       String?                         // number/enum: per-plan value (string-encoded). boolean: ignored.
}
```

**Migration** is non-destructive (adds nullable columns + a defaulted column) → apply with
`npm run db:migrate` then `npm run db:generate`. No data migration needed; existing boolean rows
keep working (`value` stays null, `valueType` defaults to `"boolean"`).

### Resolution semantics (the core rule)

For a given user `plan` and feature `f`, with cell `row = PlanFeature[plan][f]`:

| `f.valueType` | Resolved value                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------- |
| `boolean`     | `row?.enabled === true` (unchanged from today; `value` ignored)                                            |
| `number`      | if `row?.enabled && row.value != null` → `parseInt(row.value)`; else **registry default**                  |
| `enum`        | if `row?.enabled && row.value != null && options.includes(value)` → `row.value`; else **registry default** |

- Unknown/missing tier or anonymous → resolve against the `free` plan, then registry default.
  Always **fail-closed** to the baseline (= the registry default).
- `Feature.enabled = false` (global soft-disable) → boolean false / number & enum fall to default.

### Admin bypass (most-generous rule)

Admins are trusted; they see the platform at its best tier:

| type    | admin value                                           |
| ------- | ----------------------------------------------------- |
| boolean | `true` if **any** plan enables it (union — unchanged) |
| number  | **max** resolved value across all active plans        |
| enum    | resolved value of the **highest-rank** active plan    |

This avoids ill-defined "Infinity" in count checks while keeping admins unrestricted in practice.

---

## 5. Layer 3 — Typed accessors

### Server — `src/lib/entitlements.ts` (`"server-only"`)

Built on `entitlements-core.ts` pure functions (extended to resolve typed values, not just key
sets). New/updated signatures:

```ts
requireFeature(req, key)            // boolean gate — throws FeatureError(403) when not allowed (existing)
getFeatureValue(req, key): Promise<string>     // enum value for the user's plan
getLimit(req, key): Promise<number>            // numeric value for the user's plan
requireWithin(req, key, current): Promise<void> // throws FeatureError when current >= getLimit(key)
```

- `requireWithin` is the chokepoint for "max N" rules (max courses, retries left, devices). It
  resolves the user's limit and throws `FEATURE_LOCKED` with the limit in the payload, so the
  client modal can say "Gói của bạn tối đa N; nâng cấp để có nhiều hơn".
- `FeatureError` payload gains optional `limit?: number` / `current?: number` for numeric gates.
- The 60s TTL catalog cache and `invalidateEntitlements()` are unchanged; the cached catalog now
  also carries `valueType` / `value` / `options` so resolution stays a pure in-memory step.

### Client — `src/contexts/EntitlementContext.tsx`

The injected `EntitlementSnapshot` gains a `values` map resolved **for the current user**:

```ts
interface EntitlementSnapshot {
  planKey: string;
  isAdmin: boolean;
  values: Record<string, boolean | number | string>; // resolved per the rules above
  catalog: FeatureCatalogEntry[]; // per feature: key, name, valueType, requiredPlanKey (boolean upsell)
}
```

Hooks:

```ts
useFeature(key): { allowed: boolean; requiredPlan: { key; name } | null }  // boolean (existing API kept)
useLimit(key): number               // number features
useFeatureValue(key): string        // enum features
```

`<FeatureGate>`, `openUpgrade`, the `feature-locked` event bridge, and `UpgradeModal` are
unchanged for boolean. For numeric gates the server throws `FEATURE_LOCKED` → same modal appears.

---

## 6. Layer 4 — Migration & application

### Phase 1 (framework + proof) — always in scope

1. Registry (Layer 1), schema + migration + `db:generate` (Layer 2), accessors (Layer 3).
2. **Migrate `device-limit.ts`:** add `device_limit` to the registry + seed (`free:2/premium:5/ultra:10`);
   `src/lib/auth-server.ts` calls `getLimit(... "device_limit")` instead of `deviceLimitForTier`.
   Delete `src/lib/device-limit.ts` once unreferenced. This proves the numeric path end-to-end.
3. Admin matrix (Layer 5) + pricing page render typed values.
4. Remove the hardcoded tier dropdown in `src/app/admin/users/[id]/UserActionsPanel.tsx`
   (`["free","premium"]`) → derive options from active `Plan` rows.
5. `tsx` test script extended for number/enum resolution + admin most-generous rule.

### Phase 2 (apply gates) — candidates; **user confirms which + values**

| key                | type    | suggested free / premium / ultra | enforcement site                                | notes                                                 |
| ------------------ | ------- | -------------------------------- | ----------------------------------------------- | ----------------------------------------------------- |
| `quiz_retries`     | number  | 5 / 10 / ∞\*                     | quiz-attempt API (new logic)                    | the explicit example; \*use a large int, not Infinity |
| `upload_size_mb`   | number  | 2 / 5 / 10                       | avatar / discussion-image / docx-import routes  | today global 1/2/5 MB, not tiered                     |
| `max_courses`      | number  | 3 / 20 / 100                     | course-create API (teacher) via `requireWithin` | not currently capped                                  |
| `video_quality`    | enum    | 720p / 1080p / 1080p             | course player                                   | needs player support                                  |
| `priority_support` | boolean | – / – / ✓                        | display-only (pricing)                          | no code branch                                        |

> These are **proposals**. Phase-2 work is gated on the user ticking which to build and setting
> the real numbers; each new gate adds a registry entry + a seed row + one accessor call.

---

## 7. Layer 5 — Admin UI & pricing display

### Admin matrix — `src/app/admin/plans/PlansManager.tsx`

The matrix cell becomes **type-aware** (currently always a `Checkbox`, `PlansManager.tsx:208`):

- `boolean` → `Checkbox` (unchanged; writes `enabled`).
- `number` → small number `TextField`; empty = inherit default. Writes `{ value, enabled: value!=null }`.
- `enum` → `Select` of `Feature.enumOptions`; empty = inherit default.

`FeatureFormDialog` gains `valueType` (select), `enumOptions` (chips, enum only), `unit` (number only).
The `PUT /api/admin/plan-features` route + `planFeatureSetSchema` accept an optional `value` and
validate it against the feature's `valueType` (number parses; enum ∈ options). All still go through
`requireAdmin` + `invalidateEntitlements()` + `AdminAuditLog`.

### Pricing page — `src/app/pricing`

The comparison matrix renders per `valueType`: boolean → ✓/–; number → `"{value} {unit}"`
(e.g. "10 lần"); enum → the value ("1080p"). Driven entirely by the catalog, so adding a feature
in admin automatically appears on `/pricing`.

---

## 8. Validation, conventions, edge cases

- **Zod** (`src/lib/validation.ts`): extend `featureCreateSchema`/`featureUpdateSchema` with
  `valueType`, `enumOptions`, `unit`; extend `planFeatureSetSchema` with optional `value`.
  A feature's `valueType` should match its registry entry (warn on mismatch in the test script).
- **Convention (enforced by review, optionally ESLint):**
  - Never read `user.tier` outside `src/lib/entitlements*.ts` / auth resolution.
  - Never gate on a raw string — always `FEATURES.X` / `FEATURE_REGISTRY`.
- **Fail-closed:** any resolution failure (missing row, bad parse, unknown tier, disabled feature)
  → registry default = free baseline.
- **i18n:** all new UI strings (admin inputs, pricing value labels, upgrade-modal limit copy) added
  to both `vi` and `en` catalogs per the project's hard i18n rule.

---

## 9. Testing

- No test runner; keep `npm run lint` + `npm run build` green.
- Extend `scripts/test-entitlements.ts`: number resolution (override vs default), enum resolution
  (valid/invalid value → default), admin most-generous rule (max number / top-rank enum / boolean
  union), anonymous & unknown-tier fallback, globally-disabled feature, and `requireWithin`
  boundary (current == limit throws, current < limit passes).

---

## 10. Documentation updates (part of this work)

- Update the 2026-06-29 spec's note that quantitative limits are out of scope → point here.
- `CLAUDE.md` "Subscription / entitlements" section: document typed values + the new accessors.
- Decision Log entry in `docs/learning-platform-redesign.md`.
