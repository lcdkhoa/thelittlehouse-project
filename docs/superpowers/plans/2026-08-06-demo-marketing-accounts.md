# Tài khoản Demo/Marketing do Admin cấp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this
> plan task-by-task (repo convention — inline execution only, no subagent-driven-development).
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho admin tạo theo lô tài khoản demo/marketing (giáo viên hoặc học sinh), email theo
quy tắc cố định `giaovien<NN>@ngoinhanho.com.vn` / `hocsinh<NN>@ngoinhanho.com.vn`, mật khẩu hiện
đúng một lần để copy đi chia sẻ, tự khoá sau 14 ngày kể từ lần đăng nhập thật đầu tiên.

**Architecture:** Tái dùng gần như toàn bộ hạ tầng `/admin/users` đã có (ban/unban, tier grant,
role set, audit, impersonate). Chỉ thêm: 2 cột mới trên `User` (`isDemo`, `demoFirstLoginAt`), 1
route tạo theo lô gọi `auth.api.createUser` (Better Auth admin plugin), 1 hook mở rộng để đóng dấu
lần đăng nhập đầu, 1 cron mới tự khoá sau 14 ngày, và UI (dialog tạo + filter/badge trong bảng).

**Tech Stack:** Next.js 16 App Router, Prisma 7 (Postgres, schema `littlehouse`), Better Auth
(`admin` plugin), MUI 9, zod, Vitest.

## Global Constraints

- Email cố định: `giaovien<NN>@ngoinhanho.com.vn` (teacher), `hocsinh<NN>@ngoinhanho.com.vn`
  (student), domain luôn là `ngoinhanho.com.vn` — không cấu hình được.
- `<NN>` = 2 chữ số, tiếp nối số lớn nhất đang có cho đúng prefix; batch nào đẩy số vượt 99 thì
  trả lỗi rõ ràng, không tự mở rộng đệm số.
- Giáo viên demo: `tier: "ultra"`, `tierExpiresAt` = ngày tạo + 14 ngày (lưới an toàn phụ — xem
  spec §"Đăng nhập lần đầu"). Học sinh demo: giữ `tier` mặc định (`free`), không set gì thêm.
- Tự khoá: 14 ngày kể từ `demoFirstLoginAt` (lần đăng nhập THẬT đầu tiên, không tính lượt admin
  bấm Impersonate) — không phải từ ngày tạo.
- `count` mỗi lần gọi API tạo lô: 1–50.
- Filter "demo" trong `/admin/users` mặc định **ẩn** tài khoản demo khỏi danh sách chính.
- Không ghi mật khẩu vào `AdminAuditLog` dưới bất kỳ hình thức nào.
- Mọi file nguồn mới phải có test cùng thư mục (quy ước repo); ngưỡng ~70% coverage trên code mới
  là đủ (D-234) — không cần kéo tới bank `coverage-baseline.json`.
- Chạy `npx prettier --write <chỉ file đã sửa>` trước khi commit — không chạy `npm run format`.
- Spec đầy đủ: `docs/superpowers/specs/2026-08-06-demo-marketing-accounts-design.md`.

---

## Task 1: Schema — thêm `isDemo` / `demoFirstLoginAt` + đăng ký Better Auth field

**Files:**
- Modify: `prisma/schema.prisma` (model `User`, gần `banned`)
- Create: `prisma/migrations/<timestamp>_add_demo_account_fields/migration.sql` (sinh bằng lệnh
  dưới, không hand-author — đây là migration cộng thêm cột nullable/có default, không drop gì)
- Modify: `src/lib/auth-server.ts:154-172` (khối `additionalFields`)

**Interfaces:**
- Produces: cột `User.isDemo: boolean` (default `false`), `User.demoFirstLoginAt: Date | null` —
  mọi task sau đọc/viết 2 field này qua Prisma (`prisma.user.*`) hoặc qua `data.isDemo`/
  `data.demoFirstLoginAt` khi gọi `auth.api.createUser`.

- [ ] **Step 1: Thêm 2 field vào model `User`**

Mở `prisma/schema.prisma`, tìm đoạn:

```prisma
  banned                 Boolean?                @default(false)
  banReason              String?
  banExpires             DateTime?
```

Thêm ngay sau (trước dòng `accounts               Account[]`):

```prisma
  // Đánh dấu tài khoản demo/marketing do admin cấp theo lô (D-343) — lọc riêng
  // khỏi user thật ở /admin/users, không phải giá trị người dùng tự đặt được
  // (input:false ở Better Auth additionalFields, xem auth-server.ts).
  isDemo                 Boolean                 @default(false)
  // Mốc đăng nhập THẬT đầu tiên (không tính lượt admin bấm Impersonate) — null
  // = chưa ai đăng nhập, đồng hồ tự-khoá-sau-14-ngày chưa bắt đầu. Set đúng 1
  // lần trong databaseHooks.session.create.after, không bị ghi đè lại.
  demoFirstLoginAt       DateTime?
```

Và thêm index ngay dưới các index đang có (gần `@@index([tier])`):

```prisma
  @@index([isDemo, demoFirstLoginAt]) // cron quét tài khoản demo quá hạn (D-343)
```

- [ ] **Step 2: Sinh migration**

Đây là migration cộng thêm cột (nullable/`@default`), không xoá gì trên bảng có dữ liệu, nên chạy
được bình thường (không rơi vào ca "refuse to run non-interactive" ghi trong CLAUDE.md):

```bash
npx prisma migrate dev --name add_demo_account_fields
```

Kiểm tra file `migration.sql` sinh ra có 2 dòng `ALTER TABLE "littlehouse"."users" ADD COLUMN
"isDemo" BOOLEAN NOT NULL DEFAULT false;` và `ADD COLUMN "demoFirstLoginAt" TIMESTAMP(3);` (tên cột
giữ camelCase — bảng `User` không có `@map` theo field, chỉ có `@@map("users")` ở cấp bảng, khớp
đúng cách các cột khác như `roleChosenAt` đã làm ở migration `20260804120000_add_user_role_chosen_at`).

- [ ] **Step 3: Generate lại Prisma Client**

```bash
npm run db:generate
```

- [ ] **Step 4: Đăng ký field với Better Auth**

Mở `src/lib/auth-server.ts`, tìm khối `additionalFields` (dòng 154-172), thêm ngay sau
`brandId: { type: "string", required: false, defaultValue: null, input: false },`:

```ts
      // Cờ tài khoản demo/marketing (D-343) — chỉ server (route tạo theo lô)
      // ghi được, input:false chặn endpoint update công khai tự bật/tắt.
      isDemo: { type: "boolean", required: false, defaultValue: false, input: false },
      // Mốc đăng nhập thật đầu tiên — cùng lý do input:false; chỉ hook
      // session.create.after (Task 6) ghi.
      demoFirstLoginAt: { type: "date", required: false, defaultValue: null, input: false },
```

- [ ] **Step 5: Build kiểm tra type-check qua**

```bash
npm run build
```

Kỳ vọng: build xanh (không có route/type nào tham chiếu field cũ bị vỡ — đây là thay đổi cộng
thêm thuần túy).

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/auth-server.ts
git commit -m "feat(db): add User.isDemo + demoFirstLoginAt for admin-provisioned demo accounts"
```

---

## Task 2: `src/lib/demo-accounts.ts` — helper sinh email/tên/mật khẩu theo lô

**Files:**
- Create: `src/lib/demo-accounts.ts`
- Test: `src/lib/demo-accounts.test.ts`

**Interfaces:**
- Produces: `DEMO_ACCOUNT_DOMAIN: string`, `DEMO_ACCOUNT_MAX_PER_ROLE: number`,
  `demoEmailPrefix(role: "teacher" | "student"): string`,
  `parseDemoNumber(email: string, role: "teacher" | "student"): number | null`,
  `nextDemoNumbers(existingEmails: string[], role: "teacher" | "student", count: number): number[]`,
  `demoEmail(role, number): string`, `demoName(role, number): string`,
  `generateDemoPassword(): string` — Task 4/5 gọi trực tiếp các hàm này.

- [ ] **Step 1: Viết test trước (đỏ)**

Tạo `src/lib/demo-accounts.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  DEMO_ACCOUNT_DOMAIN,
  DEMO_ACCOUNT_MAX_PER_ROLE,
  demoEmail,
  demoEmailPrefix,
  demoName,
  generateDemoPassword,
  nextDemoNumbers,
  parseDemoNumber,
} from "./demo-accounts";

