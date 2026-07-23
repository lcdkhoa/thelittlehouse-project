import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type ShareGuest = { kind: "guest"; courseId: string; slug: string };

/** Opaque, unguessable share-link token (9 bytes → 18 hex chars). */
export function generateShareToken(): string {
  return randomBytes(9).toString("hex");
}

/**
 * Resolve an anonymous guest from a share link: the (slug, token) pair must
 * match a course whose `shareToken` equals `token`. Returns null otherwise —
 * a wrong/rotated/empty token yields no access. Used by the player loader.
 */
export async function resolveShareGuest(
  slug: string,
  token: string | undefined | null,
): Promise<ShareGuest | null> {
  if (!token) return null;
  const course = await prisma.course.findFirst({
    where: { slug, shareToken: token },
    select: { id: true, slug: true },
  });
  return course ? { kind: "guest", courseId: course.id, slug: course.slug } : null;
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
