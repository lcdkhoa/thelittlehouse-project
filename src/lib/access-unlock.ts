import "server-only";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { AuthError, assertLearner, getAuthContext } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { loadViewerTargetOverride } from "@/lib/class-schedule";
import { getCourseViewAccess } from "@/lib/course-access";
import { guestUnlockCookieName, signGuest, verifyGuest } from "@/lib/guest-sign";
import type { LockScope } from "@/lib/module-gating";
import { verifyModulePassword } from "@/lib/module-password";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyShareToken } from "@/lib/share-access";
import {
  SIM_UNLOCK_MAX,
  parseSimUnlock,
  serializeSimUnlock,
  simUnlockCookieName,
} from "@/lib/sim-unlock";
import { moduleUnlockSchema } from "@/lib/validation";

const LABEL: Record<LockScope, string> = {
  module: "Module",
  section: "Section",
  lesson: "Lesson",
};

/** Đích mở khoá: hash + khoá học chứa nó. null = không tồn tại. */
async function loadTarget(
  scope: LockScope,
  id: string,
): Promise<{ passwordHash: string | null; courseId: string } | null> {
  if (scope === "module") {
    return prisma.module.findUnique({
      where: { id },
      select: { passwordHash: true, courseId: true },
    });
  }
  const row =
    scope === "section"
      ? await prisma.section.findUnique({
          where: { id },
          select: { passwordHash: true, module: { select: { courseId: true } } },
        })
      : await prisma.lesson.findUnique({
          where: { id },
          select: { passwordHash: true, module: { select: { courseId: true } } },
        });
  return row ? { passwordHash: row.passwordHash, courseId: row.module.courseId } : null;
}

async function recordUnlock(scope: LockScope, id: string, userId: string): Promise<void> {
  if (scope === "module") {
    await prisma.moduleUnlock.upsert({
      where: { moduleId_userId: { moduleId: id, userId } },
      update: {},
      create: { moduleId: id, userId },
    });
  } else if (scope === "section") {
    await prisma.sectionUnlock.upsert({
      where: { sectionId_userId: { sectionId: id, userId } },
      update: {},
      create: { sectionId: id, userId },
    });
  } else {
    await prisma.lessonUnlock.upsert({
      where: { lessonId_userId: { lessonId: id, userId } },
      update: {},
      create: { lessonId: id, userId },
    });
  }
}

/**
 * Mở khoá bằng mật khẩu cho một tầng (chương / nhóm / bài — D-410). Thứ tự các
 * phép kiểm giữ NGUYÊN của route chương cũ: xác thực → (vai học viên, trừ khi xin
 * mô phỏng) → rate-limit → đích tồn tại → quyền xem nội dung → nhánh mô phỏng →
 * có mật khẩu → so mật khẩu → ghi. Lịch (nếu có) vẫn khoá riêng sau khi mở.
 */
