# Vá hậu-review D-471 (D-472) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (hoặc
> subagent-driven-development) để làm từng task. Bước dùng checkbox (`- [ ]`).
> Repo này: implementer đọc `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` trước Task 0 (D-420).

**Goal:** Đóng mọi mục còn treo sau review D-471: ân hạn kết thúc cuối ngày giờ VN, demo đúng 14 ngày,
huỷ đơn treo gói thấp, 4 bề mặt UI hiện đúng ở ân hạn, cron bền hơn + lọc người nhận, email `EXPIRED`
chỉ báo trạng thái, checkout chặn Free, điều khoản thêm điều ân hạn.

**Spec:** `docs/superpowers/specs/2026-11-27-subscription-grace-followups-design.md` (nguồn chuẩn cho
**cái gì**; đọc hết trước Task 0). Spec gốc D-471 đọc để hiểu bối cảnh. Số dòng trong plan là tham chiếu
ngày 2026-11-27 — đối chiếu lại trước khi sửa.

**Tech Stack:** Next.js 16, Prisma 7, MUI 9, Vitest + Testing Library.

## Global Constraints

- Skill nạp trước khi sửa vùng tương ứng (`.agents/skills/<name>/SKILL.md`): `entitlements`, `database`
  (truy vấn Prisma), `rbac` (route), `component-reuse` (UI), `legal-compliance` (điều khoản, email).
- Nhánh `fix/subscription-grace-followups` (đã tạo từ `master`). `git branch --show-current` trước mỗi
  commit. FIX_BASE = commit spec+plan.
- **Không migration, không đổi `prisma/schema.prisma`.**
- Mọi chữ mới vào **cả** `src/i18n/messages/vi.ts` và `en.ts`; tiếng Việt dùng "học sinh", không "học
  viên" (`check-i18n`, D-433). Điều khoản thì sửa trong `src/components/Legal/content.ts` (vi + en).
- Test mới / sửa bug: thấy **đỏ** trước rồi mới xanh; ghi lệnh + số đỏ vào báo cáo. Test theo **hành
  vi** (payload, chữ người dùng thấy, bản ghi DB được ghi), không chỉ assert mock được gọi. Không hạ
  `coverage-baseline.json`; coverage nhánh code mới ≥ 70%.
- Không log email thô; lỗi chỉ qua `reportError(err, { source, route, userId })`.
- Không đọc/in `.env*`. Không lệnh ghi DB (`db:migrate:deploy`, `db:push`, seed, script ghi DB). Không
  merge/push/tag, không đụng `deploy/*`, không `npm run format` (chỉ `npx prettier --write <file đã
sửa>`), không `next dev`. **Không** sửa `docs/changelogs.html` (controller ghi D-472).
- Không sửa file trong `scripts/check-layout-guard.ts`.
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** trailer `Co-Authored-By`; message tiếng Việt,
  tiền tố `fix(subscription)` / `feat(...)` / `test` / `docs`, đuôi `(D-472)`. Commit nhiều dòng bằng
  `git commit -F <file>` và luôn kèm `-- <pathspec>` hoặc `git add` đúng file.
- Cổng mỗi task: `npx tsc --noEmit -p .`, `npm run lint`, `npx vitest run <các file test đã đụng>`.

## Review Focus (controller sẽ soi)

1. Bất biến `subscriptionPhase === "free"` ⇔ `tierExpiresAt < graceCutoff(now)` — test ở 23:59:59.999 và
   00:00:00.000 giờ VN, và ở `expiresAt` có giờ khác nhau (00:30, 12:00, 23:30 giờ VN).
2. Không còn chỗ nào dùng `addDays(now, -GRACE_DAYS)` (`git grep -n "GRACE_DAYS" -- src`).
3. Nhánh demo trong `expireDueSubscriptions`: `updateMany` lặp lại **đúng** điều kiện của `findMany`.
4. Huỷ đơn chỉ đụng đơn PENDING, cùng user, rank thấp hơn — trong cùng transaction với việc áp đơn.
5. Lọc admin / billing-off / banned chỉ chặn **thông báo + email**, không chặn **hạ gói**.

