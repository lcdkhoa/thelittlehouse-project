import type { NextRequest } from "next/server";
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";
import { generateDemoPassword } from "@/lib/demo-accounts";
import { tempPasswordExpiry } from "@/lib/temp-password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/admin/users/[id]/set-password ─────────────────────────────────
// Admin cấp mật khẩu tạm (12 ký tự base64url, hết hạn sau 7 ngày). Với user
// thật: bật cờ buộc đổi khi đăng nhập mật khẩu và thu hồi mọi phiên hiện có.
// Với tài khoản demo: chỉ đổi mật khẩu, không bật cờ / không thu hồi phiên.
// Target là admin (kể cả chính mình) ⇒ 403. Mật khẩu chỉ trả đúng 1 lần.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const target = await prisma.user.findUnique({
      where: { id },
      select: { email: true, role: true, emailVerified: true, isDemo: true },
    });
    if (!target) return jsonError(404, "User not found");
    if (target.role === "admin") {
      throw new DomainError("CANNOT_SET_ADMIN_PASSWORD", 403);
    }

    const password = generateDemoPassword();
    await auth.api.setUserPassword({
      headers: req.headers,
      body: { userId: id, newPassword: password },
    });

    const forcedChange = !target.isDemo;
    const expiresAt = forcedChange ? tempPasswordExpiry(new Date()) : null;
    if (forcedChange) {
      await prisma.user.update({
        where: { id },
        data: {
          mustChangePassword: true,
          tempPasswordExpiresAt: expiresAt,
        },
      });
      // Thu hồi toàn bộ session sau khi đã ghi cờ DB — user bị buộc đăng nhập
      // lại bằng mật khẩu tạm và đi qua cổng đổi mật khẩu.
      await auth.api.revokeUserSessions({
        body: { userId: id },
        headers: req.headers,
      });
    }

    const expiresAtIso = expiresAt ? expiresAt.toISOString() : null;
    await logAdminAction({
      actor: admin,
      action: "user.set_password",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
      detail: {
        forcedChange,
        expiresAt: expiresAtIso,
        emailVerified: target.emailVerified,
      },
    });
    return jsonOk({ id, password, expiresAt: expiresAtIso });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/users/[id]/set-password", req);
  }
}
