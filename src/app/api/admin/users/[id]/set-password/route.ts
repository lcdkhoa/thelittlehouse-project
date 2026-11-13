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
    return handleApiError(error, "POST /api/admin/users/[id]/set-password", req);
  }
}
