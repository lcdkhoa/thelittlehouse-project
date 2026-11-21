import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

/**
 * A lesson's `sectionId` must belong to its own module (H6.1): a teacher must
 * not point a lesson at another course's section and inherit its lock state.
 */
export async function assertSectionInModule(
  sectionId: string | null | undefined,
  moduleId: string,
): Promise<void> {
  if (sectionId === null || sectionId === undefined) return;

  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    select: { moduleId: true },
  });
  if (!section || section.moduleId !== moduleId) {
    throw new DomainError("errors.field.sectionNotInModule", 400, "sectionId");
  }
}
