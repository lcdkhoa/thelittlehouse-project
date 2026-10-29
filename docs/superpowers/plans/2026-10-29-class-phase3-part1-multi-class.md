# Lớp học pha 3 — Đợt 1: Nhiều lớp song song — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:executing-plans` (Inline Execution — repo
> CẤM subagent, xem `CLAUDE.md` › Conventions). Implement bằng **Sonnet mới nhất, effort medium**
> (D-409); review toàn nhánh bằng **Opus mới nhất, đủ 4 vai** trước khi merge. Steps dùng checkbox (`- [ ]`).

**Goal:** Giáo viên mở được nhiều lớp `MANAGED` `ACTIVE` song song trên cùng một khoá, chuyển học sinh giữa các lớp một
cách tường minh, ghế tính đúng khi chuyển, và buổi live gắn được vào từng lớp.

**Architecture:** Gỡ chặn ở `createManagedClass` + `ClassBar`. `assertSeatsAvailable` tách trần lớp / trần tài khoản.
`admitToClass` có cờ `allowTransfer`; người đang ở lớp khác bị từ chối trừ khi có cờ. `LiveSession.classId` +
`Notification.liveSessionId` (cột thật) để lọc buổi live và nhắc theo lớp.

**Tech Stack:** Next.js 16 App Router, Prisma 7 (PostgreSQL schema `littlehouse`), MUI 9, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-10-29-class-phase3-multi-class-schedule-design.md` §3 (đợt 1).

## Global Constraints

- Nhánh: `feat/class-phase3-multi-class` (đã tạo từ `master`). **Trước mỗi commit chạy `git branch --show-current`**; nếu
  đứng trên `master` hoặc `deploy/*` ⇒ DỪNG.
- Commit: `git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit …`, **không** có trailer `Co-Authored-By`.
- Comment trong code: **tiếng Anh** (luật của owner). Không comment kể lại dòng code; chỉ ghi ràng buộc mà code không tự nói.
- Prettier **chỉ** trên file vừa sửa: `npx prettier --write <files>`. **Không** `npm run format`.
- i18n: mọi key mới có ở **cả** `src/i18n/messages/vi.ts` và `en.ts`; `npm run test:i18n` phải xanh.
- Test theo hành vi, đủ vai student / teacher-owner / co-teacher ACCEPTED / admin khi hành vi rẽ theo vai (D-213).
  Ngưỡng ~70% trên code mới. Không hạ `coverage-baseline.json`, không đụng floor của `vitest.config.ts`.
- Không hardcode màu/cỡ; MUI 9: style qua `sx`.
- Migration viết tay, áp bằng `npm run db:migrate:deploy` **trước khi đánh tag** (`deploy.sh` không chạy migrate — D-412).
- Báo lỗi form 3 tầng: lỗi nghiệp vụ không thuộc ô nào ⇒ banner `ModernAlert` (tầng 2); 500/mất mạng ⇒ toast (tầng 3).
- Sau mỗi task: tự soi hành vi ẩn + edge case + đủ 4 vai, **nói ra** rủi ro thấy được trong tin nhắn checkpoint.

## File map

| File | Việc |
| ---- | ---- |
| `src/lib/class-lifecycle.ts` | bỏ chặn tạo lớp; `admitToClass` thêm `allowTransfer` + `inOtherClass` + ghế tài khoản |
| `src/lib/class-seats.ts` | `assertSeatsAvailable` thêm `addingToAccount` |
| `src/lib/class-invite-service.ts` | chấp nhận lời mời khi đang ở lớp khác: ghế tài khoản +0 |
| `src/lib/validation.ts` | `classMembersSchema.transfer`, `liveSessionSchema.classId` |
| `src/app/api/courses/[id]/classes/route.ts` | sửa comment |
| `src/app/api/classes/[id]/members/route.ts` | cờ `transfer`, lý do `IN_OTHER_CLASS` |
| `src/app/teach/classroom/[courseId]/components/ClassBar.tsx` | nút Tạo lớp luôn hiện, bỏ ô `anchor` |
| `src/app/teach/classroom/[courseId]/students/AdmitByEmailField.tsx` | hiện `IN_OTHER_CLASS` |
| `src/app/teach/classroom/[courseId]/students/TransferClassDialog.tsx` (mới) | hộp thoại chuyển lớp |
| `src/app/teach/classroom/[courseId]/students/RosterTable.tsx` | menu "Chuyển sang lớp…" |
| `src/app/teach/classroom/[courseId]/students/page.tsx` | truyền danh sách lớp đích |
| `prisma/schema.prisma` + `prisma/migrations/20261029100000_class_phase3_live_session_class/` | `LiveSession.classId`, `Notification.liveSessionId` |
| `src/lib/live-session-class.ts` (mới) | kiểm lớp của buổi live |
| `src/lib/notifications.ts` | nhắc theo cột `liveSessionId` + `classId`; luật người đã rời lớp |
| `src/app/api/courses/[id]/sessions/route.ts`, `src/app/api/sessions/[id]/route.ts` | `classId` cho buổi live |
| `src/app/teach/components/classroom/LiveSessionsPanel.tsx`, `src/app/teach/components/CourseEditor.tsx`, `src/app/teach/courses/[id]/page.tsx` | chọn lớp cho buổi live |
| `src/i18n/messages/{vi,en}.ts` | key mới / bỏ key chết |

---

### Task 0: Mốc xuất phát

**Files:** không sửa file nào.

- [ ] **Step 1: Kiểm nhánh**

Run: `git branch --show-current`
Expected: `feat/class-phase3-multi-class`

- [ ] **Step 2: Chạy mốc test của mọi file plan này sẽ chạm**

Run:

```bash
npx vitest run src/lib/class-lifecycle.test.ts src/lib/class-lifecycle.admit.test.ts src/lib/class-seats.test.ts src/lib/class-invite-service.test.ts src/lib/notifications.test.ts "src/app/api/courses/[id]/classes" "src/app/api/classes" "src/app/api/courses/[id]/sessions" "src/app/api/sessions" "src/app/teach/classroom/[courseId]" src/app/teach/components/classroom/LiveSessionsPanel
```

Expected: tất cả PASS. Ghi số file/test vào tin nhắn checkpoint. Có đỏ ⇒ dừng, báo owner (đỏ có sẵn không phải do plan này).

---

### Task 1: Gỡ giới hạn tạo lớp ở server (P3-1)

**Files:**
- Modify: `src/lib/class-lifecycle.ts:39-87`
- Modify: `src/app/api/courses/[id]/classes/route.ts:34-37`
- Test: `src/lib/class-lifecycle.test.ts:18-87`, `src/app/api/courses/[id]/classes/route.test.ts:71-77`

**Interfaces:**
- Produces: `createManagedClass(input)` — chữ ký giữ nguyên, không còn ném `CLASS_ACTIVE_EXISTS`.

- [ ] **Step 1: Viết test đỏ**

Trong `src/lib/class-lifecycle.test.ts`, thay **ba** test `"đã có 1 lớp MANAGED ACTIVE ⇒ 409 CLASS_ACTIVE_EXISTS, không tạo"`,
`"CHỈ đếm ACTIVE — lớp ENDED KHÔNG chặn việc mở lớp kỳ sau"`, `"đếm + tạo trong transaction Serializable (chống bấm hai lần)"`
bằng:

```ts
  it("P3-1: khoá ĐÃ có lớp MANAGED ACTIVE vẫn tạo được lớp thứ hai", async () => {
    prismaMock.class.count.mockResolvedValue(1);

    expect(
      await createManagedClass({ courseId: "c1", title: "Lớp chiều", createdById: "t1" }),
    ).toEqual({ id: "cls-new" });
    expect(prismaMock.class.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ courseId: "c1", kind: "MANAGED", status: "ACTIVE" }),
      }),
    );
  });
```

Trong `src/app/api/courses/[id]/classes/route.test.ts`, thay test `"đã có lớp MANAGED ACTIVE ⇒ 409 CLASS_ACTIVE_EXISTS"` bằng:

```ts
  it("P3-1: tạo lớp thứ hai trên cùng khoá ⇒ 201", async () => {
    vi.mocked(createManagedClass).mockResolvedValue({ id: "cls-second" });
    const res = await POST(req({ title: "Lớp chiều" }), params);
    expect(res.status).toBe(201);
    expect((await res.json()).data.id).toBe("cls-second");
  });
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/class-lifecycle.test.ts`
Expected: FAIL ở test P3-1 với `CLASS_ACTIVE_EXISTS`.

- [ ] **Step 3: Sửa code**

Trong `src/lib/class-lifecycle.ts`, thay toàn bộ khối JSDoc + hàm `createManagedClass` (dòng 39–87) bằng:

```ts
/**
 * Create a MANAGED class. A course may run any number of ACTIVE MANAGED classes at
 * the same time (phase 3, P3-1): the account seat cap already bounds the total number
 * of learners, so a per-course class cap would add friction without protection.
 */
export async function createManagedClass(input: {
  courseId: string;
  title: string;
  note?: string | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  anchor?: "CLASS_START" | "ENROLLMENT";
  createdById: string;
}): Promise<{ id: string }> {
  return prisma.class.create({
    data: {
      courseId: input.courseId,
      kind: "MANAGED",
      status: "ACTIVE",
      title: input.title,
      note: input.note ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      // Omit to let Prisma apply the column default instead of writing null.
      ...(input.anchor ? { anchor: input.anchor } : {}),
      createdById: input.createdById,
    },
    select: { id: true },
  });
}
```

Trong `src/app/api/courses/[id]/classes/route.ts`, thay ba dòng comment trên `POST` (dòng 35–37) bằng:

```ts
// Tạo lớp MANAGED. Một khóa chạy được nhiều lớp MANAGED ACTIVE song song (pha 3,
// P3-1). Chủ khóa + trợ giảng ACCEPTED + admin (§5.8) — `{ courseId }` là
// team-aware, không `requireOwner`.
```

- [ ] **Step 4: Chạy, thấy xanh**

Run: `npx vitest run src/lib/class-lifecycle.test.ts "src/app/api/courses/[id]/classes"`
Expected: PASS.

- [ ] **Step 5: Đột biến chứng minh test bắt được**

Tạm thêm lại `if ((await prisma.class.count({ where: { courseId: input.courseId, kind: "MANAGED", status: "ACTIVE" } })) > 0) throw new Error("CLASS_ACTIVE_EXISTS");`
đầu hàm ⇒ chạy lại Step 4 ⇒ phải ĐỎ ⇒ hoàn tác.

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write src/lib/class-lifecycle.ts src/lib/class-lifecycle.test.ts "src/app/api/courses/[id]/classes/route.ts" "src/app/api/courses/[id]/classes/route.test.ts"
git branch --show-current
git add src/lib/class-lifecycle.ts src/lib/class-lifecycle.test.ts "src/app/api/courses/[id]/classes/route.ts" "src/app/api/courses/[id]/classes/route.test.ts"
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(class): cho phép nhiều lớp MANAGED ACTIVE trên một khoá (P3-1)"
```

---

### Task 2: `ClassBar` — nút Tạo lớp luôn hiện, bỏ ô `anchor` (P3-1, P3-7)

**Files:**
- Modify: `src/app/teach/classroom/[courseId]/components/ClassBar.tsx`
- Modify: `src/i18n/messages/en.ts` (khối `teach.class`, dòng ~2983–2985, ~3003), `src/i18n/messages/vi.ts` (khối `teach.class`, dòng ~2974–2976, ~2994–2995)
- Test: `src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx`

