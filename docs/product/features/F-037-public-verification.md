# F-037 Public Verification

Domain: Certificates
Status: as-is (verified 2026-12-12)

## Summary

Any visitor (signed-out or signed-in) can verify a certificate's authenticity without authentication via `/verify` (`VerifyLookupPage` + `CertificateLookup`) and `/verify/[code]` (`VerifyPage`), both allowlisted as public paths in `src/proxy.ts`. `CertificateLookup` normalizes typed input client-side with `normalizeCertCode` (`src/lib/cert-code-format.ts`) — tolerating lowercase, spaces, missing dashes, missing `LH` prefix, and `I`/`L`→`1` / `O`→`0` typos while rejecting `U` — and navigates to `/verify/{code}`. `VerifyPage` enforces a per-IP rate limit (`verify-cert`, 60/60s via `clientIpFromHeaders(await headers())`; `D-497`, #91) before querying `prisma.certificate.findUnique({ where: { code } })` directly on the server (without calling `normalizeCertCode` — see `OQ-037-1`) and renders one of four states: rate-limited (`verify.rateLimited`, skipping the DB), valid (`studentName`, `courseTitle`, `issuedAt`, optional `issuerName`, `code`), revoked (`studentName`, `courseTitle`, `code` with an error `Chip`, omitting `issuedAt` and `issuerName`), or not found (`code` with a not-found notice, including when a `Course` or `User` deletion has cascade-deleted `Certificate`). Publicly exposing `studentName` on valid and revoked states falls under `docs/legal-compliance.md` R-05 (`OQ-037-3`).

## Roles

| Role          | Access                                                                          |
| ------------- | ------------------------------------------------------------------------------- |
| student       | see S-037-1, S-037-2, S-037-3, S-037-4, S-037-5, S-037-6 (same public view)     |
| teacher-owner | see S-037-1, S-037-2, S-037-3, S-037-4, S-037-5, S-037-6 (same public view)     |
| co-teacher    | see S-037-1, S-037-2, S-037-3, S-037-4, S-037-5, S-037-6 (same public view)     |
| admin         | see S-037-1, S-037-2, S-037-3, S-037-4, S-037-5, S-037-6 (same public view)     |
| teacher       | see S-037-1, S-037-2, S-037-3, S-037-4, S-037-5, S-037-6 (same public view)     |
| anonymous     | see S-037-1, S-037-2, S-037-3, S-037-4, S-037-5, S-037-6 (publicly allowlisted) |

## Rules

