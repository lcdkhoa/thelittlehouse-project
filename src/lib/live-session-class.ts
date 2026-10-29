import "server-only";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

/**
 * Validate the class a live session is scoped to. `null` = the whole course. The
 * class must belong to the session's course (S4: never trust a client classId), be
 * MANAGED (the OPEN class has no roster to schedule for) and still be running.
 */
export async function resolveSessionClassId(
  courseId: string,
  classId: string | null,
): Promise<string | null> {
  if (classId == null) return null;
  const row = await prisma.class.findUnique({
    where: { id: classId },
    select: { courseId: true, kind: true, status: true },
  });
  if (!row || row.courseId !== courseId) throw new DomainError("CLASS_NOT_FOUND", 404);
  if (row.kind !== "MANAGED") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
  if (row.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);
  return classId;
}
