# F-037 Public Verification

Domain: Certificates
Status: as-is (verified 2026-12-12)

## Summary

Any visitor (signed-out or signed-in) can verify a certificate's authenticity without authentication via `/verify` (`VerifyLookupPage` + `CertificateLookup`) and `/verify/[code]` (`VerifyPage`), both allowlisted as public paths in `src/proxy.ts`. `CertificateLookup` normalizes typed input client-side with `normalizeCertCode` (`src/lib/cert-code-format.ts`) — tolerating lowercase, spaces, missing dashes, missing `LH` prefix, and `I`/`L`→`1` / `O`→`0` typos while rejecting `U` — and navigates to `/verify/{code}`. `VerifyPage` queries `prisma.certificate.findUnique({ where: { code } })` directly on the server (without calling `normalizeCertCode` and with no rate limit — see `OQ-037-1`, `OQ-037-2`) and renders one of three states: valid (`studentName`, `courseTitle`, `issuedAt`, optional `issuerName`, `code`), revoked (`studentName`, `courseTitle`, `code` with an error `Chip`, omitting `issuedAt` and `issuerName`), or not found (`code` with a not-found notice). Publicly exposing `studentName` without per-learner consent is tracked under `docs/legal-compliance.md` R-05 (`OQ-037-3`).

## Roles

| Role          | Access                                                        |
| ------------- | ------------------------------------------------------------- |
| student       | see S-037-1, S-037-2, S-037-3, S-037-4 (same public view)     |
| teacher-owner | see S-037-1, S-037-2, S-037-3, S-037-4 (same public view)     |
| co-teacher    | see S-037-1, S-037-2, S-037-3, S-037-4 (same public view)     |
| admin         | see S-037-1, S-037-2, S-037-3, S-037-4 (same public view)     |
| teacher       | see S-037-1, S-037-2, S-037-3, S-037-4 (same public view)     |
| anonymous     | see S-037-1, S-037-2, S-037-3, S-037-4 (publicly allowlisted) |

## Rules

- **BR-037-1:** `src/proxy.ts` allowlists `/verify` and `/verify/[code]` (`/^\/verify\/[^/]+$/`) as public paths so unauthenticated visitors scanning a certificate QR code are never redirected to `/login`.
  Evidence:
  - decision: D-388
  - code: src/proxy.ts#proxy
- **BR-037-2:** `CertificateLookup` on `/verify` normalizes user input via `normalizeCertCode` (`src/lib/cert-code-format.ts`): it uppercases, strips whitespace and hyphens, repairs `I`/`L`→`1` and `O`→`0`, strips a leading `LH` or `1H` prefix only when the cleaned length is 10, validates 8 characters in the 32-char `ALPHABET` (excluding `I`, `L`, `O`, `U`), and formats as `LH-XXXX-XXXX`; invalid or empty submits keep the button enabled, set field error + focus the input, and clear the error as soon as the input becomes valid.
  Evidence:
  - decision: D-388
  - code: src/lib/cert-code-format.ts#normalizeCertCode
  - code: src/app/verify/CertificateLookup.tsx#CertificateLookup
  - test: src/lib/cert-code.test.ts › normalizeCertCode › repairs the glyphs Crockford base32 leaves out
  - test: src/lib/cert-code.test.ts › normalizeCertCode › does not eat the first block when it happens to start like the prefix
  - test: src/app/verify/CertificateLookup.test.tsx › CertificateLookup › accepts the code the way people actually type it
  - test: src/app/verify/CertificateLookup.test.tsx › CertificateLookup › never disables the submit button — a disabled button hides which field is wrong
  - test: src/app/verify/CertificateLookup.test.tsx › CertificateLookup › clears the error as soon as the code becomes valid again
- **BR-037-3:** `VerifyPage` (`/verify/[code]`) queries `prisma.certificate.findUnique({ where: { code } })` directly with the raw route `code` parameter (no normalization and no rate limit — see `OQ-037-1`, `OQ-037-2`): when missing it shows `verify.notFound`; when `revoked = true` it shows a `verify.revoked` error chip alongside `studentName`, `courseTitle`, and `code`; when valid it shows `verify.valid` alongside `studentName`, `courseTitle`, locale-formatted `issuedAt`, optional `issuerName`, and `code` (all rendered as React text nodes).
  Evidence:
  - decision: D-124
  - decision: D-388
  - code: src/app/verify/[code]/page.tsx#VerifyPage

## Scenarios