**Interfaces:** không đổi props của `ClassBar`.

- [ ] **Step 1: Viết test đỏ**

Trong `ClassBar.test.tsx`, thay test `"hides Create when a MANAGED ACTIVE class already exists"` bằng:

```tsx
  it("P3-1: shows Create even when a MANAGED ACTIVE class already exists", () => {
    renderBar([managedActive, open]);
    expect(screen.getByRole("button", { name: /Create class/i })).toBeInTheDocument();
  });

  it("P3-7: POSTs a second class without an anchor field and selects it", async () => {
    const user = userEvent.setup();
    apiClientMock.mockResolvedValue({ id: "cls-new" });
    renderBar([managedActive, open], "class=cls-m");
    await user.click(screen.getByRole("button", { name: /^Create class$/i }));
    await user.type(screen.getByLabelText(/Class name/i), "Afternoon");
    const buttons = await screen.findAllByRole("button", { name: /^Create class$/i });
    await user.click(buttons[buttons.length - 1]!);
    await waitFor(() =>
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/classes",
        "POST",
        expect.objectContaining({ title: "Afternoon" }),
      ),
    );
    const body = apiClientMock.mock.calls.find((c) => c[1] === "POST")![2];
    expect(body).not.toHaveProperty("anchor");
    expect(replace).toHaveBeenCalledWith("?class=cls-new");
  });
```

Thay test `"edit dialog seeds note and anchor from the active class and PATCHes them unchanged"` bằng:

```tsx
  it("P3-7: edit dialog has no anchor picker and its PATCH omits anchor (server keeps the stored value)", async () => {
    const user = userEvent.setup();
    const withNote: ClassBarClass = { ...managedActive, note: "ghi chú cũ", anchor: "ENROLLMENT" };
    renderBar([withNote, open], "class=cls-m");
    await pickFromMenu(user, /^Edit class$/i);

    expect(screen.getByDisplayValue("ghi chú cũ")).toBeInTheDocument();
    // Only the class picker on the bar is a combobox; the dialog no longer has one.
    expect(screen.getAllByRole("combobox")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: /^Save$/i }));
    await waitFor(() =>
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/classes/cls-m",
        "PATCH",
        expect.objectContaining({ note: "ghi chú cũ" }),
      ),
    );
    const body = apiClientMock.mock.calls.find((c) => c[1] === "PATCH")![2];
    expect(body).not.toHaveProperty("anchor");
  });
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx"`
Expected: FAIL ở ba test vừa thêm (nút bị ẩn; body có `anchor`; có 2 combobox).

- [ ] **Step 3: Sửa `ClassBar.tsx`**

1. Import từ `@mui/material`: bỏ `InputLabel` (chỉ ô anchor dùng). Giữ `FormControl`, `Select`, `MenuItem` (bộ chọn lớp vẫn dùng).
2. Xoá dòng `type Anchor = "CLASS_START" | "ENROLLMENT";`.
3. Trong `ERROR_KEYS` xoá dòng `CLASS_ACTIVE_EXISTS: "teach.class.errorActiveExists",`.
4. Xoá dòng `const hasManagedActive = classes.some((c) => c.kind === "MANAGED" && c.status === "ACTIVE");`.
5. Xoá dòng `const [anchor, setAnchor] = useState<Anchor>("CLASS_START");`.
6. Trong `openCreate` xoá `setAnchor("CLASS_START");`; trong `openEdit` xoá `setAnchor(active.anchor);`.
7. Trong body của `submitCreate` và `submitEdit` xoá dòng `anchor,`.
8. Trong `formFields` xoá nguyên khối `<FormControl fullWidth size="small" disabled={pending}> … </FormControl>` của anchor
   (khối có `InputLabel id="class-anchor-label"`).
9. Đổi điều kiện nút tạo lớp:

```tsx
        {canManage ? (
          <ModernButton size="small" onClick={openCreate}>
            {t("teach.class.create")}
          </ModernButton>
        ) : null}
```

- [ ] **Step 4: Bỏ key i18n chết**

Trong **cả** `en.ts` và `vi.ts`, khối `teach.class`: xoá `fieldAnchor`, `anchorClassStart`, `anchorEnrollment`, `errorActiveExists`.

Run: `rg -n "fieldAnchor|anchorClassStart|anchorEnrollment|errorActiveExists|CLASS_ACTIVE_EXISTS" src`
Expected: không còn dòng nào.

- [ ] **Step 5: Chạy, thấy xanh**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx"` rồi `npm run test:i18n`
Expected: PASS cả hai.

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/components/ClassBar.tsx" "src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/components/ClassBar.tsx" "src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(classroom): ClassBar luôn cho tạo lớp, bỏ ô mốc lịch chết (P3-1, P3-7)"
```

**Tự soi:** co-teacher và admin cũng thấy nút (layout truyền `canManage` luôn true — `layout.tsx:81-87`). `canManage={false}` vẫn ẩn (test cũ còn giữ).

---

### Task 3: `assertSeatsAvailable` — tách trần lớp và trần tài khoản

**Files:**
- Modify: `src/lib/class-seats.ts:133-171`
- Test: `src/lib/class-seats.test.ts` (khối `describe("assertSeatsAvailable")`)

**Interfaces:**
- Produces: `assertSeatsAvailable({ …, adding, addingToAccount?, … })`. `addingToAccount` mặc định = `adding`.

- [ ] **Step 1: Viết test đỏ** (thêm vào cuối `describe("assertSeatsAvailable")`)

```ts
  it("chuyển giữa hai lớp ACTIVE của cùng chủ: addingToAccount 0 ⇒ tài khoản ĐẦY vẫn đi qua", async () => {
    // First count = class seats (5/60), second = account seats (60/60).
    prismaMock.enrollment.count.mockResolvedValueOnce(5).mockResolvedValueOnce(60);
    await expect(
      assertSeatsAvailable({ ...base, adding: 1, addingToAccount: 0 }),
    ).resolves.toBeUndefined();
  });

  it("addingToAccount mặc định bằng adding ⇒ tài khoản ĐẦY thì chặn", async () => {
    prismaMock.enrollment.count.mockResolvedValueOnce(5).mockResolvedValueOnce(60);
    await expect(assertSeatsAvailable({ ...base, adding: 1 })).rejects.toBeInstanceOf(FeatureError);
  });

  it("trần LỚP vẫn chặn khi chuyển lớp (lớp đích đầy)", async () => {
    prismaMock.enrollment.count.mockResolvedValueOnce(60);
    const err = await assertSeatsAvailable({ ...base, adding: 1, addingToAccount: 0 }).catch(
      (e) => e,
    );
    expect(err).toBeInstanceOf(FeatureError);
  });
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/class-seats.test.ts`
Expected: FAIL ở test đầu (tài khoản đầy vẫn chặn).

- [ ] **Step 3: Sửa code**

Trong `src/lib/class-seats.ts`, thay chữ ký + thân `assertSeatsAvailable` bằng:

```ts
export async function assertSeatsAvailable(input: {
  ownerId: string | null;
  ownerTier: string;
  bonusSeats: number;
  bonusExpiresAt: Date | null;
  classId: string;
  /** Learners who newly join the target class — checked against the per-class cap. */
  adding: number;
  /**
   * Learners who newly take an account seat. Defaults to `adding`. A learner who moves
   * from another ACTIVE MANAGED class of the same owner already holds a seat, so a
   * move adds 0 here.
   */
  addingToAccount?: number;
  asStudent: boolean;
  db?: Db;
  now?: Date;
}): Promise<void> {
  const addingToAccount = input.addingToAccount ?? input.adding;
  // Admit nobody new ⇒ check nothing: an account that is already over its cap must
  // still be able to rename, remove learners, and end classes.
  if (input.adding <= 0 && addingToAccount <= 0) return;

  const db = input.db ?? prisma;
  const now = input.now ?? new Date();

  if (input.adding > 0) {
    const perClassBase = await getLimitForTier(input.ownerTier, FEATURES.MAX_STUDENTS_PER_COURSE);
    const perClassLimit = effectiveSeatLimit(
      perClassBase,
      input.bonusSeats,
      input.bonusExpiresAt,
      now,
    );
    const classUsed = await countClassSeats(input.classId, db);
    if (!fitsSeats(perClassLimit, classUsed, input.adding)) {
      throw seatError(input.asStudent, FEATURES.MAX_STUDENTS_PER_COURSE, perClassLimit, classUsed);
    }
  }

  if (!input.ownerId || addingToAccount <= 0) return;

  const accountBase = await getLimitForTier(input.ownerTier, FEATURES.MAX_ACTIVE_STUDENTS);
  const accountLimit = effectiveSeatLimit(accountBase, input.bonusSeats, input.bonusExpiresAt, now);
  const accountUsed = await countOwnerSeats(input.ownerId, db);
  if (!fitsSeats(accountLimit, accountUsed, addingToAccount)) {
    throw seatError(input.asStudent, FEATURES.MAX_ACTIVE_STUDENTS, accountLimit, accountUsed);
  }
}
```

Giữ nguyên khối JSDoc tiếng Việt phía trên hàm (S8, ghi chú `db`).

- [ ] **Step 4: Chạy, thấy xanh**

Run: `npx vitest run src/lib/class-seats.test.ts`
Expected: PASS (kể cả các test cũ: `adding=0 không bao giờ chặn`, `khóa mồ côi`, `S8`).

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/class-seats.ts src/lib/class-seats.test.ts
git branch --show-current
git add src/lib/class-seats.ts src/lib/class-seats.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(seats): tách số người thêm vào trần lớp và trần tài khoản"
```

---

### Task 4: `admitToClass` — `allowTransfer`, `inOtherClass`, ghế tài khoản khi chuyển (P3-8)

**Files:**
- Modify: `src/lib/class-lifecycle.ts` (`AdmitResult` ~dòng 191–198, `admitToClass` ~dòng 236–359)
- Test: `src/lib/class-lifecycle.admit.test.ts`

**Interfaces:**
- Consumes: `assertSeatsAvailable({ adding, addingToAccount })` (Task 3).
- Produces:

```ts
export interface AdmitResult {
  admitted: string[];
  skipped: string[];
  inOtherClass: { userId: string; classId: string; classTitle: string | null }[];
}
admitToClass(input: { classId: string; userIds: string[]; actorId: string; allowTransfer?: boolean }): Promise<AdmitResult>
```

- [ ] **Step 1: Viết test đỏ** (thêm `describe` mới cuối file `class-lifecycle.admit.test.ts`)

