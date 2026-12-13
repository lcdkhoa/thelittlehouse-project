# Tài liệu tham chiếu BE — tầng B (sinh từ code)

- Ngày: 2026-12-10 · Trạng thái: **owner duyệt 2026-12-10** · Decision Log dự kiến: D-482
- Bối cảnh: dự án 2 của chương trình chuẩn hoá FE/BE (1 = nâng gói D-479, 3 = Storybook D-480, xong).
  Giữ nguyên Next.js một khối, không tách BE/FE (D-481).
  Owner chốt 2026-12-08: mọi tài liệu mới bằng **tiếng Anh**, vì mã nguồn có thể được bán và audit.
  Owner chốt 2026-12-10: thứ tự **B → A → C** (B = sinh từ code; A = feature spec viết tay;
  C = cổng CI chặn lệch). Spec này chỉ phủ **B**.
- Skill implementer phải nạp: `rbac` (đọc guard, route), `database` (đọc schema), `legal-compliance`
  (tài liệu xuất ra không được lộ dữ liệu cá nhân).

## 1. Ý định

Repo không có tài liệu API, không có ma trận quyền, không có sơ đồ dữ liệu. Ba người đọc cần chúng:

1. **Bên mua / auditor.** Họ hỏi: có những endpoint nào, ai gọi được, dữ liệu nằm ở bảng nào.
2. **Agent AI (agy / Orca) và dev.** Họ cần biết route nào đã có trước khi viết route mới.
3. **Tầng A sau này.** Feature spec viết tay sẽ trỏ vào endpoint và bảng có thật trong tầng B.

Tầng B **sinh từ code**, nên nó phủ đủ và không bịa. Nó cũng phải nói thật chỗ nó không thấy.

## 2. Mục tiêu / không làm / phản mục tiêu

**Mục tiêu**

- G1. **Ma trận quyền** cho mọi handler trong `src/app/api/**/route.ts`: method, path, guard và các
  lệnh kiểm quyền/truy cập tìm thấy trong thân handler.
- G2. **ERD** cho cả 66 model Prisma, chia theo miền nghiệp vụ, dạng Mermaid (GitHub tự vẽ).
- G3. **OpenAPI 3.1** cho mọi handler: path, path param, method, request body sinh từ zod khi tìm
  được schema, envelope `{ success, data }` / `{ success, error }`, guard (từ G1) trong mô tả.
- G4. **Báo cáo lỗ hổng tài liệu** (`gaps.md`): handler không thấy guard, body không thấy schema,
  model chưa gán miền. Đây là danh sách việc, không phải lỗi build.
- G5. Đầu ra **tất định**: chạy lại trên cùng commit cho ra cùng byte (sắp xếp ổn định, không
  timestamp). Điều này để tầng C chỉ cần "sinh lại rồi `git diff --exit-code`".

**Không làm (trong B)**

- Schema **response**. `jsonOk<T>(data)` không có schema; viết schema response cho 220 handler là
  việc riêng. OpenAPI ghi `data` là `{}` (không mô tả) và `gaps.md` đếm số handler thiếu.
- Query param (31 file đọc `searchParams` thủ công) — liệt kê trong `gaps.md`, không sinh schema.
- Cổng CI (tầng C), feature spec + `GLOSSARY.md` (tầng A).
- Trang xem OpenAPI **trong app** hoặc trên production (phơi toàn bộ bề mặt API). Chỉ có trang xem
  chạy local (mục 5.4).
- Sửa route, guard hay schema trong `src/`. B chỉ **đọc** code. Lỗ hổng tìm thấy ⇒ issue riêng.
- Các endpoint của Better Auth dưới `/api/auth/[...all]`: ghi một dòng "do Better Auth cung cấp,
  xem `docs/auth.md`", không liệt kê từng endpoint.

**Phản mục tiêu** (làm xong mà vẫn coi là hỏng)

