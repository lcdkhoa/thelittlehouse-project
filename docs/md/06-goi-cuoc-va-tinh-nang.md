# 6. Gói cước & quản lý tính năng (Subscription / Entitlements)

> Hệ thống "tier mở khoá tính năng gì" của Littlehouse: registry tập trung `FEATURE_REGISTRY`, catalog DB-driven `Plan`/`Feature`/`PlanFeature`, resolver thuần, và các accessor/HOF/hook gate mọi nơi trong code chạm tới tính năng trả phí.

## Vai trò trong hệ thống

Entitlements trả lời câu hỏi **"gói cước của user này mở khoá được gì"** — tách biệt hoàn toàn khỏi RBAC (`03-phan-quyen-rbac.md`), vốn trả lời **"vai trò công việc của user cho phép làm gì"**. Hai trục độc lập, cùng nằm trên bản ghi `User` nhưng khác cột (`role` vs `tier`) và khác đường set giá trị:

- `role` (`admin | teacher | student`) — set lúc signup, đổi qua `POST /api/account/role`; RBAC (`src/lib/auth.ts`) dùng để chặn/hành động theo nghiệp vụ.
- `tier` (`free | premium | ultra`) — set bởi billing (`applySubscriptionForOrder`, admin API, cron hạ hạng); entitlements dùng để bật/tắt hoặc giới hạn số lượng một tính năng.

Một `admin` vẫn có thể có `tier = "free"` trên DB, nhưng entitlement resolver luôn cho admin giá trị hào phóng nhất (xem mục Resolver) — **admin bypass tier check**, không phải vì admin có tier cao mà vì luật nghiệp vụ nói admin không nên bị khoá tính năng.

Module này là nền tảng cho:

- `07-thanh-toan-thu-cong.md` (VietQR) và `08-thanh-toan-tu-dong.md` (MoMo/VNPay) — chúng chỉ đổi `user.tier`/`tierExpiresAt`; **cách tier đó biến thành quyền dùng tính năng nằm ở đây**, hai doc kia sẽ link sang thay vì lặp lại.
- `02-xac-thuc.md` — hook `session.create.after` dùng `getLimitForTier` để giới hạn số thiết bị đăng nhập (`device_limit`).
- `04-ghi-danh-hoc.md` — cap sĩ số lớp học (`max_students_per_course`) theo tier của **chủ khoá học**, không phải người học.

## Model / Schema liên quan

Tất cả thuộc schema `littlehouse` (`prisma/schema.prisma`):

| Model                                          | Field quan trọng                                                                                                                                                                                    | Ghi chú                                                                                                                                                            |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Plan` (`prisma/schema.prisma:79-95`)          | `key` (unique, `"free"\|"premium"\|"ultra"`), `name`, `rank` (0/1/2 — chọn plan rẻ nhất mở khoá 1 tính năng), `priceAmount` (cũ, VNĐ, null=free), `isActive`                                        | `rank` là cơ sở để `resolveRequiredPlan` tìm plan rẻ nhất unlock 1 feature.                                                                                        |
| `Feature` (`prisma/schema.prisma:97-114`)      | `key` (unique, đối chiếu `FEATURES` trong code), `enabled` (soft-disable toàn cục cho MỌI plan), `valueType` (`"boolean"\|"number"\|"enum"`), `enumOptions: String[]`, `unit` (hiển thị `/pricing`) | `enabled=false` khoá tính năng cho tất cả plan kể cả admin — dùng khi cần tắt khẩn cấp một tính năng lỗi.                                                          |
| `PlanFeature` (`prisma/schema.prisma:116-128`) | `planId`, `featureId`, `enabled`, `value: String?` (số/enum theo plan; null nếu boolean)                                                                                                            | Bảng "ô" của ma trận plan×feature; `@@unique([planId, featureId])`. Admin sửa qua UI, không code.                                                                  |
| `PlanPrice` (`prisma/schema.prisma:130-145`)   | `planId`, `interval` (`"MONTH"\|"YEAR"`), `amount` (VNĐ), `isActive`                                                                                                                                | Nguồn giá thật cho checkout & daily-rate proration (xem `08-thanh-toan-tu-dong.md` §6); `PricingTable` (`src/app/pricing/PricingTable.tsx:29,75`) chỉ đọc `MONTH`. |
| `User` (`prisma/schema.prisma:41-46`)          | `role: String? @default("student")`, `tier: String? @default("free")`, `tierExpiresAt: DateTime?`                                                                                                   | Tier "hết hạn" (`tierExpiresAt` đã qua) phải được quy về `"free"` bằng `effectiveTier()` (`src/lib/subscription-core.ts:55-64`) — **không đọc `user.tier` thô**.   |

## Luồng xử lý chính

### 6.1 Đăng ký tính năng mới trong code (registry)

`FEATURE_REGISTRY` (`src/configs/features.ts:25-73`) là **nguồn sự thật duy nhất trong code** cho: key, `type` (`boolean|number|enum`), `default` fail-closed, và metadata hiển thị (`unit`, `category`). `FEATURES` (dòng 78-80) là map string-key viết hoa tự sinh từ registry (`FEATURES.DEVICE_LIMIT === "device_limit"`) — dùng ở mọi nơi gate thay vì gõ tay chuỗi.

```mermaid
flowchart LR
    A["FEATURE_REGISTRY\n(src/configs/features.ts)"] -->|key + type + default| B["Feature DB row\n(admin tạo qua UI, key phải khớp)"]
    B --> C["PlanFeature\n(admin set enabled/value theo từng Plan)"]
    C --> D["getCatalog()\nsrc/lib/entitlements.ts:31-79\ncache 60s"]
    D --> E["resolveValue(catalog, key, user)\nsrc/lib/entitlements-core.ts:102-110"]
    E -->|user thường| F["planValue: đọc cell của user.tier,\nmissing/disabled -> meta.default"]
    E -->|user.isAdmin| G["adminValue: giá trị hào phóng nhất\ntrong mọi plan (boolean=OR, number=MAX,\nenum=plan rank cao nhất)"]