### S-037-1 Visitor looks up a certificate code on /verify

Role: anonymous, student, teacher-owner, co-teacher, admin, teacher
Given `CertificateLookup` mounted on `/verify` (`VerifyLookupPage`)
When the visitor types a valid code (including lowercase, missing hyphens, missing `LH` prefix, or `I`/`L`/`O` typos) and submits
Then `normalizeCertCode` formats it as `LH-XXXX-XXXX` and navigates to `/verify/LH-XXXX-XXXX` (while invalid/empty input focuses the field with an inline error)
Evidence:

- code: src/app/verify/page.tsx#VerifyLookupPage
- code: src/app/verify/CertificateLookup.tsx#CertificateLookup
- code: src/lib/cert-code-format.ts#normalizeCertCode
- test: src/app/verify/CertificateLookup.test.tsx › CertificateLookup › sends a well-formed code straight to the result page
- test: src/app/verify/CertificateLookup.test.tsx › CertificateLookup › accepts the code the way people actually type it
- test: src/app/verify/CertificateLookup.test.tsx › CertificateLookup › shows the error under the field and goes nowhere when the code is wrong

### S-037-2 Visitor verifies a valid certificate at /verify/[code]

Role: anonymous, student, teacher-owner, co-teacher, admin, teacher
Given a non-revoked `Certificate` matching the exact `code` segment
When any visitor loads `/verify/[code]`
Then `VerifyPage` renders the green `verify.valid` chip, `studentName` snapshot, `courseTitle` snapshot, locale-formatted `issuedAt`, optional `issuerName`, and `code` (no unit test pins `VerifyPage`)
Evidence:

- code: src/app/verify/[code]/page.tsx#VerifyPage

### S-037-3 Visitor sees revoked status for a revoked certificate

Role: anonymous, student, teacher-owner, co-teacher, admin, teacher
Given a `Certificate` with `revoked = true` matching `code`
When any visitor loads `/verify/[code]`
Then `VerifyPage` renders the red `verify.revoked` chip, `studentName`, `courseTitle`, and `code` without `issuedAt` or `issuerName` (no unit test pins `VerifyPage`)
Evidence:

- code: src/app/verify/[code]/page.tsx#VerifyPage

### S-037-4 Visitor sees not-found state for an unknown or unnormalized code

Role: anonymous, student, teacher-owner, co-teacher, admin, teacher
Given no `Certificate` matching the exact `code` segment
When any visitor loads `/verify/[code]`
Then `VerifyPage` renders the `verify.notFound` notice and echoes `code` (no unit test pins `VerifyPage`)
Evidence:

- code: src/app/verify/[code]/page.tsx#VerifyPage

## Endpoints

None — server-rendered pages (`/verify`, `/verify/[code]`) query Prisma directly with no `/api/*` route.

## UI surfaces

- **anonymous, student, teacher-owner, co-teacher, admin, teacher:** `/verify` (`VerifyLookupPage`) mounts `CertificateLookup`; `/verify/[code]` (`VerifyPage`) renders the verification card with valid / revoked / not-found state.
  Evidence:
  - code: src/app/verify/page.tsx#VerifyLookupPage
  - code: src/app/verify/CertificateLookup.tsx#CertificateLookup
  - code: src/app/verify/[code]/page.tsx#VerifyPage

## Data

- `Certificate`

## Open questions

- **OQ-037-1:** `VerifyPage` (`/verify/[code]`) queries `prisma.certificate.findUnique({ where: { code } })` with the raw URL parameter instead of calling `normalizeCertCode`, contradicting `D-388`'s tolerance for lowercase or unhyphenated codes when someone visits `/verify/lh7k3d9qx2` directly.
  Evidence:
  - decision: D-388
  - code: src/app/verify/[code]/page.tsx#VerifyPage
- **OQ-037-2:** Neither `/verify` nor `/verify/[code]` enforces a rate limit (`enforceRateLimit` with `clientIp(req)`), contradicting the `rbac` skill rule requiring rate limits on unauthenticated endpoints.
  Evidence:
  - code: src/app/verify/[code]/page.tsx#VerifyPage
- **OQ-037-3:** `/verify/[code]` publicly displays `Certificate.studentName` to any anonymous visitor without a per-learner (or parental, for minors) publication consent toggle, contradicting `docs/legal-compliance.md` `R-05` (Luật 91 Đ.24, Luật Trẻ em Đ.33).
  Evidence:
  - code: src/app/verify/[code]/page.tsx#VerifyPage
