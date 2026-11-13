import { NextRequest, NextResponse } from "next/server";
import { withCronRun } from "@/lib/cron/with-cron-run";
import { reportError } from "@/lib/observability";
import { prisma } from "@/lib/prisma";
import { evictUserSessions } from "@/lib/session-cache";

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
// admin.mjs:33-49), không quan tâm ai/bằng cách nào set nó. Đồng thời huỷ mọi
// session ĐANG SỐNG (Redis + Postgres) qua evictUserSessions để ngăn zombie session.
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  return withCronRun("demo-accounts", async () => {
    try {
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
        await evictUserSessions(u.id);
      }

      return NextResponse.json({ success: true, expiredCount: expired.length });
    } catch (err) {
      console.error("[cron:demo-accounts] Error executing demo-account expiry cron:", err);
      reportError(err, { source: "cron", status: 500, route: "GET /api/cron/demo-accounts" });
      return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
    }
  });
}