---

### Task 0: Chuẩn bị

- [ ] Đọc `ANTIGRAVITY.md`, `PROJECT_MEMORY.md`, spec, plan này.
- [ ] `git status` sạch, `git branch --show-current` = `fix/subscription-grace-followups`.
- [ ] Chạy mốc: `npx vitest run src/lib/subscription-core.test.ts src/lib/subscription.test.ts
src/lib/subscription-reminders.test.ts` — ghi số test xanh.

### Task 1: Lõi thuần — giờ cắt ân hạn cuối ngày VN (spec §2)

**Files:** `src/lib/subscription-core.ts`, `src/lib/subscription-core.test.ts`.

- [ ] Test đỏ trước, trong `subscription-core.test.ts`:
  - `graceEndsAt(new Date("2026-12-01T05:00:00Z"))` (12:00 giờ VN) = `2026-12-08T16:59:59.999Z`.
  - `expiresAt` = `2026-11-30T17:30:00Z` (00:30 giờ VN 01/12) ⇒ cùng kết quả `2026-12-08T16:59:59.999Z`.
  - `expiresAt` = `2026-12-01T16:30:00Z` (23:30 giờ VN 01/12) ⇒ `2026-12-08T16:59:59.999Z`.
  - `subscriptionPhase("ultra", e, graceEnd)` = `"grace"`; `+1ms` = `"free"`.
  - `graceCutoff(now)` = `addDays(vnDayStart(now), -7)`; vòng lặp bất biến: với các `e` trên và `now` ở
    `graceEnd`, `graceEnd + 1ms`, `e`, `e - 1ms` ⇒ `(phase === "free") === (e < graceCutoff(now))`.
  - `reminderStageFor(e, now)`: `now` = 09:00 giờ VN ngày 08/12 ⇒ `"GRACE_LAST"`; 09:00 ngày 07/12 ⇒
    `"GRACE_START"`; `graceEnd + 1ms` ⇒ `null`.
- [ ] Sửa `graceEndsAt` = `new Date(vnDayStart(addDays(expiresAt, GRACE_DAYS + 1)).getTime() - 1)`
      (import `vnDayStart` từ `@/utils/format`; file đó không `server-only`).
- [ ] Thêm `export function graceCutoff(now: Date): Date`.
- [ ] `subscriptionPhase`: nhánh grace dùng `nowMs <= graceEndsAt(expiresAt).getTime()`.
- [ ] `reminderStageFor`: `graceLeft = graceEndsAt(expiresAt).getTime() + 1 - now.getTime()`.
- [ ] Sửa fixture test cũ nào đỏ vì luật mới — mỗi fixture ghi lý do trong báo cáo (không sửa assertion
      để "cho xanh" nếu hành vi đúng là phải khác).
- [ ] Cổng + commit `fix(subscription): ân hạn kết thúc cuối ngày giờ VN, graceCutoff dùng chung (D-472)`.

### Task 2: Mốc DB dùng `graceCutoff` + demo không ân hạn trong cron (spec §2, §3)

**Files:** `src/lib/subscription.ts` (`expireDueSubscriptions`), `src/lib/subscription-reminders.ts`
(`sendExpiryReminders`), `src/lib/admin-overview.ts`, các `.test.ts` tương ứng.

- [ ] Test đỏ trước:
  - `expireDueSubscriptions`: `where` của `findMany` và `updateMany` là
    `{ tier: { not: "free" }, OR: [{ tierExpiresAt: { lt: graceCutoff(now) } }, { isDemo: true,
tierExpiresAt: { lt: now } }] }` (hoặc tương đương — test assert theo **hành vi**: dùng các user giả
    ở biên, kiểm user nào bị hạ).
  - Demo hết hạn 1 giờ trước ⇒ bị hạ, event `EXPIRE` được tạo, **không** `notification.create`, không
    email.
  - User thường hết hạn 7 ngày + 1 giờ trước nhưng `graceEnd` chưa qua (cùng ngày VN) ⇒ **không** bị hạ.
  - `sendExpiryReminders`: cửa sổ `tierExpiresAt: { gte: graceCutoff(now), lte: addDays(now, 7) }`; demo
    ở phase grace ⇒ không nhắc (cả in-app); demo ở T3 ⇒ vẫn nhắc in-app.
  - `admin-overview`: cutoff `paidPastExpiry` dùng `graceCutoff` (dời thêm `paidPastExpiryDays`).