```ts
describe("admitToClass — nhiều lớp song song (pha 3, P3-8)", () => {
  const inA = {
    id: "e1",
    userId: "u1",
    classId: "clsA",
    class: { kind: "MANAGED", status: "ACTIVE", title: "Lớp sáng" },
  };

  it("đọc kèm loại/trạng thái/tên lớp hiện tại của từng ghi danh", async () => {
    await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });
    expect(prismaMock.enrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          class: { select: { kind: true, status: true, title: true } },
        }),
      }),
    );
  });

  it("em đang ở lớp MANAGED ACTIVE khác, KHÔNG có allowTransfer ⇒ không chuyển, báo inOtherClass", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([inA]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(res.admitted).toEqual([]);
    expect(res.inOtherClass).toEqual([{ userId: "u1", classId: "clsA", classTitle: "Lớp sáng" }]);
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.createMany).not.toHaveBeenCalled();
  });

  it("allowTransfer ⇒ chuyển; trần LỚP +1, trần TÀI KHOẢN +0", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([inA]);

    const res = await admitToClass({
      classId: "cls1",
      userIds: ["u1"],
      actorId: "t1",
      allowTransfer: true,
    });

    expect(res.admitted).toEqual(["u1"]);
    expect(res.inOtherClass).toEqual([]);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 0 }),
    );
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: { in: ["u1"] }, courseId: "c1" },
      data: { classId: "cls1", classJoinedAt: expect.any(Date) },
    });
  });

  it("lô trộn: em ở lớp khác bị loại, em tự do vẫn được nhận và tiêu đủ hai trần", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      inA,
      { id: "e2", userId: "u2", classId: "cls-open", class: { kind: "OPEN", status: "ACTIVE", title: null } },
    ]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u1", "u2"], actorId: "t1" });

    expect(res.admitted).toEqual(["u2"]);
    expect(res.inOtherClass.map((r) => r.userId)).toEqual(["u1"]);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 1 }),
    );
  });

  it("đã ở chính lớp đích ⇒ skipped, KHÔNG bị coi là 'lớp khác'", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([{ ...inA, classId: "cls1" }]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(res.skipped).toEqual(["u1"]);
    expect(res.inOtherClass).toEqual([]);
  });
});
```

Trong cùng file, sửa test cũ `"userIds rỗng ⇒ vẫn kiểm tra lớp ACTIVE, rồi trả kết quả rỗng (không tiêu ghế)"`:
`expect(res).toEqual({ admitted: [], skipped: [] });` ⇒ `expect(res).toEqual({ admitted: [], skipped: [], inOtherClass: [] });`

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/class-lifecycle.admit.test.ts`
Expected: FAIL ở các test mới (`inOtherClass` undefined, select thiếu `class`).

- [ ] **Step 3: Sửa code**

Thay `AdmitResult` + `EMPTY_ADMIT` bằng:

```ts
export interface AdmitResult {
  /** Được nhận vào lớp lần này — mỗi người tiêu một ghế. */
  admitted: string[];
  /** Đã ở trong lớp rồi: bỏ qua, không tiêu ghế, không ghi membership trùng (S2). */
  skipped: string[];
  /**
   * Learners who sit in another ACTIVE MANAGED class of this course and were left
   * where they are because the caller did not pass `allowTransfer` (P3-8).
   */
  inOtherClass: { userId: string; classId: string; classTitle: string | null }[];
}

const EMPTY_ADMIT: AdmitResult = { admitted: [], skipped: [], inOtherClass: [] };
```

Trong JSDoc của `admitToClass`, thay đoạn bắt đầu bằng "`classJoinedAt = now` cho MỌI người được nhận." tới hết câu "Pha 3 mở nhiều
lớp thì phải nhận lại việc phân biệt này (§13.10)." bằng:

```ts
 * `classJoinedAt = now` cho MỌI người được nhận. Pha 3 chọn lịch theo lớp bằng
 * ghi đè ngày cụ thể (P3-2), không tính lịch nào từ `classJoinedAt`, nên chuyển
 * lớp đặt lại mốc này không đổi hành vi nào.
 *
 * P3-8: learners in another ACTIVE MANAGED class are NOT moved unless
 * `allowTransfer` is true — the e-mail box must never pull a learner out of a
 * colleague's class silently. A move takes a seat in the target class but no new
 * account seat.
```

Đổi chữ ký:

```ts
export async function admitToClass(input: {
  classId: string;
  userIds: string[];
  actorId: string;
  allowTransfer?: boolean;
}): Promise<AdmitResult> {
```

Trong transaction, thay từ `const existing = (await tx.enrollment.findMany({` tới hết lời gọi `await assertSeatsAvailable({ … });` bằng:

```ts
        const existing = (await tx.enrollment.findMany({
          where: { courseId: row.courseId, userId: { in: unique } },
          select: {
            id: true,
            userId: true,
            classId: true,
            class: { select: { kind: true, status: true, title: true } },
          },
        })) as {
          id: string;
          userId: string;
          classId: string;
          class: { kind: string; status: string; title: string | null } | null;
        }[];

        const byUser = new Map(existing.map((e) => [e.userId, e]));
        const inOtherActiveClass = (e: (typeof existing)[number]) =>
          e.classId !== input.classId && e.class?.kind === "MANAGED" && e.class.status === "ACTIVE";

        const inOtherClass = input.allowTransfer
          ? []
          : existing.filter(inOtherActiveClass).map((e) => ({
              userId: e.userId,
              classId: e.classId,
              classTitle: e.class?.title ?? null,
            }));
        const blocked = new Set(inOtherClass.map((r) => r.userId));
        const candidates = unique.filter((u) => !blocked.has(u));

        const skipped = candidates.filter((u) => byUser.get(u)?.classId === input.classId);
        const toMove = candidates.filter(
          (u) => byUser.has(u) && byUser.get(u)!.classId !== input.classId,
        );
        const toCreate = candidates.filter((u) => !byUser.has(u));
        const adding = toMove.length + toCreate.length;
        const movingWithSeat = toMove.filter((u) => inOtherActiveClass(byUser.get(u)!)).length;

        // Trần LUÔN giải trên tier CHỦ KHÓA (S8) — admin bấm cũng không vượt được.
        // Đếm bằng client transaction (`tx`) để phép đếm và phép ghi cùng một snapshot.
        await assertSeatsAvailable({
          ownerId: row.course.ownerId,
          ownerTier,
          bonusSeats: row.course.owner?.bonusSeats ?? 0,
          bonusExpiresAt: row.course.owner?.bonusSeatsExpiresAt ?? null,
          classId: input.classId,
          adding,
          addingToAccount: adding - movingWithSeat,
          asStudent: false,
          db: tx,
          now,
        });

        if (adding === 0) return { ...EMPTY_ADMIT, skipped, inOtherClass };
```

Cuối transaction đổi `return { admitted, skipped };` ⇒ `return { admitted, skipped, inOtherClass };`.

- [ ] **Step 4: Chạy, thấy xanh**

Run: `npx vitest run src/lib/class-lifecycle.admit.test.ts src/lib/class-lifecycle.test.ts`
Expected: PASS (mọi test cũ — mock không có `class` được coi là không ở lớp `MANAGED ACTIVE` khác).

- [ ] **Step 5: Kiểm kiểu**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | rg "class-lifecycle|members/route"`
Expected: lỗi duy nhất (nếu có) nằm ở `src/app/api/classes/[id]/members/route*.test.ts` vì mock thiếu `inOtherClass` — Task 6 sửa.

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write src/lib/class-lifecycle.ts src/lib/class-lifecycle.admit.test.ts
git branch --show-current
git add src/lib/class-lifecycle.ts src/lib/class-lifecycle.admit.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(class): admitToClass không lặng lẽ kéo học sinh khỏi lớp khác; chuyển lớp không tiêu thêm ghế tài khoản (P3-8)"
```

---

### Task 5: `acceptClassInvite` — chuyển lớp không tiêu thêm ghế tài khoản

**Files:**
- Modify: `src/lib/class-invite-service.ts:94-110`
- Test: `src/lib/class-invite-service.test.ts`

- [ ] **Step 1: Viết test đỏ** (thêm vào `describe("acceptClassInvite")`)

```ts
  it("P3: đang ở lớp MANAGED ACTIVE khác ⇒ chuyển sang lớp mời; trần lớp +1, trần tài khoản +0", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue({
      id: "e1",
      classId: "clsA",
      class: { kind: "MANAGED", status: "ACTIVE" },
    });
    await acceptClassInvite("inv1", student);
    expect(prismaMock.enrollment.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ class: { select: { kind: true, status: true } } }),
      }),
    );
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 0, asStudent: true }),
    );
    expect(prismaMock.enrollment.upsert).toHaveBeenCalled();
  });

  it("P3: đang ở lớp OPEN ⇒ tiêu đủ hai trần", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue({
      id: "e1",
      classId: "cls-open",
      class: { kind: "OPEN", status: "ACTIVE" },
    });
    await acceptClassInvite("inv1", student);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 1 }),
    );
  });
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/class-invite-service.test.ts`
Expected: FAIL (thiếu `addingToAccount`, select thiếu `class`).

- [ ] **Step 3: Sửa code**

Thay khối từ `const existing = await tx.enrollment.findUnique({` tới hết lời gọi `await assertSeatsAvailable({ … });` bằng:

```ts
        const existing = await tx.enrollment.findUnique({
          where: { userId_courseId: { userId: user.id, courseId: invite.courseId } },
          select: { id: true, classId: true, class: { select: { kind: true, status: true } } },
        });
        const already = existing?.classId === invite.classId;
        // Moving from another ACTIVE MANAGED class keeps the account seat it already holds.
        const holdsAccountSeat =
          !already && existing?.class?.kind === "MANAGED" && existing.class.status === "ACTIVE";

        await assertSeatsAvailable({
          ownerId: invite.class.course.ownerId,
          ownerTier,
          bonusSeats: invite.class.course.owner?.bonusSeats ?? 0,
          bonusExpiresAt: invite.class.course.owner?.bonusSeatsExpiresAt ?? null,
          classId: invite.classId,
          adding: already ? 0 : 1,
          addingToAccount: already || holdsAccountSeat ? 0 : 1,
          asStudent: true,
          db: tx,
          now,
        });
```

- [ ] **Step 4: Chạy, thấy xanh**

Run: `npx vitest run src/lib/class-invite-service.test.ts`
Expected: PASS (test cũ `"đã ở trong lớp rồi ⇒ … adding: 0"` vẫn xanh).

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/class-invite-service.ts src/lib/class-invite-service.test.ts
git branch --show-current
git add src/lib/class-invite-service.ts src/lib/class-invite-service.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "fix(class-invite): chấp nhận lời mời khi đang ở lớp khác không tiêu thêm ghế tài khoản"
```

---

### Task 6: Route thêm học sinh — cờ `transfer`, lý do `IN_OTHER_CLASS`

**Files:**
- Modify: `src/lib/validation.ts:194-201`
- Modify: `src/app/api/classes/[id]/members/route.ts`
- Test: `src/app/api/classes/[id]/members/route.test.ts`, `src/app/api/classes/[id]/members/route.rbac.test.ts`

**Interfaces:**
- Consumes: `admitToClass({ …, allowTransfer })`, `AdmitResult.inOtherClass` (Task 4).
- Produces: body `{ userIds?, emails?, transfer?: boolean }`; phản hồi `rejected[]` có thể chứa
  `{ email, userId, reason: "IN_OTHER_CLASS", classTitle }`.

- [ ] **Step 1: Sửa mock cũ cho đúng kiểu mới**

Run: `rg -n "admitToClass\).mockResolvedValue" "src/app/api/classes"`
Với **mọi** object trả về được liệt kê, thêm thuộc tính `inOtherClass: []` (ví dụ `{ admitted: [], skipped: [] }` ⇒
`{ admitted: [], skipped: [], inOtherClass: [] }`).

Rồi chạy `rg -n "expect\(admitToClass\)\.toHaveBeenCalledWith\(\{" "src/app/api/classes"`: mọi assertion so khớp
**nguyên object** lời gọi `admitToClass` (trong cả `route.test.ts` lẫn `route.rbac.test.ts`) thêm `allowTransfer: false` —
đây là thay đổi hợp đồng có chủ đích (P3-8), không phải nới assertion. Ví dụ, trong `route.test.ts` sửa assertion của test
`"CHỦ KHÓA nhận học viên bằng userIds"`:

```ts
    expect(admitToClass).toHaveBeenCalledWith({
      classId: "cls1",
      userIds: ["u1"],
      actorId: "t1",
      allowTransfer: false,
    });
```

- [ ] **Step 2: Viết test đỏ** (thêm `describe` mới cuối `route.test.ts`)

```ts
describe("POST /api/classes/[id]/members — nhiều lớp (P3-8)", () => {
  it("không gửi transfer ⇒ em ở lớp khác thành rejected IN_OTHER_CLASS kèm tên lớp", async () => {
    prismaMock.user.findMany
      .mockResolvedValueOnce([{ id: "u1", email: "a@x.com", role: "student" }])
      .mockResolvedValueOnce([{ id: "u1", email: "a@x.com" }]);
    vi.mocked(admitToClass).mockResolvedValue({
      admitted: [],
      skipped: [],
      inOtherClass: [{ userId: "u1", classId: "clsA", classTitle: "Lớp sáng" }],
    });

    const res = await POST(req({ emails: ["a@x.com"] }), params);

    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ allowTransfer: false }));
    expect((await res.json()).data.rejected).toContainEqual({
      email: "a@x.com",
      userId: "u1",
      reason: "IN_OTHER_CLASS",
      classTitle: "Lớp sáng",
    });
  });

  it("transfer:true ⇒ admitToClass nhận allowTransfer:true", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "a@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockResolvedValue({ admitted: ["u1"], skipped: [], inOtherClass: [] });

    const res = await POST(req({ userIds: ["u1"], transfer: true }), params);

    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ allowTransfer: true }));
  });

  it("transfer không phải boolean ⇒ 400", async () => {
    expect((await POST(req({ userIds: ["u1"], transfer: "yes" }), params)).status).toBe(400);
  });
});
```

- [ ] **Step 3: Chạy, thấy đỏ**

Run: `npx vitest run "src/app/api/classes/[id]/members"`
Expected: FAIL ở ba test mới.

- [ ] **Step 4: Sửa code**

`src/lib/validation.ts` — `classMembersSchema`:

```ts
export const classMembersSchema = z
  .object({
    userIds: z.array(z.string().min(1)).max(200).optional(),
    emails: z.array(z.string().trim().toLowerCase().email()).max(200).optional(),
    // Explicit move from another ACTIVE MANAGED class of the same course (P3-8).
    transfer: z.boolean().optional(),
  })
  .refine((v) => (v.userIds?.length ?? 0) + (v.emails?.length ?? 0) > 0, {
    message: "userIds or emails is required",
  });
```

`src/app/api/classes/[id]/members/route.ts`:

1. Đổi kiểu `Reject`:

```ts
    type Reject = {
      email: string;
      userId?: string;
      reason: "TEACHER_ACCOUNT" | "NOT_ENROLLED" | "IN_OTHER_CLASS";
      classTitle?: string | null;
    };
```

2. Lời gọi `admitToClass` thêm cờ:

```ts
    const result = await admitToClass({
      classId,
      userIds: [...fromUserIds, ...fromEmails],
      actorId: ctx.user?.id as string,
      allowTransfer: body.transfer === true,
    });

    // P3-8: learners kept in their current class come back as rejections the UI can name.
    if (result.inOtherClass.length > 0) {
      const emailById = new Map(
        (
          await prisma.user.findMany({
            where: { id: { in: result.inOtherClass.map((r) => r.userId) } },
            select: { id: true, email: true },
          })
        ).map((u) => [u.id, u.email]),
      );
      for (const r of result.inOtherClass) {
        rejected.push({
          email: emailById.get(r.userId) ?? "",
          userId: r.userId,
          reason: "IN_OTHER_CLASS",
          classTitle: r.classTitle,
        });
      }
    }
```

3. Thêm vào comment đầu file, sau dòng `//   chưa có tài khoản → ClassInvite PENDING, CHƯA tiêu ghế`:

```ts
//   đang ở lớp MANAGED ACTIVE khác       → rejected IN_OTHER_CLASS, trừ khi body có
//                                          `transfer: true` (P3-8, nút "Chuyển sang lớp…")
```

- [ ] **Step 5: Chạy, thấy xanh**

Run: `npx vitest run "src/app/api/classes/[id]/members"`
Expected: PASS (cả `route.rbac.test.ts` — 4 vai giữ nguyên).

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write src/lib/validation.ts "src/app/api/classes/[id]/members/route.ts" "src/app/api/classes/[id]/members/route.test.ts" "src/app/api/classes/[id]/members/route.rbac.test.ts"
git branch --show-current
git add src/lib/validation.ts "src/app/api/classes/[id]/members"
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(class-members): cờ transfer + lý do IN_OTHER_CLASS (P3-8)"
```

---

### Task 7: `AdmitByEmailField` hiện học sinh đang ở lớp khác

**Files:**
- Modify: `src/app/teach/classroom/[courseId]/students/AdmitByEmailField.tsx`
- Modify: `src/i18n/messages/{vi,en}.ts` (khối `teach.class`)
- Test: `src/app/teach/classroom/[courseId]/students/AdmitByEmailField.test.tsx`

- [ ] **Step 1: Viết test đỏ**

```tsx
  it("P3-8: names learners already in another class together with that class's title", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            admitted: [],
            skipped: [],
            invited: [],
            rejected: [
              { email: "a@x.com", userId: "u1", reason: "IN_OTHER_CLASS", classTitle: "Morning" },
            ],
          },
        }),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <AdmitByEmailField classId="cls-m" />
      </SnackbarProvider>,
      { locale: "en" },
    );
    await user.type(screen.getByLabelText(/email@example.com/i), "a@x.com");
    await user.click(screen.getByRole("button", { name: /^Send$/i }));
    expect(await screen.findByText(/Already in another class/i)).toHaveTextContent(
      "a@x.com — Morning",
    );
  });
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students/AdmitByEmailField.test.tsx"`
Expected: FAIL (không có dòng cảnh báo).