describe("demoEmailPrefix", () => {
  it("returns the fixed Vietnamese prefix per role", () => {
    expect(demoEmailPrefix("teacher")).toBe("giaovien");
    expect(demoEmailPrefix("student")).toBe("hocsinh");
  });
});

describe("parseDemoNumber", () => {
  it("extracts the numeric suffix from a matching demo email", () => {
    expect(parseDemoNumber(`giaovien07@${DEMO_ACCOUNT_DOMAIN}`, "teacher")).toBe(7);
    expect(parseDemoNumber(`hocsinh01@${DEMO_ACCOUNT_DOMAIN}`, "student")).toBe(1);
  });

  it("returns null for a non-matching email (wrong role, wrong domain, real user)", () => {
    expect(parseDemoNumber(`hocsinh01@${DEMO_ACCOUNT_DOMAIN}`, "teacher")).toBeNull();
    expect(parseDemoNumber("giaovien07@gmail.com", "teacher")).toBeNull();
    expect(parseDemoNumber("khoa@example.com", "teacher")).toBeNull();
  });
});

describe("nextDemoNumbers", () => {
  it("starts at 1 when no demo account exists yet for the role", () => {
    expect(nextDemoNumbers([], "teacher", 3)).toEqual([1, 2, 3]);
  });

  it("continues after the highest existing number, ignoring the other role", () => {
    const existing = [
      `giaovien01@${DEMO_ACCOUNT_DOMAIN}`,
      `giaovien02@${DEMO_ACCOUNT_DOMAIN}`,
      `hocsinh05@${DEMO_ACCOUNT_DOMAIN}`, // other role — must not shift the teacher counter
    ];
    expect(nextDemoNumbers(existing, "teacher", 2)).toEqual([3, 4]);
  });

  it("ignores emails that don't match the demo pattern at all", () => {
    const existing = ["random-teacher@example.com"];
    expect(nextDemoNumbers(existing, "teacher", 1)).toEqual([1]);
  });
});

describe("demoEmail / demoName", () => {
  it("pads the number to 2 digits", () => {
    expect(demoEmail("teacher", 7)).toBe(`giaovien07@${DEMO_ACCOUNT_DOMAIN}`);
    expect(demoEmail("student", 12)).toBe(`hocsinh12@${DEMO_ACCOUNT_DOMAIN}`);
  });

  it("builds a Vietnamese display name with the same padding", () => {
    expect(demoName("teacher", 7)).toBe("Giáo viên demo 07");
    expect(demoName("student", 12)).toBe("Học sinh demo 12");
  });
});

describe("DEMO_ACCOUNT_MAX_PER_ROLE", () => {
  it("is 99 (2-digit suffix cap)", () => {
    expect(DEMO_ACCOUNT_MAX_PER_ROLE).toBe(99);
  });
});

