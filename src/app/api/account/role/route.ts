import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth-server";
import { selfRoleSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/account/role ───────────────────────────────────────────────────
// Applies the student/teacher choice made at signup to the CURRENT user. There
// is no gatekeeping between student and teacher (product decision D-07), but
// "admin" can never be self-assigned — only these two values are accepted.
// Admins are excluded from being downgraded through this endpoint.
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { role } = selfRoleSchema.parse(await req.json());

    // ⚠️ THỨ TỰ NÀY LÀ BẮT BUỘC — đừng gộp, đừng đảo (D-326).
    //
    // `roleChosenAt` khai input:false, nên `auth.api.updateUser` VỨT BỎ nó
    // (parseUserInput, better-auth/dist/api/routes/update-user.mjs:54) ⇒ phải
    // ghi bằng prisma. Nhưng repo bật `secondaryStorage: redis`, và Redis cache
    // NGUYÊN object `user` bên trong mỗi session
    // (better-auth/dist/db/internal-adapter.mjs:24-41). Ghi prisma thôi thì
    // cache vẫn giữ roleChosenAt = null ⇒ AuthGuard đá về /onboarding/role
    // mãi mãi, người dùng không thoát được.
    //
    // `auth.api.updateUser` → internalAdapter.updateUser → refreshUserSessions
    // (internal-adapter.mjs:516-525) đọc lại NGUYÊN hàng user từ DB rồi bơm vào
    // Redis. Nên prisma phải chạy TRƯỚC để hàng đó đã có mốc.
    //
    // Đặt SAU `selfRoleSchema.parse` cũng là cố ý: body hỏng (400) thì không
    // được đóng dấu, nếu không người dùng thoát cổng mà chưa chọn gì thật.
    await prisma.user.update({
      where: { id: user.id },
      data: { roleChosenAt: new Date() },
    });

    // Never let an admin silently demote themselves via the signup flow. Mốc ở
    // trên VẪN được đóng — nếu không, một admin có roleChosenAt null sẽ kẹt
    // vĩnh viễn ở cổng: chọn gì cũng bị nhánh này chặn, mốc không bao giờ ghi.
    if (user.role === "admin") {
      return jsonOk({ id: user.id, role: user.role });
    }

    // Update using Better Auth API to invalidate/update session cache (Redis)
    await auth.api.updateUser({
      body: { role },
      headers: req.headers,
    });

    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, role: true },
    });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "POST /api/account/role");
  }
}