- [ ] **Step 3: i18n**

`en.ts`, khối `teach.class`, ngay sau `resultNotEnrolled`:

```ts
      resultInOtherClass:
        "Already in another class — use “Move to class…” on that learner's row: {list}",
```

`vi.ts`, khối `teach.class`, ngay sau `resultNotEnrolled`:

```ts
      resultInOtherClass:
        "Đang học ở lớp khác — dùng «Chuyển sang lớp…» trên dòng của học sinh đó: {list}",
```

- [ ] **Step 4: Sửa component**

Đổi kiểu `Reject`:

```ts
type Reject = {
  email: string;
  userId?: string;
  reason: "TEACHER_ACCOUNT" | "NOT_ENROLLED" | "IN_OTHER_CLASS";
  classTitle?: string | null;
};
```

Sau khối tính `notEnrolled`, thêm:

```ts
  const inOtherClass = (result?.rejected ?? [])
    .filter((r) => r.reason === "IN_OTHER_CLASS")
    .map((r) => `${r.email || t("teach.class.unknownAccount")} — ${r.classTitle ?? ""}`);
```

Ngay sau khối `{notEnrolled.length > 0 ? (…) : null}`, thêm:

```tsx
          {inOtherClass.length > 0 ? (
            <ModernAlert severity="warning">
              {t("teach.class.resultInOtherClass", { list: inOtherClass.join(", ") })}
            </ModernAlert>
          ) : null}
```

- [ ] **Step 5: Chạy, thấy xanh**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students/AdmitByEmailField.test.tsx"` rồi `npm run test:i18n`
Expected: PASS.

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/students/AdmitByEmailField.tsx" "src/app/teach/classroom/[courseId]/students/AdmitByEmailField.test.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/students/AdmitByEmailField.tsx" "src/app/teach/classroom/[courseId]/students/AdmitByEmailField.test.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(classroom): báo học sinh đang ở lớp khác khi thêm bằng email"
```

---

### Task 8: Hành động "Chuyển sang lớp…"

**Files:**
- Create: `src/app/teach/classroom/[courseId]/students/TransferClassDialog.tsx`
- Create: `src/app/teach/classroom/[courseId]/students/TransferClassDialog.test.tsx`
- Modify: `src/app/teach/classroom/[courseId]/students/RosterTable.tsx`
- Modify: `src/app/teach/classroom/[courseId]/students/page.tsx`
- Modify: `src/i18n/messages/{vi,en}.ts` (khối `teach.class`)
- Test: `src/app/teach/classroom/[courseId]/students/RosterTable.test.tsx`

**Interfaces:**
- Consumes: `POST /api/classes/[id]/members { userIds, transfer: true }` (Task 6).
- Produces:

```ts
export interface TransferTarget { id: string; title: string }
// RosterTable thêm props: transferTargets?: TransferTarget[]; classTitle?: string | null
```

- [ ] **Step 1: i18n** (khối `teach.class`, ngay sau `removedFromClass`)

`en.ts`:

```ts
      transfer: "Move to class…",
      transferHelp: "Progress and submitted work are kept",
      transferTitle: "Move learner to another class",
      transferTarget: "Target class",
      transferIntro:
        "Move {name} from “{from}” to the class you pick. Progress, submissions and grades go with the learner; the “{from}” gradebook keeps a history row.",
      transferConfirm: "Move",
      transferring: "Moving…",
      transferSuccess: "Learner moved",
```

`vi.ts`:

```ts
      transfer: "Chuyển sang lớp…",
      transferHelp: "Giữ nguyên tiến độ và bài đã nộp",
      transferTitle: "Chuyển học sinh sang lớp khác",
      transferTarget: "Lớp đích",
      transferIntro:
        "Chuyển {name} từ «{from}» sang lớp bạn chọn. Tiến độ, bài nộp và điểm đi theo học sinh; sổ điểm của «{from}» vẫn giữ dòng lịch sử.",
      transferConfirm: "Chuyển lớp",
      transferring: "Đang chuyển…",
      transferSuccess: "Đã chuyển học sinh sang lớp mới",
```

- [ ] **Step 2: Viết test đỏ cho dialog** — tạo `TransferClassDialog.test.tsx`:

```tsx
import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import TransferClassDialog from "./TransferClassDialog";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ success: true, data }) });

