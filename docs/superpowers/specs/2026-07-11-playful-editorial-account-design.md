# Playful Editorial — Account (phase account/admin, surface 1): design spec

_Epic D-162 / account-admin phase, surface 1 (Account = S5). Companion plan: `docs/superpowers/plans/2026-07-11-playful-editorial-account.md`. Degree = **recompose**. Owner-approved mockup first (artifact `261e3bd9-…`, real Nhà Nhỏ tokens). Follows the student phase S1–S4 (D-169→D-172, all merged to master). Next surface after this = **S6 Admin** (own mockup/spec/plan)._

## Scope

The learner/teacher self-service area at `/account/*` — which is **thin page wrappers** delegating to shared `src/components/Auth/*` sections — plus those sections themselves (the real work). Sub-nav (`AccountNav`): Hồ sơ (`/account`) · Gói & thanh toán (`/account/subscription`, hidden when `flags.billing:false`, D-154) · Liên lạc (`/account/communications`).

Files:

- **Pages (thin):** `account/page.tsx`, `subscription/page.tsx` (only page with a MUI icon + raw Button/Chip), `communications/page.tsx`, `certificates/page.tsx`, `notes/page.tsx`, `notifications/page.tsx`, `components/AccountNav.tsx`, `layout.tsx`.
- **Shared `src/components/Auth/*` (the recompose surface):** `ProfileSection`, `ChangePasswordSection`, `DevicesSection`, `PaymentSection`, `CertificatesSection`, `CourseCommunicationsSection`, `NotificationPreferencesSection`. (5 bear `@mui/icons-material`; raw `Button`/`Chip` across 8 files, 39 occurrences.)
- **Auth screens (login/signup sub-surface):** `LoginForm`, `QrLogin`, `SocialButtons`, `AuthShell` — **fold-in decision:** owner leaned OK on the mockup which recommended a **light fold at the final batch** (icons + `Button`→`ModernButton` only, no layout recompose); confirm at Batch E kickoff.

## Non-negotiable: visual only

These write/auth-critical paths must stay byte-for-byte: profile PATCH + avatar upload (`/api/account/avatar`, 1 MB cap) + `validate()` + Better Auth session refresh; password change; **device revoke + the device-limit gate** (`device_limit` numeric feature, D-…); payment/subscription (proration preview, order history, checkout/VietQR links, `tierExpiresAt`); certificate download; notification-preference toggles. No automated tests on this surface (except the icon batch) → **each batch verified by driving the running app.**

## Design language (unchanged from S1–S4)

Real Nhà Nhỏ tokens; palette unchanged; **light-only** (D-157). Coexistence:

- `@mui/icons-material` → `@/components/icons`.
- `Button` → `ModernButton` (bordered = `buttonVariant="secondary"`; `ghost`; `withArrow`). **Destructive stays MUI `color="error"`** (device revoke).
- `Chip` → `ModernChip` (role/tier/verified badges → `brand`/`straw`/`success`/`neutral`).
- Section header → pine editorial eyebrow + display-face heading (mirrors MyGrades/player). Keep the already-used `ModernTextField`/`ModernDateTimePicker`/`ModernDialog`/`ModernEmptyState`.

## Per-surface recompose (from the approved mockup)

- **ProfileSection:** header banner keeps the avatar; role/tier/email-verified `Chip`s → `ModernChip` (`brand`/`straw`+`CrownIcon` for Ultra/`success`+`CheckCircleIcon` or `warning`+`AlertIcon`); joined `CalendarMonthOutlined` → `CalendarIcon`; avatar upload `Button`+`Upload` → `ModernButton ghost` + `UploadIcon`; save `Button` → `ModernButton primary`. Form grid untouched (already `ModernTextField`/`ModernDateTimePicker`).
- **ChangePasswordSection:** `Button`→`ModernButton`; fields `ModernTextField`; keep submit flow.
- **DevicesSection:** `DevicesOutlined` → new `MonitorIcon` (device tile); current-device `Chip` → `ModernChip brand`; revoke `LogoutOutlined` → new `LogOutIcon` but **kept as MUI `color="error"`** (destructive); device-limit caption + gate untouched.
- **PaymentSection + subscription/page.tsx:** plan card (straw tile + `CrownIcon`/tier), price, renew date; `CreditCardOutlined` → new `CreditCardIcon`; payment-history rows (status `ModernChip success`/`error` + `CheckCircleIcon`); manage/history `Button` → `ModernButton primary`/`secondary`; proration/order/checkout data flow untouched.
- **CertificatesSection:** `EmojiEventsOutlined` → reuse `MedalIcon`; `SchoolOutlined` → `GraduationCapIcon`; `FileDownloadOutlined` → `DownloadIcon`; `KeyboardArrowDown` → `ChevronIcon`; download `Button` → `ModernButton`; keep the earned/in-progress split (reused by My Learning too).
- **CourseCommunicationsSection + NotificationPreferencesSection:** icon swaps + `Button`/`Chip` → `Modern*`; preference toggles untouched.
- **Auth screens (Batch E, if folded):** icons + `Button`→`ModernButton` only.

## New icons (Batch A → `icons.test.tsx` BATCH_L)

`MonitorIcon` (device), `CreditCardIcon`, `LogOutIcon` (sign-out arrow) = **3** → icon set **73 → 76**. Everything else reuses existing (Upload/CheckCircle/Alert/Calendar/GraduationCap/Download/Chevron/Crown/Medal/Trash/Pencil).

## Definition of done (surface)

- All `/account/*` + `Auth/*` section files MUI-icon-free; `Button`/`Chip` → `Modern*`; device revoke keeps MUI `color="error"`.
- Zero behavior change (profile/avatar/password/device-revoke/payment/certificate/prefs verified **live** per batch).
- `npx tsc --noEmit` + lint + prettier green each batch.
- Decision Log (new D-row, D-173) + memory updated after every batch.
