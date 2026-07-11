# 3. Phân quyền (RBAC)

> Một chokepoint duy nhất — `requirePermission(req, action, resource, opts)` trong `src/lib/auth.ts` — mà mọi route ghi dữ liệu phải đi qua, gộp kiểm tra đăng nhập + capability theo role + ownership theo dòng dữ liệu.

## Vai trò trong hệ thống

RBAC (Role-Based Access Control) trả lời câu hỏi "user này có được phép làm hành động X trên tài nguyên Y không?" — tách biệt hoàn toàn khỏi câu hỏi "user này đã đăng nhập chưa?" (Xác thực, xem `02-xac-thuc.md`) và khỏi câu hỏi "gói cước của user có mở khoá tính năng này không?" (Entitlements, xem `06-goi-cuoc-va-tinh-nang.md`). Ba trục này độc lập nhưng một request phải vượt qua cả ba mới thành công.

RBAC là lớp bảo vệ cho toàn bộ nội dung khoá học: `course`, `module`, `section`, `lesson`, `quiz`, `discussion`, `notification`, `user`, và `learning` (module cũ, đã retired nhưng type vẫn giữ lại). Route nào ghi (create/update/delete) vào các resource này đều phải gọi qua chokepoint `requirePermission`; đọc (read) mặc định public để nội dung đã publish luôn mở.

Model dữ liệu (Course/Module/Lesson…) và ownership do `src/lib/course-access.ts` resolve. RBAC hỗ trợ **hai kiểu ownership** (Phase 13b, D-139):

- **Team-aware theo khoá học** (`opts.courseId`): route ghi thuộc cây khoá học (course/module/section/lesson/quiz/assignment/submission/discussion) truyền `courseId`; `requirePermission` cho qua nếu user là **chủ khoá HOẶC trợ giảng (co-teacher) đã ACCEPTED** — tra qua `isCourseTeacher` (`src/lib/auth.ts`). Đây là cách ưu tiên cho nội dung khoá học, để trợ giảng cùng soạn bài/chấm điểm được.
- **Owner-only** (`opts.courseId` + `opts.requireOwner: true`): các quyền chỉ chủ khoá mới có — xoá khoá, đổi `visibility`/accent, quản lý invite/trợ giảng, sửa cấu hình chứng chỉ. Trợ giảng KHÔNG được.
- **Per-row cũ** (`opts.ownerId`): so khớp một chủ sở hữu đơn (dùng cho resource không thuộc cây khoá như `bank_question` — ngân hàng câu hỏi riêng của teacher).

## Model / Schema liên quan

Không có model DB riêng cho "permission" — capability matrix là hằng số trong code (`ROLE_CAPABILITIES`, `src/lib/auth.ts:62-66`). Model liên quan trực tiếp:

| Model                                                             | Field quan trọng                                                                                                                                                                                                                                                                                       | Path                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `User`                                                            | `role` (`admin\|teacher\|student`), `tier`, `tierExpiresAt`                                                                                                                                                                                                                                            | `prisma/schema.prisma`                                       |
| `AdminAuditLog`                                                   | `id`, `actorId`, `actorEmail`, `resource` (discriminator: `user\|plan\|feature\|discount\|order\|certificate\|plan_feature\|course\|course_backup`), `targetId`, `targetLabel`, `action`, `detail (Json)`, `createdAt` — unified trail, D-156 folded the narrow `CourseBackupAuditLog` into this table | `prisma/schema.prisma:544-561` (`@@map("admin_audit_logs")`) |
| `Course` / `Module`/`Section`/`Lesson`/`Quiz`/`DiscussionMessage` | mỗi bảng có (trực tiếp hoặc gián tiếp qua `Course.ownerId`) một chủ sở hữu dùng cho ownership check                                                                                                                                                                                                    | `prisma/schema.prisma`                                       |
| `CourseTeacher`                                                   | trợ giảng của khoá: `courseId`, `userId`, `status` (`PENDING\|ACCEPTED\|DECLINED`); `ACCEPTED` = thuộc "team" khoá học, dùng cho team-aware check (`isCourseTeacher`)                                                                                                                                  | `prisma/schema.prisma` (`@@map("course_teachers")`)          |