- [ ] Sửa code theo test. `git grep -n "GRACE_DAYS" -- src` không còn `addDays(now, -GRACE_DAYS)`.
- [ ] Cổng + commit `fix(subscription): cron dùng graceCutoff, demo hạ ngay khi hết hạn (D-472)`.

### Task 3: Lọc người nhận + cron bền hơn (spec §6)

**Files:** `src/lib/subscription-reminders.ts`, `src/lib/subscription.ts`,
`src/app/api/cron/subscriptions/route.ts`, test tương ứng.

- [ ] Test đỏ trước:
  - `role: "admin"` có gói sắp hết ⇒ không thông báo, không email; khi hết ân hạn ⇒ vẫn bị hạ trong DB
    nhưng không thông báo `EXPIRED`, không email.
  - User có `brandId` của brand `flags.billing: false` ⇒ như admin. (Registry chỉ có `nha-nho` ⇒ mock
    `getBrand` trả brand có `flags.billing: false`.)
  - `banned: true` hết ân hạn ⇒ hạ trong DB, không thông báo `EXPIRED`.
  - `loadExpiryContext` ném lỗi ⇒ `reportError` được gọi, vòng lặp vẫn chạy với mặc định
    (`ctaUrl = renewalPath(tier, null)`), số đếm đúng.
  - Route: `expireDueSubscriptions` ném ⇒ `sendExpiryReminders` vẫn được gọi; HTTP 500, body có
    `reminderCount`. Cả hai xong ⇒ 200 như cũ.
- [ ] Một hàm thuần chung (vd. `shouldNotifyExpiry(user)` trong `subscription-reminders.ts`) quyết định
      "có gửi thông báo/email không": `!banned && role !== "admin" && getBrand(brandId).flags.billing`.
      `EXPIRY_RECIPIENT_SELECT` thêm field còn thiếu (`brandId`, `role`, `banned` nếu chưa có).
- [ ] Cổng + commit `fix(subscription): cron lọc admin/billing-off/banned, bước lỗi không chặn bước kia (D-472)`.

### Task 4: Email — `EXPIRED` chỉ báo trạng thái, câu cuối theo mốc, host brand (spec §7)

**Files:** `src/lib/email/templates.ts`, `src/lib/subscription-reminder-copy.ts` (nếu cần),
`src/lib/subscription-reminders.ts` (`deliverExpiryEmail`), `vi.ts`, `en.ts`, test.

- [ ] Test đỏ trước (`templates.test.ts`): stage `EXPIRED` ⇒ html **không** chứa "Gia hạn gói", không
      chứa câu `usage`, không chứa "Gia hạn bất kỳ lúc nào"; có nút "Xem gói của bạn" với
      `url` kết thúc `/account/subscription`; câu cuối "gói dịch vụ trả phí của tài khoản vừa kết thúc".
      Stage `T3` ⇒ vẫn có "Gia hạn gói" + câu cuối "đang có gói dịch vụ trả phí".
- [ ] Test đỏ (`subscription-reminders.test.ts`): brand có `hostnames: ["x.example"]` ⇒ link bắt đầu
      `https://x.example/`; brand không hostname ⇒ dùng `NEXT_PUBLIC_APP_URL`. `EXPIRED` ⇒ url là
      `/account/subscription`, không phải `renewPath`.
- [ ] Khoá i18n mới: `notifications.expiry.expiredEmailBody`, `expiredEmailCta`, `footerActive`,
      `footerEnded` (vi + en; nội dung vi theo spec §7).
- [ ] Cổng (+ `npm run test:i18n`) + commit `fix(email): thư EXPIRED chỉ báo trạng thái, câu cuối theo mốc (D-472)`.

