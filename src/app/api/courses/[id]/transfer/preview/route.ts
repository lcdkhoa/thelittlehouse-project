import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { evaluateForCourse, resolveRecipient } from "@/lib/owner-transfer";
import { ownerTransferPreviewSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/courses/[id]/transfer/preview ──────────────────────────────────
// What WOULD happen, so the owner sees blockers/warnings before sending. Creates
// nothing and notifies nobody (mirrors backup/restore/preview).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await requirePermission(req, "update", "course", { courseId: id, requireOwner: true });
    const data = ownerTransferPreviewSchema.parse(await req.json());

    const recipient = await resolveRecipient(data.email);
    if (!recipient.ok) return jsonError(400, "NOT_TEACHER");

    const evaluation = await evaluateForCourse(id, recipient.user, data.keepAsCoTeacher);
    if (!evaluation) return jsonError(404, "Course not found");

    return jsonOk({
      recipient: { email: recipient.user.email, name: recipient.user.name },
      ...evaluation,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/transfer/preview", req);
  }
}