`AuthUser`/`AuthContext`/`Role`/`Action`/`Resource`/`AuthError` là các type/class TypeScript thuần, định nghĩa tại `src/lib/auth.ts:17-56`.

## Luồng xử lý chính

```mermaid
flowchart TD
    A[Route handler nhận request] --> B{action === "read"?}
    B -- có --> C[getAuthContext: lấy session nếu có,\nkhông bắt buộc]
    C --> D[Trả ctx, route tự lọc dữ liệu\ntheo ctx.user nếu cần]
    B -- không, action ghi --> E[getAuthContext: resolve session\nqua Better Auth]
    E --> F{Có session?}
    F -- không --> G[throw AuthError 401]
    F -- có --> H{can role, action?\nROLE_CAPABILITIES}
    H -- không --> I[throw AuthError 403]
    H -- có --> Adm{role === admin?}
    Adm -- có --> N[Cho qua]
    Adm -- không --> J{opts.courseId truyền vào?}
    J -- có --> T{owner khoá?\nhoặc co-teacher ACCEPTED\nnếu requireOwner: chỉ owner}
    T -- không --> M[throw AuthError 403\nyou can only modify your own content]
    T -- có --> N
    J -- không --> W{opts.ownerId truyền vào?}
    W -- không --> K[Cho qua - không cần check ownership]
    W -- có --> L{ownerId === ctx.user.id?}
    L -- không --> M
    L -- có --> N
    G & I & M --> O[handleApiError map\nAuthError.status -> jsonError]
    D & K & N --> P[Route xử lý nghiệp vụ:\nvalidate zod, ghi Prisma...]
```

Các bước, với vị trí xử lý thật:

1. Route handler gọi `requirePermission(req, action, resource, opts)` — `src/lib/auth.ts:104-128`.
2. Bên trong, `getAuthContext(req)` (`src/lib/auth.ts:77-90`) gọi `auth.api.getSession({ headers: req.headers })` (Better Auth, `src/lib/auth-server.ts`) để lấy session; map về `AuthUser { id, email, role, tier, tierExpiresAt }`, `role` được chuẩn hoá qua `normalizeRole` (`src/lib/auth.ts:72-74`, mặc định `student` nếu giá trị lạ).
3. Nếu `action === "read"`, trả `ctx` ngay — đọc luôn public, route tự quyết định lọc thêm (ví dụ ẩn draft, xem `src/app/api/courses/[id]/route.ts:19-35` dùng `getCourseViewAccess`).
4. Nếu action là ghi (`create/update/delete`) mà `ctx.user` null → `throw new AuthError(401, ...)` (`src/lib/auth.ts:115-117`).
5. Kiểm tra capability: `can(ctx.user.role, action)` tra `ROLE_CAPABILITIES` (`src/lib/auth.ts:62-70`) — không đạt → `AuthError(403)`.
6. Kiểm tra ownership. **Admin bypass toàn bộ** (return sớm). Với user thường:
   - Nếu `opts.courseId` được truyền → **team-aware** (`courseTeamRole`/`isCourseTeacher`, `src/lib/auth.ts`): cho qua khi user là chủ khoá HOẶC trợ giảng `ACCEPTED`. Nếu kèm `opts.requireOwner: true` thì **chỉ chủ khoá** mới qua (trợ giảng → `AuthError(403, "Only the course owner can perform this action")`).
   - Ngược lại nếu `opts.ownerId` được truyền (resource không thuộc cây khoá, ví dụ `bank_question`) → cho qua khi `ownerId === ctx.user.id`.
   - Không đạt → `AuthError(403, "You can only modify your own content")`. Route tự resolve `courseId`/`ownerId` trước qua `getLessonContext`/`getModuleContext`/`getSectionContext` (`src/lib/course-access.ts`).
7. Nếu qua hết → trả `ctx` để route tiếp tục xử lý nghiệp vụ (validate zod, ghi Prisma...).
8. Lỗi `AuthError` được bắt ở `try/catch` cấp route và đưa vào `handleApiError(error, context)` (`src/lib/api-helpers.ts:46-99`), map `error.status` (401/403) → response JSON chuẩn qua `jsonError` (`src/lib/api-helpers.ts:62-64, 32-34`).