```

1. `src/configs/features.ts:25-73` — khai báo `FeatureDef` cho mỗi tính năng: `type`, `default` (PHẢI bằng giá trị baseline/free), `options` (enum), `unit`/`category` (hiển thị).
2. Admin tạo/sửa `Feature` + ma trận `PlanFeature` qua UI admin (key phải trùng với registry để code nhận diện).
3. `src/lib/entitlements.ts:31-79` `getCatalog()` — load `Plan` (`isActive`) + `Feature` (`enabled`) + cell `PlanFeature` từ DB, ghép thành `Catalog` (plans/features/cells), cache in-memory theo instance serverless với TTL 60s (dòng 27-28).
4. `src/lib/entitlements-core.ts:70-99` — `planValue()` đọc cell của đúng plan user (fallback về plan `"free"` nếu user thuộc plan không tồn tại trong catalog, dòng 65-68); `adminValue()` tính giá trị hào phóng nhất qua mọi plan.
5. `src/lib/entitlements-core.ts:101-110` `resolveValue()` — điểm vào chung: feature không tồn tại trong catalog → `false` (fail-closed), ngược lại rẽ nhánh admin/user thường.
6. `src/lib/entitlements.ts:86-89` `userFrom()` — quy đổi `AuthUser` thành `{planKey, isAdmin}`: `planKey` lấy qua `effectiveTier(user.tier, user.tierExpiresAt, now)` (tier hết hạn → `"free"`), `isAdmin = user.role === "admin"`.

### 6.2 Gate một request API — 3 kiểu

```mermaid
flowchart TD
    R["Request tới route"] --> Q{"Gate tĩnh (bật/tắt)\nhay hạn mức (đếm số)?"}
    Q -->|Boolean tĩnh| W["withFeature(FEATURES.X, handler)\nsrc/lib/with-feature.ts:17-29"]
    W --> RF["requireFeature(req, key)\nsrc/lib/entitlements.ts:98-104"]
    RF -->|không có quyền| ERR1["throw FeatureError(403)\n-> handleApiError -> {code: FEATURE_LOCKED, requiredPlan}"]
    RF -->|có quyền| H1["chạy handler"]
    Q -->|Số lượng runtime (đếm trước)| RW["requireWithin(req, key, current)\nsrc/lib/entitlements.ts:132-149\n(inline trong handler)"]
    RW -->|current >= limit| ERR2["throw FeatureError(403)\n{code: FEATURE_LOCKED, limit, current}"]
    RW -->|còn hạn mức| H2["tiếp tục xử lý,\nthường re-check lại TRONG transaction"]
    Q -->|Đọc giá trị enum/số để hiển thị| GV["getLimit / getFeatureValue\nsrc/lib/entitlements.ts:107-112, 125-130"]
