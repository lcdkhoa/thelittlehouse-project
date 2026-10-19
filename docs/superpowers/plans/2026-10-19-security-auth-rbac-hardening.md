# Kế Hoạch Triển Khai: Vá Lỗ Hổng Bảo Mật, RBAC, Authentication & Tối Ưu Hiệu Năng DB

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` (Inline Execution, tuần tự từng task trong phiên, dừng ở checkpoint để đối tác review). **KHÔNG** dùng `superpowers:subagent-driven-development` — tuân thủ quy định của repo. Các bước dùng cú pháp checkbox (`- [ ]`) để theo dõi tiến độ.

**Goal:** Vá triệt để các lỗ hổng bảo mật và phân quyền được xác nhận sau phản biện độc lập (R2 Presigned Oracle qua bài nộp, IDOR Quota qua Media upload, Share link 404 cho học viên đăng nhập, Zombie Sessions tài khoản demo) và bổ sung các composite indexes chống Full Table Scan.

**Architecture:** 6 task độc lập, bám sát các tầng: validation & object storage security, RBAC authorization logic, access gating, Better Auth session lifecycle, Prisma schema & database indexes, và API rate-limiting.

**Tech Stack:** Next.js 16 App Router, React 19, Better Auth, Prisma 7, PostgreSQL (schema `littlehouse`), Upstash Redis, AWS S3 SDK (Cloudflare R2), Vitest.

**Spec:** Báo cáo phản biện độc lập ngày 2026-10-19 (Tech Lead & SA Review).

---

## Global Constraints

Áp dụng cho **mọi** task bên dưới, không lặp lại từng chỗ:
- **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi và interface phải dựa trên mã nguồn thực tế của repo.
- **TDD bắt buộc.** Bug fix ⇒ **phải** có test tái hiện bug, viết TRƯỚC khi sửa, và **phải thấy test ĐỎ** trước khi sửa cho xanh.
- **Ngưỡng coverage cho phần code mới: ~70%** (D-234). **TUYỆT ĐỐI không hạ** baseline trong `coverage-baseline.json` hay sàn 90% trong `vitest.config.ts`.
- **Prettier:** Chỉ chạy `npx prettier --write <đúng file đã sửa>`. **KHÔNG** chạy `npm run format` (tránh churn hàng trăm file do CRLF trên Windows).
- **Git Commit:** Author `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** thêm trailer `Co-Authored-By:`.
- **Migration SQL:** Tuân thủ quy định AGENTS.md §Migrations note: viết migration thủ công tại `prisma/migrations/<timestamp>_<name>/migration.sql` và chạy `npm run db:generate`.
- **Chạy test có khoanh vùng:** `npx vitest run <path_to_test>`.

---

## Review Focus

Các biên kiểm thử và trường hợp biên (edge cases) trọng yếu:
1. **S3 Presigned Oracle:** Client gửi `key` có path traversal `..` hoặc key thuộc khóa học/học viên khác $\rightarrow$ Bị từ chối bằng 400 Bad Request, không được sinh signed URL.
2. **Media Upload IDOR:** Giáo viên gói Free truyền `courseId` của khóa học thuộc giáo viên Ultra mà họ không sở hữu và không phải trợ giảng $\rightarrow$ Bị từ chối 403 Forbidden, không trừ quota của nạn nhân.
3. **Share Link Paradox:** Học viên đã đăng nhập nhưng chưa ghi danh vào khóa học PRIVATE khi mở link có `shareToken` hợp lệ $\rightarrow$ Phải xem được nội dung bài học/quiz (200 OK), không bị trả về 404.
4. **Session Eviction:** Tài khoản demo hết hạn 14 ngày khi bị Cron quét $\rightarrow$ Session trong database và Redis cache phải bị xóa sạch, gọi API sau đó phải bị từ chối 401.
5. **ClassMembership Index Scan:** Thao tác hủy ghi danh (`DELETE /api/courses/[id]/enroll`) lọc theo `(courseId, userId)` phải sử dụng index mới, không Sequential Scan toàn bảng.

