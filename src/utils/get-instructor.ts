import "server-only";
import type { AuthUser } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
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
  idOrUsername: string,
  viewer: AuthUser | null,
): Promise<InstructorProfile | null> {
  // Canonical lookup is by id (usernames are optional + user-changeable);
  // username works as a graceful fallback.
  const profile =
    (await getTenantDb().user.findUnique({ where: { id: idOrUsername }, select: PROFILE_SELECT })) ??
    // `username` is re-scoped to the composite `tenant_username` (P1a) —
    // findFirst so the tenant extension scopes the lookup to the current tenant.
    (await getTenantDb().user.findFirst({
      where: { username: idOrUsername },
      select: PROFILE_SELECT,
    }));
  if (!profile) return null;

  const courses = await getTenantDb().course.findMany({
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
