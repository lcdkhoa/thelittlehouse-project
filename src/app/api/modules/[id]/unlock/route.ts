import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { verifyModulePassword } from "@/lib/module-password";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { moduleUnlockSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/modules/[id]/unlock ────────────────────────────────────────────
// Verify a module's password for the current user. On success, records a
// ModuleUnlock so the password reason clears for them (schedule gating, if any,
// still applies separately).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: moduleId } = await params;
    const user = await requireAuth(req);
    // Teachers author, they don't learn (D-151) — owner/co-teacher/admin bypass
    // module locks anyway (computeModuleLock), so they never need an unlock row.
    assertLearner(user);

    // Throttle password attempts per user+module (online brute-force brake; the
    // compare is already timing-safe + scrypt).
    await enforceRateLimit(`${user.id}:${moduleId}`, {
      name: "module-unlock",
      limit: 10,
      windowSec: 300,
    });

    const mod = await prisma.module.findUnique({
      where: { id: moduleId },
      select: { passwordHash: true, courseId: true },
    });
    if (!mod) return jsonError(404, "Module not found");

    // Mở khoá module là bước để VÀO nội dung ⇒ gác bằng `canViewContent` (§1.4).
    const access = await getCourseViewAccess(mod.courseId, user);
    if (!access?.canViewContent) return jsonError(404, "Module not found");
    if (mod.passwordHash == null) return jsonError(400, "Module is not password protected");

    const { password } = moduleUnlockSchema.parse(await req.json());
    if (!verifyModulePassword(password, mod.passwordHash)) {
      return jsonError(403, "Incorrect password");
    }

    await prisma.moduleUnlock.upsert({
      where: { moduleId_userId: { moduleId, userId: user.id } },
      update: {},
      create: { moduleId, userId: user.id },
    });
    return jsonOk({ unlocked: true });
  } catch (error) {
    return handleApiError(error, "POST /api/modules/[id]/unlock");
  }
}