function renderDialog(onClose = vi.fn()) {
  renderWithProviders(
    <SnackbarProvider>
      <TransferClassDialog
        open
        onClose={onClose}
        userId="u1"
        userName="Ann"
        fromTitle="Morning"
        targets={[
          { id: "clsB", title: "Afternoon" },
          { id: "clsC", title: "Evening" },
        ]}
      />
    </SnackbarProvider>,
    { locale: "en" },
  );
  return onClose;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TransferClassDialog", () => {
  it("POSTs the learner to the first target with transfer:true, then closes and refreshes", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok({ admitted: ["u1"], skipped: [] })));
    const user = userEvent.setup();
    const onClose = renderDialog();

    expect(screen.getByText(/Move Ann from “Morning”/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Move$/ }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/classes/clsB/members",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ userIds: ["u1"], transfer: true }),
      }),
    );
    expect(snackbar.success).toHaveBeenCalledWith("Learner moved");
    expect(refresh).toHaveBeenCalled();
  });

  it("sends the class the teacher picked", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok({ admitted: ["u1"], skipped: [] })));
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("combobox", { name: /Target class/i }));
    await user.click(await screen.findByRole("option", { name: "Evening" }));
    await user.click(screen.getByRole("button", { name: /^Move$/ }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/classes/clsC/members", expect.anything()),
    );
  });

  it("seat cap refusal ⇒ banner, dialog stays open", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        clone() {
          return this;
        },
        json: async () => ({
          success: false,
          error: "You have reached your plan limit",
          code: "FEATURE_LOCKED",
          feature: "max_students_per_course",
          limit: 15,
          current: 15,
        }),
      }),
    );
    const user = userEvent.setup();
    const onClose = renderDialog();

    await user.click(screen.getByRole("button", { name: /^Move$/ }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("server answered but did not move the learner ⇒ banner, dialog stays open", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok({ admitted: [], skipped: [] })));
    const user = userEvent.setup();
    const onClose = renderDialog();

    await user.click(screen.getByRole("button", { name: /^Move$/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work. Try again.");
    expect(onClose).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Chạy, thấy đỏ**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students/TransferClassDialog.test.tsx"`
Expected: FAIL (`Cannot find module './TransferClassDialog'`).

- [ ] **Step 4: Tạo `TransferClassDialog.tsx`**

```tsx
"use client";

import { MenuItem, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

export interface TransferTarget {
  id: string;
  title: string;
}

/**
 * Move one learner from the class being viewed into another ACTIVE MANAGED class of
 * the same course. The request carries `transfer: true`; without it the members
 * route keeps learners in their current class (P3-8).
 */
export default function TransferClassDialog({
  open,
  onClose,
  userId,
  userName,
  fromTitle,
  targets,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  userName: string;
  fromTitle: string;
  targets: TransferTarget[];
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [targetId, setTargetId] = useState(targets[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const [notMoved, setNotMoved] = useState(false);
  const {
    formError,
    formErrorProps,
    submit: submitForm,
    reset,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.class.requestFailed"), system: t("teach.class.requestFailed") },
  });

  const submit = async () => {
    setPending(true);
    setNotMoved(false);
    try {
      const result = await submitForm<{ admitted: string[]; skipped: string[] }>(() =>
        apiFetch(`/api/classes/${targetId}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userIds: [userId], transfer: true }),
        }),
      );
      if (!result.ok) return;
      const moved =
        result.data?.admitted.includes(userId) || result.data?.skipped.includes(userId);
      if (!moved) {
        setNotMoved(true);
        return;
      }
      snackbar.success(t("teach.class.transferSuccess"));
      onClose();
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  const banner = formError ?? (notMoved ? t("teach.class.requestFailed") : null);

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("teach.class.transferTitle")}
      maxWidth="sm"
      footer={
        <>
          <ModernButton buttonVariant="ghost" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton loading={pending} loadingPosition="start" onClick={submit}>
            {pending ? t("teach.class.transferring") : t("teach.class.transferConfirm")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2}>
        {banner ? (
          <ModernAlert
            severity="error"
            onClose={() => {
              reset();
              setNotMoved(false);
            }}
            {...formErrorProps}
          >
            {banner}
          </ModernAlert>
        ) : null}
        <Typography variant="body2" color="text.secondary">
          {t("teach.class.transferIntro", { name: userName, from: fromTitle })}
        </Typography>
        <ModernTextField
          select
          id="transfer-target"
          label={t("teach.class.transferTarget")}
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          fullWidth
          disabled={pending}
        >
          {targets.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.title}
            </MenuItem>
          ))}
        </ModernTextField>
      </Stack>
    </ModernDialog>
  );
}
```

- [ ] **Step 5: Chạy dialog test, thấy xanh**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students/TransferClassDialog.test.tsx"`
Expected: PASS. Nếu test "sends the class the teacher picked" không tìm thấy combobox theo tên ⇒ đọc
`src/components/ModernTextField/index.tsx:110-151` (cơ chế `labelId` cho `select`) để xác định cách nối nhãn; **không** đổi
assertion sang `getAllByRole("combobox")[0]`.

- [ ] **Step 6: Viết test đỏ cho RosterTable** (thêm vào `RosterTable.test.tsx`)

```tsx
describe("RosterTable — chuyển lớp (P3-8)", () => {
  it("offers “Move to class…” when another ACTIVE MANAGED class exists", async () => {
    const user = userEvent.setup();
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Course"
        rows={[row()]}
        classId="clsA"
        classKind="MANAGED"
        classStatus="ACTIVE"
        classTitle="Morning"
        transferTargets={[{ id: "clsB", title: "Afternoon" }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Learner actions/i }));
    await user.click(await screen.findByRole("menuitem", { name: /Move to class/i }));
    expect(await screen.findByText(/Move Ann Lee from “Morning”/)).toBeInTheDocument();
  });

  it("hides “Move to class…” when there is no other class to move to", async () => {
    const user = userEvent.setup();
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Course"
        rows={[row()]}
        classId="clsA"
        classKind="MANAGED"
        classStatus="ACTIVE"
      />,
    );
    await user.click(screen.getByRole("button", { name: /Learner actions/i }));
    await screen.findByRole("menuitem", { name: /Remove from class/i });
    expect(screen.queryByRole("menuitem", { name: /Move to class/i })).not.toBeInTheDocument();
  });
});
```

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students/RosterTable.test.tsx"`
Expected: FAIL ở test đầu.

- [ ] **Step 7: Sửa `RosterTable.tsx`**

1. Import: `import TransferClassDialog, { type TransferTarget } from "./TransferClassDialog";`
2. Props: thêm vào destructuring và kiểu:

```ts
  transferTargets = [],
  classTitle = null,
```

```ts
  /** Other ACTIVE MANAGED classes of this course; empty hides "Move to class…". */
  transferTargets?: TransferTarget[];
  /** Title of the class being viewed, for the move confirmation text. */
  classTitle?: string | null;
```

3. State: `const [transferTarget, setTransferTarget] = useState<RosterRow | null>(null);`
4. Trong `<Menu>`, ngay sau `MenuItem` "Gỡ khỏi lớp", thêm:

```tsx
        {transferTargets.length > 0 ? (
          <MenuItem
            onClick={() => {
              if (!menu) return;
              setTransferTarget(menu.row);
              setMenu(null);
            }}
          >
            <ListItemText
              primary={t("teach.class.transfer")}
              secondary={t("teach.class.transferHelp")}
            />
          </MenuItem>
        ) : null}
```

5. Sau khối `{resetTarget && classId ? (…) : null}`, thêm:

```tsx
      {transferTarget ? (
        <TransferClassDialog
          open
          onClose={() => setTransferTarget(null)}
          userId={transferTarget.userId}
          userName={transferTarget.name}
          fromTitle={classTitle ?? ""}
          targets={transferTargets}
        />
      ) : null}
```

- [ ] **Step 8: Sửa `students/page.tsx`**

Đổi dòng gọi guard để lấy `classes`:

```ts
  const { course, classes, activeClass } = await requireClassroomAccess(courseId, requestedClassId);
```

Sau khai báo `managedActive`, thêm:

```ts
  const transferTargets = managedActive
    ? classes
        .filter((c) => c.kind === "MANAGED" && c.status === "ACTIVE" && c.id !== managedActive.id)
        .map((c) => ({ id: c.id, title: c.title ?? "" }))
    : [];
```

Trong `<RosterTable … />` thêm hai prop:

```tsx
        transferTargets={transferTargets}
        classTitle={activeClass?.title ?? null}
```

- [ ] **Step 9: Chạy, thấy xanh**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students"` rồi `npm run test:i18n` và `npm run test:input-labels`
Expected: PASS cả ba.

- [ ] **Step 10: Prettier + commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/students/TransferClassDialog.tsx" "src/app/teach/classroom/[courseId]/students/TransferClassDialog.test.tsx" "src/app/teach/classroom/[courseId]/students/RosterTable.tsx" "src/app/teach/classroom/[courseId]/students/RosterTable.test.tsx" "src/app/teach/classroom/[courseId]/students/page.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/students" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(classroom): hành động Chuyển sang lớp… trên bảng học sinh (P3-8)"
```

**Tự soi:** menu chỉ hiện khi `canAct` (lớp đang xem `MANAGED` `ACTIVE`). Lớp `ENDED`/`OPEN` không có menu dòng. Admin chuyển lớp
vẫn bị trần ghế theo tier chủ khoá (S8 — `assertSeatsAvailable` không có nhánh admin).

---

### Task 9: Schema + migration — `LiveSession.classId`, `Notification.liveSessionId`

**Files:**
- Modify: `prisma/schema.prisma` (`model Class` ~1289, `model Notification` ~1576, `model LiveSession` ~1771)
- Create: `prisma/migrations/20261029100000_class_phase3_live_session_class/migration.sql`

- [ ] **Step 1: Sửa schema**

`model Class` — thêm sau dòng `notifications Notification[]`:

```prisma
  liveSessions  LiveSession[]
```

`model LiveSession` — thêm sau `courseId`/`course`:

```prisma
  // Lớp mà buổi live dành cho; null = cả khoá (mọi buổi trước pha 3). Pha 3, P3-5.
  classId         String?
  class           Class?         @relation(fields: [classId], references: [id], onDelete: Cascade)
  reminders       Notification[]
```

và thêm index trong model: `@@index([classId])`.

`model Notification` — thêm sau `classId`/`class`:

```prisma
  // Buổi live mà hàng này nhắc. Cột thật (không lọc theo JSON `data`) để luật
  // "người đã rời lớp không thấy nhắc buổi live" dùng được `IS NULL` (P3-9).
  liveSessionId String?
  liveSession   LiveSession?        @relation(fields: [liveSessionId], references: [id], onDelete: Cascade)
```

và thêm index: `@@index([liveSessionId])`.

- [ ] **Step 2: Viết migration tay** — tạo `prisma/migrations/20261029100000_class_phase3_live_session_class/migration.sql`:

```sql
-- Lớp học pha 3, đợt 1: buổi live theo lớp + cột thật cho hàng nhắc buổi live.
-- Thuần cộng thêm, nullable: code cũ không đọc các cột này.

ALTER TABLE "littlehouse"."live_sessions" ADD COLUMN "classId" TEXT;
CREATE INDEX "live_sessions_classId_idx" ON "littlehouse"."live_sessions"("classId");
ALTER TABLE "littlehouse"."live_sessions" ADD CONSTRAINT "live_sessions_classId_fkey" FOREIGN KEY ("classId") REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."notifications" ADD COLUMN "liveSessionId" TEXT;

-- Backfill: only rows whose session still exists, so the FK below cannot fail.
UPDATE "littlehouse"."notifications" AS n
SET "liveSessionId" = n."data"->>'liveSessionId'
WHERE n."data" ? 'liveSessionId'
  AND EXISTS (
    SELECT 1 FROM "littlehouse"."live_sessions" AS s WHERE s."id" = n."data"->>'liveSessionId'
  );

CREATE INDEX "notifications_liveSessionId_idx" ON "littlehouse"."notifications"("liveSessionId");
ALTER TABLE "littlehouse"."notifications" ADD CONSTRAINT "notifications_liveSessionId_fkey" FOREIGN KEY ("liveSessionId") REFERENCES "littlehouse"."live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] **Step 3: Kiểm schema + sinh client**

Run: `npx prisma validate` rồi `npm run db:generate`
Expected: "The schema … is valid" và generate thành công.

**KHÔNG** áp migration lên DB ở bước này (DB `.env.local` là Supabase dùng chung). Áp ở Task 13.

- [ ] **Step 4: Commit**

```bash
git branch --show-current
git add prisma/schema.prisma prisma/migrations/20261029100000_class_phase3_live_session_class
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(db): LiveSession.classId + Notification.liveSessionId (lớp học pha 3)"
```