## Điểm vào API / route liên quan

| Method          | Path                                                            | File                                                  | Mô tả                                                                                                                                                                                                                                      |
| --------------- | --------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST            | `/api/courses`                                                  | `src/app/api/courses/route.ts:32-49`                  | `requirePermission(req, "create", "course")` — teacher/admin tạo khoá học, không cần ownerId (chưa có dòng để check).                                                                                                                      |
| PATCH / DELETE  | `/api/courses/[id]`                                             | `src/app/api/courses/[id]/route.ts`                   | PATCH là **team-aware** (`{ courseId: id }` — chủ khoá/trợ giảng sửa metadata); nếu đổi `visibility`/`accentKey` thì thêm guard `{ courseId: id, requireOwner: true }`. DELETE **owner-only** (`{ ownerId: existing.ownerId }`).           |
| PATCH / DELETE  | `/api/lessons/[id]`                                             | `src/app/api/lessons/[id]/route.ts`                   | Dùng `getLessonContext(id)` (`src/lib/course-access.ts`) lấy `courseId` xuyên qua `lesson → module → course`, rồi `requirePermission(..., "lesson", { courseId: ctx.courseId })` (team-aware — trợ giảng cùng soạn được).                  |
| PUT / DELETE    | `/api/lessons/[id]/quiz`                                        | `src/app/api/lessons/[id]/quiz/route.ts`              | Cùng pattern team-aware, resource `"quiz"` (`{ courseId: ctx.courseId }`). GET không qua `requirePermission` (đọc gated bằng `getLessonGate`), chỉ PUT/DELETE mới cần quyền team.                                                          |
| PATCH           | `/api/submissions/[id]`                                         | `src/app/api/submissions/[id]/route.ts`               | Chấm điểm — team-aware `{ courseId }` (trợ giảng chấm được); GET dùng `isCourseTeacher` để trợ giảng xem được bài nộp.                                                                                                                     |
| GET/POST/DELETE | `/api/courses/[id]/teachers`                                    | `src/app/api/courses/[id]/teachers/route.ts`          | Quản lý trợ giảng — **owner-only** (`{ courseId: id, requireOwner: true }`); quota `co_teachers_per_course` giải theo tier **chủ khoá**. Mời qua email teacher; `POST /api/teacher-invites/[id]/respond` để người được mời accept/decline. |
| POST            | `/api/courses/[id]/announcements`, `/api/courses/[id]/sessions` | `.../announcements/route.ts`, `.../sessions/route.ts` | Thông báo lớp + buổi học trực tuyến — **team-aware** (`{ courseId: id }`, trợ giảng dùng được); các gate `announcement_email`/`live_sessions` giải theo tier **chủ khoá** (`requireFeatureForTier`).                                       |
| PATCH           | `/api/admin/users/[id]/role`                                    | `src/app/api/admin/users/[id]/role/route.ts:18-54`    | Không dùng `requirePermission` (không có resource "admin-only" trong capability matrix) mà dùng `requireAdmin(req)` — guard chặt hơn, chỉ role `admin` mới qua; ghi `AdminAuditLog` qua `logAdminAction`.                                  |
| POST            | `/api/lessons/[id]/discussion`                                  | `src/app/api/lessons/[id]/discussion/route.ts:59-93`  | Dùng `requireAuth(req)` (bất kỳ role nào đã đăng nhập đều được post) thay vì `requirePermission`, vì capability không phân biệt theo role ở hành động này — vẫn qua `getLessonGate` để chặn module bị khoá.                                |

## Best practice đã áp dụng

