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
  DEMO_TIER_DAYS,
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
    const numbers = nextDemoNumbers(
      existing.map((u) => u.email),
      role,
      count,
    );
    if (numbers[numbers.length - 1] > DEMO_ACCOUNT_MAX_PER_ROLE) {
      return jsonError(
        400,
        `Đã đạt giới hạn ${DEMO_ACCOUNT_MAX_PER_ROLE} tài khoản demo cho vai trò này`,
      );
    }

    const tierExpiresAt = new Date(Date.now() + DEMO_TIER_DAYS * 24 * 60 * 60 * 1000);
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
          // The admin plugin types `role` to its built-in roles, but roles are
          // stored as a plain string here (admin/teacher/student) — cast to
          // satisfy the type (same pattern as [id]/role/route.ts).
          role: role as unknown as "admin",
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
    return handleApiError(error, "POST /api/admin/demo-accounts", req);
  }
}