### Task 5: Demo — trạng thái không hứa ân hạn + hook đăng nhập (spec §3)

**Files:** `src/lib/demo-accounts.ts`, `src/lib/subscription.ts` (`getSubscriptionStatus`),
`src/lib/account-ticket.ts`, `src/app/teach/components/today/SubscriptionBanner.tsx`,
`src/app/account/components/PlanTicket.tsx`, `src/app/account/components/ProfileTicket.tsx`, `vi.ts`,
`en.ts`, test tương ứng.

- [ ] Test đỏ trước:
  - `demoTeacherTierPatch`: `tierExpiresAt` = now − 2 ngày, tier `ultra` ⇒ patch có
    `tierStartedAt: now` và `tierExpiresAt: now + 14d`. Đang active còn 3 ngày ⇒ chỉ dời `tierExpiresAt`
    (giữ hành vi cũ). Active còn 20 ngày ⇒ `null`.
  - `getSubscriptionStatus` / `getAccountTicketData` với `isDemo: true` ở phase grace ⇒
    `graceEndsAt: null`; user thường ⇒ có `graceEndsAt`.
  - `SubscriptionBanner` và `PlanTicket` ở `phase: "grace"`, `graceEndsAt: null` ⇒ hiện câu "sẽ chuyển
    về Free trong vòng 24 giờ" và **không** chứa "đến hết".
- [ ] `demoTeacherTierPatch` dùng `subscriptionPhase(...) === "active"` thay `effectiveTier`.
- [ ] Hai loader select thêm `isDemo`; khoá i18n mới cho câu demo (vi + en).
- [ ] Cổng + commit `fix(demo): giáo viên demo đúng 14 ngày, không hứa ân hạn (D-472)`.

### Task 6: Huỷ đơn treo gói thấp + checkout chặn Free (spec §4, §8)

**Files:** `src/lib/subscription.ts` (`applySubscriptionForOrder`), `src/app/api/payments/checkout/route.ts`,
test tương ứng.

- [ ] Test đỏ trước:
  - Áp đơn `ultra` cho user X ⇒ `tx.order.updateMany` với `where: { userId: X, status: "PENDING", id:
{ not: order.id }, planKey: { in: [<các planKey rank thấp hơn ultra>] } }` → `status: "CANCELED"`.
    Test hành vi: đơn Premium PENDING của X ⇒ CANCELED; đơn Ultra PENDING khác của X ⇒ giữ PENDING; đơn
    của Y ⇒ không đổi; đơn Free/không rank không bị liệt kê sai.
  - Áp đơn `premium` khi không có đơn treo ⇒ không lỗi.
  - Checkout `planKey: "free"` (mock có `PlanPrice` giá 0) ⇒ 400 `INVALID_PLAN`, `order.create` không
    chạy. `price.amount <= 0` ⇒ 400.
- [ ] Code: danh sách planKey thấp hơn = `Object.keys(ranks).filter(k => ranks[k] < ranks[result.tier])`.
      Checkout: sau khi có `price`, `if (planKey === "free" || price.amount <= 0) return jsonError(400,
"INVALID_PLAN")`.
- [ ] Cổng + commit `fix(payments): huỷ đơn treo gói thấp khi áp đơn, checkout chặn gói Free (D-472)`.

### Task 7: UI ở ân hạn — `/pricing`, `ProfileTicket`, `/upgrade`, admin (spec §5)

**Files:** `src/app/pricing/page.tsx`, `src/app/pricing/PricingTable.tsx`, `ProfileTicket.tsx`,
`src/app/upgrade/page.tsx`, `src/app/upgrade/UpgradeForm.tsx`,
`src/app/admin/users/[id]/UserActionsPanel.tsx`, `vi.ts`, `en.ts`, test tương ứng.

- [ ] Nạp `component-reuse`. Không tạo component mới; chú thích dùng `Typography variant="caption"` như
      chỗ lân cận; nút disabled dùng `Button` sẵn có trong `PricingTable`.