- Ma trận ghi một handler "an toàn" khi generator thật ra không hiểu nó. Không thấy guard ⇒ ghi
  **"none detected"**, không đoán.
- Tài liệu gợi ý rằng ma trận là **bằng chứng** phân quyền. Mỗi file sinh ra mở đầu bằng giới hạn:
  "static, handler-body level; helpers called inside are not followed".
- Tài liệu lộ dữ liệu thật: email, id, secret, giá trị env. Generator chỉ đọc mã nguồn, không đọc DB,
  không đọc `.env*`.

## 3. Hiện trạng (đo trên `master` 2026-12-10)

- 169 file route, 220 handler (74 GET).
- Guard không đồng nhất. `requirePermission` chỉ 70 lần gọi; với `action: "read"` nó **không** chặn
  người chưa đăng nhập (`src/lib/auth.ts:217`). 118 file dùng guard khác: `requireAuth` (62),
  `requireAdmin` (29), `assertLearner`, `requireCertOwner`, `requireCourseBackupAccess`,
  `requireFeatureForTier`, `requireProctorOwner`… Phần lớn kiểm truy cập nằm **trong thân handler**
  qua `@/lib/course-access` (81 file import), `@/lib/class-route-guard` (19), `@/lib/entitlements`
  (53), `@/lib/rate-limit` (41).
- 9 file không gọi guard nào theo tên quen thuộc. Một số **uỷ quyền** cho helper:
  `cron/*` dùng `isCronAuthorized` (`@/lib/cron/cron-auth`); 3 route `unlock` gọi `handleUnlock`
  (`@/lib/access-unlock`). Còn lại: `health`, `csp-report`, `device-link`, `device-link/[requestId]`.
- Zod: 81 file import `@/lib/validation`; 97 lệnh `<x>Schema.parse/safeParse(` trong `src/app/api`;
  13 file khai báo `z.object` ngay trong route. `validation.ts` có 40 `refine`, 2 `preprocess`,
  0 `transform`; không import `server-only`.
- Prisma: 66 model trong một file `prisma/schema.prisma`. Comment chia mục không đều (chỉ vài khối
  `// ───`), nên **không** suy miền được từ schema.
- Có sẵn trong `node_modules`: `typescript` (compiler API), `zod` 4.4 (`z.toJSONSchema`). Không có
  `ts-morph`, không có `@prisma/internals`.

**Spike `next-openapi-gen` 1.11.0** (owner cho phép 2026-12-10; chạy trên bản sao `master` trong
scratchpad, không cài vào repo):

- Chạy 10 s, ra OpenAPI 3.1 hợp lệ: 168 path, **224 operation**, 137 component schema.
- **Request body: 76 operation suy đúng** từ zod (vd. `PATCH /modules/{id}` ⇒ `moduleUpdateSchema`,
  kể cả shape dựng bằng spread + `.partial()` + `.refine()`). 47 lệnh ghi không có body; phần lớn là
  đúng (upload multipart, hành động không body), một số là bỏ sót (vd. `PATCH /classes/{id}` parse hai
  schema theo nhánh).
- Query param: 21 operation (6 suy được, 15 cảnh báo thiếu kiểu). Path param: 164, đều kiểu `string`.
- **Response: 0/224 có kiểu.** Suy luận không nhìn xuyên `jsonOk()`; 27 operation nhận `204` giả,
  còn lại `responses: {}`. Muốn có response phải thêm `@response` tay hoặc đổi helper — ngoài phạm vi B.
- **Tất định:** hai lần chạy (xoá cache) cho cùng byte, không có CRLF.
- **Lỗi thư viện:** crash `indexedFiles.includes is not a function` khi một file trong `schemaDir` có hàm
  top-level trùng tên thuộc `Object.prototype` — ở đây `valueOf` trong `src/lib/security-headers.test.ts`.
  Spike né bằng cách bỏ file test khỏi bản sao.
- Mặc định ghi `public/openapi.json` (sẽ bị phục vụ công khai trên production) và tạo `.openapi-gen/`.
- Thêm 51 package nếu cài làm devDependency.

