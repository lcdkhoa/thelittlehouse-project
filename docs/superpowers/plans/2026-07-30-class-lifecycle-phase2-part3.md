# Pha 2 — Vòng đời Lớp học + Ghế — Phần 3 (Task 12–20)

> Tiếp ngay sau Task 11 của `…-part2.md`. **Global Constraints ở file 1 vẫn áp dụng nguyên văn.**

---

## Task 12: Đọc roster / sổ điểm / chứng chỉ theo `ClassMembership`

**Files:**

- Modify: `src/lib/gradebook.ts` (khối lấy học viên, `:101-108`)
- Modify: `src/lib/course-progress.ts`
- Modify: `src/lib/teacher-hub.ts` (`:65,119,138,257,270,283`)
- Modify: `src/lib/cert-service.ts`
- Test: `src/lib/gradebook.test.ts`, `src/lib/teacher-hub.test.ts`, `src/lib/cert-service.test.ts` (**bổ sung + sửa kỳ vọng**)

**Interfaces:**

- Consumes: `getClassMemberIds`, `getManagedMemberIds`, `hasManagedMembership` (Task 4).
- Produces:
  - `buildGradebook(courseId: string, opts?: { classId?: string; userIds?: string[]; skip?: number; take?: number })` — thêm `classId`
  - `getCourseProgress(courseId: string, opts?: { classId?: string })`
  - `getCourseLessonStats(courseId: string, opts?: { classId?: string })`
  - `isEligibleForCertificate(userId: string, courseId: string): Promise<boolean>` (mới, trong `cert-service.ts`)

- [ ] **Step 1: Viết test đỏ cho `buildGradebook` phạm vi lớp**

```ts
it("classId ⇒ học viên lấy từ ClassMembership, KHÔNG từ Enrollment", async () => {
  vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2"]);
  prismaMock.user.findMany.mockResolvedValue([
    { id: "u1", name: "An", email: "a@x", image: null },
    { id: "u2", name: "Bình", email: "b@x", image: null },
  ]);
  // … gọi buildGradebook("c1", { classId: "cls1" })
  expect(prismaMock.enrollment.findMany).not.toHaveBeenCalled();
  expect(prismaMock.user.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: { in: ["u1", "u2"] } },
      orderBy: { name: "asc" },
    }),
  );
});

it("totalStudents = số thành viên lớp, không phải số ghi danh khóa", async () => {
  vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2", "u3"]);
  prismaMock.user.findMany.mockResolvedValue([]);
  const gb = await buildGradebook("c1", { classId: "cls1", take: 2 });
  expect(gb.totalStudents).toBe(3);
  expect(prismaMock.enrollment.count).not.toHaveBeenCalled();
});

it("S2: membership trùng (nhận→gỡ→nhận lại) chỉ ra MỘT dòng học viên", async () => {
  // getClassMemberIds đã dedupe; test này khoá hành vi ở tầng gradebook nữa
  vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
  prismaMock.user.findMany.mockResolvedValue([{ id: "u1", name: "An", email: "a@x", image: null }]);
  const gb = await buildGradebook("c1", { classId: "cls1" });
  expect(gb.students).toHaveLength(1);
});

it("phân trang (skip/take) áp trên truy vấn user, không trên membership", async () => {
  vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2", "u3"]);
  prismaMock.user.findMany.mockResolvedValue([]);
  await buildGradebook("c1", { classId: "cls1", skip: 1, take: 1 });
  expect(prismaMock.user.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ skip: 1, take: 1 }),
  );
});

it("KHÔNG có classId ⇒ giữ nguyên đường cũ (đọc Enrollment) — tương thích ngược", async () => {
  prismaMock.enrollment.count.mockResolvedValue(2);
  prismaMock.enrollment.findMany.mockResolvedValue([]);
  await buildGradebook("c1");
  expect(prismaMock.enrollment.findMany).toHaveBeenCalled();
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/gradebook.test.ts 2>&1 | tail -20
```

Expected: FAIL — `buildGradebook` chưa nhận `classId`.

- [ ] **Step 3: Sửa `buildGradebook`**

Thay khối `:101-108` bằng:

```ts
// Nguồn danh sách học viên (§3.3): `ClassMembership` khi có phạm vi lớp, còn
// không thì giữ đường cũ theo `Enrollment` (tương thích ngược cho màn chưa có
// bộ chọn lớp).
//
// `ClassMembership` CỐ Ý không có quan hệ FK ⇒ không `include: { user }` được,
// nên phải hai bước: memberships → userIds → user.findMany. Sắp xếp theo tên và
// phân trang chuyển sang truy vấn `user`.
let students: { id: string; name: string; email: string; image: string | null }[];
let totalStudents: number;

if (opts.classId) {
  const memberIds = await getClassMemberIds(opts.classId);
  const scoped = opts.userIds ? memberIds.filter((id) => opts.userIds!.includes(id)) : memberIds;
  totalStudents = memberIds.length;
  students = scoped.length
    ? await prisma.user.findMany({
        where: { id: { in: scoped } },
        select: { id: true, name: true, email: true, image: true },
        orderBy: { name: "asc" },
        ...(opts.skip != null ? { skip: opts.skip } : {}),
        ...(opts.take != null ? { take: opts.take } : {}),
      })
    : [];
} else {
  totalStudents = await prisma.enrollment.count({ where: { courseId } });
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId, ...(opts.userIds ? { userId: { in: opts.userIds } } : {}) },
    select: { user: { select: { id: true, name: true, email: true, image: true } } },
    orderBy: { user: { name: "asc" } },
    ...(opts.skip != null ? { skip: opts.skip } : {}),
    ...(opts.take != null ? { take: opts.take } : {}),
  });
  students = enrollments.map((e) => e.user);
}
```

và đổi chữ ký: `opts: { classId?: string; userIds?: string[]; skip?: number; take?: number } = {}`. Thêm `import { getClassMemberIds } from "./class-roster";`.

**Lưu ý kiểu:** `prisma.user.findMany` trả `name: string | null`; `GradebookStudent.user.name` là `string`. Kiểm kiểu thật của `GradebookStudent` và giữ nguyên hình dạng cũ (đường `Enrollment` cũng lấy `name` từ `user`) — nếu kiểu cũ là `string` thì nó vốn đã sai kiểu và `tsc` sẽ chỉ ra; sửa thành `string | null` ở cả hai đường thay vì `as` bừa.

- [ ] **Step 4: `getCourseProgress` + `getCourseLessonStats` nhận phạm vi lớp**

Cả hai thêm `opts?: { classId?: string }`. Khi có `classId`: lấy `memberIds = await getClassMemberIds(classId)` rồi lọc mọi truy vấn theo `userId: { in: memberIds }`.

**§13.8 luật 2 — `missing` phải scope CẢ HAI vế.** Ở `teacher-hub.ts:283`:

```ts
// `enrolled` và `_count.submissions` PHẢI cùng phạm vi thành viên lớp. Scope
// một vế thôi thì hiệu số sai (bài của học viên tự do trừ vào số học viên của
// lớp) và `Math.max(0, …)` che mất dấu hiệu.
const missing = Math.max(0, enrolled - submissionsInScope);
```

Nghĩa là `_count: { select: { submissions: true } }` không dùng được nữa khi có phạm vi lớp — phải `prisma.submission.count({ where: { assignmentId, userId: { in: memberIds } } })` hoặc `groupBy` theo `assignmentId` với cùng `userId in`.

Test bắt buộc:

```ts
it("§13.8 luật 2: missing dùng CÙNG phạm vi cho enrolled và submissions", async () => {
  // 3 thành viên lớp, 1 bài nộp của thành viên + 5 bài nộp của học viên TỰ DO
  // Expected: missing = 2 (không phải 0, không âm)
});
```

- [ ] **Step 5: Hàng chờ chấm chỉ chứa thành viên lớp MANAGED**

`teacher-hub.ts:65` (`prisma.submission.findMany`) và `:119`/`:138` (`groupBy`): thêm `userId: { in: await getManagedMemberIds(courseId) }`.

Test:

```ts
it("bài nộp của HỌC VIÊN TỰ DO không vào hàng chờ chấm (Đ9)", async () => {
  vi.mocked(getManagedMemberIds).mockResolvedValue(["u1"]);
  // Expected: where của submission.findMany có userId: { in: ["u1"] }
});

it("khóa không có lớp MANAGED nào ⇒ hàng chờ chấm rỗng, không truy vấn submission", async () => {
  vi.mocked(getManagedMemberIds).mockResolvedValue([]);
  // Expected: kết quả rỗng
});
```

- [ ] **Step 6: `cert-service.ts` — chỉ cấp cho thành viên lớp MANAGED**

Thêm vào `cert-service.ts`:

```ts
/**
 * Đủ điều kiện NHẬN chứng chỉ: phải đã từng ở một lớp MANAGED của khóa (§5.9).
 * Học viên tự học không nhận chứng chỉ — đó là một trong những thứ nằm sau lằn
 * ranh trả phí, và lằn ranh này tự cưỡng chế: muốn né phí thì phải bỏ roster + sổ
 * điểm + chấm bài + chứng chỉ.
 *
 * Đọc `ClassMembership` kể cả hàng đã `leftAt` ⇒ **từng vào lớp là vĩnh viễn đủ
 * điều kiện** (§13.8 luật 7): học xong kỳ, lớp kết thúc, chuyển sang lớp OPEN —
 * không được vì thế mà mất chứng chỉ. Sai về phía an toàn, cố ý.
 */
export async function isEligibleForCertificate(userId: string, courseId: string): Promise<boolean> {
  return hasManagedMembership(userId, courseId);
}
```

và trong `checkAndIssueCert`, thêm chốt này **cùng chỗ** với các early-return hiện có (`:56-72`):

```ts
// Học viên tự do không nhận chứng chỉ (§5.9).
if (!(await isEligibleForCertificate(userId, courseId))) return null;
```

Test:

```ts
it("thành viên lớp MANAGED hoàn thành ⇒ được cấp chứng chỉ", async () => {
  /* … */
});
it("HỌC VIÊN TỰ DO hoàn thành ⇒ KHÔNG cấp (Đ9/§5.9)", async () => {
  /* … */
});
it("lớp đã ENDED, học viên đã chuyển sang OPEN ⇒ VẪN cấp (§13.8 luật 7)", async () => {
  vi.mocked(hasManagedMembership).mockResolvedValue(true); // có hàng đã leftAt
  // Expected: cấp
});
it("KHÔNG thu hồi chứng chỉ đã cấp khi bị gỡ khỏi lớp", async () => {
  // Expected: không có certificate.update/delete nào ở đường này
});
```

- [ ] **Step 7: Chạy + build**

```bash
npx vitest run src/lib/gradebook.test.ts src/lib/teacher-hub.test.ts src/lib/cert-service.test.ts src/lib/course-progress.test.ts 2>&1 | tail -25
npm run build 2>&1 | tail -20
```

Expected: PASS + build xanh.

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/lib/gradebook.ts src/lib/course-progress.ts src/lib/teacher-hub.ts src/lib/cert-service.ts
git add -A
git commit -m "refactor(class): roster/so diem/chung chi doc theo ClassMembership"
```

---

## Task 13: Thông báo theo lớp (S6 — hai lỗi ngược nhau)

**Files:**

- Modify: `src/lib/notifications.ts` (`createCourseAnnouncement`, `getVisibleCourseIds`, `getInbox`, `listCourseAnnouncements`)
- Modify: `src/app/api/courses/[id]/announcements/route.ts`
- Modify: `src/lib/validation.ts` (`courseAnnouncementSchema` thêm `classId`)
- Test: `src/lib/notifications.test.ts`, `src/app/api/courses/[id]/announcements/route.test.ts`

**Interfaces:**

- Consumes: `getClassMemberIds` (Task 4).
- Produces: `createCourseAnnouncement(input & { classId: string })`; `listCourseAnnouncements(courseId, opts?: { classId?: string })`; helper nội bộ `getVisibleClassIds(userId)`.

- [ ] **Step 1: Viết test đỏ**

```ts
describe("createCourseAnnouncement", () => {
  it("classId BẮT BUỘC — ghi vào hàng notification", async () => {
    await createCourseAnnouncement({ courseId: "c1", classId: "cls1", title: "T", body: "B" });
    expect(prismaMock.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ classId: "cls1" }) }),
    );
  });
});