export async function handleUnlock(
  req: NextRequest,
  scope: LockScope,
  targetId: string,
): Promise<Response> {
  const notFound = `${LABEL[scope]} not found`;
  try {
    const { user } = await getAuthContext(req);
    const shareToken = req.nextUrl.searchParams.get("share");
    const isGuest = !user && !!shareToken;

    if (!user && !isGuest) {
      throw new AuthError(401, "Authentication required");
    }

    // Mô phỏng học sinh chặt (D-349): nhân sự của khoá gõ mật khẩu ĐÚNG NHƯ học
    // sinh — nhờ vậy kiểm chứng được mật khẩu — nhưng không ghi gì cả. Chỉ hoãn
    // `assertLearner` khi request thực sự xin nhánh đó; không có cờ thì thứ tự
    // cũ giữ nguyên (giáo viên bị chặn TRƯỚC mọi truy vấn DB).
    const wantsSimulate = req.nextUrl.searchParams.get("simulate") === "1";
    // Teachers author, they don't learn (D-151) — staff bypass every lock anyway.
    if (!isGuest && !wantsSimulate) assertLearner(user!);

    // Throttle password attempts per user+target or per guest IP
    if (isGuest) {
      await enforceRateLimit("guest-unlock:" + clientIp(req), {
        name: "guest-unlock",
        limit: 10,
        windowSec: 60,
      });
    } else {
      await enforceRateLimit(`${user!.id}:${targetId}`, {
        name: `${scope}-unlock`,
        limit: 10,
        windowSec: 300,
      });
    }

    const target = await loadTarget(scope, targetId);
    if (!target) return jsonError(404, notFound);

    let simulate = false;
    if (isGuest) {
      const validShare = await verifyShareToken(target.courseId, shareToken);
      if (!validShare) return jsonError(404, notFound);
    } else {
      // Mở khoá là bước để VÀO nội dung ⇒ gác bằng `canViewContent` (§1.4).
      const access = await getCourseViewAccess(target.courseId, user!);
      if (!access?.canViewContent) return jsonError(404, notFound);

      // Nhánh mô phỏng chỉ dành cho người VỐN ĐÃ vượt được mọi khoá trong preview
      // thường (chủ khoá / trợ giảng ACCEPTED / admin). Ai khác xin cờ này thì rơi
      // lại đúng luật vai trò của họ — giáo viên ngoài đội ngũ bị 403.
      simulate = wantsSimulate && access.isOwnerOrAdmin;
      if (wantsSimulate && !simulate) assertLearner(user!);
    }

    // A learner in a MANAGED class answers to that class's password when it set one.
    const override =
      isGuest || simulate ? null : await loadViewerTargetOverride(user!.id, scope, targetId);
    const passwordHash = override?.passwordSet ? override.passwordHash : target.passwordHash;
    if (passwordHash == null) {
      return jsonError(400, `${LABEL[scope]} is not password protected`);
    }

    const { password } = moduleUnlockSchema.parse(await req.json());
    if (!verifyModulePassword(password, passwordHash)) {
      // Mã, không phải câu tiếng Anh: client dịch qua `errors.domain.<CODE>` và
      // `field` đưa lỗi về đúng ô Mật khẩu (tầng 1). handleApiError ở catch dưới.
      throw new DomainError("UNLOCK_PASSWORD_INCORRECT", 403, "password");
    }

    if (isGuest) {
      // Nhánh khách (Guest #8): KHÔNG ghi DB. Đặt cookie ký HMAC gắn khoá, đích, token.
      const jar = await cookies();
      const name = guestUnlockCookieName(target.courseId);
      const current = jar.get(name)?.value;
      const verified = verifyGuest<{ courseId?: string; token?: string; ids?: string[] }>(
        current,
        "unlock",
      );
      const prevIds =
        verified &&
        verified.courseId === target.courseId &&
        verified.token === shareToken &&
        Array.isArray(verified.ids)
          ? verified.ids
          : [];
      const nextIds = [...new Set([...prevIds, targetId])].slice(-SIM_UNLOCK_MAX);
      const token = signGuest(
        { courseId: target.courseId, token: shareToken, ids: nextIds },
        "unlock",
      );
      jar.set(name, token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      });
      return jsonOk({ unlocked: true });
    }

    if (simulate) {
      // KHÔNG ghi DB: chế độ mô phỏng không để lại dấu vết nào. Cookie phiên (không
      // maxAge) là nơi duy nhất trạng thái này tồn tại; nó chứa id của MỌI tầng
      // (cuid không trùng giữa các bảng).
      const jar = await cookies();
      const name = simUnlockCookieName(target.courseId);
      const next = serializeSimUnlock([...parseSimUnlock(jar.get(name)?.value), targetId]);
      jar.set(name, next, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      });
      return jsonOk({ unlocked: true, simulated: true });
    }

    await recordUnlock(scope, targetId, user!.id);
    return jsonOk({ unlocked: true });
  } catch (error) {
    return handleApiError(error, `POST /api/${scope}s/[id]/unlock`);
  }
}