describe("generateDemoPassword", () => {
  it("returns a 12-character URL-safe string, different each call", () => {
    const a = generateDemoPassword();
    const b = generateDemoPassword();
    expect(a).toHaveLength(12);
    expect(a).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(a).not.toBe(b);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận đỏ (module chưa tồn tại)**

```bash
npx vitest run src/lib/demo-accounts.test.ts
```

Kỳ vọng: FAIL — `Cannot find module './demo-accounts'`.

- [ ] **Step 3: Viết implementation**

Tạo `src/lib/demo-accounts.ts`:

```ts
import "server-only";
import { randomBytes } from "crypto";

export type DemoRole = "teacher" | "student";

export const DEMO_ACCOUNT_DOMAIN = "ngoinhanho.com.vn";
export const DEMO_ACCOUNT_MAX_PER_ROLE = 99;

const PREFIX: Record<DemoRole, string> = { teacher: "giaovien", student: "hocsinh" };
const DISPLAY_LABEL: Record<DemoRole, string> = {
  teacher: "Giáo viên demo",
  student: "Học sinh demo",
};

const escapedDomain = DEMO_ACCOUNT_DOMAIN.replace(/\./g, "\\.");

export function demoEmailPrefix(role: DemoRole): string {
  return PREFIX[role];
}

/** Số thứ tự trong 1 email demo hợp lệ cho ĐÚNG role đó; null nếu không khớp mẫu. */
export function parseDemoNumber(email: string, role: DemoRole): number | null {
  const re = new RegExp(`^${PREFIX[role]}(\\d+)@${escapedDomain}$`, "i");
  const match = re.exec(email);
  return match ? Number.parseInt(match[1], 10) : null;
}

/** `count` số thứ tự tiếp theo, tiếp nối số lớn nhất đang có cho đúng role. */
export function nextDemoNumbers(existingEmails: string[], role: DemoRole, count: number): number[] {
  const max = existingEmails.reduce((acc, email) => {
    const n = parseDemoNumber(email, role);
    return n !== null && n > acc ? n : acc;
  }, 0);
  return Array.from({ length: count }, (_, i) => max + i + 1);
}

export function demoEmail(role: DemoRole, number: number): string {
  return `${PREFIX[role]}${String(number).padStart(2, "0")}@${DEMO_ACCOUNT_DOMAIN}`;
}

export function demoName(role: DemoRole, number: number): string {
  return `${DISPLAY_LABEL[role]} ${String(number).padStart(2, "0")}`;
}

/** 12 ký tự base64url (~72 bit) — hiện ra đúng 1 lần lúc tạo, không lưu lại. */
export function generateDemoPassword(): string {
  return randomBytes(9).toString("base64url");
}
```

- [ ] **Step 4: Chạy test, xác nhận xanh**

```bash
npx vitest run src/lib/demo-accounts.test.ts
```

Kỳ vọng: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
git add src/lib/demo-accounts.ts src/lib/demo-accounts.test.ts
git commit -m "feat(lib): add demo-accounts helper (numbering, email/name, password gen)"
```

---

## Task 3: Validation schema + audit action registry

**Files:**
- Modify: `src/lib/validation.ts` (gần `adminSetRoleSchema`, dòng ~1514)
- Modify: `src/configs/admin-audit-actions.ts`

**Interfaces:**
- Produces: `adminCreateDemoAccountsSchema` (zod) dùng ở Task 4; `AdminAuditAction` gồm thêm
  `"user.create_demo_batch"` và `"user.set_password"`, dùng ở Task 4/5.

- [ ] **Step 1: Thêm schema validation**

Mở `src/lib/validation.ts`, thêm ngay sau `adminSetRoleSchema` (dòng ~1514-1516):

```ts
// Tạo theo lô tài khoản demo/marketing (D-343) — chỉ 2 role, không có admin.
export const adminCreateDemoAccountsSchema = z.object({
  role: z.enum(["teacher", "student"]),
  count: z.number().int().min(1).max(50),
});
```

- [ ] **Step 2: Đăng ký 2 audit action mới**

Mở `src/configs/admin-audit-actions.ts`, thêm vào mảng `ADMIN_AUDIT_ACTIONS` (giữ thứ tự alphabet
đang có — chèn giữa `"user.ban"` và `"user.delete"` cho `user.create_demo_batch`, và giữa
`"user.seats"`/`"user.tier"`... thực ra `set_password` xếp theo alphabet nằm giữa `"user.seats"`
và `"user.tier"`):

```ts
  "user.ban",
  "user.create_demo_batch",
  "user.delete",
  "user.seats",
  "user.set_password",
  "user.tier",
```

(Thay cho đoạn `"user.ban", "user.delete", "user.seats", "user.tier",` hiện có.)

- [ ] **Step 3: Build kiểm tra type-check qua**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/validation.ts src/configs/admin-audit-actions.ts
git commit -m "feat(admin): add demo-account validation schema + audit actions"
```

---

## Task 4: `POST /api/admin/demo-accounts` — route tạo theo lô

**Files:**
- Create: `src/app/api/admin/demo-accounts/route.ts`
- Test: `src/app/api/admin/demo-accounts/route.test.ts`

**Interfaces:**
- Consumes: `requireAdmin` (`@/lib/auth`), `auth.api.createUser` (`@/lib/auth-server`),
  `logAdminAction` (`@/lib/admin-audit`), `adminCreateDemoAccountsSchema` (`@/lib/validation`),
  `DEMO_ACCOUNT_DOMAIN`/`DEMO_ACCOUNT_MAX_PER_ROLE`/`demoEmail`/`demoEmailPrefix`/`demoName`/
  `generateDemoPassword`/`nextDemoNumbers` (`@/lib/demo-accounts`).
- Produces: `POST /api/admin/demo-accounts` → `{ success: true, data: { accounts: [{ email,
  password, name }] } }`.

- [ ] **Step 1: Viết test trước (đỏ)**

Tạo `src/app/api/admin/demo-accounts/route.test.ts`:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAdmin: vi.fn() };
});

vi.mock("@/lib/auth-server", () => ({ auth: { api: { createUser: vi.fn() } } }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedCreateUser = vi.mocked(auth.api.createUser);
const mockedLog = vi.mocked(logAdminAction);

function makeReq(body: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const admin = { id: "admin1", email: "admin@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
  mockedCreateUser.mockResolvedValue({} as never);
  prismaMock.user.findMany.mockResolvedValue([]);
});

describe("POST /api/admin/demo-accounts", () => {
  it("creates the requested number of teacher accounts starting at 01", async () => {
    const res = await POST(makeReq({ role: "teacher", count: 2 }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.accounts).toHaveLength(2);
    expect(body.data.accounts[0].email).toBe("giaovien01@ngoinhanho.com.vn");
    expect(body.data.accounts[1].email).toBe("giaovien02@ngoinhanho.com.vn");
    expect(body.data.accounts[0].password).toHaveLength(12);
    expect(mockedCreateUser).toHaveBeenCalledTimes(2);
  });

  it("grants ultra tier with a 14-day expiry for teacher accounts, no tier for student", async () => {
    await POST(makeReq({ role: "teacher", count: 1 }));
    const teacherCall = mockedCreateUser.mock.calls[0][0] as {
      body: { data: { tier?: string; tierExpiresAt?: Date } };
    };
    expect(teacherCall.body.data.tier).toBe("ultra");
    expect(teacherCall.body.data.tierExpiresAt).toBeInstanceOf(Date);

    vi.clearAllMocks();
    mockedRequireAdmin.mockResolvedValue(admin as never);
    mockedCreateUser.mockResolvedValue({} as never);
    prismaMock.user.findMany.mockResolvedValue([]);

    await POST(makeReq({ role: "student", count: 1 }));
    const studentCall = mockedCreateUser.mock.calls[0][0] as { body: { data: { tier?: string } } };
    expect(studentCall.body.data.tier).toBeUndefined();
  });

  it("continues numbering after existing demo accounts for the same role", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { email: "giaovien01@ngoinhanho.com.vn" },
      { email: "giaovien02@ngoinhanho.com.vn" },
    ]);

    const res = await POST(makeReq({ role: "teacher", count: 1 }));
    const body = await res.json();

    expect(body.data.accounts[0].email).toBe("giaovien03@ngoinhanho.com.vn");
  });

  it("rejects a batch that would push past the 99-account cap", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ email: "giaovien98@ngoinhanho.com.vn" }]);

    const res = await POST(makeReq({ role: "teacher", count: 5 }));

    expect(res.status).toBe(400);
    expect(mockedCreateUser).not.toHaveBeenCalled();
  });

  it("audits the batch once, without leaking any password", async () => {
    await POST(makeReq({ role: "teacher", count: 2 }));

    expect(mockedLog).toHaveBeenCalledOnce();
    const call = mockedLog.mock.calls[0][0];
    expect(call.action).toBe("user.create_demo_batch");
    expect(JSON.stringify(call.detail)).not.toMatch(/password/i);
  });

  it("rejects a non-admin caller (403)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({ role: "teacher", count: 1 }));
    expect(res.status).toBe(403);
    expect(mockedCreateUser).not.toHaveBeenCalled();
  });

  it("rejects count above 50 (validation)", async () => {
    const res = await POST(makeReq({ role: "teacher", count: 51 }));
    expect(res.status).toBe(400);
    expect(mockedCreateUser).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận đỏ**

```bash
npx vitest run src/app/api/admin/demo-accounts/route.test.ts
```

Kỳ vọng: FAIL — route chưa tồn tại.

- [ ] **Step 3: Viết implementation**

Tạo `src/app/api/admin/demo-accounts/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";
import { adminCreateDemoAccountsSchema } from "@/lib/validation";
import {
  DEMO_ACCOUNT_DOMAIN,
  DEMO_ACCOUNT_MAX_PER_ROLE,
  demoEmail,
  demoEmailPrefix,
  demoName,
  generateDemoPassword,
  nextDemoNumbers,
} from "@/lib/demo-accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/admin/demo-accounts ────────────────────────────────────────────
// Tạo theo lô N tài khoản demo/marketing (giaovien<NN>@/hocsinh<NN>@ngoinhanho.com.vn).
// Mật khẩu trả về đúng 1 lần trong response — không lưu lại, không ghi vào audit.
// Admin-only; audited (1 bản ghi cho cả lô).
export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const { role, count } = adminCreateDemoAccountsSchema.parse(await req.json());

    const existing = await prisma.user.findMany({
      where: {
        email: { startsWith: demoEmailPrefix(role), endsWith: `@${DEMO_ACCOUNT_DOMAIN}` },
      },
      select: { email: true },
    });
    const numbers = nextDemoNumbers(existing.map((u) => u.email), role, count);
    if (numbers[numbers.length - 1] > DEMO_ACCOUNT_MAX_PER_ROLE) {
      return jsonError(
        400,
        `Đã đạt giới hạn ${DEMO_ACCOUNT_MAX_PER_ROLE} tài khoản demo cho vai trò này`,
      );
    }

    const tierExpiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const accounts: { email: string; password: string; name: string }[] = [];

    for (const n of numbers) {
      const email = demoEmail(role, n);
      const password = generateDemoPassword();
      const name = demoName(role, n);
      await auth.api.createUser({
        headers: req.headers,
        body: {
          email,
          password,
          name,
          role,
          data: {
            isDemo: true,
            emailVerified: true,
            ...(role === "teacher" ? { tier: "ultra", tierExpiresAt } : {}),
          },
        },
      });
      accounts.push({ email, password, name });
    }

    await logAdminAction({
      actor: admin,
      action: "user.create_demo_batch",
      resource: "user",
      detail: { role, count: accounts.length, emails: accounts.map((a) => a.email) },
    });

    return jsonOk({ accounts });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/demo-accounts");
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận xanh**

```bash
npx vitest run src/app/api/admin/demo-accounts/route.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/app/api/admin/demo-accounts
git commit -m "feat(admin): add POST /api/admin/demo-accounts batch-create route"
```

---

## Task 5: `POST /api/admin/users/[id]/set-password` — đặt lại mật khẩu 1 lần

**Files:**
- Create: `src/app/api/admin/users/[id]/set-password/route.ts`
- Test: `src/app/api/admin/users/[id]/set-password/route.test.ts`

**Interfaces:**
- Consumes: `generateDemoPassword` (`@/lib/demo-accounts`), `auth.api.setUserPassword`.
- Produces: `POST /api/admin/users/[id]/set-password` → `{ success: true, data: { id, password } }`.

- [ ] **Step 1: Viết test trước (đỏ)**

Tạo `src/app/api/admin/users/[id]/set-password/route.test.ts`:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAdmin: vi.fn() };
});

vi.mock("@/lib/auth-server", () => ({ auth: { api: { setUserPassword: vi.fn() } } }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedSetPassword = vi.mocked(auth.api.setUserPassword);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin1", email: "admin@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
});

describe("POST /api/admin/users/[id]/set-password", () => {
  it("sets a new random password and returns it once", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });
    mockedSetPassword.mockResolvedValue({} as never);

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.id).toBe("u-target");
    expect(body.data.password).toHaveLength(12);
    expect(mockedSetPassword).toHaveBeenCalledWith({
      headers: expect.anything(),
      body: { userId: "u-target", newPassword: body.data.password },
    });
  });

  it("returns 404 when the target is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
    expect(mockedSetPassword).not.toHaveBeenCalled();
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận đỏ**

```bash
npx vitest run "src/app/api/admin/users/[id]/set-password/route.test.ts"
```

- [ ] **Step 3: Viết implementation**

Tạo `src/app/api/admin/users/[id]/set-password/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";
import { generateDemoPassword } from "@/lib/demo-accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/admin/users/[id]/set-password ─────────────────────────────────
// Sinh mật khẩu mới, đặt trực tiếp (không qua email reset) — dùng khi admin lỡ
// mất bản copy mật khẩu demo lúc tạo. Trả về đúng 1 lần, không lưu lại.
// Admin-only; audited.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const target = await prisma.user.findUnique({ where: { id }, select: { email: true } });
    if (!target) return jsonError(404, "User not found");

    const password = generateDemoPassword();
    await auth.api.setUserPassword({
      headers: req.headers,
      body: { userId: id, newPassword: password },
    });
    await logAdminAction({
      actor: admin,
      action: "user.set_password",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
    });
    return jsonOk({ id, password });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/users/[id]/set-password");
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận xanh**

```bash
npx vitest run "src/app/api/admin/users/[id]/set-password/route.test.ts"
```

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/admin/users/[id]/set-password"
git commit -m "feat(admin): add POST /api/admin/users/[id]/set-password"
```

---

## Task 6: Đóng dấu lần đăng nhập thật đầu tiên (session hook)

**Files:**
- Modify: `src/lib/auth-server.ts:240-279` (khối `databaseHooks.session.create.after`)
- Modify: `src/lib/auth-server.test.ts` (nhóm test `"databaseHooks.session.create.after"`)

**Interfaces:**
- Consumes: `prisma.user.findUnique`/`prisma.user.update` (đã mock qua `prismaMock` trong test có
  sẵn).
- Produces: sau khi 1 user có `isDemo: true` đăng nhập thật lần đầu (session không có
  `impersonatedBy`), `demoFirstLoginAt` được set — Task 7 (cron) đọc field này.

- [ ] **Step 1: Viết test trước (đỏ) — thêm vào nhóm test đã có**

Mở `src/lib/auth-server.test.ts`, thêm ngay sau khối `it("resolves effectiveTier...")` (dòng
~392-409, trước dấu đóng `});` của `describe`):

```ts
  it("stamps demoFirstLoginAt on a demo user's first real login", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: null,
      isDemo: true,
      demoFirstLoginAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(10);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1" }, ctx);

    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { demoFirstLoginAt: expect.any(Date) },
    });
  });

  it("does not re-stamp demoFirstLoginAt on a second login", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: null,
      isDemo: true,
      demoFirstLoginAt: new Date("2026-01-01"),
    });
    mockGetLimitForTier.mockResolvedValue(10);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1" }, ctx);

    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("does not stamp demoFirstLoginAt for an admin-impersonated session", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: null,
      isDemo: true,
      demoFirstLoginAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(10);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1", impersonatedBy: "admin1" }, ctx);

    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("does not stamp demoFirstLoginAt for a non-demo user", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "free",
      tierExpiresAt: null,
      isDemo: false,
      demoFirstLoginAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1" }, ctx);

    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Chạy test, xác nhận đỏ**

```bash
npx vitest run src/lib/auth-server.test.ts
```

Kỳ vọng: 4 test mới FAIL (`prismaMock.user.update` không được gọi như mong đợi — hook chưa có
logic mới).

- [ ] **Step 3: Sửa hook trong `src/lib/auth-server.ts`**

Tìm khối (dòng 246-279):

```ts
        after: async (session, ctx) => {
          // The hook receives the endpoint context; the session store lives at
          // ctx.context.internalAdapter. Storage-agnostic (DB or Redis secondary
          // storage), unlike querying prisma.session directly.
          const ia = (
            ctx as unknown as {
              context?: {
                internalAdapter?: {
                  listSessions: (
                    userId: string,
                  ) => Promise<Array<{ token: string; createdAt: Date | string }>>;
                  deleteSessions: (tokens: string[]) => Promise<unknown>;
                };
              };
            }
          )?.context?.internalAdapter;
          if (!ia) return;

          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { tier: true, tierExpiresAt: true },
          });
          const tier = user ? effectiveTier(user.tier, user.tierExpiresAt, new Date()) : "free";
          const limit = await getLimitForTier(tier, FEATURES.DEVICE_LIMIT);

          const sessions = await ia.listSessions(session.userId);
          if (sessions.length > limit) {
            const stale = [...sessions]
              .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
              .slice(0, sessions.length - limit)
              .map((s) => s.token);
            await ia.deleteSessions(stale);
          }
        },
```

Thay bằng:

```ts
        after: async (session, ctx) => {
          // The hook receives the endpoint context; the session store lives at
          // ctx.context.internalAdapter. Storage-agnostic (DB or Redis secondary
          // storage), unlike querying prisma.session directly.
          const ia = (
            ctx as unknown as {
              context?: {
                internalAdapter?: {
                  listSessions: (
                    userId: string,
                  ) => Promise<Array<{ token: string; createdAt: Date | string }>>;
                  deleteSessions: (tokens: string[]) => Promise<unknown>;
                };
              };
            }
          )?.context?.internalAdapter;
          if (!ia) return;

          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { tier: true, tierExpiresAt: true, isDemo: true, demoFirstLoginAt: true },
          });
          const tier = user ? effectiveTier(user.tier, user.tierExpiresAt, new Date()) : "free";
          const limit = await getLimitForTier(tier, FEATURES.DEVICE_LIMIT);

          const sessions = await ia.listSessions(session.userId);
          if (sessions.length > limit) {
            const stale = [...sessions]
              .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
              .slice(0, sessions.length - limit)
              .map((s) => s.token);
            await ia.deleteSessions(stale);
          }

          // Đồng hồ tự-khoá-14-ngày (D-343) bám lần đăng nhập THẬT đầu tiên —
          // KHÔNG tính lượt admin bấm Impersonate. `impersonateUser` tạo session
          // qua chính hook này với `impersonatedBy` = id admin (đã đọc
          // node_modules/better-auth/dist/plugins/admin/routes.mjs:594-597), nên
          // phải loại trừ rõ, nếu không admin tự vào xem trước khi phát account
          // sẽ vô tình bấm giờ chạy sớm.
          const impersonatedBy = (session as { impersonatedBy?: string | null }).impersonatedBy;
          if (!impersonatedBy && user?.isDemo && !user.demoFirstLoginAt) {
            await prisma.user.update({
              where: { id: session.userId },
              data: { demoFirstLoginAt: new Date() },
            });
          }
        },
```

- [ ] **Step 4: Chạy lại toàn bộ nhóm test, xác nhận xanh**

```bash
npx vitest run src/lib/auth-server.test.ts
```

Kỳ vọng: PASS toàn bộ (test cũ về device-limit vẫn xanh — `select` mở rộng thêm field không phá
mock cũ vì các test đó không assert trên object `select`, chỉ trên giá trị trả về).

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth-server.ts src/lib/auth-server.test.ts
git commit -m "feat(auth): stamp demoFirstLoginAt on a demo account's first real login"
```

---

## Task 7: Cron tự khoá sau 14 ngày

**Files:**
- Create: `src/app/api/cron/demo-accounts/route.ts`
- Test: `src/app/api/cron/demo-accounts/route.test.ts`
- Modify: `vercel.json`

**Interfaces:**
- Consumes: `prisma.user.findMany`/`prisma.user.update`.
- Produces: `GET /api/cron/demo-accounts` → `{ success: true, expiredCount: number }`.

- [ ] **Step 1: Viết test trước (đỏ)**

Tạo `src/app/api/cron/demo-accounts/route.test.ts`:

```ts
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { GET } from "./route";

function makeReq(auth?: string): NextRequest {
  const headers = new Headers();
  if (auth) headers.set("authorization", auth);
  return { headers } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "sekret");
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/demo-accounts", () => {
  it("bans every demo account whose first login is 14+ days old", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1" }, { id: "u2" }]);
    prismaMock.user.update.mockResolvedValue({});

    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ success: true, expiredCount: 2 });
    expect(prismaMock.user.findMany).toHaveBeenCalledWith({
      where: {
        isDemo: true,
        banned: { not: true },
        demoFirstLoginAt: { lte: expect.any(Date) },
      },
      select: { id: true },
    });
    expect(prismaMock.user.update).toHaveBeenCalledTimes(2);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: expect.objectContaining({ banned: true }),
    });
  });

  it("does nothing when no demo account has crossed 14 days", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);

    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();

    expect(body.expiredCount).toBe(0);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("rejects a wrong secret (401)", async () => {
    const res = await GET(makeReq("Bearer nope"));
    expect(res.status).toBe(401);
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
  });

  it("rejects a missing secret env (401)", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await GET(makeReq("Bearer sekret"));
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận đỏ**

```bash
npx vitest run src/app/api/cron/demo-accounts/route.test.ts
```

- [ ] **Step 3: Viết implementation**

Tạo `src/app/api/cron/demo-accounts/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEMO_EXPIRY_MS = 14 * 24 * 60 * 60 * 1000;

// ─── GET /api/cron/demo-accounts ──────────────────────────────────────────────
// Tự khoá (banned=true) mọi tài khoản demo đã đăng nhập lần đầu >= 14 ngày
// trước, còn chưa bị khoá. Cập nhật `banned` bằng Prisma thẳng (không qua
// auth.api.banUser) vì API đó bắt buộc có session admin đứng sau — cron chạy
// bằng CRON_SECRET, không có session. Vẫn có hiệu lực đầy đủ với LƯỢT ĐĂNG
// NHẬP TIẾP THEO: cờ `banned` được chính admin plugin đọc thẳng từ DB ở hook
// session.create.before (node_modules/better-auth/dist/plugins/admin/
// admin.mjs:33-49), không quan tâm ai/bằng cách nào set nó. Không tự huỷ một
// session ĐANG SỐNG sẵn có — xem spec §"Tự khoá sau 14 ngày" cho giới hạn này.
export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return new NextResponse("Unauthorized", { status: 401 });
    }

    const cutoff = new Date(Date.now() - DEMO_EXPIRY_MS);
    const expired = await prisma.user.findMany({
      where: { isDemo: true, banned: { not: true }, demoFirstLoginAt: { lte: cutoff } },
      select: { id: true },
    });

    for (const u of expired) {
      await prisma.user.update({
        where: { id: u.id },
        data: {
          banned: true,
          banReason: "Tài khoản demo — hết 14 ngày kể từ lần đăng nhập đầu",
          updatedAt: new Date(),
        },
      });
    }

    return NextResponse.json({ success: true, expiredCount: expired.length });
  } catch (err) {
    console.error("[cron:demo-accounts] Error executing demo-account expiry cron:", err);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận xanh**

```bash
npx vitest run src/app/api/cron/demo-accounts/route.test.ts
```

- [ ] **Step 5: Đăng ký cron trong `vercel.json`**

Mở `vercel.json`, thêm entry mới vào mảng `crons` (chạy hằng ngày, giờ khác với 2 cron đã có để
tránh dồn tải):

```json
    {
      "path": "/api/cron/demo-accounts",
      "schedule": "0 4 * * *"
    }
```

- [ ] **Step 6: Commit**

```bash
git add src/app/api/cron/demo-accounts vercel.json
git commit -m "feat(cron): auto-ban demo accounts 14 days after first login"
```

---

## Task 8: Filter "chỉ tài khoản demo" trong `/admin/users`

**Files:**
- Modify: `src/app/admin/users/build-where.ts`
- Modify: `src/app/admin/users/page.tsx`
- Modify: `src/app/admin/users/UsersToolbar.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/app/admin/users/build-where.test.ts` (tạo mới nếu chưa có; nếu file đã tồn tại thì mở
  rộng — kiểm tra bằng `ls src/app/admin/users/build-where.test.ts` trước khi quyết định
  create/modify)

**Interfaces:**
- Produces: `isDemoOnlyFilter(filter: string): boolean`; `buildUsersWhere` nhận thêm tham số
  `demoOnly: boolean` (bắt buộc, không optional — mọi call site phải quyết định rõ).

- [ ] **Step 1: Kiểm tra file test đã tồn tại chưa**

```bash
ls src/app/admin/users/build-where.test.ts 2>/dev/null || echo "chưa có, sẽ tạo mới"
```

- [ ] **Step 2: Viết test trước (đỏ)**

Nếu file test **chưa tồn tại**, tạo `src/app/admin/users/build-where.test.ts` với nội dung dưới.
Nếu **đã tồn tại**, thêm 2 khối `describe` này vào cuối file (giữ nguyên phần đã có):

```ts
import { describe, expect, it } from "vitest";
import { buildUsersWhere, isDemoOnlyFilter } from "./build-where";

describe("isDemoOnlyFilter", () => {
  it("is true only when 'demoOnly' is the (single) selected filter value", () => {
    expect(isDemoOnlyFilter("demoOnly")).toBe(true);
    expect(isDemoOnlyFilter("overSeats")).toBe(false);
    expect(isDemoOnlyFilter("")).toBe(false);
    expect(isDemoOnlyFilter("linhTinh")).toBe(false);
  });
});

describe("buildUsersWhere — demoOnly", () => {
  it("excludes demo accounts by default (demoOnly: false)", () => {
    const where = buildUsersWhere({
      q: "",
      role: "",
      status: "",
      tier: "",
      overSeatIds: null,
      demoOnly: false,
    });
    expect(where.isDemo).toBe(false);
  });

  it("shows only demo accounts when demoOnly: true", () => {
    const where = buildUsersWhere({
      q: "",
      role: "",
      status: "",
      tier: "",
      overSeatIds: null,
      demoOnly: true,
    });
    expect(where.isDemo).toBe(true);
  });
});
```

- [ ] **Step 3: Chạy test, xác nhận đỏ**

```bash
npx vitest run src/app/admin/users/build-where.test.ts
```

Kỳ vọng: FAIL — `isDemoOnlyFilter` chưa tồn tại, `buildUsersWhere` chưa nhận `demoOnly`.

- [ ] **Step 4: Sửa `build-where.ts`**

Sửa chữ ký `buildUsersWhere` (thêm `demoOnly: boolean` vào tham số và object trả về) và thêm hàm
`isDemoOnlyFilter`. Thay:

```ts
export function buildUsersWhere({
  q,
  role,
  status,
  tier,
  overSeatIds,
}: {
  q: string;
  role: string;
  status: string;
  tier: string;
  overSeatIds: string[] | null;
}): Prisma.UserWhereInput {
```

bằng:

```ts
export function buildUsersWhere({
  q,
  role,
  status,
  tier,
  overSeatIds,
  demoOnly,
}: {
  q: string;
  role: string;
  status: string;
  tier: string;
  overSeatIds: string[] | null;
  demoOnly: boolean;
}): Prisma.UserWhereInput {
```

và thay đoạn `return { ... }` ở cuối hàm:

```ts
  return {
    ...(overSeatIds ? { id: { in: overSeatIds } } : {}),
    // `.length &&` bắt buộc — `{ in: [] }` khớp 0 dòng chứ không phải "bỏ lọc".
    ...(roles?.length ? { role: { in: roles } } : {}),
    ...(conditions.length ? { AND: conditions } : {}),
  };
```

bằng:

```ts
  return {
    // Tài khoản demo/marketing ẩn khỏi danh sách chính theo mặc định (D-343) —
    // KHÁC các lọc khác ở trên: đây là loại trừ mặc định, không phải "bỏ lọc =
    // không ràng buộc gì". Luôn set, không điều kiện.
    isDemo: demoOnly,
    ...(overSeatIds ? { id: { in: overSeatIds } } : {}),
    // `.length &&` bắt buộc — `{ in: [] }` khớp 0 dòng chứ không phải "bỏ lọc".
    ...(roles?.length ? { role: { in: roles } } : {}),
    ...(conditions.length ? { AND: conditions } : {}),
  };
```

Thêm hàm mới ngay sau `isOverSeatsFilter`:

```ts
/** `?filter=demoOnly` — cùng nhóm single/closedSet với `overSeats`, đọc y cách nhau. */
export function isDemoOnlyFilter(filter: string): boolean {
  return csv(filter).filter((v) => v === "demoOnly")[0] === "demoOnly";
}
```

- [ ] **Step 5: Chạy test, xác nhận xanh**

```bash
npx vitest run src/app/admin/users/build-where.test.ts
```

- [ ] **Step 6: Cập nhật call site `page.tsx`**

Mở `src/app/admin/users/page.tsx`. Thay:

```ts
  const overSeatIds = isOverSeatsFilter(filter) ? await listOverSeatOwnerIds() : null;

  const where = buildUsersWhere({ q, role, status, tier, overSeatIds });
```

bằng:

```ts
  const overSeatIds = isOverSeatsFilter(filter) ? await listOverSeatOwnerIds() : null;
  const demoOnly = isDemoOnlyFilter(filter);

  const where = buildUsersWhere({ q, role, status, tier, overSeatIds, demoOnly });
```

và cập nhật import:

```ts
import { buildUsersWhere, isDemoOnlyFilter, isOverSeatsFilter } from "./build-where";
```

- [ ] **Step 7: Thêm i18n cho label filter mới**

Mở `src/i18n/messages/vi.ts`, trong `admin.users` (dòng ~725), thêm ngay sau `overSeats:`:

```ts
      overSeats: "Đang vượt trần ghế",
      demoOnly: "Chỉ tài khoản demo",
```

Mở `src/i18n/messages/en.ts`, tương ứng:

```ts
      overSeats: "Over seat cap",
      demoOnly: "Demo accounts only",
```

- [ ] **Step 8: Thêm option vào `UsersToolbar.tsx`**

Mở `src/app/admin/users/UsersToolbar.tsx`, sửa nhóm `filter` trong `config`:

```ts
    {
      name: "filter",
      label: t("admin.users.filterLabel"),
      type: "single",
      closedSet: true,
      options: [{ value: "overSeats", label: t("admin.users.overSeats") }],
    },
```

thành:

```ts
    {
      name: "filter",
      label: t("admin.users.filterLabel"),
      type: "single",
      closedSet: true,
      options: [
        { value: "overSeats", label: t("admin.users.overSeats") },
        { value: "demoOnly", label: t("admin.users.demoOnly") },
      ],
    },
```

- [ ] **Step 9: Build + test toàn bộ package liên quan**

```bash
npm run build
npx vitest run src/app/admin/users
```

- [ ] **Step 10: Commit**

```bash
git add src/app/admin/users/build-where.ts src/app/admin/users/build-where.test.ts \
  src/app/admin/users/page.tsx src/app/admin/users/UsersToolbar.tsx \
  src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(admin): hide demo accounts by default, add demoOnly filter"
```

---

## Task 9: Dialog "Tạo tài khoản demo"

**Files:**
- Create: `src/app/admin/users/CreateDemoAccountsDialog.tsx`
- Test: `src/app/admin/users/CreateDemoAccountsDialog.test.tsx`
- Modify: `src/app/admin/users/UsersToolbar.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Consumes: `POST /api/admin/demo-accounts` (Task 4).
- Produces: `<CreateDemoAccountsDialog open onClose>` — mounted từ `UsersToolbar`.

- [ ] **Step 1: Thêm i18n trước (dialog cần các key này để render)**

Mở `src/i18n/messages/vi.ts`, thêm namespace mới ngay sau khối `seats: { ... }` (dòng ~751, sau
dấu đóng `},` của `seats`):

```ts
    demoAccounts: {
      openButton: "Tạo tài khoản demo",
      title: "Tạo tài khoản demo theo lô",
      role: "Vai trò",
      count: "Số lượng",
      create: "Tạo",
      hint: "Email theo mẫu giaovien<NN>@ hoặc hocsinh<NN>@ngoinhanho.com.vn, tiếp số tự động. Giáo viên demo được cấp gói Ultra 14 ngày; học sinh demo không cấp gói. Tài khoản tự khoá sau 14 ngày kể từ lần đăng nhập đầu tiên.",
      oneTimeWarning: "Mật khẩu chỉ hiện đúng một lần này. Hãy copy trước khi đóng — đóng lại sẽ không xem lại được (dùng nút đặt lại mật khẩu ở trang chi tiết nếu lỡ mất).",
    },
```

Mở `src/i18n/messages/en.ts`, tương ứng:

```ts
    demoAccounts: {
      openButton: "Create demo accounts",
      title: "Create demo accounts in batch",
      role: "Role",
      count: "Count",
      create: "Create",
      hint: "Emails follow giaovien<NN>@ / hocsinh<NN>@ngoinhanho.com.vn, auto-numbered. Teacher demo accounts get a 14-day Ultra grant; student demo accounts get no plan. Accounts auto-lock 14 days after first login.",
      oneTimeWarning: "Passwords are shown only once. Copy them before closing — closing loses them for good (use the reset-password action on the detail page if you do).",
    },
```

Và thêm 1 field-error key mới trong `errors.field` của cả 2 file — `vi.ts` (gần `seatsRange`):

```ts
      demoCountRange: "Số lượng phải từ 1 đến 50.",
```

`en.ts` tương ứng:

```ts
      demoCountRange: "Count must be between 1 and 50.",
```

- [ ] **Step 2: Viết test trước (đỏ)**

Tạo `src/app/admin/users/CreateDemoAccountsDialog.test.tsx`:

```tsx
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import CreateDemoAccountsDialog from "./CreateDemoAccountsDialog";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh, back: vi.fn() }),
}));

const mockFetch = vi.hoisted(() => vi.fn());
vi.stubGlobal("fetch", mockFetch);

function okResponse(data: unknown) {
  return { ok: true, status: 200, json: async () => ({ success: true, data }) } as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CreateDemoAccountsDialog", () => {
  it("submits role + count, then shows the one-time credential table", async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        accounts: [{ email: "giaovien01@ngoinhanho.com.vn", password: "abcdEFGH1234", name: "Giáo viên demo 01" }],
      }),
    );
    const onClose = vi.fn();
    renderWithProviders(<CreateDemoAccountsDialog open onClose={onClose} />);

    await userEvent.click(screen.getByRole("button", { name: /create/i }));

    await waitFor(() => expect(screen.getByText("giaovien01@ngoinhanho.com.vn")).toBeInTheDocument());
    expect(screen.getByText("abcdEFGH1234")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/admin/demo-accounts",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("rejects a count outside 1-50 without calling the API", async () => {
    renderWithProviders(<CreateDemoAccountsDialog open onClose={vi.fn()} />);

    const countField = screen.getByLabelText(/count/i);
    await userEvent.clear(countField);
    await userEvent.type(countField, "0");
    await userEvent.click(screen.getByRole("button", { name: /create/i }));

    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.getByText(/between 1 and 50/i)).toBeInTheDocument();
  });

  it("closing after results does not call the API again", async () => {
    mockFetch.mockResolvedValue(
      okResponse({ accounts: [{ email: "hocsinh01@ngoinhanho.com.vn", password: "xyz", name: "n" }] }),
    );
    const onClose = vi.fn();
    renderWithProviders(<CreateDemoAccountsDialog open onClose={onClose} />);

    await userEvent.click(screen.getByRole("button", { name: /create/i }));
    await waitFor(() => expect(screen.getByText("hocsinh01@ngoinhanho.com.vn")).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(mockFetch).toHaveBeenCalledOnce();
  });
});
```

- [ ] **Step 3: Chạy test, xác nhận đỏ**

```bash
npx vitest run src/app/admin/users/CreateDemoAccountsDialog.test.tsx
```

Kỳ vọng: FAIL — component chưa tồn tại.

- [ ] **Step 4: Viết implementation**

Tạo `src/app/admin/users/CreateDemoAccountsDialog.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Box, MenuItem, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

type Role = "teacher" | "student";
interface CreatedAccount {
  email: string;
  password: string;
  name: string;
}

/**
 * Tạo theo lô tài khoản demo/marketing (D-343). Mật khẩu hiện đúng 1 lần trong
 * bảng kết quả — Better Auth hash ngay lúc tạo, đóng dialog là mất vĩnh viễn
 * (dùng nút đặt lại mật khẩu ở trang chi tiết nếu lỡ mất, xem set-password).
 */
export default function CreateDemoAccountsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [role, setRole] = useState<Role>("teacher");
  const [count, setCount] = useState("10");
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<CreatedAccount[] | null>(null);
  const {
    fieldProps,
    formError,
    formErrorProps,
    fieldErrors,
    submit,
    clearField,
    setFieldError,
    applyError,
    reset,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.requestFailed"), system: t("admin.requestFailed") },
  });

  const countRangeError = (value: string) => {
    if (value.trim() === "") return "errors.field.required";
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 50) return "errors.field.demoCountRange";
    return null;
  };

  const validateClient = () => {
    const message = countRangeError(count);
    if (!message) return true;
    applyError({ success: false, error: "errors.validation", fields: { count: message } }, 400);
    return false;
  };

  const create = async () => {
    if (!validateClient()) return;
    setPending(true);
    try {
      const result = await submit<{ accounts: CreatedAccount[] }>(() =>
        apiFetch("/api/admin/demo-accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role, count: Number(count) }),
        }),
      );
      if (result.ok) {
        setResults(result.data.accounts);
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  };

  const closeAndReset = () => {
    setResults(null);
    reset();
    onClose();
  };

  const copyAll = async () => {
    if (!results) return;
    const text = results.map((a) => `${a.email}\t${a.password}`).join("\n");
    await navigator.clipboard.writeText(text);
    snackbar.success(t("common.copied"));
  };

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : closeAndReset}
      title={t("admin.demoAccounts.title")}
      maxWidth="sm"
      footer={
        results ? (
          <>
            <ModernButton buttonVariant="secondary" onClick={copyAll}>
              {t("common.copy")}
            </ModernButton>
            <ModernButton buttonVariant="primary" onClick={closeAndReset}>
              {t("common.close")}
            </ModernButton>
          </>
        ) : (
          <>
            <ModernButton buttonVariant="ghost" disabled={pending} onClick={closeAndReset}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton buttonVariant="primary" disabled={pending} onClick={create}>
              {t("admin.demoAccounts.create")}
            </ModernButton>
          </>
        )
      }
    >
      <Stack spacing={2}>
        {formError && (
          <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        )}
        {results ? (
          <>
            <ModernAlert severity="warning">{t("admin.demoAccounts.oneTimeWarning")}</ModernAlert>
            <Stack spacing={1}>
              {results.map((a) => (
                <Box key={a.email} sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}>
                  <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)" }}>
                    {a.email}
                  </Typography>
                  <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)" }}>
                    {a.password}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </>
        ) : (
          <>
            <ModernTextField
              select
              label={t("admin.demoAccounts.role")}
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              fullWidth
              disabled={pending}
            >
              <MenuItem value="teacher">{t("admin.roles.teacher")}</MenuItem>
              <MenuItem value="student">{t("admin.roles.student")}</MenuItem>
            </ModernTextField>
            <ModernTextField
              label={t("admin.demoAccounts.count")}
              type="number"
              value={count}
              {...fieldProps("count")}
              onChange={(e) => {
                const next = e.target.value;
                setCount(next);
                if (!fieldErrors.count) return;
                const message = countRangeError(next);
                if (message) setFieldError("count", message);
                else clearField("count");
              }}
              fullWidth
              required
              disabled={pending}
            />
            <Typography variant="caption" color="text.secondary">
              {t("admin.demoAccounts.hint")}
            </Typography>
          </>
        )}
      </Stack>
    </ModernDialog>
  );
}
```

- [ ] **Step 5: Chạy test, xác nhận xanh**

```bash
npx vitest run src/app/admin/users/CreateDemoAccountsDialog.test.tsx
```

- [ ] **Step 6: Mount dialog + nút mở từ `UsersToolbar.tsx`**

Mở `src/app/admin/users/UsersToolbar.tsx`. Thêm import:

```ts
import ModernButton from "@/components/ModernButton";
import CreateDemoAccountsDialog from "./CreateDemoAccountsDialog";
```

Thêm state ngay sau `const [q, setQ] = useState(initialQuery);`:

```ts
  const [demoDialogOpen, setDemoDialogOpen] = useState(false);
```

Thêm nút + dialog vào cuối `return (...)`, ngay sau `<ModernFilter .../>` và trước tag đóng
`</Stack>`:

```tsx
      <ModernButton
        buttonVariant="secondary"
        size="small"
        onClick={() => setDemoDialogOpen(true)}
      >
        {t("admin.demoAccounts.openButton")}
      </ModernButton>
      <CreateDemoAccountsDialog open={demoDialogOpen} onClose={() => setDemoDialogOpen(false)} />
```

- [ ] **Step 7: Build + test toàn bộ package**

```bash
npm run build
npx vitest run src/app/admin/users
```

- [ ] **Step 8: Commit**

```bash
git add src/app/admin/users/CreateDemoAccountsDialog.tsx \
  src/app/admin/users/CreateDemoAccountsDialog.test.tsx \
  src/app/admin/users/UsersToolbar.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(admin): add create-demo-accounts dialog with one-time credential reveal"
```

---

## Task 10: Badge "Demo" trong bảng `/admin/users`

**Files:**
- Modify: `src/app/admin/users/UsersTable.tsx`
- Modify: `src/app/admin/users/page.tsx`
- Modify: `src/app/admin/users/UsersTable.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Consumes: `Row.isDemo: boolean` (mới) truyền từ `page.tsx`.

- [ ] **Step 1: Viết test trước (đỏ)**

Mở `src/app/admin/users/UsersTable.test.tsx`, thêm khối test mới vào cuối file (giữ nguyên phần
đã có):

```tsx
describe("UsersTable — demo badge", () => {
  it("shows a Demo chip for a demo account", () => {
    renderTable({ users: [user({ isDemo: true })] });
    expect(screen.getByText("Demo")).toBeInTheDocument();
  });

  it("does not show a Demo chip for a regular account", () => {
    renderTable({ users: [user({ isDemo: false })] });
    expect(screen.queryByText("Demo")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận đỏ**

```bash
npx vitest run src/app/admin/users/UsersTable.test.tsx
```

Kỳ vọng: FAIL — `user()` fixture chưa có `isDemo`, cột role chưa render badge.

- [ ] **Step 3: Cập nhật fixture `user()` trong test (đã đọc file — dòng 11-22)**

Thêm `isDemo: false,` vào default object trả về của hàm `user()`:

```tsx
function user(over: Partial<React.ComponentProps<typeof UsersTable>["users"][number]> = {}) {
  return {
    id: "u1",
    name: "Khoa",
    email: "khoa@example.com",
    role: "student",
    banned: false,
    createdAt: "2026-07-01T09:30:00.000Z",
    tier: "free",
    isDemo: false,
    ...over,
  };
}
```

- [ ] **Step 4: Sửa `UsersTable.tsx`**

Thêm `Stack` vào import MUI (dòng 3, hiện chỉ có `Typography`):

```tsx
import { Stack, Typography } from "@mui/material";
```

Thêm `isDemo: boolean;` vào interface `Row` (sau `tier: string;`):

```ts
interface Row {
  id: string;
  name: string;
  email: string;
  role: string | null;
  banned: boolean;
  createdAt: string;
  tier: string;
  isDemo: boolean;
}
```

Sửa cột `role` để bọc thêm badge:

```tsx
    {
      key: "role",
      title: t("admin.users.colRole"),
      renderFn: (row) => <ModernChip tone={roleTone(row.role)} label={roleLabel(row.role)} />,
    },
```

thành:

```tsx
    {
      key: "role",
      title: t("admin.users.colRole"),
      renderFn: (row) => (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <ModernChip tone={roleTone(row.role)} label={roleLabel(row.role)} />
          {row.isDemo ? <ModernChip tone="neutral" label={t("admin.users.demoBadge")} /> : null}
        </Stack>
      ),
    },
```

- [ ] **Step 5: Thêm i18n**

`vi.ts`, trong `admin.users`, thêm ngay sau `demoOnly:` (thêm ở Task 8):

```ts
      demoBadge: "Demo",
```

`en.ts` tương ứng:

```ts
      demoBadge: "Demo",
```

- [ ] **Step 6: Chạy test, xác nhận xanh**

```bash
npx vitest run src/app/admin/users/UsersTable.test.tsx
```

- [ ] **Step 7: Cập nhật `page.tsx` để truyền `isDemo`**

Mở `src/app/admin/users/page.tsx`. Thêm `isDemo: true,` vào `select` (sau `tier: true,`):

```ts
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        banned: true,
        createdAt: true,
        tier: true,
        isDemo: true,
      },
```

Và thêm `isDemo: u.isDemo,` vào map render props (sau `tier: u.tier ?? "free",`):

```tsx
        <UsersTable
          users={users.map((u) => ({
            ...u,
            banned: Boolean(u.banned),
            createdAt: u.createdAt.toISOString(),
            tier: u.tier ?? "free",
            isDemo: u.isDemo,
          }))}
```

- [ ] **Step 8: Build + test toàn bộ**

```bash
npm run build
npx vitest run src/app/admin/users
```

- [ ] **Step 9: Commit**

```bash
git add src/app/admin/users/UsersTable.tsx src/app/admin/users/UsersTable.test.tsx \
  src/app/admin/users/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(admin): show a Demo badge next to the role chip in /admin/users"
```

---

## Task 11: Badge + hạn tự khoá trong trang chi tiết user

**Files:**
- Modify: `src/app/admin/users/[id]/page.tsx`
- Modify: `src/app/admin/users/[id]/UserActionsPanel.tsx`
- Modify: `src/app/admin/users/[id]/UserActionsPanel.test.tsx`

**Interfaces:**
- Consumes: `PanelUser.isDemo: boolean`, `PanelUser.demoFirstLoginAt: string | null` (mới).

- [ ] **Step 1: Viết test trước (đỏ)**

Mở `src/app/admin/users/[id]/UserActionsPanel.test.tsx`. File đã có helper `user(overrides)` (dòng
30-47) trả về một `PanelUser` mặc định, và `renderPanel(props)` (dòng 49-55) nhận `props.user` để
đè lên default của `<UserActionsPanel>`. Thêm `isDemo: false, demoFirstLoginAt: null,` vào object
trả về của `user()`, rồi thêm 2 test mới vào cuối khối `describe("UserActionsPanel", ...)`:

```tsx
it("shows a Demo chip and the auto-lock date for a demo account with a first login", () => {
  renderPanel({
    user: user({
      isDemo: true,
      demoFirstLoginAt: "2026-08-01T00:00:00.000Z", // → hết hạn 2026-08-15
    }),
  });
  expect(screen.getByText("Demo")).toBeInTheDocument();
  expect(screen.getByText(/15.*08.*2026|2026.*08.*15/)).toBeInTheDocument();
});

it("shows a Demo chip without an auto-lock date when never logged in", () => {
  renderPanel({ user: user({ isDemo: true, demoFirstLoginAt: null }) });
  expect(screen.getByText("Demo")).toBeInTheDocument();
});
```

- [ ] **Step 2: Chạy test, xác nhận đỏ**

```bash
npx vitest run "src/app/admin/users/[id]/UserActionsPanel.test.tsx"
```

- [ ] **Step 3: Sửa `UserActionsPanel.tsx`**

Thêm 2 field vào interface `PanelUser` (sau `banReason: string | null;` — đọc lại vị trí đúng
trong file trước khi chèn, dùng đúng tên field đang có):

```ts
  isDemo: boolean;
  demoFirstLoginAt: string | null;
```

Trong JSX, ngay sau dòng hiện có:

```tsx
        {isSelf ? <ModernChip tone="neutral" label={t("admin.detail.self")} /> : null}
```

thêm:

```tsx
        {user.isDemo ? <ModernChip tone="neutral" label={t("admin.users.demoBadge")} /> : null}
```

Và ngay dưới dòng hiển thị email (`{user.email}`), thêm dòng hạn tự khoá khi đã có
`demoFirstLoginAt`:

```tsx
      {user.isDemo && user.demoFirstLoginAt ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t("admin.demoAccounts.autoLockOn", {
            date: formatDate(
              new Date(new Date(user.demoFirstLoginAt).getTime() + 14 * 24 * 60 * 60 * 1000),
              locale,
            ),
          })}
        </Typography>
      ) : null}
```

(Component đã có `formatDate`/`locale` trong scope — dùng lại, không import thêm.)

Thêm key i18n `admin.demoAccounts.autoLockOn` — `vi.ts`: `"Tự khoá vào ngày {date}"`, `en.ts`:
`"Auto-locks on {date}"`.

- [ ] **Step 4: Cập nhật `[id]/page.tsx`**

Thêm `isDemo: true, demoFirstLoginAt: true,` vào `select` của `prisma.user.findUnique` (sau
`createdAt: true,`), và thêm vào props truyền cho `UserActionsPanel`:

```tsx
          isDemo: Boolean(user.isDemo),
          demoFirstLoginAt: user.demoFirstLoginAt?.toISOString() ?? null,
```

- [ ] **Step 5: Chạy test, xác nhận xanh**

```bash
npx vitest run "src/app/admin/users/[id]/UserActionsPanel.test.tsx"
```

- [ ] **Step 6: Build + test toàn bộ**

```bash
npm run build
npx vitest run "src/app/admin/users/[id]"
```

- [ ] **Step 7: Commit**

```bash
git add "src/app/admin/users/[id]/page.tsx" "src/app/admin/users/[id]/UserActionsPanel.tsx" \
  "src/app/admin/users/[id]/UserActionsPanel.test.tsx" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(admin): show Demo badge + auto-lock date on the user detail page"
```

---

## Task 12: Decision Log

**Files:**
- Modify: `docs/changelogs.html` (mảng `DECISIONS[]`, đuôi `];`)

- [ ] **Step 1: Đọc 20 dòng cuối để lấy đúng ID kế tiếp**

```bash
tail -20 docs/changelogs.html
```

- [ ] **Step 2: Thêm entry mới ngay trước `];`**

Dùng đúng `id` kế tiếp đọc được ở Step 1 (giả định `D-343` nếu chưa có gì mới hơn từ D-342 — xác
nhận lại số thật trước khi ghi):

```js
,{ "id":"D-343", "date":"2026-08-06",
   "decision":"**Tài khoản demo/marketing do admin cấp theo lô.** `/admin/users` có nút tạo N tài khoản `giaovien<NN>@`/`hocsinh<NN>@ngoinhanho.com.vn` (số tiếp nối, cap 99/role), mật khẩu hiện đúng 1 lần. Giáo viên demo = `ultra` 14 ngày; học sinh demo = `free`. Tự khoá (`banned=true`) sau 14 ngày kể từ **lần đăng nhập thật đầu tiên** (`User.demoFirstLoginAt`, đóng dấu trong `databaseHooks.session.create.after`) — không tính lượt admin bấm Impersonate.",
   "notes":"Tái dùng toàn bộ ban/tier-grant/role-set/audit/impersonate đã có ở `/admin/users` — chỉ thêm route tạo lô + cron `/api/cron/demo-accounts` + 2 cột `User`. Cron ban trực tiếp bằng Prisma (không qua `auth.api.banUser`, API đó bắt buộc session admin); không tự huỷ một session đang sống sẵn có — chỉ chặn lượt đăng nhập kế tiếp (giới hạn đã biết, xem spec).",
   "tags":["Admin","Auth","Testing"] }
```

- [ ] **Step 3: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: log D-343 (admin-provisioned demo/marketing accounts)"
```

---

## Verification cuối cùng (toàn bộ plan)

- [ ] `npm run lint` xanh
- [ ] `npm run build` xanh
- [ ] `npx vitest run` xanh toàn bộ (không chỉ các file mới)
- [ ] Thủ công: mở `/admin/users`, bấm "Tạo tài khoản demo", tạo 2 giáo viên — thấy email
      `giaovien01@`/`giaovien02@ngoinhanho.com.vn` + mật khẩu, copy được; tạo tiếp 1 giáo viên nữa
      → phải ra `giaovien03@...` (không trùng số cũ).
- [ ] Thủ công: đăng nhập bằng 1 tài khoản demo vừa tạo → vào trang chi tiết user đó ở
      `/admin/users/[id]`, thấy chip "Demo" + dòng "Tự khoá vào ngày ..." = hôm nay + 14.
- [ ] Thủ công: filter "Chỉ tài khoản demo" trong `/admin/users` — mặc định danh sách không có tài
      khoản demo; bật filter mới thấy.
