import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAdminAction } from "@/lib/admin-audit";
import { sendEmail } from "@/lib/email";
import { loginWarningEmail } from "@/lib/email/templates";
import { createTransactionalNotification } from "@/lib/notifications";
import { getUserDeviceStats } from "@/lib/device-signal";
import { reportError } from "@/lib/observability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, tier: true, tierExpiresAt: true, role: true },
    });
    if (!target) return jsonError(404, "User not found");
    if (target.role === "admin") return jsonError(409, "admin.loginWarning.adminTarget");

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentWarning = await prisma.adminAuditLog.findFirst({
      where: {
        targetId: id,
        action: "user.login_warning",
        createdAt: { gte: since24h },
      },
    });
    if (recentWarning) {
      return jsonError(409, "admin.loginWarning.tooSoon");
    }

    const now = new Date();
    const stats = await getUserDeviceStats(id, now);
    if (stats.deviceCount24h <= stats.limit) {
      return jsonError(409, "admin.loginWarning.notOverLimit");
    }

    const planName = stats.tier.charAt(0).toUpperCase() + stats.tier.slice(1);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

    const emailMsg = loginWarningEmail(target.email, {
      deviceCount: stats.deviceCount24h,
      limit: stats.limit,
      planName,
      appUrl,
    });

    await logAdminAction({
      actor: admin,
      action: "user.login_warning",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
      detail: {
        deviceCount: stats.deviceCount24h,
        ipCount: stats.ipCount24h,
        limit: stats.limit,
        tier: stats.tier,
      },
    });

    await sendEmail(emailMsg);

    try {
      await createTransactionalNotification({
        userId: id,
        title: "Cảnh báo đăng nhập",
        body: `Tài khoản của bạn đăng nhập từ ${stats.deviceCount24h} thiết bị trong 24 giờ, vượt giới hạn ${stats.limit} thiết bị của gói. Nếu không phải bạn, hãy đổi mật khẩu.`,
        icon: "GppBad",
        ctaUrl: "/account/security",
      });
    } catch (err) {
      reportError(err, { source: "admin", level: "warn" });
    }

    return jsonOk({ success: true, warned: true });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/users/[id]/login-warning", req);
  }
}
