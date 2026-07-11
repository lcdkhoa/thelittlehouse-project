# Playful Editorial — Account (S5): implementation plan

_Companion to `docs/superpowers/specs/2026-07-11-playful-editorial-account-design.md`. Epic D-162, account/admin phase, surface 1. Degree = recompose (mockup `261e3bd9-…` approved). New D-row = **D-173**._

## Branch

S4 merged to master (`b24cdd4`). S5 runs on a **clean branch `feat/playful-editorial-account`** cut off the merged master (already created). Per the merge-first discipline (owner, S2+S3/S4): PR S5 into master before opening S6 Admin on its own clean branch.

## Process gate

Recompose → mockup approved → code. Batch + checkpoint; commit per batch (`git commit -F <file>` to dodge `@` shell issues); Decision Log (D-173) + memory after every batch; then hand the owner a ready-to-paste next-batch prompt and **stop for their app-drive eyeball.** Auth/payment writes have **no tests** (only the icon batch) → **every batch verified by driving the app.** Never `npm run build` while the dev server runs (`npx tsc --noEmit`).

## Batches (low-risk → high-risk)

### Batch A — new icons

Add `MonitorIcon`, `CreditCardIcon`, `LogOutIcon` on `IconBase` + barrel + `IconName` union + `icons.test.tsx` **BATCH_L**. Bump count **73 → 76**. Verify: icon suite green + tsc/lint.

### Batch B — ProfileSection

Chips → `ModernChip` (role `brand` / tier `straw`+`CrownIcon` / verified `success`+`CheckCircleIcon` or `warning`+`AlertIcon`); joined → `CalendarIcon`; avatar upload → `ModernButton ghost`+`UploadIcon`; save → `ModernButton primary`. **Preserve** `handleSave`/PATCH, `handleAvatarChange` (1 MB cap + session refresh), `validate`, the dirty-sync effect, the form grid (already Modern inputs). Verify: edit name/username/dob/phone/gender → save → snackbar + session refresh; upload avatar (>1 MB rejected).

### Batch C — ChangePasswordSection + DevicesSection

ChangePassword: `Button`→`ModernButton`, keep submit. Devices: `DevicesOutlined`→`MonitorIcon`, current-device `Chip`→`ModernChip brand`, revoke `LogoutOutlined`→`LogOutIcon` **kept MUI `color="error"`**; device-limit caption + gate untouched. Verify: change password; device list renders with current-device chip; revoke a non-current device (confirm the device-limit count updates).

### Batch D — PaymentSection + subscription/page.tsx + CertificatesSection + CourseCommunicationsSection + NotificationPreferencesSection

Payment: plan card (straw + `CrownIcon`), `CreditCardOutlined`→`CreditCardIcon`, history rows (status `ModernChip`), manage/history `ModernButton`; **preserve** proration/order/checkout links + `tierExpiresAt` display. Certificates: `EmojiEventsOutlined`→`MedalIcon`, `SchoolOutlined`→`GraduationCapIcon`, `FileDownloadOutlined`→`DownloadIcon`, `KeyboardArrowDown`→`ChevronIcon`, download `ModernButton`; keep earned/in-progress split (shared with My Learning). Communications + NotificationPreferences: icon/`Button`/`Chip` swaps, toggles untouched. Verify: subscription page (plan + history + manage); certificate download; comms/notification toggles persist.

### Batch E — Login/Signup screens (only if owner folds in)

`LoginForm`/`QrLogin`/`SocialButtons`/`AuthShell`: icons + `Button`→`ModernButton` only, **no layout recompose**. Confirm scope with owner before starting. Verify: login, social buttons, QR-login panel render + submit.

## Shared-primitive note

No new shared primitives expected (icons excepted). `CertificatesSection` is shared with `/my-learning/certificates` — recompose once, benefits both. If a "plan card" or "list row" shell looks worth sharing, propose extraction with owner sign-off — do not fork.

## Definition of done (surface)

- `/account/*` + `Auth/*` MUI-icon-free; `Button`/`Chip` → `Modern*`; device revoke keeps MUI `color="error"`.
- Zero behavior change (profile/avatar/password/device/payment/cert/prefs verified live).
- `npx tsc --noEmit` + lint + prettier green; app-drive per batch (icon batch has unit tests).
- Decision Log (D-173) + memory updated per batch; epic memory "current work" advanced. Then open S6 Admin.