---

### Task 10: Thông báo — nhắc theo lớp, người đã rời lớp không thấy nhắc buổi live (P3-9)

**Files:**
- Modify: `src/lib/notifications.ts` (`visibilityWhere` ~38–71, `getNotificationScope` ~81–106, `upsertLiveSessionReminder` ~323–363, `deleteLiveSessionReminder` ~365–377)
- Test: `src/lib/notifications.test.ts`

**Interfaces:**
- Produces:

```ts
upsertLiveSessionReminder(input: { liveSessionId: string; courseId: string; classId: string | null; title: string; body: string; ctaUrl?: string | null; publishAt: Date; createdBy?: string | null }): Promise<void>
deleteLiveSessionReminder(liveSessionId: string): Promise<void>
```

- [ ] **Step 1: Viết test đỏ**

Trong `describe("getInbox")` thêm:

```ts
  it("P3-9: lớp ĐANG ở ⇒ thấy mọi thông báo lớp; lớp ĐÃ rời ⇒ không thấy hàng nhắc buổi live", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([{ courseId: "c1" }]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([
      { classId: "clsB", leftAt: null },
      { classId: "clsA", leftAt: new Date("2026-10-01") },
    ]);
    prismaMock.notification.findMany.mockResolvedValue([]);
    prismaMock.notification.count.mockResolvedValue(0);

    await getInbox("u1", { limit: 5 });

    const or = prismaMock.notification.findMany.mock.calls[0][0].where.AND[0].OR;
    expect(or).toContainEqual({ audience: "COURSE", classId: { in: ["clsB"] } });
    expect(or).toContainEqual({ audience: "COURSE", classId: { in: ["clsA"] }, liveSessionId: null });
  });

  it("P3-9: rời rồi được nhận lại cùng lớp ⇒ coi là đang ở (có một membership mở)", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([{ courseId: "c1" }]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([
      { classId: "clsA", leftAt: new Date("2026-09-01") },
      { classId: "clsA", leftAt: null },
    ]);
    prismaMock.notification.findMany.mockResolvedValue([]);
    prismaMock.notification.count.mockResolvedValue(0);

    await getInbox("u1", { limit: 5 });

    const or = prismaMock.notification.findMany.mock.calls[0][0].where.AND[0].OR;
    expect(or).toContainEqual({ audience: "COURSE", classId: { in: ["clsA"] } });
    expect(
      or.some((c: { liveSessionId?: unknown }) => "liveSessionId" in c),
    ).toBe(false);
  });
```

Thay toàn bộ `describe("upsertLiveSessionReminder / deleteLiveSessionReminder")` bằng:

```ts
describe("upsertLiveSessionReminder / deleteLiveSessionReminder", () => {
  it("creates a reminder carrying the session's classId and the liveSessionId column", async () => {
    prismaMock.notification.findFirst.mockResolvedValue(null);
    prismaMock.notification.create.mockResolvedValue({});
    await upsertLiveSessionReminder({
      liveSessionId: "ls1",
      courseId: "c1",
      classId: "clsA",
      title: "t",
      body: "b",
      publishAt: new Date(),
    });
    expect(prismaMock.notification.findFirst).toHaveBeenCalledWith({
      where: { liveSessionId: "ls1" },
      select: { id: true },
    });
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        audience: "COURSE",
        courseId: "c1",
        classId: "clsA",
        liveSessionId: "ls1",
      }),
    });
  });

  it("updates the existing reminder row (moving it to another class)", async () => {
    prismaMock.notification.findFirst.mockResolvedValue({ id: "n1" });
    prismaMock.notification.update.mockResolvedValue({});
    await upsertLiveSessionReminder({
      liveSessionId: "ls1",
      courseId: "c1",
      classId: null,
      title: "t",
      body: "b",
      publishAt: new Date(),
    });
    expect(prismaMock.notification.update).toHaveBeenCalledWith({
      where: { id: "n1" },
      data: expect.objectContaining({ classId: null, liveSessionId: "ls1" }),
    });
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
  });

  it("deleteLiveSessionReminder removes rows by the liveSessionId column", async () => {
    prismaMock.notification.deleteMany.mockResolvedValue({ count: 1 });
    await deleteLiveSessionReminder("ls1");
    expect(prismaMock.notification.deleteMany).toHaveBeenCalledWith({
      where: { liveSessionId: "ls1" },
    });
  });
});
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/notifications.test.ts`
Expected: FAIL ở các test mới.

- [ ] **Step 3: Sửa `notifications.ts`**

Kiểu `scope` trong `visibilityWhere` đổi `memberClassIds: string[];` ⇒

```ts
    activeClassIds: string[];
    formerClassIds: string[];
```

Thay khối `if (scope.memberClassIds.length > 0) { … }` bằng:

```ts
  if (scope.activeClassIds.length > 0) {
    or.push({ audience: "COURSE", classId: { in: scope.activeClassIds } });
  }
  // A learner who left a class keeps its announcement history, but a live-session
  // reminder for that class is no longer theirs (P3-9).
  if (scope.formerClassIds.length > 0) {
    or.push({ audience: "COURSE", classId: { in: scope.formerClassIds }, liveSessionId: null });
  }
```

Thay `getNotificationScope` (giữ JSDoc, sửa dòng mô tả `memberClassIds` thành hai dòng `activeClassIds` / `formerClassIds`):

```ts
async function getNotificationScope(userId: string): Promise<{
  teamCourseIds: string[];
  enrolledCourseIds: string[];
  activeClassIds: string[];
  formerClassIds: string[];
}> {
  const [enrollments, owned, coTaught, memberships] = await Promise.all([
    prisma.enrollment.findMany({ where: { userId }, select: { courseId: true } }),
    prisma.course.findMany({ where: { ownerId: userId }, select: { id: true } }),
    prisma.courseTeacher.findMany({
      where: { userId, status: "ACCEPTED" },
      select: { courseId: true },
    }),
    prisma.classMembership.findMany({ where: { userId }, select: { classId: true, leftAt: true } }),
  ]);
  // Rejoining a class leaves an old closed row next to an open one: any open row wins.
  const active = new Set(memberships.filter((m) => m.leftAt == null).map((m) => m.classId));
  const former = new Set(memberships.map((m) => m.classId).filter((id) => !active.has(id)));
  return {
    teamCourseIds: [...new Set([...owned.map((c) => c.id), ...coTaught.map((t) => t.courseId)])],
    enrolledCourseIds: [...new Set(enrollments.map((e) => e.courseId))],
    activeClassIds: [...active],
    formerClassIds: [...former],
  };
}
```

Thay `upsertLiveSessionReminder` + `deleteLiveSessionReminder`:

```ts
/**
 * Upsert the COURSE reminder tied to a live session (Phase 13c). Looked up by the
 * `liveSessionId` column so reschedules update the same row. `classId` scopes the
 * reminder to one class (null = whole course). `publishAt` is when it appears on the
 * bell (startsAt − lead time). No new cron — publishAt gating surfaces it on time.
 */
export async function upsertLiveSessionReminder(input: {
  liveSessionId: string;
  courseId: string;
  classId: string | null;
  title: string;
  body: string;
  ctaUrl?: string | null;
  publishAt: Date;
  createdBy?: string | null;
}): Promise<void> {
  const existing = await prisma.notification.findFirst({
    where: { liveSessionId: input.liveSessionId },
    select: { id: true },
  });
  const data = {
    type: "TRANSACTIONAL" as const,
    audience: "COURSE" as const,
    courseId: input.courseId,
    classId: input.classId,
    liveSessionId: input.liveSessionId,
    title: input.title,
    body: input.body,
    ctaUrl: input.ctaUrl ?? null,
    publishAt: input.publishAt,
    data: { liveSessionId: input.liveSessionId } as Prisma.InputJsonValue,
    createdBy: input.createdBy ?? null,
  };
  if (existing) {
    await prisma.notification.update({ where: { id: existing.id }, data });
  } else {
    await prisma.notification.create({ data });
  }
}

/** Delete the reminder tied to a live session (on session delete). */
export async function deleteLiveSessionReminder(liveSessionId: string): Promise<void> {
  await prisma.notification.deleteMany({ where: { liveSessionId } });
}
```

- [ ] **Step 4: Chạy, thấy xanh**

Run: `npx vitest run src/lib/notifications.test.ts`
Expected: PASS (test cũ `"HỌC VIÊN chỉ thấy thông báo của lớp mình đang/đã ở"` vẫn xanh: hàng mock thiếu `leftAt` ⇒ `undefined == null` ⇒ đang ở).

- [ ] **Step 5: Prettier + commit** (route buổi live sẽ hỏng biên dịch tới Task 11 — commit chung ở Task 11 nếu muốn nhánh luôn biên dịch được; nếu commit riêng, ghi chú rõ trong message)

```bash
npx prettier --write src/lib/notifications.ts src/lib/notifications.test.ts
```

---

### Task 11: API buổi live theo lớp

**Files:**
- Create: `src/lib/live-session-class.ts`, `src/lib/live-session-class.test.ts`
- Modify: `src/lib/validation.ts:1387-1398` (`liveSessionSchema`)
- Modify: `src/app/api/courses/[id]/sessions/route.ts`, `src/app/api/sessions/[id]/route.ts`
- Test: `src/app/api/courses/[id]/sessions/route.test.ts`, `src/app/api/sessions/[id]/route.test.ts`

**Interfaces:**
- Consumes: `upsertLiveSessionReminder({ …, classId })`, `deleteLiveSessionReminder(liveSessionId)` (Task 10).
- Produces: `resolveSessionClassId(courseId: string, classId: string | null): Promise<string | null>`; body buổi live có
  `classId?: string | null`; `GET` trả thêm `classId`.

- [ ] **Step 1: Viết test đỏ cho helper** — tạo `src/lib/live-session-class.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { resolveSessionClassId } from "./live-session-class";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("resolveSessionClassId", () => {
  it("null ⇒ buổi của cả khoá, không truy vấn", async () => {
    expect(await resolveSessionClassId("c1", null)).toBeNull();
    expect(prismaMock.class.findUnique).not.toHaveBeenCalled();
  });

  it("lớp MANAGED ACTIVE của đúng khoá ⇒ trả lại id", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ courseId: "c1", kind: "MANAGED", status: "ACTIVE" });
    expect(await resolveSessionClassId("c1", "clsA")).toBe("clsA");
  });

  it("S4: lớp của khoá KHÁC ⇒ 404 CLASS_NOT_FOUND", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ courseId: "c2", kind: "MANAGED", status: "ACTIVE" });
    const err = await resolveSessionClassId("c1", "clsX").catch((e) => e);
    expect(err).toMatchObject({ status: 404, message: "CLASS_NOT_FOUND" });
  });

  it("lớp không tồn tại ⇒ 404", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    expect((await resolveSessionClassId("c1", "nope").catch((e) => e)).status).toBe(404);
  });

  it("lớp OPEN ⇒ 403", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ courseId: "c1", kind: "OPEN", status: "ACTIVE" });
    expect((await resolveSessionClassId("c1", "cls-open").catch((e) => e)).status).toBe(403);
  });

  it("lớp ENDED ⇒ 409", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ courseId: "c1", kind: "MANAGED", status: "ENDED" });
    expect((await resolveSessionClassId("c1", "clsOld").catch((e) => e)).status).toBe(409);
  });
});
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/live-session-class.test.ts`
Expected: FAIL (module chưa có).

- [ ] **Step 3: Tạo `src/lib/live-session-class.ts`**

