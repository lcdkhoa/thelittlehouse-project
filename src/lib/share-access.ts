import "server-only";
import { randomBytes } from "node:crypto";
import type { Visibility } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type ShareGuest = { kind: "guest"; courseId: string; slug: string; token?: string };

export type SharedCourse = { courseId: string; slug: string; visibility: Visibility };

/** Opaque, unguessable share-link token (9 bytes → 18 hex chars). */
export function generateShareToken(): string {
  return randomBytes(9).toString("hex");
}

/**
 * Giải một link chia sẻ: cặp (slug, token) phải khớp một khoá có `shareToken`
 * đúng bằng `token`. Trả null trong mọi trường hợp khác — token sai, đã xoay
 * vòng, đã tắt, hoặc slug không tồn tại. **Không phân biệt** bốn ca đó, để bên
 * gọi không vô tình làm lộ sự tồn tại của một khoá.
 *
 * Trả kèm `visibility` vì bên gọi cần nó để chọn đường: khoá DRAFT nằm ngoài
 * luồng ghi danh (`canViewContent` trả false cho DRAFT **kể cả khi đã ghi
 * danh**), xem luật L3 trong plan 2026-08-16.
 */
export async function resolveSharedCourse(
  slug: string,
  token: string | undefined | null,
): Promise<SharedCourse | null> {
  if (!token) return null;
  const course = await prisma.course.findFirst({
    where: { slug, shareToken: token },
    select: { id: true, slug: true, visibility: true },
  });
  return course ? { courseId: course.id, slug: course.slug, visibility: course.visibility } : null;
}

/**
 * Resolve an anonymous guest from a share link. Giữ nguyên chữ ký cũ (D-233) vì
 * `learn/layout.tsx` đang dùng; nay dựng trên `resolveSharedCourse` để chỉ có
 * MỘT truy vấn định nghĩa "token này thuộc khoá nào".
 */
export async function resolveShareGuest(
  slug: string,
  token: string | undefined | null,
): Promise<ShareGuest | null> {
  const shared = await resolveSharedCourse(slug, token);
  return shared
    ? {
        kind: "guest",
        courseId: shared.courseId,
        slug: shared.slug,
        token: token ?? undefined,
      }
    : null;
}

/**
 * Whether `token` is the active share token for `courseId`. Used by API routes
 * that only know the lesson's courseId (via getLessonGate) to admit a guest.
 */
export async function verifyShareToken(
  courseId: string,
  token: string | undefined | null,
): Promise<boolean> {
  if (!token) return false;
  const course = await prisma.course.findFirst({
    where: { id: courseId, shareToken: token },
    select: { id: true },
  });
  return course != null;
}