---

## File Structure

| File | Trách nhiệm |
| :--- | :--- |
| `src/utils/submission-content.ts` | Thêm helper `isSubmissionFileKey` kiểm tra tiền tố hợp lệ của file bài nộp |
| `src/utils/submission-content.test.ts` | Test kiểm tra định dạng và tính hợp lệ của submission attachment key |
| `src/app/api/lessons/[id]/submissions/route.ts` | Validate attachment keys trước khi lưu; chỉ sinh signed URL cho key hợp lệ |
| `src/app/api/lessons/[id]/submissions/route.test.ts` | Test từ chối bài nộp đính kèm key giả mạo / khóa học khác |
| `src/app/api/submissions/[id]/route.ts` | Chặn sinh signed URL nếu attachment key không khớp format quy định |
| `src/app/api/submissions/[id]/route.test.ts` | Test bảo vệ URL bài nộp khi xem chi tiết |
| `src/app/api/media/audio-upload-url/route.ts` | Xác thực `isCourseTeacher(user.id, courseId)` trước khi giải quyết owner tier & storage |
| `src/app/api/media/audio-upload-url/route.test.ts` | Test 403 khi teacher lạ truyền `courseId` của người khác |
| `src/app/api/media/video/create/route.ts` | Xác thực quyền sở hữu / trợ giảng khóa học trước khi cấp Bunny upload |
| `src/app/api/media/video/create/route.test.ts` | Test 403 khi teacher lạ yêu cầu upload video cho khóa học của người khác |
| `src/app/api/lessons/[id]/content/route.ts` | Bỏ điều kiện `!ctx.user` để học viên đã đăng nhập dùng được `shareToken` |
| `src/app/api/lessons/[id]/content/route.test.ts` | Test học viên đăng nhập xem được bài học PRIVATE qua shareToken |
| `src/app/api/lessons/[id]/quiz/route.ts` | Sửa logic shareToken cho học viên đăng nhập |
| `src/app/api/lessons/[id]/quiz/start/route.ts` | Sửa logic shareToken cho học viên đăng nhập |
| `src/app/api/lessons/[id]/quiz/submit/route.ts` | Sửa logic shareToken cho học viên đăng nhập |
| `src/lib/session-cache.ts` | Bổ sung hàm `evictUserSessions(userId)` xóa session ở cả DB và Redis adapter |
| `src/lib/session-cache.test.ts` | Test hàm `evictUserSessions` |
| `src/lib/auth.ts` | Bổ sung kiểm tra cờ `banned` trong `getAuthContext(req)` |
| `src/lib/auth.test.ts` | Test `getAuthContext` trả về `{ user: null }` khi user có `banned: true` |
| `src/app/api/cron/demo-accounts/route.ts` | Gọi `evictUserSessions` ngay sau khi cập nhật `banned: true` cho demo account |
| `src/app/api/cron/demo-accounts/route.test.ts` | Test cron demo accounts xóa session khi khóa user |
| `prisma/schema.prisma` | Bổ sung indexes cho `ClassMembership`, `AdminAuditLog`, `DeviceLoginRequest` |
| `prisma/migrations/20261019100000_perf_security_indexes/migration.sql` | Migration SQL tạo indexes |
| `src/app/api/device-link/route.ts` | Áp dụng rate limiting và cơ chế dọn dẹp bản ghi hết hạn |
| `src/app/api/device-link/route.test.ts` | Test rate limiting và cleanup trên route device-link |

---

## Chi Tiết Các Task

### Task 1: Ngăn chặn Arbitrary R2 Object Read qua Submission Attachments