- **Một chokepoint duy nhất (`requirePermission`)** thay vì rải rác `if (user.role === "admin")` khắp route — đảm bảo không route ghi nào bị bỏ sót logic 401/403, và khi cần đổi capability matrix chỉ sửa một chỗ (`ROLE_CAPABILITIES`, `src/lib/auth.ts:62-66`).
- **Tách rõ 401 vs 403** bằng type của `AuthError.status` (`src/lib/auth.ts:48-56`): 401 nghĩa là "chưa xác thực, hãy đăng nhập"; 403 nghĩa là "đã xác thực nhưng không đủ quyền" — giúp frontend biết khi nào redirect `/login` và khi nào hiện thông báo "không có quyền".
- **Ownership check tường minh qua `opts.courseId`/`opts.ownerId`** thay vì route tự so sánh rồi tự throw lỗi khác nhau — logic so sánh + exception message tập trung một chỗ, tránh lệch chuẩn giữa các route. Model **team-aware** (`courseId` → chủ khoá + trợ giảng ACCEPTED, hoặc `requireOwner` cho quyền chỉ-chủ-khoá) cho phép nhiều teacher cùng vận hành một khoá mà không phải rải logic co-teacher khắp nơi — chỉ resolve `courseId` rồi để `requirePermission` quyết định.
- **Admin bypass tường minh** (`ctx.user.role !== "admin"` ở dòng check ownership, `src/lib/auth.ts:123`) — không cần admin sở hữu từng dòng dữ liệu vẫn sửa được, đúng kỳ vọng "admin quản trị toàn hệ thống".
- **Guard riêng cho "admin-only"** (`requireAdmin`, `src/lib/auth.ts:143-149`) vì capability matrix chỉ có ý nghĩa "action nào role nào được làm nói chung" chứ không diễn tả được "chỉ admin" — tách guard tránh phải thêm resource giả `"admin"` gây rối schema.
- **Audit log cho hành động nhạy cảm** (`logAdminAction`, `src/lib/admin-audit.ts`) — ghi best-effort (lỗi log không làm fail request đã thành công), phục vụ truy vết ai đổi role/ban/reset password ai, khi nào. Từ D-156, đây là **một bảng thống nhất** cho mọi loại audit (user, plan, feature, discount, order, certificate, course backup...), xem qua trang admin `/admin/audits` (`GET /api/admin/audit-logs`) với filter action/actor/khoảng thời gian — thay cho trang `/admin/course-backup-logs` cũ đã gộp vào đây.
- **`getCurrentUser` bọc `React.cache`** (`src/lib/auth.ts:160-171`) để nhiều lần gọi trong cùng request (layout + page + helper) chỉ hit session table một lần — tối ưu vì `cookieCache` bị tắt (xem `auth-server.ts`).

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **`_resource` hiện chưa được dùng để rẽ nhánh logic** (`src/lib/auth.ts:107`, tham số có prefix `_` nghĩa là chưa dùng) — capability matrix hiện tại áp dụng đồng nhất cho mọi resource (teacher luôn full CRUD, student luôn chỉ read). Nếu sau này cần phân quyền khác nhau theo từng resource (ví dụ teacher không được xoá `discussion` của người khác dù là chủ course), phải sửa `can()`/`ROLE_CAPABILITIES` để nhận cả resource, không chỉ action — đọc kỹ comment ở dòng 58-61 trước khi đổi.
- **Ownership chỉ kiểm tra khi route tự truyền `opts.courseId` hoặc `opts.ownerId`.** Nếu một route mới quên truyền cả hai, `requirePermission` chỉ check role rồi cho qua — tức **fail-open cho ownership**, không phải fail-closed. Khi thêm route ghi thuộc cây khoá học, luôn resolve `courseId` (qua `getLessonContext`/`getModuleContext`/`getSectionContext` trong `src/lib/course-access.ts`) và truyền `{ courseId }` (thêm `requireOwner: true` nếu là quyền chỉ-chủ-khoá). Bài học từ Phase 13: đợt đầu triển khai co-teacher đã thêm khả năng `courseId` vào `requirePermission` nhưng **quên sweep** các route soạn bài/chấm điểm hiện có (vẫn để `ownerId`), khiến trợ giảng mở được editor nhưng bấm lưu là 403 — mọi route cây khoá phải cùng dùng `courseId` thì tính năng mới hoạt động (D-139).
- **`GET` (read) luôn public ở tầng RBAC** — việc ẩn draft/nội dung riêng tư phải được route tự làm (ví dụ `getCourseViewAccess`/`getLessonGate` trả 404 thay vì 403 để không lộ sự tồn tại của tài nguyên riêng tư). Đừng nhầm "RBAC cho qua" với "ai cũng xem được nội dung" — còn một lớp visibility/gating riêng (xem `04-ghi-danh-hoc.md`). Lưu ý (Phase 13b): cờ `isOwnerOrAdmin` mà hai helper này trả về là **cờ "teacher đặc quyền"** — `true` cho chủ khoá / admin / **trợ giảng ACCEPTED**, để trợ giảng đọc được draft + nội dung bị khoá và thấy view giáo viên (danh sách bài nộp, gradebook). Đây là lý do phần write team-aware hoạt động: nếu read gate không nhận trợ giảng, editor sẽ 404 khi tải nội dung draft.
- **`role` trong session có thể là chuỗi bất kỳ** nếu dữ liệu cũ/migration lỗi; `normalizeRole` (`src/lib/auth.ts:72-74`) âm thầm hạ về `student` cho giá trị lạ — an toàn (fail-closed) nhưng có thể gây khó hiểu khi debug ("tại sao user này có role admin trong DB mà app coi là student?" → kiểm tra chuỗi có đúng `"admin"`/`"teacher"` không).
- **`logAdminAction` là best-effort**, lỗi ghi audit log bị nuốt (`catch` chỉ `console.error`, `src/lib/admin-audit.ts:37-38`) — nghĩa là log có thể thiếu nếu DB tạm thời lỗi ngay sau khi hành động admin đã thành công. Nếu audit log cần đảm bảo tuyệt đối không mất (ví dụ yêu cầu compliance), cần chuyển sang ghi trong cùng transaction hoặc queue có retry.
- **`action`/`resource` được ràng buộc kiểu qua `AdminAuditAction`/`AdminAuditResource`** (`src/configs/admin-audit-actions.ts`, D-156) — mọi lời gọi `logAdminAction` phải dùng giá trị đã đăng ký trong `ADMIN_AUDIT_ACTIONS`/`ADMIN_AUDIT_RESOURCES`, nên thêm một action mới ở đâu đó mà quên đăng ký sẽ báo lỗi biên dịch thay vì âm thầm biến mất khỏi bộ lọc `/admin/audits`. Hai lời ghi trực tiếp `prisma.adminAuditLog.create` trong `src/app/api/admin/certificates/[code]/revoke/route.ts` (bên trong `$transaction`, không qua `logAdminAction`) cũng được ràng buộc kiểu tương tự qua các hằng số cục bộ.
- **Race condition khi đổi role/xoá admin cuối cùng**: guard "không demote admin cuối" (`src/app/api/admin/users/[id]/role/route.ts:32-35`) đếm `adminCount` rồi mới update — giữa lúc đếm và lúc update nếu có request song song khác cũng demote một admin khác, về lý thuyết có thể race hạ xuống 0 admin. Rủi ro thấp (thao tác admin hiếm khi đồng thời) nhưng nên biết nếu mở rộng thành hệ thống nhiều admin thao tác cùng lúc — cân nhắc transaction với lock hoặc kiểm tra lại trong cùng transaction.
- **Đừng tự kiểm tra `role` rời rạc trong route mới.** CLAUDE.md từng mô tả RBAC là placeholder "allow everything" — mô tả đó đã lỗi thời (đã enforce thật từ auth phase). Route ghi dữ liệu mới luôn phải đi qua `requirePermission` hoặc `requireAuth`/`requireAdmin` khi cần guard chặt hơn, không viết `if (user.role !== "admin") return 403` tay — sẽ lệch chuẩn lỗi (message, status) và khó audit toàn bộ chỗ có kiểm tra quyền.

## Tham chiếu chéo

- `docs/html/02-xac-thuc.html` / `.md` — session/role được resolve từ đâu trước khi vào RBAC.
- `docs/html/04-ghi-danh-hoc.html` / `.md` — lớp visibility/gating (`Course.visibility`, `getLessonGate`) hoạt động song song với RBAC.
- `docs/html/06-goi-cuoc-va-tinh-nang.html` / `.md` — trục entitlement (tier) độc lập với RBAC, cùng phải pass để một request thành công.
- `docs/auth.md` §3, §3a — đặc tả gốc của RBAC và bảng so sánh RBAC vs entitlement.
- `docs/learning-platform-redesign.md` — Decision Log D-42 (admin audit trail), D-41 (course visibility), **D-139 (trợ giảng / team-aware `requirePermission` — Phase 13b)**.
