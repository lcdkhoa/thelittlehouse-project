import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { refreshUserSessionCache } from "@/lib/session-cache";
import { selfRoleSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/account/role ───────────────────────────────────────────────────
// Applies the student/teacher choice made at signup — or at the D-326 onboarding
// gate — to the CURRENT user. There is no gatekeeping between student and teacher
// (product decision D-07), but "admin" can never be self-assigned: only those two
// values are accepted, and an admin is never demoted through this endpoint.
//
// ⚠️ CỐ Ý KHÔNG dùng `auth.api.updateUser` cho `role` — nó LUÔN ném 400.
// Admin plugin khai `user.role` là `input:false`
// (better-auth/dist/plugins/admin/schema.mjs) và `getFields` spread schema của
// plugin SAU `options.user.additionalFields` (db/schema.mjs:12-21), nên vế
// `input:false` của plugin thắng khai báo của repo; `parseInputData` ở nhánh
// action="update" không có `defaultValue` để thay thế nên ném
// `FIELD_NOT_ALLOWED: "role is not allowed to be set"` (db/schema.mjs:59-77).
// Đã kiểm bằng cách gọi thật `parseUserInput` trên chính options của repo, không
// suy đoán. Route này hỏng từ lúc viết nhưng chưa có caller nào nên không ai
// thấy; test cũ xanh vì nó mock `auth.api.updateUser`. Đường hợp lệ duy nhất qua
// Better Auth là `auth.api.setRole` — chỉ dành cho admin (xem
// /api/admin/users/[id]/role), không dùng được cho tự phục vụ.
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { role } = selfRoleSchema.parse(await req.json());

    // Một lần ghi, cả hai trường. `roleChosenAt` là mốc "đã thực sự được hỏi vai
    // trò" (D-326) — với admin chỉ ghi mốc, KHÔNG ghi `role`: nếu bỏ luôn cả mốc
    // thì một admin có `roleChosenAt` null sẽ kẹt vĩnh viễn ở cổng (chọn gì cũng
    // bị nhánh này chặn, mốc không bao giờ được ghi).
    const updated = await prisma.user.update({
      where: { id: user.id },
      data:
        user.role === "admin" ? { roleChosenAt: new Date() } : { role, roleChosenAt: new Date() },
      select: { id: true, role: true },
    });

    // Repo bật `secondaryStorage: redis`, và `findSession` phục vụ NGUYÊN object
    // `user` từ cache Redis chứ không đọc lại Postgres
    // (better-auth/dist/db/internal-adapter.mjs:229-249). Ghi prisma mà không làm
    // mới snapshot thì `AuthGuard` vẫn đọc `roleChosenAt: null` và đá về
    // /onboarding/role mãi mãi. Phải gọi SAU khi ghi xong để snapshot mang hàng
    // mới. Helper là best-effort có chủ đích (D-122): Redis chết thì DB vẫn đúng,
    // người dùng đăng nhập lại là hết — và cổng luôn có nút Đăng xuất làm lối ra.
    await refreshUserSessionCache(user.id);

    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "POST /api/account/role", req);
  }
}
