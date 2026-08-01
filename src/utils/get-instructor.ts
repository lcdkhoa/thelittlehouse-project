import "server-only";
import type { AuthUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { courseListWhere } from "@/utils/get-course";

/**
 * Public instructor profile (D-147): name + avatar + bio + the instructor's
 * courses the VIEWER is allowed to see. Email and any other account fields are
 * never selected. Returns null (→ 404) for unknown ids and for plain student
 * accounts with no visible courses — a learner account is not a public page.
 */

export interface InstructorCourse {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  coverPosition: string | null;
  level: string;
  accentKey: string | null;
}

export interface InstructorProfile {
  id: string;
  name: string;
  image: string | null;
  bio: string | null;
  courses: InstructorCourse[];
}

const PROFILE_SELECT = {
  id: true,
  name: true,
  image: true,
  bio: true,
  role: true,
} as const;

export async function getInstructorProfile(
  id: string,
  viewer: AuthUser | null,
): Promise<InstructorProfile | null> {
  // Lookup is by id only. The old username fallback went with the column
  // (D-313); no link in the app ever produced a username URL — every caller
  // builds `/instructor/${instructor.id}`. A public vanity slug, if ever
  // wanted, should be its own purpose-built field rather than a login-shaped
  // identifier.
  const profile = await prisma.user.findUnique({ where: { id }, select: PROFILE_SELECT });
  if (!profile) return null;

  const courses = await prisma.course.findMany({
    where: { AND: [courseListWhere(viewer), { ownerId: profile.id }] },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      slug: true,
      title: true,
      excerpt: true,
      coverImage: true,
      coverPosition: true,
      level: true,
      accentKey: true,
    },
  });

  // Don't turn every learner account into a public page.
  if ((profile.role ?? "student") === "student" && courses.length === 0) return null;

  return {
    id: profile.id,
    name: profile.name,
    image: profile.image,
    bio: profile.bio,
    courses,
  };
}