```ts
import "server-only";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

/**
 * Validate the class a live session is scoped to. `null` = the whole course. The
 * class must belong to the session's course (S4: never trust a client classId), be
 * MANAGED (the OPEN class has no roster to schedule for) and still be running.
 */
export async function resolveSessionClassId(
  courseId: string,
  classId: string | null,
): Promise<string | null> {
  if (classId == null) return null;
  const row = await prisma.class.findUnique({
    where: { id: classId },
    select: { courseId: true, kind: true, status: true },
  });
  if (!row || row.courseId !== courseId) throw new DomainError("CLASS_NOT_FOUND", 404);
  if (row.kind !== "MANAGED") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
  if (row.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);
  return classId;
}
```

Run lại Step 2 ⇒ PASS.

- [ ] **Step 4: `liveSessionSchema`** — thêm trường cuối object:

```ts
  // Lớp nhận buổi live; null/không gửi = cả khoá (P3-5).
  classId: z.string().min(1).nullable().optional(),
```

(`liveSessionUpdateSchema` dựng từ `liveSessionSchema.shape` nên tự có `classId`.)

- [ ] **Step 5: Viết test đỏ cho route** — thêm vào `src/app/api/courses/[id]/sessions/route.test.ts`.

Thêm mock ở đầu file (cạnh các `vi.mock` khác) và import:

```ts
vi.mock("@/lib/live-session-class", () => ({ resolveSessionClassId: vi.fn(async (_c, id) => id ?? null) }));
import { resolveSessionClassId } from "@/lib/live-session-class";
```

Thêm `describe` mới:

```ts
describe("Buổi live theo lớp (P3-5) — đủ vai", () => {
  const sessions = [
    { id: "s-all", classId: null, url: "https://m/a", startsAt: new Date(future), durationMinutes: 60 },
    { id: "s-A", classId: "clsA", url: "https://m/b", startsAt: new Date(future), durationMinutes: 60 },
    { id: "s-B", classId: "clsB", url: "https://m/c", startsAt: new Date(future), durationMinutes: 60 },
  ];

  it("HỌC SINH lớp A thấy buổi cả khoá + buổi lớp A, KHÔNG thấy buổi lớp B", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "t1",
      teachers: [],
      enrollments: [{ id: "e1", classId: "clsA" }],
    });
    prismaMock.liveSession.findMany.mockResolvedValue(sessions);
    const body = await (await GET(makeReq(), params)).json();
    expect(body.data.map((s: { id: string }) => s.id)).toEqual(["s-all", "s-A"]);
  });

  it("HỌC SINH tự do (lớp OPEN) chỉ thấy buổi cả khoá", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s2", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "t1",
      teachers: [],
      enrollments: [{ id: "e2", classId: "cls-open" }],
    });
    prismaMock.liveSession.findMany.mockResolvedValue(sessions);
    const body = await (await GET(makeReq(), params)).json();
    expect(body.data.map((s: { id: string }) => s.id)).toEqual(["s-all"]);
  });

  it.each([
    ["CHỦ KHOÁ", { id: "t1", role: "teacher" }, { ownerId: "t1", teachers: [] }],
    ["TRỢ GIẢNG ACCEPTED", { id: "co1", role: "teacher" }, { ownerId: "t1", teachers: [{ id: "ct1" }] }],
    ["ADMIN", { id: "a1", role: "admin" }, { ownerId: "t1", teachers: [] }],
  ])("%s thấy buổi của MỌI lớp", async (_label, user, course) => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.course.findUnique.mockResolvedValue({ ...course, enrollments: [] });
    prismaMock.liveSession.findMany.mockResolvedValue(sessions);
    const body = await (await GET(makeReq(), params)).json();
    expect(body.data).toHaveLength(3);
  });

  it("POST với classId ⇒ kiểm lớp, lưu classId, nhắc mang classId", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "t1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "t1", role: "teacher" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Toán",
      slug: "toan",
      owner: { tier: "premium", tierExpiresAt: null },
    });
    prismaMock.liveSession.create.mockResolvedValue({ id: "s-new" });

    const res = await POST(
      makeReq({ title: "Buổi 1", url: "https://meet/x", startsAt: future, classId: "clsA" }),
      params,
    );

    expect(res.status).toBe(201);
    expect(resolveSessionClassId).toHaveBeenCalledWith("c1", "clsA");
    expect(prismaMock.liveSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ classId: "clsA" }),
    });
    expect(mockedReminder).toHaveBeenCalledWith(expect.objectContaining({ classId: "clsA" }));
  });
});
```

Tìm mọi chỗ trong `src/app/api/sessions/[id]/route.test.ts` assert lời gọi `deleteLiveSessionReminder("c1", "sess1")` (hoặc
tương tự): `rg -n "mockedDeleteReminder\)\.toHaveBeenCalledWith" "src/app/api/sessions"`, đổi tham số thành `("sess1")`.

Thêm vào `src/app/api/sessions/[id]/route.test.ts`:

```ts
vi.mock("@/lib/live-session-class", () => ({ resolveSessionClassId: vi.fn(async (_c, id) => id ?? null) }));
import { resolveSessionClassId } from "@/lib/live-session-class";
```

```ts
describe("PATCH classId (P3-5)", () => {
  it("đổi sang lớp khác ⇒ kiểm lớp mới, lưu, nhắc chuyển theo", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue({ ...sessionRow(), classId: null });
    mockedRequirePermission.mockResolvedValue({ user: { id: "t1", role: "teacher" } } as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    const res = await PATCH(makeReq({ classId: "clsA" }), params);

    expect(res.status).toBe(200);
    expect(resolveSessionClassId).toHaveBeenCalledWith("c1", "clsA");
    expect(prismaMock.liveSession.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ classId: "clsA" }) }),
    );
    expect(mockedUpsertReminder).toHaveBeenCalledWith(expect.objectContaining({ classId: "clsA" }));
  });

  it("không gửi classId ⇒ giữ lớp cũ (kể cả lớp đã ENDED), không kiểm lại", async () => {
    prismaMock.liveSession.findUnique.mockResolvedValue({ ...sessionRow(), classId: "clsOld" });
    mockedRequirePermission.mockResolvedValue({ user: { id: "t1", role: "teacher" } } as never);
    prismaMock.liveSession.update.mockResolvedValue({ id: "sess1" });

    await PATCH(makeReq({ title: "Đổi tên" }), params);

    expect(resolveSessionClassId).not.toHaveBeenCalled();
    expect(mockedUpsertReminder).toHaveBeenCalledWith(expect.objectContaining({ classId: "clsOld" }));
  });
});
```

Run: `npx vitest run "src/app/api/courses/[id]/sessions" "src/app/api/sessions"`
Expected: FAIL ở các test mới.

- [ ] **Step 6: Sửa `src/app/api/courses/[id]/sessions/route.ts`**

1. Import: `import { resolveSessionClassId } from "@/lib/live-session-class";`
2. `GET`: trong `select` của course đổi `enrollments: { where: { userId: user.id }, select: { id: true } }` ⇒
   `select: { id: true, classId: true }`; trong `select` của `liveSession.findMany` thêm `classId: true`.
3. Sau `const sessions = await prisma.liveSession.findMany({ … });` thêm:

```ts
    // Learners see whole-course sessions plus those of the class they are in now.
    const myClassId = course.enrollments[0]?.classId ?? null;
    const visible = isTeamMember
      ? sessions
      : sessions.filter((s) => s.classId == null || s.classId === myClassId);
```

   và đổi `const result = sessions.map(` ⇒ `const result = visible.map(`.
4. `POST`: sau `const data = liveSessionSchema.parse(await req.json());` (và sau kiểm `STARTS_AT_FUTURE`) thêm:

```ts
    const classId = await resolveSessionClassId(id, data.classId ?? null);
```

   trong `prisma.liveSession.create({ data: { … } })` thêm `classId,`; trong lời gọi `upsertLiveSessionReminder({ … })` thêm `classId,`.

- [ ] **Step 7: Sửa `src/app/api/sessions/[id]/route.ts`**

1. Import: `import { resolveSessionClassId } from "@/lib/live-session-class";`
2. `getSessionContext` — `select` thêm `classId: true,`.
3. `PATCH`: sau kiểm `STARTS_AT_FUTURE` thêm:

```ts
    // Re-validate only an actual change, so editing the title of a session that
    // belongs to an ENDED class still works.
    const classId =
      updates.classId === undefined || updates.classId === session.classId
        ? session.classId
        : await resolveSessionClassId(session.courseId, updates.classId);
```

   trong `data` của `prisma.liveSession.update` thêm `...(updates.classId !== undefined ? { classId } : {}),`;
   trong `upsertLiveSessionReminder({ … })` thêm `classId,`.
4. `DELETE`: `await deleteLiveSessionReminder(session.courseId, id);` ⇒ `await deleteLiveSessionReminder(id);`.

- [ ] **Step 8: Chạy, thấy xanh + kiểm kiểu**

Run: `npx vitest run src/lib/live-session-class.test.ts src/lib/notifications.test.ts "src/app/api/courses/[id]/sessions" "src/app/api/sessions"` rồi `npm run typecheck`
Expected: PASS; `tsc` không lỗi.

- [ ] **Step 9: Prettier + commit** (gồm cả file Task 10)

```bash
npx prettier --write src/lib/live-session-class.ts src/lib/live-session-class.test.ts src/lib/validation.ts "src/app/api/courses/[id]/sessions/route.ts" "src/app/api/courses/[id]/sessions/route.test.ts" "src/app/api/sessions/[id]/route.ts" "src/app/api/sessions/[id]/route.test.ts"
git branch --show-current
git add src/lib/notifications.ts src/lib/notifications.test.ts src/lib/live-session-class.ts src/lib/live-session-class.test.ts src/lib/validation.ts "src/app/api/courses/[id]/sessions" "src/app/api/sessions"
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(live): buổi live và nhắc theo lớp; người đã rời lớp không thấy nhắc (P3-5, P3-9)"
```

**Tự soi:** thành viên đội ngũ đã tự chuyển sang vai `student` (D-373) vẫn thấy mọi buổi (`isTeamMember`), nhưng URL chỉ hiện trong
khung giờ như cũ. Admin không có `Enrollment` vẫn thấy hết.

---

### Task 12: `LiveSessionsPanel` — chọn lớp cho buổi live

**Files:**
- Modify: `src/app/teach/components/classroom/LiveSessionsPanel.tsx`
- Modify: `src/app/teach/components/CourseEditor.tsx:236-246, 1464`
- Modify: `src/app/teach/courses/[id]/page.tsx`
- Modify: `src/i18n/messages/{vi,en}.ts` (khối `teach.classroom.liveSessions`, dòng ~2320 en / ~2315 vi)
- Test: `src/app/teach/components/classroom/LiveSessionsPanel.test.tsx`

**Interfaces:**

```ts
export interface LiveSessionClassOption { id: string; title: string | null; status: "ACTIVE" | "ENDED" }
// LiveSessionsPanel props: thêm classes?: LiveSessionClassOption[] (mặc định [])
// CourseEditor props: thêm liveSessionClasses?: LiveSessionClassOption[] (mặc định [])
```

- [ ] **Step 1: i18n** (khối `teach.classroom.liveSessions`, sau `noteLabel`)

`en.ts`: `audienceLabel: "For",` và `wholeCourse: "Whole course",`
`vi.ts`: `audienceLabel: "Dành cho",` và `wholeCourse: "Cả khoá",`

