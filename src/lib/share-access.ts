import "server-only";
import { randomBytes } from "node:crypto";
import type { Visibility } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type SharedCourse = { courseId: string; slug: string; visibility: Visibility };

/** Opaque, unguessable share-link token (9 bytes → 18 hex chars). */
export function generateShareToken(): string {
  return randomBytes(9).toString("hex");
}

/**
 * Giải một link chia sẻ: cặp (slug/id, token) phải khớp một khoá có `shareToken`
 * đúng bằng `token`. Trả null trong mọi trường hợp khác — token sai, đã xoay
 * vòng, đã tắt, hoặc khoá không tồn tại. **Không phân biệt** các ca đó, để bên
 * gọi không vô tình làm lộ sự tồn tại của một khoá.
 *
 * Trả kèm `visibility` vì bên gọi cần nó để chọn đường: khoá DRAFT nằm ngoài
 * luồng ghi danh (`canViewContent` trả false cho DRAFT **kể cả khi đã ghi
 * danh**), xem luật L3 trong plan 2026-08-16.
 */
export async function resolveSharedCourse(
  courseIdOrSlug: string,
  token: string | undefined | null,
): Promise<SharedCourse | null> {
  if (!token) return null;
  const course = await prisma.course.findFirst({
    where: {
      OR: [{ id: courseIdOrSlug }, { slug: courseIdOrSlug }],
      shareToken: token,
    },
    select: { id: true, slug: true, visibility: true },
  });
  return course ? { courseId: course.id, slug: course.slug, visibility: course.visibility } : null;
}