- [ ] Test đỏ trước (mỗi bề mặt một test `grace` + một test `active` chứng minh active không đổi):
  - `PricingTable` grace: nút Free `disabled` với chữ "Tự chuyển về Free sau {graceEnd}"; gói hiện tại
    "Gia hạn · ân hạn đến hết {graceEnd}"; gói trả phí thấp hơn "Chuyển sang gói này".
  - `ProfileTicket` grace: "Ân hạn đến hết {graceEnd}", không còn "Gia hạn {ngày đã qua}".
  - `/upgrade` page: grace + cùng gói ⇒ preview có `renewFromExpiry: true`, `fromDate` = hạn cũ;
    `UpgradeForm` hiện `{hạn cũ} → {hạn mới}` và "Cộng tiếp từ hạn cũ {hạn cũ}". Mua gói khác ⇒ như cũ.
  - `UserActionsPanel`: user grace, chọn đúng tier hiện tại ⇒ có chú thích; chọn tier khác ⇒ không.
- [ ] Code theo test; `pricing/page.tsx` truyền `currentPhase` + `graceEndsAt` (dùng `subscriptionPhase`
      / `graceEndsAt` của lõi).
- [ ] Cổng (+ `npm run test:i18n`, `npm run test:input-labels`) + commit
      `fix(ui): pricing, account, upgrade, admin hiện đúng khi ân hạn (D-472)`.

### Task 8: Điều khoản + sổ pháp lý (spec §9)

**Files:** `src/components/Legal/content.ts`, `src/components/Legal/content.test.ts`,
`docs/legal-compliance.md` (+ bản html sinh ra).

- [ ] Nạp `legal-compliance`.
- [ ] Test đỏ trước (`content.test.ts`): điều "Gói dịch vụ…" bản vi chứa "ân hạn" và "ngày thứ 7"; bản en
      chứa "grace period"; số đoạn hai bản bằng nhau; `LEGAL_EFFECTIVE_DATE` khác `"2026-08-15"`.
- [ ] Thêm đoạn theo spec §9 (vi nguyên văn; en dịch sát). `LEGAL_EFFECTIVE_DATE` = ngày commit
      (`YYYY-MM-DD`).
- [ ] `docs/legal-compliance.md`: §5, §6 (R-09 ghi thêm ca D-472, giữ trạng thái mở), §7 (2 câu hỏi luật
      sư ở đầu spec), §9 (dòng lịch sử D-472). Rồi `node .claude/skills/legal-compliance/build-html.mjs`.
- [ ] Cổng + commit `docs(legal): điều khoản thêm ân hạn 7 ngày, sổ pháp lý D-472`.

### Task 9: Cổng cuối + báo cáo

- [ ] `npm run lint`; xoá `.next/dev/types` rồi `npx tsc --noEmit -p .`; `npm run test:i18n`;
      `npm run test:input-labels`; `npm run test:features`; `npm run test:new-files`;
      `npm run test:layout-guard`; `npx vitest run` toàn repo (ghi số; đỏ có sẵn đã biết:
      `no-hardcoded-brand.test.ts` trên Windows CRLF, timeout tải song song — chạy riêng để chứng minh);
      `npm run build` (hoàn tác `next-env.d.ts` nếu build chạm).
- [ ] Coverage nhánh các file đã sửa (`--coverage.include`).
- [ ] Báo cáo: commit list (`git log --oneline FIX_BASE..HEAD`), bảng cổng có số đo thật, số đỏ-trước của
      từng task, fixture cũ đã sửa + lý do, rủi ro tự soát (Self-QA) từng task, mọi lệch khỏi spec.

### Sau khi implementer xong (controller — implementer không làm)

- Review Opus 4 vai, tối đa 3 vòng; đột biến kiểm test đỏ được.
- Ghi D-472 vào `docs/changelogs.html` (đính chính ghi chú R-09 của D-471; đảo Q2 mặc định 21 ngày).
- Deploy: **không migration**. Thứ tự: merge `master` → `deploy/oracle` → tag (owner). Đổi
  `LEGAL_EFFECTIVE_DATE` về ngày deploy nếu khác ngày commit.