## 4. Cách làm đã cân nhắc

**Ma trận quyền** (quyết định lớn nhất; OpenAPI dùng lại kết quả này):

1. **Phân tích tĩnh bằng TypeScript compiler API** _(chọn)_. Với mỗi `export function GET|POST|…`,
   duyệt thân hàm, ghi mọi lời gọi tới một **danh mục guard** cấu hình sẵn, kèm đối số literal
   (`requirePermission(req, "update", "course", { courseId })` ⇒ `update course scope=courseId`).
   Không đổi một dòng route nào. Giới hạn: không theo vào helper; guard uỷ quyền phải có trong danh
   mục mới được nhận.
2. Thêm `export const apiMeta = {…}` vào 169 route. Chính xác hơn khi người viết đúng, nhưng xâm
   lấn, và lệch ngay khi ai đó quên cập nhật. Loại.
3. Gọi thật từng route với 4 vai trên DB thử. Trung thực nhất, nhưng cần DB fixture riêng; DB trong
   `.env.local` là DB thật dùng chung. Loại cho B; có thể là bằng chứng của tầng C sau này.

**ERD**: parser nhỏ đọc `schema.prisma` (khối `model`/`enum`, field, `@relation`, `@id`, `@unique`)
_(chọn)_ — so với cài `prisma-erd-generator` (kéo puppeteer + mermaid-cli, vẽ một ảnh 66 bảng không
đọc được). Miền gán bằng **bảng ánh xạ tay** model → miền; test đỏ khi có model chưa gán.

**OpenAPI** (owner hỏi về thư viện Swagger 2026-12-10, spike ở mục 3):

1. **`next-openapi-gen` làm phần OpenAPI** _(chọn)_. Nó đã tự suy path, method, path/query param và
   76 request body đúng; tự viết lại phần này là làm lại thứ có sẵn. Sau khi nó chạy, `generate.ts`
   **hậu xử lý** `openapi.json`: thêm `x-lh-auth`, `x-lh-gates`, `x-lh-checks` từ ma trận G1 vào mỗi
   operation, và gắn envelope lỗi `{ success: false, error }`.
2. Tự viết bằng compiler API + `z.toJSONSchema` (bản spec đầu). Kiểm soát hoàn toàn, nhưng phải tự
   ghép route ↔ schema mà thư viện đã làm được. Loại.
3. `next-swagger-doc`, `@asteasolutions/zod-to-openapi`, `zod-openapi`: đòi viết YAML/đăng ký tay
   cho từng route ⇒ lệch dần. Loại.

Không thư viện nào sinh **ma trận quyền** hay **ERD** ⇒ G1, G2 vẫn tự viết.

## 5. Thiết kế

### 5.1 Đầu ra — `docs/api/` (tiếng Anh, commit vào repo)

| File                     | Nội dung                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `README.md` (viết tay)   | Bộ này là gì, cách sinh lại, giới hạn, cách đọc ma trận                                  |
| `permission-matrix.md`   | Một bảng mỗi nhóm path cấp 1 (`/api/courses/...`): method, path, **auth**, gates, checks |
| `permission-matrix.json` | Cùng dữ liệu, dạng máy đọc (tầng A/C dùng)                                               |
| `erd/index.md`           | Danh sách miền, số model, link                                                           |
| `erd/<domain>.md`        | Một `erDiagram` Mermaid mỗi miền + bảng field; quan hệ sang miền khác ghi dạng chữ       |
| `openapi.json`           | OpenAPI 3.1                                                                              |
| `gaps.md`                | Các danh sách lỗ hổng ở G4, có số đếm                                                    |

Mỗi file sinh ra mở bằng dòng `<!-- GENERATED by npm run docs:api — do not edit -->` (JSON: khoá
`x-generated`) và đoạn giới hạn ở mục 2.

### 5.2 Danh mục guard — `scripts/docs/api-guards.ts`