**Files:**
- Modify: [src/utils/submission-content.ts](file:///d:/personal_repo/littlehouse-project/src/utils/submission-content.ts)
- Modify: [src/app/api/lessons/[id]/submissions/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/lessons/%5Bid%5D/submissions/route.ts)
- Modify: [src/app/api/submissions/[id]/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/submissions/%5Bid%5D/route.ts)
- Test: [src/utils/submission-content.test.ts](file:///d:/personal_repo/littlehouse-project/src/utils/submission-content.test.ts)
- Test: [src/app/api/lessons/[id]/submissions/route.test.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/lessons/%5Bid%5D/submissions/route.test.ts)

**Interfaces:**
- Consumes: `submissionFileKey(courseId, assignmentId, userId, fileName)`
- Produces: `isSubmissionFileKey(key: string, courseId: string, assignmentId: string, userId: string): boolean`

- [x] **Step 1: Viết failing test cho `isSubmissionFileKey` trong `submission-content.test.ts`**
  ```typescript
  describe("isSubmissionFileKey", () => {
    it("returns true for a valid key matching the exact course, assignment, and user prefix", () => {
      const validKey = "courses/c1/submissions/a1/u1/files/1729000000-doc.pdf";
      expect(isSubmissionFileKey(validKey, "c1", "a1", "u1")).toBe(true);
    });

    it("returns false for keys with path traversal or belonging to different course/assignment/user", () => {
      expect(isSubmissionFileKey("courses/c2/submissions/a1/u1/files/1-doc.pdf", "c1", "a1", "u1")).toBe(false);
      expect(isSubmissionFileKey("courses/c1/submissions/a2/u1/files/1-doc.pdf", "c1", "a1", "u1")).toBe(false);
      expect(isSubmissionFileKey("courses/c1/submissions/a1/u2/files/1-doc.pdf", "c1", "a1", "u1")).toBe(false);
      expect(isSubmissionFileKey("courses/c1/lessons/l1.json", "c1", "a1", "u1")).toBe(false);
      expect(isSubmissionFileKey("courses/c1/submissions/a1/u1/files/../l1.json", "c1", "a1", "u1")).toBe(false);
    });
  });
  ```

- [x] **Step 2: Chạy test để xác nhận test ĐỎ**
  `npx vitest run src/utils/submission-content.test.ts`
  Kỳ vọng: Lỗi "isSubmissionFileKey is not defined".

- [x] **Step 3: Implement `isSubmissionFileKey` trong `src/utils/submission-content.ts`**
  ```typescript
  export function isSubmissionFileKey(
    key: string,
    courseId: string,
    assignmentId: string,
    userId: string,
  ): boolean {
    if (typeof key !== "string" || key.includes("..")) return false;
    const prefix = `courses/${courseId}/submissions/${assignmentId}/${userId}/files/`;
    return key.startsWith(prefix) && key.length > prefix.length;
  }
  ```

- [x] **Step 4: Chạy test xác nhận `submission-content.test.ts` XANH**
  `npx vitest run src/utils/submission-content.test.ts`
  Kỳ vọng: PASS.

- [x] **Step 5: Viết failing test trong `route.test.ts` từ chối attachment key giả mạo**
  Trong `src/app/api/lessons/[id]/submissions/route.test.ts`:
  Thêm test case gửi bài nộp với attachment có `key: "courses/other/lessons/secret.json"`, kỳ vọng server trả về HTTP 400 "Invalid attachment key".

- [x] **Step 6: Áp dụng validation vào `submissions/route.ts` và `submissions/[id]/route.ts`**
  Trong `POST /api/lessons/[id]/submissions`:
  ```typescript
  for (const a of attachments) {
    if (!isSubmissionFileKey(a.key, gate.courseId, assignment.id, user.id)) {
      return jsonError(400, "Invalid attachment key");
    }
  }
  ```
  Trong các hàm map `getSubmissionFileUrl` khi trả kết quả:
  Kiểm tra `isSubmissionFileKey(a.key, courseId, assignmentId, userId)`. Nếu không hợp lệ, trả về `url: null` thay vì ký presigned URL.

- [x] **Step 7: Chạy kiểm thử endpoint submissions**
  `npx vitest run src/app/api/lessons/[id]/submissions/route.test.ts`
  `npx vitest run src/app/api/submissions/[id]/route.test.ts`
  Kỳ vọng: Toàn bộ PASS.

- [x] **Step 8: Prettier & Git commit Task 1**
  `npx prettier --write src/utils/submission-content.ts src/utils/submission-content.test.ts src/app/api/lessons/[id]/submissions/route.ts src/app/api/submissions/[id]/route.ts`
  `git commit -m "fix(security): prevent arbitrary R2 object read via submission attachments oracle"`

---

### Task 2: Khóa IDOR & Storage Quota Theft trong Media Upload APIs

**Files:**
- Modify: [src/app/api/media/audio-upload-url/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/media/audio-upload-url/route.ts)
- Modify: [src/app/api/media/video/create/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/media/video/create/route.ts)
- Test: [src/app/api/media/audio-upload-url/route.test.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/media/audio-upload-url/route.test.ts)
- Test: [src/app/api/media/video/create/route.test.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/media/video/create/route.test.ts)

**Interfaces:**
- Consumes: `isCourseTeacher(userId: string, courseId: string): Promise<boolean>` từ `src/lib/auth.ts`

- [x] **Step 1: Viết failing test trong `audio-upload-url/route.test.ts`**
  Thêm test case: Teacher A (không phải owner, không phải co-teacher của course C1) gọi `POST /api/media/audio-upload-url` với `{ courseId: "c1", ... }`.
  Kỳ vọng: Nhận HTTP 403 "You do not have permission for this course".

- [x] **Step 2: Chạy test để xác nhận test ĐỎ**
  `npx vitest run src/app/api/media/audio-upload-url/route.test.ts`
  Kỳ vọng: FAIL (hiện tại đang trả 200 vì chỉ tìm owner và trừ quota).

- [x] **Step 3: Bổ sung kiểm tra quyền sở hữu trong `src/app/api/media/audio-upload-url/route.ts`**
  ```typescript
  import { isCourseTeacher, requireAuth } from "@/lib/auth";
  // ...
  if (courseId) {
    const isTeacher = await isCourseTeacher(user.id, courseId);
    if (!isTeacher && user.role !== "admin") {
      return jsonError(403, "You do not have permission for this course");
    }
    // Tiếp tục tính ownerTier và assertStorageWithin
  }
  ```

- [x] **Step 4: Chạy lại test `audio-upload-url/route.test.ts` xác nhận XANH**
  `npx vitest run src/app/api/media/audio-upload-url/route.test.ts`
  Kỳ vọng: PASS.

- [x] **Step 5: Viết failing test trong `video/create/route.test.ts`**
  Tương tự: Teacher A truyền `courseId` của giáo viên khác để tạo Bunny video.
  Kỳ vọng: Nhận HTTP 403 "You do not have permission for this course".

- [x] **Step 6: Bổ sung kiểm tra quyền sở hữu trong `src/app/api/media/video/create/route.ts`**
  Áp dụng cùng cơ chế:
  ```typescript
  if (courseId) {
    const isTeacher = await isCourseTeacher(user.id, courseId);
    if (!isTeacher && user.role !== "admin") {
      return jsonError(403, "You do not have permission for this course");
    }
  }
  ```

- [x] **Step 7: Chạy lại test `video/create/route.test.ts` xác nhận XANH**
  `npx vitest run src/app/api/media/video/create/route.test.ts`
  Kỳ vọng: PASS.

- [x] **Step 8: Prettier & Git commit Task 2**
  `npx prettier --write src/app/api/media/audio-upload-url/route.ts src/app/api/media/video/create/route.ts`
  `git commit -m "fix(security): prevent course storage quota theft in media upload routes"`

---

### Task 3: Sửa Lỗi Share Link Paradox Cho Học Viên Đã Đăng Nhập

**Files:**
- Modify: [src/app/api/lessons/[id]/content/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/lessons/%5Bid%5D/content/route.ts)
- Modify: [src/app/api/lessons/[id]/quiz/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/lessons/%5Bid%5D/quiz/route.ts)
- Modify: [src/app/api/lessons/[id]/quiz/start/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/lessons/%5Bid%5D/quiz/start/route.ts)
- Modify: [src/app/api/lessons/[id]/quiz/submit/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/lessons/%5Bid%5D/quiz/submit/route.ts)
- Test: [src/app/api/lessons/[id]/content/route.test.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/lessons/%5Bid%5D/content/route.test.ts)
- Test: [src/app/api/lessons/[id]/quiz/route.test.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/lessons/%5Bid%5D/quiz/route.test.ts)

**Interfaces:**
- Consumes: `verifyShareToken(courseId: string, token: string | null): Promise<boolean>` từ `src/lib/share-access.ts`

- [x] **Step 1: Viết failing test trong `content/route.test.ts`**
  Thêm test case: User đã đăng nhập (`ctx.user` là học viên), khóa học là `PRIVATE`, học viên **chưa ghi danh** (`canView = false`), request gửi kèm `?share=valid_token`.
  Kỳ vọng: HTTP 200 OK trả về nội dung bài học.

- [x] **Step 2: Chạy test để xác nhận test ĐỎ**
  `npx vitest run src/app/api/lessons/[id]/content/route.test.ts`
  Kỳ vọng: FAIL (nhận 404 vì `!ctx.user` là false khiến `guest = false`).

- [x] **Step 3: Cập nhật logic kiểm tra share token trong 4 routes**
  Tại:
  - `src/app/api/lessons/[id]/content/route.ts:36-37`
  - `src/app/api/lessons/[id]/quiz/route.ts:69-70`
  - `src/app/api/lessons/[id]/quiz/start/route.ts:53-54`
  - `src/app/api/lessons/[id]/quiz/submit/route.ts:42-43`

  Thay đổi:
  ```typescript
  // CŨ:
  // const guest = !ctx.user && (await verifyShareToken(gate.courseId, shareToken));
  // if (!gate.canView && !guest) return jsonError(404, "Lesson not found");

  // MỚI: Bất kể đã đăng nhập hay chưa, token chia sẻ hợp lệ đều mở quyền xem
  const hasShareAccess = shareToken ? await verifyShareToken(gate.courseId, shareToken) : false;
  if (!gate.canView && !hasShareAccess) return jsonError(404, "Lesson not found");
  ```

- [x] **Step 4: Chạy test xác nhận tất cả XANH**
  `npx vitest run src/app/api/lessons/[id]/content/route.test.ts`
  `npx vitest run src/app/api/lessons/[id]/quiz/route.test.ts`
  `npx vitest run src/app/api/lessons/[id]/quiz/start/route.test.ts`
  `npx vitest run src/app/api/lessons/[id]/quiz/submit/route.test.ts`
  Kỳ vọng: Toàn bộ PASS.

- [x] **Step 5: Prettier & Git commit Task 3**
  `npx prettier --write src/app/api/lessons/[id]/content/route.ts src/app/api/lessons/[id]/quiz/route.ts src/app/api/lessons/[id]/quiz/start/route.ts src/app/api/lessons/[id]/quiz/submit/route.ts`
  `git commit -m "fix(auth): allow logged-in students to access private lessons via valid share token"`

---

### Task 4: Chống Zombie Sessions & Kiểm Soát Trạng Thái Banned

**Files:**
- Modify: [src/lib/session-cache.ts](file:///d:/personal_repo/littlehouse-project/src/lib/session-cache.ts)
- Modify: [src/lib/auth.ts](file:///d:/personal_repo/littlehouse-project/src/lib/auth.ts)
- Modify: [src/app/api/cron/demo-accounts/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/cron/demo-accounts/route.ts)
- Test: [src/lib/session-cache.test.ts](file:///d:/personal_repo/littlehouse-project/src/lib/session-cache.test.ts)
- Test: [src/lib/auth.test.ts](file:///d:/personal_repo/littlehouse-project/src/lib/auth.test.ts)
- Test: [src/app/api/cron/demo-accounts/route.test.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/cron/demo-accounts/route.test.ts)

**Interfaces:**
- Produces: `evictUserSessions(userId: string): Promise<void>` trong `src/lib/session-cache.ts`

- [x] **Step 1: Viết failing test cho `evictUserSessions` trong `session-cache.test.ts`**
  Kiểm tra rằng hàm xóa sessions qua internal adapter và gọi `prisma.session.deleteMany({ where: { userId } })`.

- [x] **Step 2: Implement `evictUserSessions` trong `src/lib/session-cache.ts`**
  ```typescript
  export async function evictUserSessions(userId: string): Promise<void> {
    try {
      const ctx = await auth.$context;
      const sessions = await ctx.internalAdapter.listSessions(userId);
      if (sessions && sessions.length > 0) {
        await ctx.internalAdapter.deleteSessions(sessions.map((s) => s.token));
      }
    } catch (err) {
      console.error(`[session-cache] adapter deleteSessions failed for ${userId}:`, err);
    }
    try {
      await prisma.session.deleteMany({ where: { userId } });
    } catch (err) {
      console.error(`[session-cache] db deleteMany failed for ${userId}:`, err);
    }
  }
  ```

- [x] **Step 3: Bổ sung kiểm tra cờ `banned` trong `src/lib/auth.ts`**
  Trong `getAuthContext(req: NextRequest)`:
  ```typescript
  export async function getAuthContext(req: NextRequest): Promise<AuthContext> {
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session?.user) return { user: null };
    if ((session.user as { banned?: boolean | null }).banned) return { user: null };
    // ...
  ```

- [x] **Step 4: Cập nhật Cron Job trong `src/app/api/cron/demo-accounts/route.ts`**
  ```typescript
  import { evictUserSessions } from "@/lib/session-cache";
  // ...
  for (const u of expired) {
    await prisma.user.update({
      where: { id: u.id },
      data: {
        banned: true,
        banReason: "Tài khoản demo — hết 14 ngày kể từ lần đăng nhập đầu",
        updatedAt: new Date(),
      },
    });
    await evictUserSessions(u.id);
  }
  ```

- [x] **Step 5: Chạy test xác nhận XANH**
  `npx vitest run src/lib/session-cache.test.ts`
  `npx vitest run src/lib/auth.test.ts`
  `npx vitest run src/app/api/cron/demo-accounts/route.test.ts`
  Kỳ vọng: Toàn bộ PASS.

- [x] **Step 6: Prettier & Git commit Task 4**
  `npx prettier --write src/lib/session-cache.ts src/lib/auth.ts src/app/api/cron/demo-accounts/route.ts`
  `git commit -m "fix(auth): evict active sessions and enforce banned check on expired demo accounts"`

---

### Task 5: Bổ Sung Database Composite Indexes Chống Full Table Scan

**Files:**
- Modify: [prisma/schema.prisma](file:///d:/personal_repo/littlehouse-project/prisma/schema.prisma)
- Create: `prisma/migrations/20261019100000_perf_security_indexes/migration.sql`

- [x] **Step 1: Cập nhật `prisma/schema.prisma`**
  1. Thêm vào model `ClassMembership` ([line 1334](file:///d:/personal_repo/littlehouse-project/prisma/schema.prisma#L1334)):
     ```prisma
     @@index([courseId, userId])
     ```
  2. Thêm vào model `AdminAuditLog`:
     ```prisma
     @@index([createdAt])
     ```
  3. Thêm vào model `DeviceLoginRequest` ([line 1810](file:///d:/personal_repo/littlehouse-project/prisma/schema.prisma#L1810)):
     ```prisma
     @@index([expiresAt])
     ```

- [x] **Step 2: Viết migration SQL thủ công theo quy định repo**
  Tạo `prisma/migrations/20261019100000_perf_security_indexes/migration.sql`:
  ```sql
  -- Performance and housekeeping indexes
  CREATE INDEX IF NOT EXISTS "class_memberships_courseId_userId_idx" ON "littlehouse"."class_memberships"("courseId", "userId");
  CREATE INDEX IF NOT EXISTS "admin_audit_logs_createdAt_idx" ON "littlehouse"."admin_audit_logs"("createdAt");
  CREATE INDEX IF NOT EXISTS "device_login_requests_expiresAt_idx" ON "littlehouse"."device_login_requests"("expiresAt");
  ```

- [x] **Step 3: Chạy `npm run db:generate`**
  Cập nhật Prisma Client types để nhận diện schema mới.

- [x] **Step 4: Chạy test regression cho các module liên quan**
  `npx vitest run src/app/api/courses/[id]/enroll/route.test.ts`
  `npx vitest run src/lib/class-roster.test.ts`
  Kỳ vọng: PASS.

- [x] **Step 5: Prettier & Git commit Task 5**
  `npx prettier --write prisma/schema.prisma`
  `git commit -m "perf(db): add composite indexes for class_memberships, audit logs, and device link"`

---

### Task 6: Rate Limiting & Dọn Dẹp Bản Ghi Hết Hạn DeviceLoginRequest

**Files:**
- Modify: [src/app/api/device-link/route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/device-link/route.ts)
- Test: [src/app/api/device-link/route.test.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/device-link/route.test.ts)

- [x] **Step 1: Viết test cho rate limiting và cleanup trong `device-link/route.test.ts`**
  Kiểm tra rằng endpoint gọi `enforceRateLimit` theo IP và thực hiện xóa các bản ghi `DeviceLoginRequest` có `expiresAt < now`.

- [x] **Step 2: Implement trong `src/app/api/device-link/route.ts`**
  ```typescript
  import { enforceRateLimit } from "@/lib/rate-limit";
  // ...
  export async function POST(req: NextRequest) {
    try {
      const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
      await enforceRateLimit(ip, { name: "device-link", limit: 20, windowSec: 60 });

      // Opportunistic cleanup: dọn dẹp các yêu cầu QR đã hết hạn trước đó
      prisma.deviceLoginRequest
        .deleteMany({
          where: { expiresAt: { lt: new Date() } },
        })
        .catch(() => {});
      // Tiếp tục luồng tạo request
  ```

- [x] **Step 3: Chạy test xác nhận XANH**
  `npx vitest run src/app/api/device-link/route.test.ts`
  Kỳ vọng: PASS.

- [x] **Step 4: Prettier & Git commit Task 6**
  `npx prettier --write src/app/api/device-link/route.ts`
  `git commit -m "fix(security): enforce rate limiting and purge expired device login requests"`

---

## Nghiệm Thu & Kiểm Thử Toàn Diện (Verification)

Sau khi hoàn tất cả 6 Task:
- [x] Chạy toàn bộ test suites của các module bị ảnh hưởng:
  `npx vitest run src/utils/submission-content.test.ts src/app/api/lessons/[id]/submissions/route.test.ts src/app/api/media/audio-upload-url/route.test.ts src/app/api/media/video/create/route.test.ts src/app/api/lessons/[id]/content/route.test.ts src/lib/session-cache.test.ts src/lib/auth.test.ts src/app/api/device-link/route.test.ts`
- [x] Kiểm tra type check: `npx tsc --noEmit`
- [x] Báo cáo tóm tắt kết quả cho người dùng.