```

1. **Gate boolean tĩnh** — dùng `withFeature(FEATURES.QUIZ_IMPORT_DOCX, handler)` (`src/app/api/lessons/[id]/quiz/import-docx/route.ts:25-27`): HOF chạy `requireFeature` trước, nếu qua mới gọi `handler`; mọi lỗi (của gate lẫn của handler) đều đi qua `handleApiError` (`src/lib/with-feature.ts:22-28`) → response nhất quán.
2. **Gate hạn mức runtime** — không dùng HOF được vì cần đếm số liệu hiện tại trước khi biết có vượt hay không. Ví dụ quiz: `src/app/api/lessons/[id]/quiz/submit/route.ts:153-156` đếm `QuizAttempt` trước khi gọi `requireWithin(req, FEATURES.QUIZ_RETRIES, used)`, và **re-check lại lần 2 bên trong `$transaction`** (dòng 158-166) để chặn race condition khi 2 request nộp bài song song cùng vượt hạn mức giữa lúc pre-check và lúc ghi DB. _(Trước đây `POST /api/courses` cũng gate `max_courses` theo cách này; cap tổng số khoá học đã được bỏ — tạo khoá học nay chỉ qua RBAC, không giới hạn theo gói.)_
3. **Gate theo tier của người KHÁC (không phải người gọi)** — `POST /api/courses/[id]/enroll` (`src/app/api/courses/[id]/enroll/route.ts:43-56`): cap sĩ số lớp học theo tier của **chủ khoá học** (`getLimitForTier(ownerTier, FEATURES.MAX_STUDENTS_PER_COURSE)`), không phải tier của học viên đang enroll — vì vậy khi vượt hạn mức, trả **403 thường** (`jsonError(403, ...)`, dòng 70) chứ không phải `FEATURE_LOCKED`/upsell, bởi học viên không thể "nâng cấp" giúp chủ lớp. Đếm + tạo enrollment còn được bọc trong transaction `Serializable` (dòng 59-69) để chống 2 lượt enroll đồng thời đẩy lớp vượt cap.
4. **Đọc giá trị không phải gate** — hook Better Auth `session.create.after` (`src/lib/auth-server.ts:176`) gọi `getLimitForTier(tier, FEATURES.DEVICE_LIMIT)` để biết số thiết bị tối đa, không throw lỗi, chỉ dùng số đó để evict session cũ.

### 6.3 Phía client — snapshot & hook

1. Server render snapshot 1 lần cho cả cây (`getEntitlementSnapshot(user)` — `src/lib/entitlements.ts:92-95`, gọi từ `Providers.tsx`), truyền vào `EntitlementProvider` (`src/contexts/EntitlementContext.tsx:43-156`) — SSR và lần render client đầu tiên khớp nhau, **không cần mounted-guard**.
2. Hook `useFeature(key)` / `useLimit(key)` / `useFeatureValue(key)` (`src/contexts/EntitlementContext.tsx:164-182`) đọc từ snapshot đã cache trong context, không gọi API riêng.
3. `<FeatureGate feature={...}>` (`src/components/FeatureGate/index.tsx:14-45`) — bọc UI: cho phép thì render `children`, khoá thì render `Chip` khoá bấm mở `UpgradeModal` (`openUpgrade`).
4. Khi **server** trả `403 FEATURE_LOCKED` (client không gate trước, hoặc state client cũ), `apiFetch` (`src/lib/api-fetch.ts:16-20`) tự bắn `CustomEvent("feature-locked")`; `EntitlementProvider` lắng nghe (dòng 79-92) và mở `UpgradeModal` — lưới an toàn kép dù UI quên gate.
5. `EntitlementProvider` tự làm mới snapshot (`router.refresh()`) khi tab lấy lại visibility (throttle 60s, dòng 104-114) và qua `BroadcastChannel("subscription-updated")` khi tab khác vừa thanh toán xong (dòng 120-131) — để tier mới có hiệu lực UI mà không cần đăng xuất/vào lại.

## Điểm vào API / route liên quan

| Method                               | Path                                 | File                                                       | Mô tả                                                                                                                                                                                        |
| ------------------------------------ | ------------------------------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET                                  | `/pricing`                           | `src/app/pricing/page.tsx:23-86`                           | Trang public, đọc `Plan`+`PlanFeature`+`PlanPrice` trực tiếp (không qua cache 60s của `getCatalog`) để hiển thị bảng so sánh; đánh dấu plan hiện tại của user đăng nhập qua `effectiveTier`. |
| POST                                 | `/api/courses`                       | `src/app/api/courses/route.ts:32-45`                       | Chỉ RBAC (`requirePermission(create, course)`) — **không** còn gate theo gói; cap tổng số khoá học (`max_courses`) đã được bỏ.                                                               |
| POST                                 | `/api/courses/[id]/enroll`           | `src/app/api/courses/[id]/enroll/route.ts:19-83`           | Gate `getLimitForTier(ownerTier, FEATURES.MAX_STUDENTS_PER_COURSE)` — cap sĩ số theo tier chủ khoá học, trả 403 thường (không upsell).                                                       |
| PATCH/POST                           | `/api/lessons/[id]/quiz/submit`      | `src/app/api/lessons/[id]/quiz/submit/route.ts:152-166`    | Gate `requireWithin(FEATURES.QUIZ_RETRIES, used)` chỉ áp dụng cho lesson type `QUIZ` (không áp dụng câu hỏi checkpoint trong VIDEO); re-check trong transaction.                             |
| POST                                 | `/api/lessons/[id]/quiz/import-docx` | `src/app/api/lessons/[id]/quiz/import-docx/route.ts:25-27` | Gate tĩnh qua `withFeature(FEATURES.QUIZ_IMPORT_DOCX, handler)`.                                                                                                                             |
| (Better Auth hook, không phải route) | `session.create.after`               | `src/lib/auth-server.ts:153-186`                           | Dùng `getLimitForTier(tier, FEATURES.DEVICE_LIMIT)` để evict session vượt hạn mức thiết bị.                                                                                                  |

## Best practice đã áp dụng

- **Registry tập trung một nguồn sự thật** (`FEATURE_REGISTRY`) — mọi tính năng trả phí phải khai báo ở đây trước khi dùng; tránh tình trạng chuỗi khoá tính năng rải rác, sai chính tả không phát hiện được lúc compile (`FEATURES.X` là thuộc tính TypeScript, gõ sai sẽ lỗi build thay vì lỗi runtime âm thầm).
- **Tính năng được kiểu hoá (`boolean|number|enum`)** thay vì chuỗi tuỳ tiện — `resolveValue` trả đúng kiểu, `requireFeature`/`getLimit`/`getFeatureValue` là 3 accessor tách riêng theo kiểu, tránh nhầm việc so sánh số với chuỗi hay bật/tắt nhầm cờ.
- **Registry là nguồn sự thật cho _tập_ tính năng** — `getCatalog` (`src/lib/entitlements.ts:56-72`) dựng danh sách feature (key + type + default) từ `FEATURE_REGISTRY`, DB chỉ bù metadata hiển thị + ma trận giá trị per-plan. Nhờ vậy nếu admin lỡ **xoá/tắt/đổi tên** 1 `Feature` row trong DB, tính năng đó vẫn resolve về **default trong registry** (baseline free) thay vì biến mất — tránh đúng lỗi từng gặp: một numeric gate (vd `max_courses`) bị fail về `limit = 0` khoá sạch mọi người thay vì rơi về hạn mức mặc định. `resolveValue` chỉ trả `false` khi key **hoàn toàn lạ** (không có trong registry — mà code không thể tham chiếu key như vậy vì `FEATURES.X` được TypeScript kiểm tra).
- **Không thể xoá tính năng đang được code tham chiếu** — `DELETE /api/admin/features/[id]` (`src/app/api/admin/features/[id]/route.ts:34-45`) từ chối (409) nếu `featureDef(key)` tồn tại, để admin không vô tình bỏ 1 gate đang chạy. Cùng với `npm run test:features` (`scripts/check-feature-sync.ts`) chặn lệch registry↔seed lúc CI.
- **Cache 60 giây theo instance** (`TTL_MS = 60_000`, `src/lib/entitlements.ts:27-28`) — cân bằng giữa việc mỗi request không phải query lại 2 bảng, và độ trễ chấp nhận được khi admin vừa sửa ma trận plan (tối đa 60s để có hiệu lực, hoặc ngay lập tức nếu gọi `invalidateEntitlements()` sau khi admin lưu).
- **HOF `withFeature` cho gate tĩnh** — route handler chỉ cần bọc 1 dòng thay vì lặp lại `try/catch` + gọi `requireFeature` + `handleApiError` ở từng file; lỗi trả về luôn nhất quán (`FEATURE_LOCKED` + `requiredPlan`). Gate cần đếm runtime (`requireWithin`) cố tình **không** đưa vào HOF vì phải đếm trước khi biết current, và thường cần re-check trong transaction — logic đó thuộc về handler.
- **Admin bypass qua `isAdmin` trong resolver, không phải qua tier cao** — giữ đúng ngữ nghĩa "admin không bị khoá bởi billing" mà không cần gán tier giả cho tài khoản admin.
- **`getLimitForTier` tách riêng khỏi `getLimit`** — cho phép Better Auth hook (không có `NextRequest`, không đi qua `getAuthContext`) vẫn tra cứu được hạn mức theo một tier cho trước.

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **`Feature.key` trong DB nên khớp với key trong `FEATURE_REGISTRY`** — một DB row có key **không** nằm trong registry là "mồ côi": nó hiện trong `/admin/plans` nhưng **không bao giờ** gate được gì (resolver bỏ qua vì catalog dựng từ registry). `npm run test:features` cảnh báo các key mồ côi này. Ngược lại, một registry key thiếu DB row vẫn chạy (rơi về default) — an toàn, chỉ mất khả năng chỉnh giá trị per-plan qua admin cho tới khi seed/tạo row.
- **Cache 60s là in-memory theo tiến trình serverless** (biến `cache` module-level, `src/lib/entitlements.ts:28`) — trên Vercel có nhiều instance chạy song song, mỗi instance cache riêng; admin sửa ma trận có thể "có hiệu lực" ở instance này trước instance khác tối đa 60s. Nếu cần đồng bộ ngay lập tức tuyệt đối (ví dụ khoá khẩn cấp một tính năng bị lỗi), phải gọi `invalidateEntitlements()` ngay sau khi ghi DB (chỉ xoá cache của instance đang xử lý request đó, các instance khác vẫn phải chờ TTL).
- **Race condition giữa pre-check và ghi DB** đã được xử lý cho `quiz_retries` (re-check trong `$transaction`) và `max_students_per_course` (transaction `Serializable`). _(Gate `max_courses` từng có rủi ro race tương tự đã không còn — cap tổng số khoá học đã được bỏ.)_
- **`effectiveTier` phải được gọi ở MỌI nơi đọc tier** — nếu một đoạn code mới đọc thẳng `user.tier` mà quên so `tierExpiresAt`, user có tier đã hết hạn vẫn được tính là plan trả phí. Không có lint rule nào chặn việc này, chỉ là quy ước code.
- **`PlanFeature.value` là `String?` tự do** — số được lưu dưới dạng chuỗi rồi parse bằng `Number.parseInt` (`entitlements-core.ts:80`); nếu admin nhập giá trị không phải số cho 1 feature `number`, `Number.isFinite` fail và fallback về `meta.default` một cách âm thầm (không có lỗi hiển thị ở `/pricing` hay ở gate) — nên validate ở tầng UI admin, không chỉ dựa vào fallback runtime.
- **`adapter Plan.rank` dùng để "chọn plan rẻ nhất unlock feature"** (`resolveRequiredPlan`) giả định các plan luôn xếp hạng đơn điệu theo mọi feature (plan rank cao hơn luôn ⊇ tính năng plan rank thấp hơn). Đây là quy ước sản phẩm, không phải ràng buộc kỹ thuật — nếu admin cấu hình một feature chỉ bật ở `premium` mà tắt ở `ultra`, `resolveRequiredPlan` vẫn chạy đúng thuật toán (tìm rank thấp nhất có bật) nhưng kết quả sẽ gây khó hiểu cho UpgradeModal (gợi ý user lên `premium` dù đang định hướng `ultra`).
- **`priority_support` chỉ tồn tại trong registry, chưa có nơi nào trong code đọc/gate nó** — đúng như CLAUDE.md mô tả (display-only trên `/pricing`), không phải bug, nhưng nếu tìm gate cho feature này trong code sẽ không thấy — nó chỉ hiển thị trên bảng so sánh `/pricing`.

## Tham chiếu chéo

- `02-xac-thuc.md` — nơi `role`/`tier` được set lần đầu; mục 2.4 mô tả `device_limit` dùng entitlements.
- `03-phan-quyen-rbac.md` — trục quyền song song (role/RBAC) để phân biệt rạch ròi với tier/entitlements.
- `04-ghi-danh-hoc.md` — cách `max_students_per_course` áp dụng vào luồng enroll.
- `07-thanh-toan-thu-cong.md`, `08-thanh-toan-tu-dong.md` — nơi `user.tier`/`tierExpiresAt` thực sự bị thay đổi (billing); entitlements chỉ đọc, không ghi.
- `01-co-so-du-lieu.md` — vị trí đầy đủ các model `Plan/Feature/PlanFeature/PlanPrice` trong schema `littlehouse`.
- Tài liệu gốc: `docs/superpowers/specs/2026-06-30-centralized-feature-management-design.md` (thiết kế gốc của hệ thống này); `CLAUDE.md` mục "Subscription / entitlements & Billing".