Một mảng `{ name, module, kind, meaning }`:

- `kind: "gate"` — chặn trước (vd. `requireAuth`, `requireAdmin`, `requirePermission`,
  `isCronAuthorized`, `handleUnlock`).
- `kind: "check"` — kiểm trong thân (vd. `getCourseViewAccess`, `assertLearner`, `requireFeature*`,
  rate limit, các hàm của `class-route-guard`).

Mỗi `gate` khai thêm `enforcesAuth`: `true` (luôn đòi phiên/bí mật), `"unless-read"`
(`requirePermission`: chỉ chặn khi action khác `"read"` — đọc từ đối số literal; đối số không phải
literal ⇒ coi như không chặn), hoặc `false`. Wrapper bậc cao (`withFeature`, `withCronRun`) cũng là
mục trong danh mục.

**Cột `auth`** _(quyết định của controller)_ — chỉ `gate` được tính, `check` **không** được tính:

- `required` — có ít nhất một gate `enforcesAuth` gọi **vô điều kiện**: câu lệnh nằm trực tiếp trong
  khối thân handler, hoặc trực tiếp trong khối `try` cấp đầu của thân (mọi handler bọc try/catch),
  hoặc gate là wrapper bao cả handler.
- `conditional` — gate đòi phiên chỉ xuất hiện trong nhánh (`if`, `?:`, callback).
- `public (intended: <lý do>)` / `alternative (<cơ chế>)` — theo danh sách chú thích bên dưới.
- `none detected` — mọi trường hợp còn lại. Không bao giờ suy `required` từ một `check`.

**Phạm vi quét** _(quyết định của controller)_:

- Handler = `export (async) function GET|POST|PUT|PATCH|DELETE` **và** `export const <METHOD> = …`
  (vd. `withFeature(FEATURES.X, async (req) => …)`): ghi wrapper là gate, và quét thân arrow bên trong.
- Hàm **khai báo trong cùng file route** được theo vào (đệ quy, chống vòng lặp); lời gọi tìm thấy ở đó
  tính như gọi trong handler, với cùng quy tắc vô điều kiện tại điểm gọi. Hàm import từ module khác
  **không** theo vào.

Test kiểm mỗi `name` thật sự được `export` từ `module` (đọc bằng compiler API), để danh mục không
mục theo thời gian. Danh sách đầy đủ do implementer lập từ import thật trong `src/app/api`, controller
duyệt.

**Danh sách chú thích route** nằm cùng file, mỗi dòng `{ path, method, kind, reason }`:
`kind: "public"` (vd. `health`, `csp-report`) hoặc `kind: "alternative"` cho route xác thực bằng cơ
chế khác phiên đăng nhập (vd. webhook thanh toán `payments/vietqr/webhook`, `payments/[provider]/ipn`
kiểm chữ ký). Implementer **không** tự thêm dòng nào; implementer lập danh sách đề cử, controller xác
nhận từng route bằng cách đọc code, owner duyệt. Một dòng trỏ tới route/method không tồn tại ⇒ test đỏ.

### 5.3 Bảng miền — `scripts/docs/erd-domains.ts`

Gợi ý ban đầu (implementer chỉnh theo schema, controller duyệt): Identity & auth · Commercial
(plans, billing) · Catalog & content · Media · Assessment · Classes & rosters · Learner progress ·
Communication · Certificates · Platform ops (audit, cron, errors, logs).

### 5.4 Script và lệnh

- `scripts/docs/` — `route-scan.ts` (G1), `prisma-parse.ts` + `erd.ts` (G2), `openapi-enrich.ts`
  (hậu xử lý G3), `gaps.ts` (G4), `generate.ts` (gọi tất cả, ghi file). Mỗi file có `.test.ts` cạnh
  nó (luật repo).