- **BR-037-1:** `src/proxy.ts` allowlists `/verify` and `/verify/[code]` (`/^\/verify\/[^/]+$/`) as public paths so unauthenticated visitors scanning a certificate QR code or entering a paper code are never redirected to `/login`.
  Evidence:
  - decision: D-388
  - code: src/proxy.ts#proxy
  - test: src/proxy.test.ts › proxy middleware › public-path allowlist › lets ANYONE check a certificate — that is what the QR on it is for
  - test: src/proxy.test.ts › proxy middleware › public-path allowlist › lets anyone open the code-entry page for a paper certificate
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
- **BR-037-3:** `VerifyPage` (`/verify/[code]`) first enforces `enforceRateLimit("verify-cert:" + clientIpFromHeaders(await headers()), { name: "verify-cert", limit: 60, windowSec: 60 })` (`D-497`, #91): on `RateLimitError` it skips the DB query and renders the not-found card shape with `verify.rateLimited` / `verify.rateLimitedDesc` (rethrows any other error). Otherwise it queries `prisma.certificate.findUnique({ where: { code } })` directly with the raw route `code` parameter (no normalization — see `OQ-037-1`): when missing it shows `verify.notFound`; when `revoked = true` it shows a `verify.revoked` error chip alongside `studentName`, `courseTitle`, and `code`; when valid it shows `verify.valid` alongside `studentName`, `courseTitle`, locale-formatted `issuedAt`, optional `issuerName`, and `code` (all rendered as React text nodes).
  Evidence:
  - decision: D-124
  - decision: D-388
  - code: src/app/verify/[code]/page.tsx#VerifyPage
  - code: src/lib/client-ip.ts#clientIpFromHeaders
  - test: src/app/verify/[code]/page.test.tsx › VerifyPage (/verify/[code]) › renders rate-limited message without querying DB when enforceRateLimit throws RateLimitError
  - test: src/app/verify/[code]/page.test.tsx › VerifyPage (/verify/[code]) › rethrows non-RateLimitError errors from enforceRateLimit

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
Then `VerifyPage` renders the green `verify.valid` chip, `studentName` snapshot, `courseTitle` snapshot, locale-formatted `issuedAt`, optional `issuerName`, and `code`
Evidence:

- code: src/app/verify/[code]/page.tsx#VerifyPage
- test: src/app/verify/[code]/page.test.tsx › VerifyPage (/verify/[code]) › renders valid certificate state

### S-037-3 Visitor sees revoked status for a revoked certificate

Role: anonymous, student, teacher-owner, co-teacher, admin, teacher
Given a `Certificate` with `revoked = true` matching `code`
When any visitor loads `/verify/[code]`
Then `VerifyPage` renders the red `verify.revoked` chip, `studentName`, `courseTitle`, and `code` without `issuedAt` or `issuerName`
Evidence:

- code: src/app/verify/[code]/page.tsx#VerifyPage
- test: src/app/verify/[code]/page.test.tsx › VerifyPage (/verify/[code]) › renders revoked certificate state

### S-037-4 Visitor sees not-found state for an unknown or unnormalized code

Role: anonymous, student, teacher-owner, co-teacher, admin, teacher
Given no `Certificate` matching the exact `code` segment
When any visitor loads `/verify/[code]`
Then `VerifyPage` renders the `verify.notFound` notice and echoes `code`
Evidence:

- code: src/app/verify/[code]/page.tsx#VerifyPage
- test: src/app/verify/[code]/page.test.tsx › VerifyPage (/verify/[code]) › renders not-found when certificate is missing

### S-037-5 Deleted course or user cascades to remove the verification record

Role: anonymous, student, teacher-owner, co-teacher, admin, teacher
Given an issued `Certificate` whose `Course` or `User` is later deleted (`onDelete: Cascade` in `prisma/schema.prisma`)
When any visitor loads `/verify/{code}`
Then the `Certificate` row no longer exists (and its R2 PDF is orphaned), so `VerifyPage` renders `verify.notFound` (no unit test pins this cascade)
Evidence:

- code: src/app/verify/[code]/page.tsx#VerifyPage

### S-037-6 Visitor is rate-limited on /verify/[code]

Role: anonymous, student, teacher-owner, co-teacher, admin, teacher
Given a visitor IP that exceeds 60 requests in 60 seconds (`verify-cert`)
When they load `/verify/[code]`
Then `VerifyPage` catches `RateLimitError`, skips `prisma.certificate.findUnique`, and renders `verify.rateLimited` and `verify.rateLimitedDesc` (`D-497`, #91)
Evidence:

- code: src/app/verify/[code]/page.tsx#VerifyPage
- code: src/lib/client-ip.ts#clientIpFromHeaders
- test: src/app/verify/[code]/page.test.tsx › VerifyPage (/verify/[code]) › renders rate-limited message without querying DB when enforceRateLimit throws RateLimitError
- test: src/app/verify/[code]/page.test.tsx › VerifyPage (/verify/[code]) › rethrows non-RateLimitError errors from enforceRateLimit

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

- **OQ-037-1:** Low-priority UX gap: `D-388` scoped `normalizeCertCode` to `/verify` (`CertificateLookup`), and QR codes embed the canonical `LH-XXXX-XXXX` code, so `VerifyPage` (`/verify/[code]`) queries `prisma.certificate.findUnique({ where: { code } })` with the raw URL parameter; direct URL visits with lowercase or unhyphenated codes (e.g. `/verify/lh7k3d9qx2`) therefore show `verify.notFound`. Tracked in #90.
  Evidence:
  - decision: D-388
  - code: src/app/verify/[code]/page.tsx#VerifyPage
- **OQ-037-3:** `/verify/[code]` publicly displays `Certificate.studentName` (on both valid and revoked states) to any anonymous visitor without a per-learner or parental publication consent toggle, falling under open risk `docs/legal-compliance.md` `R-05` (Luật 91 Đ.24, Luật Trẻ em Đ.33), and `docs/legal-compliance.md` §2.2 data inventory has no entry for public certificate verification. Tracked in #92.
  Evidence:
  - code: src/app/verify/[code]/page.tsx#VerifyPage