- [ ] **Step 2: Viết test đỏ** (thêm vào `LiveSessionsPanel.test.tsx`)

```tsx
describe("LiveSessionsPanel — class audience (P3-5)", () => {
  const classes = [
    { id: "clsA", title: "Morning", status: "ACTIVE" as const },
    { id: "clsOld", title: "Spring", status: "ENDED" as const },
  ];

  it("hides the audience picker when the course has no MANAGED class", async () => {
    renderPanel();
    await screen.findByText("Kickoff call");
    expect(screen.queryByLabelText("For")).not.toBeInTheDocument();
  });

  it("offers Whole course + ACTIVE classes only, and POSTs the picked classId", async () => {
    const user = userEvent.setup();
    renderPanel({ classes });
    await screen.findByText("Kickoff call");

    await user.click(screen.getByRole("combobox", { name: "For" }));
    expect(await screen.findByRole("option", { name: "Whole course" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Spring" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Morning" }));

    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "Class call" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/y" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), { target: { value: "2026-08-01T10:00" } });
    await user.click(screen.getByRole("button", { name: "Schedule session" }));

    await waitFor(() =>
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/sessions",
        "POST",
        expect.objectContaining({ classId: "clsA" }),
      ),
    );
  });

  it("labels a session that belongs to a class", async () => {
    apiClientMock.mockResolvedValue([{ ...SESSION, classId: "clsA" }]);
    renderPanel({ classes });
    expect(await screen.findByText("Morning")).toBeInTheDocument();
  });

  it("Whole course sends classId null", async () => {
    const user = userEvent.setup();
    renderPanel({ classes });
    await screen.findByText("Kickoff call");
    fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "All" } });
    fireEvent.change(screen.getByLabelText("Join link (https)"), {
      target: { value: "https://meet.example/z" },
    });
    fireEvent.change(screen.getByLabelText("Starts at"), { target: { value: "2026-08-01T10:00" } });
    await user.click(screen.getByRole("button", { name: "Schedule session" }));
    await waitFor(() =>
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/courses/c1/sessions",
        "POST",
        expect.objectContaining({ classId: null }),
      ),
    );
  });
});
```

Run: `npx vitest run src/app/teach/components/classroom/LiveSessionsPanel.test.tsx`
Expected: FAIL ở các test mới.

- [ ] **Step 3: Sửa `LiveSessionsPanel.tsx`**

1. Import thêm `MenuItem` từ `@mui/material`.
2. Thêm kiểu và field:

```ts
export interface LiveSessionClassOption {
  id: string;
  title: string | null;
  status: "ACTIVE" | "ENDED";
}
```

   `interface LiveSession` thêm `classId?: string | null;`.
3. Props: `classes = []` với kiểu `classes?: LiveSessionClassOption[];`.
4. Hằng số module-level + state:

```ts
// MUI Select shows no label for an empty-string value without `displayEmpty`, so the
// whole-course choice uses its own sentinel instead of "".
const WHOLE_COURSE = "__whole_course__";
```

   `const [audience, setAudience] = useState(WHOLE_COURSE);`
5. `resetForm` thêm `setAudience(WHOLE_COURSE);`; `startEdit` thêm `setAudience(s.classId ?? WHOLE_COURSE);`.
6. Body trong `save` thêm `classId: audience === WHOLE_COURSE ? null : audience,`.
7. Trước `return`, thêm:

```ts
  // A session may only be (re)assigned to a running class; the class it already
  // belongs to stays selectable while editing, even if that class has ended.
  const audienceOptions = classes.filter((c) => c.status === "ACTIVE" || c.id === audience);
  const classTitle = (id: string) => classes.find((c) => c.id === id)?.title ?? "—";
```

8. Trong form giáo viên, ngay sau ô ghi chú (`noteLabel`), thêm:

```tsx
          {classes.length > 0 ? (
            <ModernTextField
              select
              id="live-session-audience"
              label={t("teach.classroom.liveSessions.audienceLabel")}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              fullWidth
              size="small"
              disabled={!canCreate}
            >
              <MenuItem value={WHOLE_COURSE}>{t("teach.classroom.liveSessions.wholeCourse")}</MenuItem>
              {audienceOptions.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.title ?? "—"}
                </MenuItem>
              ))}
            </ModernTextField>
          ) : null}
```

9. Trong danh sách buổi, ngay sau `{statusChip(status)}`, thêm:

```tsx
                      {s.classId ? (
                        <ModernChip label={classTitle(s.classId)} tone="neutral" size="small" />
                      ) : null}
```

- [ ] **Step 4: Nối dữ liệu lớp từ trang soạn khoá**

`src/app/teach/components/CourseEditor.tsx`:
- Import kiểu: `import LiveSessionsPanel, { type LiveSessionClassOption } from "./classroom/LiveSessionsPanel";` (thay import cũ dòng 119).
- Destructuring props thêm `liveSessionClasses = [],`; kiểu props thêm `liveSessionClasses?: LiveSessionClassOption[];`.
- Dòng 1464: `<LiveSessionsPanel courseId={course.id} isTeacher={true} classes={liveSessionClasses} />`.

`src/app/teach/courses/[id]/page.tsx`:
- Import: `import { listClasses } from "@/lib/class-roster";`
- Trước `return (`, thêm:

```ts
  const liveSessionClasses = (await listClasses(course.id))
    .filter((c) => c.kind === "MANAGED")
    .map((c) => ({ id: c.id, title: c.title, status: c.status }));
```

- `<CourseEditor … />` thêm `liveSessionClasses={liveSessionClasses}`.

- [ ] **Step 5: Chạy, thấy xanh**

Run: `npx vitest run src/app/teach/components/classroom/LiveSessionsPanel.test.tsx src/app/teach/components/classroom/LiveSessionsPanel.branches.test.tsx src/app/teach/components/CourseEditor.test.tsx` rồi `npm run test:i18n` và `npm run test:input-labels`
Expected: PASS (`CourseEditor.test.tsx` có test save-flow flaky sẵn — xem `CLAUDE.md`; chỉ chấp nhận đỏ đó nếu chạy lại riêng nó vẫn đỏ trên `master`).

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write src/app/teach/components/classroom/LiveSessionsPanel.tsx src/app/teach/components/classroom/LiveSessionsPanel.test.tsx src/app/teach/components/CourseEditor.tsx "src/app/teach/courses/[id]/page.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add src/app/teach/components/classroom/LiveSessionsPanel.tsx src/app/teach/components/classroom/LiveSessionsPanel.test.tsx src/app/teach/components/CourseEditor.tsx "src/app/teach/courses/[id]/page.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(live): chọn lớp cho buổi live trong trình soạn khoá (P3-5)"
```

---

### Task 13: Cổng kiểm, migration, Decision Log, memory

**Files:**
- Modify: `docs/changelogs.html` (đuôi mảng `DECISIONS`)
- Modify: `docs/superpowers/specs/2026-07-29-class-cohort-management-design.md` (đầu file — chỉ thêm một dòng trỏ sang spec pha 3)
- Memory: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\class-cohort-epic.md` + `MEMORY.md`

- [ ] **Step 1: Toàn bộ cổng**

Run lần lượt, mỗi lệnh phải xanh:

```bash
npm run lint
npm run typecheck
npm run test:i18n
npm run test:input-labels
npm run test:new-files
npm test
npm run build
```

Ghi số file/test của `npm test` vào Decision Log. Đỏ ngoài danh sách flaky đã biết ⇒ dừng, sửa.

- [ ] **Step 2: Đọc lại toàn nhánh như QA**

Run: `git diff master...HEAD --stat` và đọc từng file. Kiểm riêng:
- `rg -n "memberClassIds" src` ⇒ không còn.
- `rg -n "deleteLiveSessionReminder\(" src` ⇒ mọi lời gọi có **một** tham số.
- `rg -n "admitToClass\(" src --glob '!*.test.*'` ⇒ chỉ route members gọi, có `allowTransfer`.

- [ ] **Step 3: Áp migration (cần owner đồng ý vì DB dùng chung)**

Hỏi owner trước. Khi được đồng ý:

```bash
npm run db:migrate:deploy
npx prisma migrate status
```

Expected: migration `20261029100000_class_phase3_live_session_class` được áp; "Database schema is up to date".

Sau khi **deploy** xong (không phải lúc này), chạy lại câu `UPDATE … SET "liveSessionId"` trong migration một lần nữa trên
DB production để bắt hàng nhắc mà code cũ tạo trong khoảng giữa lúc áp migration và lúc deploy (câu lệnh idempotent).

- [ ] **Step 4: Rà tay trên `npm run dev`** (skill `verify` nếu có thể) — ghi kết quả từng mục vào Decision Log:
1. Khoá có "Lớp 1" ⇒ nút "Tạo lớp" hiện; tạo "Lớp 2" ⇒ bộ chọn lớp có cả hai, đang chọn "Lớp 2".
2. Thêm bằng email một học sinh đang ở "Lớp 1" vào "Lớp 2" ⇒ cảnh báo "Đang học ở lớp khác … — Lớp 1"; em vẫn ở "Lớp 1".
3. Tab Học sinh "Lớp 1" ⇒ menu dòng ⇒ "Chuyển sang lớp…" ⇒ chọn "Lớp 2" ⇒ em sang "Lớp 2"; `/teach/usage` số ghế tài khoản **không đổi**.
4. Trình soạn khoá ⇒ tab lớp học ⇒ Buổi live ⇒ tạo buổi "Dành cho: Lớp 2" ⇒ đăng nhập học sinh "Lớp 1": không thấy nhắc.

- [ ] **Step 5: Decision Log** — thêm entry `D-<n>` (n = số lớn nhất hiện có + 1; tìm bằng `rg -o 'id: "D-[0-9]+"' docs/changelogs.html | Select-Object -Last 3`)
vào đuôi mảng, cùng định dạng các entry gần nhất (khoá không ngoặc kép, `decision`/`notes`/`tags`). Nội dung: P3-1, P3-7, P3-8, P3-9,
`LiveSession.classId`, `Notification.liveSessionId`, số đo test, kết quả rà tay, migration đã/chưa áp, nợ còn lại (đợt 2).

- [ ] **Step 6: Trỏ spec cũ sang spec mới** — trong `docs/superpowers/specs/2026-07-29-class-cohort-management-design.md`, ngay dưới
dòng `**Thay thế:** …` thêm:

```markdown
**Pha 3 (2026-10-29):** xem `2026-10-29-class-phase3-multi-class-schedule-design.md` — thay Đ6/§3.4/§4 (lịch tương đối) bằng ghi đè theo lớp; Đ10 đã bị D-307 rút lại.
```

- [ ] **Step 7: Memory** — cập nhật `class-cohort-epic.md`: đợt 1 pha 3 xong (commit cuối, D-số), landmine ghế đã gỡ, việc tiếp = đợt 2
(plan `2026-10-29-class-phase3-part2-class-schedule.md`). Sửa dòng chỉ mục trong `MEMORY.md` cho khớp.

- [ ] **Step 8: Commit docs**

```bash
git branch --show-current
git add docs/changelogs.html docs/superpowers/specs/2026-07-29-class-cohort-management-design.md
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "docs: Decision Log lớp học pha 3 đợt 1"
```

- [ ] **Step 9: Checkpoint với owner** — báo: số đo cổng, kết quả rà tay, migration, rủi ro còn lại. Owner chuyển sang Opus để
review 4 vai (D-409) trước khi merge vào `master`. **Không** tự merge, **không** đánh tag.