- `next-openapi-gen` **ghim đúng bản** `1.11.0` làm devDependency; `npm audit` phải giữ 0.
- Cấu hình `openapi-gen.config.json` ở gốc repo: `openapi: "3.1.0"`, `apiDir: "src/app/api"`,
  `schemaDir: ["src/lib", "src/app/api"]`, `schemaType: "zod"`, **`outputDir` trỏ vào thư mục tạm**
  (không bao giờ `public/`); `generate.ts` đọc file tạm, làm giàu, rồi ghi `docs/api/openapi.json`.
  `.openapi-gen/` vào `.gitignore`. Không chạy `openapi-gen init` (nó tạo trang `/api-docs` trong app).
- Lỗi `valueOf`: đổi tên hàm `valueOf` trong `src/lib/security-headers.test.ts` (chỉ là file test).
  Thêm test chặn tái phát: không file nào trong `schemaDir` khai báo top-level trùng tên thuộc
  `Object.prototype`.
- Trang xem: `npm run docs:api:view` mở `docs/api/openapi.json` bằng giao diện **chỉ chạy local**
  (implementer chọn Scalar hoặc Swagger UI bản standalone, không thêm route vào app, không deploy).
- `package.json`: `"docs:api": "tsx scripts/docs/generate.ts"`.
- Path suy từ thư mục: `[id]` ⇒ `{id}`, `[...all]` ⇒ catch-all, route group `(x)` bỏ khỏi path.
- Sắp xếp: path rồi method theo thứ tự cố định GET, POST, PUT, PATCH, DELETE.

### 5.5 Kiểm thử

- Fixture nhỏ trong `scripts/docs/__fixtures__/` (vài route giả, một schema Prisma giả) cho test đơn vị.
- Test trên repo thật: mọi handler đều có trong ma trận (số handler ma trận = số handler đếm theo
  **cả hai** dạng export ở 5.2; builder đếm thô được 224, trong đó 4 dạng `export const`); mọi model đều có miền; `openapi.json` hợp lệ về cấu trúc (có `openapi`,
  `paths`, mọi `$ref` trỏ tới thứ có thật).
- Tất định: chạy `generate` hai lần vào thư mục tạm, so byte.
- Đột biến: bỏ một guard khỏi danh mục ⇒ test thật đỏ hoặc handler chuyển sang "none detected".

## 6. Rủi ro đã biết

- `requirePermission(..., "read", ...)` ghi "read" nhưng không chặn người chưa đăng nhập. Ma trận phải
  hiện đúng hệ quả: cột **auth required** = "no (read is public in requirePermission)".
- Handler gọi guard trong nhánh `if` ⇒ ma trận ghi guard có mặt, không ghi điều kiện. Chấp nhận;
  README nói rõ.
- `refine` không vào được JSON Schema (chỉ còn kiểu) — chấp nhận. Cảnh báo của thư viện
  (`.openapi-gen/manifest.json`: `missing-path-params-type`, `missing-query-params-type`,
  `response-inference-unresolved`, `unresolved-zod-enum`) được gom vào `gaps.md` theo mã, có số đếm.
- Thư viện là phụ thuộc bên ngoài, có thể đổi hành vi giữa các bản ⇒ ghim bản; nâng bản là một PR riêng
  có so diff `docs/api/openapi.json`.
- Thứ tự byte trên Windows: ghi file với `\n`, không để CRLF lọt vào (tầng C so diff).

## 7. Để lại cho implementer

Cách tổ chức hàm bên trong script, định dạng bảng markdown chi tiết, tên field JSON nội bộ, cách gom
nhóm path trong ma trận.

## 8. Sau B

Kết quả `gaps.md` thành issue (route chưa rõ guard ⇒ ưu tiên bảo mật). Tầng A dùng
`permission-matrix.json` + ERD làm khung cho feature spec. Tầng C thêm job CI chạy `docs:api` rồi
`git diff --exit-code docs/api`.

Tầng C: xong, xem D-494 và `docs/superpowers/specs/2026-12-13-be-reference-docs-layer-c-design.md`.