describe("getInbox — S6b", () => {
  it("HỌC VIÊN chỉ thấy thông báo của lớp mình đang/đã ở", async () => {
    // memberships: [cls1]; notification classId=cls2 ⇒ không thấy
  });

  it("HỌC VIÊN TỰ DO (chỉ ở lớp OPEN) KHÔNG nhận thông báo lớp", async () => {
    // memberships: [] ⇒ nhánh COURSE phải loại mọi hàng có classId
  });

  it("S6b: CHỦ KHÓA vẫn thấy thông báo của chính mình dù không phải thành viên lớp", async () => {
    // owned: [c1], memberships: [] ⇒ vẫn thấy notification classId=cls1 của c1
  });

  it("S6b: TRỢ GIẢNG ACCEPTED vẫn thấy thông báo lớp của khóa mình phụ", async () => {
    /* … */
  });

  it("dữ liệu cũ (classId = null) vẫn hiện cho người đã ghi danh", async () => {
    // notification classId=null, courseId=c1, user enrolled c1 ⇒ thấy
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/notifications.test.ts 2>&1 | tail -20
```

- [ ] **Step 3: Sửa `notifications.ts`**

`createCourseAnnouncement` thêm `classId: string` vào input (bắt buộc) và vào `data`.

`getVisibleCourseIds` tách thành hai kết quả:

```ts
/**
 * Nguồn hiển thị cho nhánh COURSE của chuông. Trả BA nhóm vì luật khác nhau (S6b):
 *   `teamCourseIds` — khóa mình sở hữu / phụ giảng: thấy MỌI thông báo của khóa,
 *                     KỂ CẢ thông báo có classId. Nếu lọc cả nhóm này thì giáo
 *                     viên mất lịch sử thông báo của CHÍNH MÌNH trên chuông.
 *   `enrolledCourseIds` — khóa mình học: chỉ thấy thông báo KHÔNG có classId
 *                     (dữ liệu cũ).
 *   `memberClassIds` — lớp mình đang/đã ở: thấy thông báo có đúng classId đó.
 *                     Đọc `ClassMembership` kể cả hàng đã `leftAt` — lớp kết thúc
 *                     không được làm học viên mất lịch sử thông báo kỳ vừa học.
 */
async function getNotificationScope(userId: string): Promise<{
  teamCourseIds: string[];
  enrolledCourseIds: string[];
  memberClassIds: string[];
}> {
  const [enrollments, owned, coTaught, memberships] = await Promise.all([
    prisma.enrollment.findMany({ where: { userId }, select: { courseId: true } }),
    prisma.course.findMany({ where: { ownerId: userId }, select: { id: true } }),
    prisma.courseTeacher.findMany({
      where: { userId, status: "ACCEPTED" },
      select: { courseId: true },
    }),
    prisma.classMembership.findMany({ where: { userId }, select: { classId: true } }),
  ]);
  return {
    teamCourseIds: [...new Set([...owned.map((c) => c.id), ...coTaught.map((t) => t.courseId)])],
    enrolledCourseIds: [...new Set(enrollments.map((e) => e.courseId))],
    memberClassIds: [...new Set(memberships.map((m) => m.classId))],
  };
}
```

Trong `getInbox`, nhánh COURSE của `or` thành ba điều kiện:

```ts
if (scope.teamCourseIds.length > 0) {
  or.push({ audience: "COURSE", courseId: { in: scope.teamCourseIds } });
}
if (scope.enrolledCourseIds.length > 0) {
  // Dữ liệu cũ: thông báo trước pha 2 không có classId.
  or.push({ audience: "COURSE", courseId: { in: scope.enrolledCourseIds }, classId: null });
}
if (scope.memberClassIds.length > 0) {
  or.push({ audience: "COURSE", classId: { in: scope.memberClassIds } });
}
```

`listCourseAnnouncements(courseId, opts)` thêm `classId` vào `where` khi được truyền.

- [ ] **Step 4: Sửa route announcements + schema**

`courseAnnouncementSchema` thêm `classId: z.string().min(1)`.

Trong `POST`, sau khi parse: `resolveClassForCourse(classId, courseId)` ⇒ `null` thì `jsonError(404, "Class not found")` (**S4** — chống gửi thông báo vào lớp của khóa khác). Truyền `classId` vào `createCourseAnnouncement`. Email Ultra chỉ gửi cho **thành viên lớp** (`getClassMemberIds`), không phải mọi người ghi danh.

`GET` nhận `?class=` để lọc lịch sử theo lớp.

**S6a — audience 0 người:** thêm vào `GET` một trường `canAnnounce`:

```ts
// Khóa chưa có lớp MANAGED nào ⇒ không có ai để gửi (học viên tự do không
// nhận thông báo lớp, §5.9). Trả cờ này để UI KHOÁ nút Gửi kèm lời giải
// thích, thay vì cho bấm rồi gửi vào hư không.
const classes = await listClasses(courseId);
const canAnnounce = classes.some((c) => c.kind === "MANAGED");
return jsonOk({ items, canAnnounce, classes });
```

Test route: 4 vai; `classId` thiếu ⇒ 400; `classId` của khóa khác ⇒ 404; khóa không có lớp MANAGED ⇒ `canAnnounce: false`.

- [ ] **Step 5: Chạy + build + commit**

```bash
npx vitest run src/lib/notifications.test.ts "src/app/api/courses/[id]/announcements" 2>&1 | tail -20
npm run build 2>&1 | tail -20
npx prettier --write src/lib/notifications.ts src/lib/validation.ts "src/app/api/courses/[id]/announcements/route.ts"
git add -A && git commit -m "feat(notify): thong bao theo lop, giu lich su cho nhom giang day"
```

---

## Task 14: `owner-transfer-core.ts` — hai phép kiểm ghế

**Files:**

- Modify: `src/lib/owner-transfer-core.ts` (`:165`), `src/lib/owner-transfer.ts` (chỗ dựng input)
- Test: `src/lib/owner-transfer-core.test.ts`, `src/lib/owner-transfer.test.ts`

**Interfaces:**

- Consumes: `countOwnerSeats` (Task 3), `listClasses` (Task 4).
- Produces: input của core thêm `course.classSeats: number[]` (ghế từng lớp MANAGED ACTIVE) và `recipient.currentSeats: number`; warning code mới `ACCOUNT_SEAT_CAP_EXCEEDED`.

- [ ] **Step 1: Viết test đỏ**

```ts
it("mỗi lớp vượt trần-mỗi-lớp của người nhận ⇒ warning STUDENT_CAP_BELOW_CURRENT", () => {
  // classSeats: [80], recipient.limits.maxStudentsPerCourse: 60
});

it("tổng ghế SAU CHUYỂN vượt trần tài khoản người nhận ⇒ ACCOUNT_SEAT_CAP_EXCEEDED", () => {
  // classSeats: [30, 20] = 50; recipient.currentSeats: 180; accountLimit: 200 ⇒ 230 > 200
});

it("từng lớp đều vừa nhưng TỔNG không vừa ⇒ vẫn cảnh báo (đây là bug cũ)", () => {
  // classSeats: [50, 50], perClass 60 (vừa), account 80, currentSeats 0 ⇒ 100 > 80
});

it("không lớp MANAGED nào ⇒ không warning ghế", () => {
  // classSeats: []
});

it("lớp ENDED không tính vào tổng chuyển", () => {
  // owner-transfer.ts chỉ đưa lớp MANAGED ACTIVE vào classSeats
});
```

- [ ] **Step 2: Sửa core**

Thay khối `:165-172`:

```ts
// Trần ghế của người NHẬN, hai phép kiểm khác nhau — một lớp vừa không có nghĩa
// là tổng vừa (§6). `enrollmentCount` thô của bản cũ không phân biệt được: nó
// đếm mọi ghi danh của khóa, kể cả người học tự do (vốn tốn 0 ghế).
const overPerClass = course.classSeats.filter((n) => n > recipient.limits.maxStudentsPerCourse);
if (overPerClass.length > 0) {
  warnings.push({
    code: "STUDENT_CAP_BELOW_CURRENT",
    limit: recipient.limits.maxStudentsPerCourse,
    current: Math.max(...overPerClass),
  });
}

const transferred = course.classSeats.reduce((a, b) => a + b, 0);
const seatsAfter = recipient.currentSeats + transferred;
if (seatsAfter > recipient.limits.maxActiveStudents) {
  warnings.push({
    code: "ACCOUNT_SEAT_CAP_EXCEEDED",
    limit: recipient.limits.maxActiveStudents,
    current: seatsAfter,
  });
}
```

Thêm `maxActiveStudents` vào `recipient.limits` và `currentSeats` vào `recipient` (kiểu + chỗ dựng ở `owner-transfer.ts`). Ở `owner-transfer.ts`, dựng `classSeats` từ `listClasses(courseId)` lọc `kind==="MANAGED" && status==="ACTIVE"` map `seatCount`, và `currentSeats` từ `countOwnerSeats(recipientId)`.

Thêm khoá i18n cho `ACCOUNT_SEAT_CAP_EXCEEDED` (vi + en) ở chỗ đang render các warning code khác — grep `STUDENT_CAP_BELOW_CURRENT` trong `src/i18n/messages/vi.ts` để tìm đúng nhánh.

- [ ] **Step 3: Chạy + commit**

```bash
npx vitest run src/lib/owner-transfer-core.test.ts src/lib/owner-transfer.test.ts 2>&1 | tail -20
npx prettier --write src/lib/owner-transfer-core.ts src/lib/owner-transfer.ts
git add -A && git commit -m "fix(transfer): kiem ca tran moi lop va tran tai khoan nguoi nhan"
```

---

## Task 15: Lằn ranh học viên tự do (Đ9 / §5.9)

**Files:**

- Modify: `src/app/api/lessons/[id]/submissions/route.ts` (GET nhánh teacher, POST attachments)
- Test: `src/app/api/lessons/[id]/submissions/route.test.ts`

**Interfaces:**

- Consumes: `hasManagedMembership`, `getManagedMemberIds` (Task 4).
- Produces: POST trả 403 `FREE_LEARNER_NO_ATTACHMENTS` khi học viên tự do gửi `attachments`; GET nhánh teacher lọc theo thành viên MANAGED; response học viên thêm `selfCheckOnly: boolean`.

- [ ] **Step 1: Viết test đỏ**

```ts
it("HỌC VIÊN TỰ DO nộp bài dạng CHỮ ⇒ 200 (Đ9: tự đối chiếu đáp án mẫu)", async () => {
  vi.mocked(hasManagedMembership).mockResolvedValue(false);
  // body: { text: "..." } ⇒ 200
});

it("HỌC VIÊN TỰ DO gửi attachments ⇒ 403 FREE_LEARNER_NO_ATTACHMENTS", async () => {
  vi.mocked(hasManagedMembership).mockResolvedValue(false);
  // body: { attachments: [{ key, name, size, mime }] } ⇒ 403
});

it("THÀNH VIÊN LỚP gửi attachments ⇒ 200", async () => {
  vi.mocked(hasManagedMembership).mockResolvedValue(true);
});

it("bài nộp của học viên tự do KHÔNG sinh thông báo cho giáo viên", async () => {
  vi.mocked(hasManagedMembership).mockResolvedValue(false);
  // Expected: createTransactionalNotification không được gọi
});

it("GIÁO VIÊN xem danh sách bài nộp: chỉ thấy bài của thành viên lớp MANAGED", async () => {
  vi.mocked(getManagedMemberIds).mockResolvedValue(["u1"]);
  // Expected: submission.findMany where có userId: { in: ["u1"] }
});

it("response của học viên tự do có selfCheckOnly: true để UI nói rõ", async () => {
  vi.mocked(hasManagedMembership).mockResolvedValue(false);
  // Expected: data.selfCheckOnly === true
});

it("đáp án mẫu vẫn mở sau khi học viên tự do đã nộp (hints không đổi)", async () => {
  // GET /api/lessons/[id]/assignment/hints — không sửa gì ở task này, test hồi quy
});
```

- [ ] **Step 2: Sửa route**

Trong `GET`, nhánh `gate.isOwnerOrAdmin`:

```ts
// Đ9/§5.9 — bài nộp của học viên TỰ DO không vào hàng chờ chấm. Nếu không
// lọc ở đây, giáo viên thấy một hàng không có dòng nào trong sổ điểm và
// không chấm được (học viên tự do không có ô điểm), còn học viên thì thấy
// "đã nộp, chờ chấm" mãi mãi.
const memberIds = await getManagedMemberIds(gate.courseId);
const submissions = memberIds.length
  ? await prisma.submission.findMany({
      where: { assignmentId: assignment.id, userId: { in: memberIds } },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
      orderBy: { submittedAt: "asc" },
    })
  : [];
```

Trong nhánh học viên của `GET`, thêm `selfCheckOnly: !(await hasManagedMembership(user.id, gate.courseId))` vào payload.

Trong `POST`, sau khi parse body và trước khi ghi:

```ts
// Đ9/§5.9 — học viên tự do nộp được CHỮ (để tự đối chiếu đáp án mẫu) nhưng
// KHÔNG tải file: file đính kèm là phần tốn dung lượng của chủ khóa và chỉ có
// nghĩa khi có người chấm.
const isMember = await hasManagedMembership(user.id, gate.courseId);
if (!isMember && (body.attachments?.length ?? 0) > 0) {
  throw new DomainError("FREE_LEARNER_NO_ATTACHMENTS", 403);
}
```

và bọc khối thông báo cho giáo viên bằng `if (isMember) { … }`.

- [ ] **Step 3: Ghi lại giới hạn đã biết vào comment**

Ngay trên phép kiểm attachments:

```ts
// NỢ CÓ Ý THỨC: đường UPLOAD lên R2 vẫn mở cho học viên tự do (hành vi hiện
// tại, không thuộc pha này) ⇒ họ vẫn tiêu được dung lượng của chủ khóa dù
// không đính kèm được. Chặn ở đây là chặn chỗ bài nộp NHẬN file.
```

- [ ] **Step 4: Chạy + build + commit**

```bash
npx vitest run "src/app/api/lessons/[id]/submissions/route.test.ts" 2>&1 | tail -20
npm run build 2>&1 | tail -20
npx prettier --write "src/app/api/lessons/[id]/submissions/route.ts"
git add -A && git commit -m "feat(assignment): lan ranh hoc vien tu do - nop chu, khong file, khong hang cho cham"
```

---

## Task 16: Bộ chọn lớp `?class=` trên `/teach/classroom/[courseId]`

**Files:**

- Modify: `src/app/teach/classroom/[courseId]/access.ts`
- Create: `src/app/teach/classroom/[courseId]/components/ClassBar.tsx` (+ `.test.tsx`)
- Modify: `src/app/teach/classroom/[courseId]/layout.tsx`
- Modify: 4 trang: `page.tsx`, `students/page.tsx`, `gradebook/page.tsx`, `lessons/page.tsx`

**Interfaces:**

- Consumes: `listClasses`, `resolveClassForCourse`, `pickDefaultClass` (Task 4).
- Produces: `requireClassroomAccess(courseId, searchParams?)` trả thêm `{ classes: ClassSummary[]; activeClass: ClassSummary | null }`.

- [ ] **Step 1: Mở rộng `requireClassroomAccess`**

```ts
/**
 * S4 — `?class=` là dữ liệu do client gửi. Phải giải qua `resolveClassForCourse`
 * (kiểm `class.courseId === courseId`), không thì giáo viên khóa A đọc được roster
 * và sổ điểm lớp của khóa B chỉ bằng cách sửa query string.
 *
 * §13.8 luật 1 — mặc định: MANAGED ACTIVE → MANAGED vừa ENDED gần nhất → OPEN.
 * Nếu mặc định rơi về OPEN ngay sau khi bấm "Kết thúc lớp" thì sổ điểm hiện RỖNG
 * và giáo viên tưởng mất sạch điểm cả kỳ.
 */
export async function requireClassroomAccess(courseId: string, requestedClassId?: string) {
  // … phần kiểm quyền hiện có, giữ nguyên …
  const classes = await listClasses(course.id);
  const activeClass = requestedClassId
    ? await resolveClassForCourse(requestedClassId, course.id)
    : pickDefaultClass(classes);
  if (requestedClassId && !activeClass) notFound();
  return { user, course, classes, activeClass };
}
```

- [ ] **Step 2: `ClassBar` — hợp đồng component**

Client component, dựng theo khuôn `ClassroomTabs.tsx` (cùng thư mục) cho phần chip/underline và `ModernPanel` cho vỏ.

```
Props:
  courseId: string
  classes: ClassSummary[]
  activeClassId: string | null
  canManage: boolean          // luôn true trong khu này; giữ để test nhánh
Hành vi:
  - Select (MUI, không phải native) liệt kê lớp. Nhãn:
      MANAGED  → class.title
      OPEN     → t("teach.class.openClassLabel")   // "Học tự do" / "Self-paced learners"
    kèm phụ đề số ghế: t("teach.class.seatCount", { count })
    lớp ENDED thêm chip t("teach.class.ended")
  - Chọn lớp ⇒ router.replace(`?class=<id>`) (giữ pathname; KHÔNG push, không tạo
    lịch sử rác khi giáo viên đổi qua đổi lại)
  - Nút "Tạo lớp" — CHỈ hiện khi không có lớp MANAGED nào ACTIVE (pha 2 tối đa 1)
  - Khi activeClass là MANAGED ACTIVE: nút "Sửa lớp" + nút "Kết thúc lớp"
      "Kết thúc lớp" là nút NỔI BẬT (§8.1 — nó là đường thoát duy nhất khi chạm trần)
  - Khi activeClass là MANAGED và seatCount===0 và chưa có ClassMembership:
      thêm nút "Xoá lớp" (409 nếu đã có lịch sử — hiện lỗi từ server, không tự đoán)
  - Lớp OPEN: KHÔNG có nút nào (403 từ server; UI không được cho bấm rồi ăn 403)
Dialog:
  - CreateClassDialog / EditClassDialog: title (bắt buộc), note, startsAt, endsAt,
    anchor. Ngày dùng ModernDateTimePicker mode="date" (KHÔNG native input).
  - EndClassDialog: radio hai mode với chữ nói rõ hậu quả —
      review: t("teach.class.endReviewHelp")  "Học viên vẫn xem lại được bài,
              nhưng bạn không còn chấm bài / xem roster của lớp này"
      remove: t("teach.class.endRemoveHelp")  "Học viên MẤT quyền xem khóa. Sổ điểm
              của lớp vẫn được giữ"
    Mặc định `review`. Nút xác nhận ghi rõ số học viên bị ảnh hưởng.
```

Test `ClassBar.test.tsx` (RTL): có lớp ACTIVE ⇒ **không** hiện "Tạo lớp"; không có ⇒ hiện; chọn lớp gọi `router.replace` với `?class=`; lớp OPEN ⇒ không có nút Sửa/Kết thúc/Xoá; `EndClassDialog` mặc định chọn `review`.

- [ ] **Step 3: Nối 4 trang**

Mỗi trang nhận `searchParams: Promise<{ class?: string }>`, truyền vào `requireClassroomAccess`, rồi truyền `activeClass?.id` xuống `buildGradebook` / `getCourseProgress` / `getCourseLessonStats`. `layout.tsx` render `<ClassBar …/>` dưới `ClassroomTabs`.

**Bẫy:** `layout.tsx` **không nhận `searchParams`** trong App Router. Nên `ClassBar` phải tự đọc `?class=` bằng `useSearchParams()` phía client, và danh sách `classes` được truyền từ layout (server) xuống. Đừng cố lấy `searchParams` trong layout.

- [ ] **Step 4: Test + build + commit**

```bash
npx vitest run src/app/teach/classroom 2>&1 | tail -20
npm run build 2>&1 | tail -20
git add -A && git commit -m "feat(teach): bo chon lop ?class= + tao/sua/ket thuc lop"
```

---

## Task 17: Trang roster — 3 khối

**Files:**

- Modify: `src/app/teach/classroom/[courseId]/students/page.tsx`
- Modify: `src/app/teach/classroom/[courseId]/students/RosterTable.tsx`
- Create: `.../students/OpenLearnersPanel.tsx` (+ `.test.tsx`)
- Create: `.../students/AdmitByEmailField.tsx` (+ `.test.tsx`)
- Create: `.../students/ResetProgressDialog.tsx` (+ `.test.tsx`)
- Create: `.../students/PendingInvitesList.tsx` (+ `.test.tsx`)

**Interfaces:**

- Consumes: `getClassMemberIds`, `getOpenLearners` (Task 4); `getSeatStatus` (Task 3).
- Produces: `RosterRow` thêm `userId` đã có + không đổi hình dạng khác; `RosterTable` thêm props `classId: string | null`, `classKind: "OPEN" | "MANAGED"`, `classStatus: "ACTIVE" | "ENDED"`.

- [ ] **Step 1: `students/page.tsx` — đổi nguồn danh sách**

Thay `prisma.enrollment.findMany({ where: { courseId } })` bằng: `activeClass` từ `requireClassroomAccess`; nếu `activeClass.kind === "MANAGED"` thì `memberIds = await getClassMemberIds(activeClass.id)` rồi `prisma.user.findMany({ where: { id: { in: memberIds } } })`; nếu là OPEN thì `getOpenLearners(courseId)`.

Truyền `classId`/`classKind`/`classStatus` + `seatStatus` xuống. `lastLessonId` giờ phải lấy riêng: `prisma.enrollment.findMany({ where: { courseId, userId: { in: memberIds } }, select: { userId, lastLessonId } })` — **học viên của lớp đã ENDED vẫn có `Enrollment` (ở lớp OPEN)** nên vẫn tra được; ai đã bị `mode=remove` thì không có, hiện `null`.

- [ ] **Step 2: `OpenLearnersPanel` — hợp đồng**

```
Props: courseId, classId (lớp MANAGED ACTIVE đích), learners[], seatsRemaining
Hành vi:
  - Ẩn HẲN khi classId == null (lớp đang chọn không phải MANAGED ACTIVE) — không
    ai nhận được vào lớp OPEN hay lớp ENDED
  - Ẩn khi learners.length === 0, thay bằng ModernEmptyState nhẹ
  - Checkbox từng dòng + checkbox "chọn tất cả"
  - Header: t("teach.class.openLearnersTitle", { count })
           t("teach.class.seatsRemaining", { count: seatsRemaining })
  - Nút "Nhận vào lớp (n)" — disabled khi n === 0
  - Khi n > seatsRemaining: KHÔNG disable nút, để server trả FEATURE_LOCKED và
    hiện CTA nâng gói tại chỗ (giáo viên sửa được gói ⇒ đúng luật §5.3). Nhưng
    hiện cảnh báo trước: t("teach.class.notEnoughSeats")
  - POST /api/classes/<classId>/members với { userIds }
  - Thành công: hiện t("teach.class.admitted", { count }) rồi router.refresh()
  - 403 + code FEATURE_LOCKED: hiện ModernPremiumFeature/CTA với limit & current
    lấy từ body lỗi
```

Test: `classId=null` ⇒ không render gì; chọn 2 rồi bấm ⇒ POST đúng `userIds`; server trả `FEATURE_LOCKED` ⇒ hiện CTA kèm `limit`; danh sách rỗng ⇒ empty state.

- [ ] **Step 3: `AdmitByEmailField` + `PendingInvitesList` — hợp đồng**

```
AdmitByEmailField:
  - Ô nhập nhiều email (chip, khuôn giống ShareCourseDialog)
  - POST /api/classes/<classId>/members { emails }
  - Hiển thị kết quả theo 4 nhóm từ response:
      admitted  → t("teach.class.resultAdmitted",  { count })
      skipped   → t("teach.class.resultSkipped",   { count })
      invited   → t("teach.class.resultInvited",   { count })
      rejected  → t("teach.class.resultTeacherAccount", { emails })  ← S7, phải nói rõ
    KHÔNG được im lặng bỏ qua nhóm rejected — giáo viên phải biết vì sao email đó
    không vào lớp.
  - BẪY đã biết (D-253): ô nhập chip mất chữ đang gõ khi submit ⇒ commit-on-blur
    và commit trước khi gọi API.
PendingInvitesList:
  - GET /api/classes/<classId>/invites, hiện email + trạng thái
  - Nút thu hồi → DELETE /api/class-invites/<id>
```

- [ ] **Step 4: `ResetProgressDialog` — hợp đồng**

```
Props: courseId, classId, userId, userName
Nội dung dialog PHẢI liệt kê hai danh sách, không được chỉ nói "bạn có chắc":
  SẼ XOÁ:  tiến độ bài học, lượt làm trắc nghiệm, module đã mở, dấu tốt nghiệp
  SẼ GIỮ:  bài đã nộp + điểm đã chấm, ghi chú/highlight, chứng chỉ đã cấp
  (khoá i18n: teach.class.resetWillDelete / teach.class.resetWillKeep)
Xác nhận: người dùng phải gõ lại tên học viên (khuôn giống các dialog phá dữ liệu
khác trong repo — grep "typeToConfirm" để dùng lại nếu đã có)
POST /api/classes/<classId>/reset-progress { userId }
```

- [ ] **Step 5: `RosterTable` — hai hành động phải phân biệt được**

Menu mỗi dòng:

- **Gỡ khỏi lớp** — `DELETE /api/classes/<classId>/members/<userId>`, phụ đề `t("teach.class.removeFromClassHelp")` = "Học viên vẫn xem lại được bài".
- **Hủy ghi danh** — `RemoveStudentButton` hiện có, phụ đề "Học viên mất quyền xem khóa". Màu `error`.
- **Đặt lại tiến độ** — mở `ResetProgressDialog`.

Cả ba **ẩn** khi `classKind === "OPEN"` hoặc `classStatus === "ENDED"` (server sẽ 403/409; UI không cho bấm rồi ăn lỗi). Lớp ENDED chỉ đọc.

**§13.8 luật 3:** khi `classKind === "OPEN"`, thay bảng điểm bằng `ModernEmptyState` với `t("teach.class.openNoGradebook")` = "Học viên tự học không có sổ điểm — nhận vào lớp để chấm bài và theo dõi." **Không** hiện bảng trống.

- [ ] **Step 6: i18n + test + build + commit**

Thêm toàn bộ khoá `teach.class.*` vào **cả** `vi.ts` và `en.ts`.

```bash
npx vitest run src/app/teach/classroom/\[courseId\]/students 2>&1 | tail -20
npm run build 2>&1 | tail -20
git add -A && git commit -m "feat(teach): roster theo lop + panel Hoc tu do + dat lai tien do"
```

---

## Task 18: `/teach/usage` + `/admin/users`

**Files:**

- Modify: `src/app/teach/usage/page.tsx`, `src/app/teach/usage/UsagePanel.tsx` (+ test)
- Modify: `src/app/admin/users/**` (trang danh sách + dialog)
- Create: `src/app/admin/users/GrantSeatsDialog.tsx` (+ `.test.tsx`)

- [ ] **Step 1: `UsagePanel` — bỏ một dòng, thêm ba**

Bỏ dòng "học sinh hoạt động 30 ngày". Thêm:

```
Ghế đang dùng:        {seats.used} / {seats.limit}
                      + khi bonusSeats > 0 và còn hạn:
                        t("teach.usage.bonusSeats", { count, date })
                        → "60 + 40 (ngoại lệ, hết hạn 30/09)"
Trần mỗi lớp:         {perClassLimit}
Lượt học viên trong kỳ: {periodLearners}
                      + phụ đề t("teach.usage.periodHelp") nói rõ ĐÂY CHỈ LÀ SỐ
                        HIỂN THỊ, không chặn (Đ5) — nếu không giáo viên sẽ tưởng
                        mình sắp bị chặn
```

Test: `bonusSeats=0` ⇒ không hiện dòng ngoại lệ; `bonusSeats=40` + hạn tương lai ⇒ hiện kèm ngày; hạn đã qua ⇒ **không** hiện (và `seats.limit` không cộng).

- [ ] **Step 2: `/admin/users` — bộ lọc "đang vượt trần"**

**§13.8 luật 5 — thứ tự bắt buộc:** tính ghế cho **toàn bộ** chủ khóa **trước**, lọc, **rồi mới** phân trang. Lọc sau khi phân trang là lọc trong một trang.

```ts
// Trong loader của /admin/users, khi searchParams.filter === "overSeats":
// 1) groupBy ghi danh theo chủ khóa qua lớp MANAGED/ACTIVE
const rows = await prisma.enrollment.groupBy({
  by: ["classId"],
  where: { class: { kind: "MANAGED", status: "ACTIVE" } },
  _count: { _all: true },
});
// 2) map classId → ownerId, cộng dồn theo ownerId
// 3) đọc tier + bonusSeats của các ownerId đó, tính effectiveSeatLimit
// 4) giữ lại ai used > limit
// 5) SAU ĐÓ mới slice theo trang
```

Test: một chủ khóa `free` (15) có 20 ghế ⇒ nằm trong danh sách; chủ khóa `ultra` (400) có 20 ghế ⇒ không; chủ khóa có `bonusSeats` đủ bù ⇒ không; `bonusSeats` hết hạn ⇒ có.

- [ ] **Step 3: `GrantSeatsDialog` — hợp đồng**

```
Props: userId, email, currentBonusSeats, currentExpiresAt
Trường: seats (number, 0 = thu hồi), days (number, BẮT BUỘC), reason (text, BẮT BUỘC)
Chữ phải nói rõ: "Gán tuyệt đối — nhập 0 để thu hồi" (t("admin.seats.absoluteHelp"))
                 "Hết hạn không đuổi ai; chỉ chặn khi nhận thêm học viên"
PATCH /api/admin/users/<id>/seats
```

Test: thiếu `days` hoặc `reason` ⇒ nút disabled (chặn ở client) **và** server 400 (đã test ở Task 11); `seats=0` ⇒ gửi được (thu hồi).

- [ ] **Step 4: i18n + test + build + commit**

```bash
npx vitest run src/app/teach/usage src/app/admin/users 2>&1 | tail -20
npm run build 2>&1 | tail -20
git add -A && git commit -m "feat(usage): hai con so ghe + bo loc vuot tran + cap ghe"
```

---

## Task 19: Phía học viên

**Files:**

- Create: `src/app/courses/components/overview/ClassInviteBanner.tsx` (+ `.test.tsx`)
- Modify: `src/app/courses/[slug]/page.tsx` (hoặc chỗ render overview) để chèn banner
- Modify: `src/app/my-learning/data.ts` + component hiện thẻ khóa

- [ ] **Step 1: `ClassInviteBanner` — hợp đồng**

```
Nguồn: GET /api/class-invites (lời mời PENDING của chính tôi), lọc theo courseId
       của trang đang xem
Hiển thị: t("courses.classInvite.title", { className })
Hai nút: Nhận → POST /api/class-invites/<id>/accept
         Từ chối → POST /api/class-invites/<id>/decline
Sau khi nhận: router.refresh() (họ vừa có Enrollment ⇒ trang đổi hẳn)
Lỗi 403 (hết ghế): hiện t("courses.classInvite.full") — CHỮ TRƠN, KHÔNG CTA nâng
       gói. Học viên không sửa được gói của giáo viên (§5.3). Đây là chỗ dễ làm
       sai nhất của task này.
Không có lời mời ⇒ không render gì (null)
```

Test: có lời mời ⇒ hiện 2 nút; 403 khi nhận ⇒ hiện chữ trơn và **không** có link `/pricing` hay `/upgrade` trong DOM; không lời mời ⇒ `container.firstChild === null`.

- [ ] **Step 2: `/my-learning` hiện tên lớp**

`data.ts` thêm `class: { title, kind, status }` vào mỗi dòng (từ `Enrollment.class`). Thẻ khóa hiện chip: MANAGED → `class.title`; OPEN → `t("myLearning.selfPaced")`. Lớp ENDED thêm chip `t("myLearning.classEnded")`.

Test: học viên lớp MANAGED ⇒ thấy tên lớp; học viên lớp OPEN ⇒ thấy nhãn "Học tự do"; lớp ENDED ⇒ thấy cả hai chip.

- [ ] **Step 3: i18n + test + build + commit**

```bash
npx vitest run src/app/courses/components/overview src/app/my-learning 2>&1 | tail -20
npm run build 2>&1 | tail -20
git add -A && git commit -m "feat(learner): banner moi vao lop + hien ten lop o my-learning"
```

---

## Task 20: Toàn tập — test, rà tay, đóng phiên

- [ ] **Step 1: Chạy full test, ghi ra file**

```bash
npx vitest run --reporter=default > /tmp/phase2-tests.txt 2>&1; tail -40 /tmp/phase2-tests.txt
```

(`npm test` mất ~9–11 phút. Reporter `basic` KHÔNG còn trong Vitest 4 — dùng `default`.)

Expected: chỉ còn **đúng 4 test đỏ** đã chốt ở Task 0 (`TeachNav:24`, `course-backup-export:82`, `entitlements:189`, `entitlements:264`). Bất kỳ đỏ nào khác là do pha này ⇒ sửa, **không** hạ ngưỡng.

- [ ] **Step 2: Coverage trên code mới**

```bash
npx vitest run --coverage src/lib/class-seats-core.ts src/lib/class-seats.ts src/lib/class-roster.ts src/lib/class-lifecycle.ts src/lib/class-invite-service.ts src/lib/class-route-guard.ts 2>&1 | tail -20
```

Expected: **branches ≥ 70%** trên các file mới (D-234). Đọc theo **branches** — metric chặt nhất. **Không** đụng `coverage-baseline.json` hay floor trong `vitest.config.ts`.

- [ ] **Step 3: Build sạch**

```bash
rm -rf .next && npm run build 2>&1 | tail -25
npm run lint 2>&1 | tail -20
```

Expected: cả hai xanh. Xoá `.next` là bắt buộc: `.next/dev/types` cũ làm `tsc` bỏ qua semantic check toàn repo (D-200).

- [ ] **Step 4: Rà tay trên dev — checklist BẮT BUỘC**

```bash
npm run dev
```

| #   | Việc                                                               | Kỳ vọng                                                                                       |
| --- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| 1   | Học sinh ghi danh khóa PUBLIC                                      | vào lớp **OPEN**, không tốn ghế, **không** hiện trong roster                                  |
| 2   | Giáo viên: roster → panel "Học tự do" → chọn em đó → Nhận vào lớp  | em đó chuyển sang roster, ghế +1                                                              |
| 3   | Nhận lại chính em đó                                               | `skipped`, **không** hiện hai dòng (S2)                                                       |
| 4   | Gỡ khỏi lớp                                                        | về panel "Học tự do", **vẫn xem được bài**                                                    |
| 5   | Nhận lại lần nữa                                                   | vẫn **một** dòng roster (S2)                                                                  |
| 6   | Ô nhập email: email chưa có tài khoản                              | tạo lời mời PENDING, ghế **không** đổi                                                        |
| 7   | Ô nhập email: email của một tài khoản **giáo viên**                | hiện "không thêm được (tài khoản giáo viên)", không nổ (S7)                                   |
| 8   | Học sinh nhận lời mời                                              | vào lớp, ghế +1                                                                               |
| 9   | Kết thúc lớp, mode **review**                                      | học viên về lớp OPEN, **vẫn xem được bài**, ghế trả về ngay                                   |
| 10  | Mở sổ điểm của lớp vừa ENDED (`?class=`)                           | **vẫn đầy đủ điểm** (§3.3)                                                                    |
| 11  | Sau khi kết thúc, mở lại trang roster                              | mặc định là lớp **vừa ENDED**, không phải lớp OPEN (§13.8 luật 1)                             |
| 12  | Tạo lớp mới cho kỳ 2                                               | **được** (lớp ENDED không chặn)                                                               |
| 13  | Tạo lớp thứ hai khi đã có 1 lớp ACTIVE                             | 409, thông điệp rõ                                                                            |
| 14  | Sửa/xoá/kết thúc **lớp OPEN**                                      | không có nút nào; gọi API thẳng ⇒ 403                                                         |
| 15  | Đổi `?class=` sang id lớp của **khóa khác**                        | 404 (S4)                                                                                      |
| 16  | Khóa PRIVATE: chia sẻ cho email **học sinh** qua ShareCourseDialog | thấy trang giới thiệu, **không** vào được player; bấm Ghi danh ⇒ vào được                     |
| 17  | Khóa PRIVATE: chia sẻ cho email **giáo viên**                      | **xem được nội dung ngay** (S1)                                                               |
| 18  | Học viên tự do nộp bài ASSIGNMENT dạng chữ                         | nộp được, đáp án mẫu mở ra                                                                    |
| 19  | Học viên tự do thử đính kèm file                                   | bị chặn, thông điệp rõ                                                                        |
| 20  | Giáo viên xem danh sách bài nộp                                    | **không** thấy bài của học viên tự do                                                         |
| 21  | Thông báo: khóa **chưa có** lớp MANAGED                            | nút Gửi **khoá** + giải thích (S6a)                                                           |
| 22  | Gửi thông báo cho lớp                                              | học viên trong lớp nhận; học viên tự do **không**; **giáo viên vẫn thấy trong lịch sử** (S6b) |
| 23  | Đặt lại tiến độ một em                                             | tiến độ + lượt quiz về 0; **bài đã nộp và điểm vẫn còn**                                      |
| 24  | `/teach/usage`                                                     | hiện ghế + trần mỗi lớp + lượt trong kỳ; **không** còn dòng 30 ngày                           |
| 25  | Admin cấp 40 ghế 60 ngày                                           | `/teach/usage` của giáo viên hiện `+40 (ngoại lệ, hết hạn …)`                                 |
| 26  | Admin cấp `seats: 0`                                               | thu hồi, trần về giá trị gói                                                                  |
| 27  | `/admin/users` bộ lọc "đang vượt trần"                             | đúng người, không lọc trong một trang                                                         |

- [ ] **Step 5: Decision Log — thêm D-288**

`docs/changelogs.html`: **Edit** phần đuôi `];` (đừng đọc cả file ~100k token), thêm một object:

```
{ "id":"D-288", "date":"2026-07-30", "decision":"**Vòng đời Lớp học + trục ghế mới — pha 2.** …", "notes":"…", "tags":["Class","Seats","Security"] }
```

`decision` phải nói: bỏ cửa sổ 30 ngày, ghế = học viên trong lớp MANAGED đang mở, ghi danh tự do 0 ghế; vá lỗ 1.4 bằng `canViewOverview`/`canViewContent`; `ClassInvite` mới còn `CourseInvite` **giữ nguyên** (ghi đè §5.5 của spec).

`notes` phải nói 8 luật S1–S8 và **lý do S1** (giáo viên được mời vẫn xem được nội dung vì `assertLearner` cấm họ ghi danh và co-teacher free = 0 suất), lát cắt 1 migration + 1 PR (ghi đè §8.2), `classJoinedAt` "chuyển lớp giữ mốc" **hoãn sang pha 3**, và Đ9 được kéo vào pha 2 vì nếu không thì bài nộp của học viên tự do biến khỏi mắt giáo viên.

- [ ] **Step 6: MEMORY.md**

Cập nhật dòng `class-cohort-epic.md`: pha 2 SHIPPED, lỗ 1.4 **đã vá** (bỏ dấu 🚨), nêu S1/S2/S3/S4 là gotcha để đời, và NEXT = pha 3 (nhiều lớp + lịch tương đối + `classJoinedAt` chuyển lớp + Đ10).

- [ ] **Step 7: Merge**

```bash
npm run build 2>&1 | tail -5
git checkout master && git merge --no-ff feat/class-lifecycle-phase2
git push origin master
```

Migration **đã** áp ở Task 1 ⇒ merge là Vercel deploy lên schema đã sẵn sàng.

---

## Self-Review (đã chạy)

**1. Spec coverage.** §13.2 panel Học tự do → Task 17. §13.2 Đ9 → Task 15. §13.3 `CourseInvite` giữ nguyên → Task 7 (không đụng `ShareCourseDialog`). §13.4 migration → Task 1. §13.5 bốn lib → Task 2–6. §13.6 13 endpoint → Task 9–11. §13.7 S1→T7, S2→T4+T12, S3→T3, S4→T4+T9+T16, S5→**không có task nào sửa `computeModuleLock`** (đúng: pha 2 không đụng), S6→T13, S7→T10, S8→T3. §13.8 bảy luật → luật1 T4+T16, luật2 T12, luật3 T17, luật4 T11, luật5 T18, luật6 T3, luật7 T12. §13.9 bảng bề mặt → T7/T8/T12/T13/T14/T17/T18. §13.11 kiểm thử → rải khắp + T20.

**2. Gap đã tìm thấy và bổ sung:** `class-route-guard.ts` không có trong §13.5 nhưng cần cho S4 ⇒ đã thêm vào Task 9 Step 5. `class-invite-service.ts` cũng không có trong §13.5 ⇒ đã thêm vào Task 10.

**3. Type consistency.** `ClassSummary` dùng nguyên hình dạng ở Task 4/9/16/17. `assertSeatsAvailable` cùng chữ ký ở Task 3/6/10. `getClassMemberIds` trả `string[]` ở Task 4/12/13/17. `buildGradebook` opts thêm `classId` ở Task 12, dùng ở Task 17. `AdmitResult` dựng ở Task 6, mở rộng `invited`/`rejected` ở Task 9 Step 7 (route bổ sung, không phải lib) — **đã ghi rõ** để không lệch.
