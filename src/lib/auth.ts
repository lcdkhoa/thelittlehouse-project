import "server-only";
import { headers } from "next/headers";
import type { NextRequest } from "next/server";
import { cache } from "react";
import { noteRequestUser } from "@/lib/observability/access-log";
import { auth } from "./auth-server";
import { prisma } from "./prisma";

/**
 * Authorization / RBAC layer.
 *
 * Single chokepoint every write endpoint flows through. It resolves the Better
 * Auth session (src/lib/auth-server.ts), then enforces role capability and
 * per-row ownership, throwing `AuthError` (401/403) which `handleApiError`
 * maps to a response. See docs/auth.md §3.
 */

/** Platform roles, ordered by privilege: admin > teacher > student. */
export type Role = "admin" | "teacher" | "student";

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  /** Subscription tier (Plan.key). Defaults to "free". */
  tier: string;
  tierExpiresAt: Date | null;
  /** Chosen theme skin id (D-181); null = follow the host brand. */
  themePreset: string | null;
  /** Độ đậm hoa văn nền đã lưu (D-360); null = chưa chọn, giải mặc định ở
   *  `getThemePreference`. Giữ nguyên dạng thô ở đây để tầng auth không phải
   *  biết luật hiển thị. */
  patternIntensity: string | null;
  /** Personal shape & layout overrides (Theme 2.0, D-505); parsed in getThemePreference. */
  themeOverrides: unknown;
  /** null = chưa bao giờ được hỏi vai trò (tài khoản tạo qua OAuth) — D-326. */
  roleChosenAt: Date | null;
  /** Phiên đăng nhập bằng mật khẩu tạm bị buộc đổi (D-474); impersonate luôn false. */
  forcePasswordChange: boolean;
  /** ID quản trị viên đang mạo danh phiên này (D-476); null nếu không mạo danh. */
  impersonatedBy: string | null;
}

export interface AuthContext {
  /** The authenticated user, or null when unauthenticated. */
  user: AuthUser | null;
}

export type Action = "read" | "create" | "update" | "delete";

/** Content resources guarded by RBAC. Expands as the course model lands. */
export type Resource =
  | "learning"
  | "course"
  | "class"
  | "series"
  | "module"
  | "section"
  | "lesson"
  | "quiz"
  | "bank_question"
  | "comment_template"
  | "assignment"
  | "submission"
  | "discussion"
  | "note"
  | "notification"
  | "user";

/** Thrown when a request fails authentication (401) or authorization (403). */
export class AuthError extends Error {
  constructor(
    public readonly status: 401 | 403,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

/**
 * Capability matrix. student reads; teacher authors (own content); admin does
 * everything and can override ownership (handled in `requirePermission`).
 */
const ROLE_CAPABILITIES: Record<Role, Action[]> = {
  admin: ["read", "create", "update", "delete"],
  teacher: ["read", "create", "update", "delete"],
  student: ["read"],
};

export function can(role: Role, action: Action): boolean {
  return ROLE_CAPABILITIES[role]?.includes(action) ?? false;
}

function normalizeRole(role: string | null | undefined): Role {
  return role === "admin" || role === "teacher" ? role : "student";
}

/**
 * Better Auth trả `additionalFields` kiểu `date` qua JSON dưới dạng CHUỖI (y hệt
 * `tierExpiresAt` ngay cạnh), nên đừng gán thẳng vào `Date | null`. Dùng chung
 * cho cả `getAuthContext` và `getCurrentUser` — hai chỗ cùng dựng `AuthUser`,
 * lệch nhau một chỗ là cổng D-326 mở/đóng khác nhau giữa route API và page.
 */
function readRoleChosenAt(user: unknown): Date | null {
  const raw = (user as { roleChosenAt?: string | Date | null }).roleChosenAt;
  return raw ? new Date(raw) : null;
}

function noteSessionUser(rid: string | null, user: AuthUser, impBy?: string | null): void {
  try {
    noteRequestUser(rid, {
      userId: user.id,
      role: user.role,
      ...(typeof impBy === "string" && impBy.length > 0 ? { impBy } : {}),
    });
  } catch {
    // Observability must never break auth.
  }
}

function readForcePasswordChange(session: unknown, impBy: string | null | undefined): boolean {
  if (impBy) return false;
  return Boolean(
    (session as { forcePasswordChange?: boolean | null } | undefined)?.forcePasswordChange,
  );
}

/** Resolve the auth context for a request from the Better Auth session. */
export async function getAuthContext(req: NextRequest): Promise<AuthContext> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) return { user: null };
  if ((session.user as { banned?: boolean | null }).banned) return { user: null };
  const rawExpires = (session.user as { tierExpiresAt?: string | Date | null }).tierExpiresAt;
  const role = normalizeRole((session.user as { role?: string }).role);
  const impBy = (session.session as { impersonatedBy?: string | null } | undefined)?.impersonatedBy;
  const user: AuthUser = {
    id: session.user.id,
    email: session.user.email,
    role,
    tier: (session.user as { tier?: string }).tier ?? "free",
    tierExpiresAt: rawExpires ? new Date(rawExpires) : null,
    themePreset: (session.user as { themePreset?: string | null }).themePreset ?? null,
    patternIntensity:
      (session.user as { patternIntensity?: string | null }).patternIntensity ?? null,
    themeOverrides: (session.user as { themeOverrides?: unknown }).themeOverrides ?? null,
    roleChosenAt: readRoleChosenAt(session.user),
    forcePasswordChange: readForcePasswordChange(session.session, impBy),
    impersonatedBy: impBy ?? null,
  };
  noteSessionUser(req.headers.get("x-lh-rid"), user, impBy);
  return { user };
}

interface PermissionOptions {
  /** Owner id of the target row, for per-account ownership checks (writes). */
  ownerId?: string | null;
  /**
   * Course id for **team-aware** ownership (Phase 13b): the write is allowed for
   * the course owner OR an accepted co-teacher (trợ giảng). Prefer this over
   * `ownerId` for course-tree resources (course/module/section/lesson/quiz/
   * assignment/discussion). Ignored for `read`.
   */
  courseId?: string | null;
  /**
   * When paired with `courseId`, restrict the write to the course OWNER (+admin)
   * — a co-teacher is NOT sufficient. Use for owner-only powers: delete course,
   * change visibility, manage invites/co-teachers, edit settings/cert config.
   */
  requireOwner?: boolean;
}

/**
 * Course team membership for a user (Phase 13b). `owner` = they are
 * `Course.ownerId`; `coTeacher` = an accepted `CourseTeacher` row.
 */
async function courseTeamRole(
  userId: string,
  courseId: string,
): Promise<{ owner: boolean; coTeacher: boolean }> {
  const [course, membership] = await Promise.all([
    prisma.course.findUnique({ where: { id: courseId }, select: { ownerId: true } }),
    prisma.courseTeacher.findUnique({
      where: { courseId_userId: { courseId, userId } },
      select: { status: true },
    }),
  ]);
  return { owner: course?.ownerId === userId, coTeacher: membership?.status === "ACCEPTED" };
}

/**
 * Whether `userId` is on the teaching team for `courseId`: the owner or an
 * accepted co-teacher. Admin bypass is handled by callers (requirePermission).
 * Exported for read-side gating (bell audience, teach dashboard).
 */
export async function isCourseTeacher(userId: string, courseId: string): Promise<boolean> {
  const { owner, coTeacher } = await courseTeamRole(userId, courseId);
  return owner || coTeacher;
}

/**
 * Guard a route by required action + resource.
 *
 * - `read` is public (no session required) so published content stays open.
 * - Any write requires a session and the role capability. Ownership is then
 *   enforced one of two ways (admins bypass both):
 *     • `courseId` → team-aware: owner OR accepted co-teacher (owner-only when
 *       `requireOwner` is set). Preferred for course-tree resources (13b).
 *     • `ownerId`  → legacy per-row ownership (owner only). Used for
 *       non-course resources and callers not yet migrated to `courseId`.
 */
export async function requirePermission(
  req: NextRequest,
  action: Action,
  _resource: Resource,
  opts: PermissionOptions = {},
): Promise<AuthContext> {
  const ctx = await getAuthContext(req);

  // Reads remain public; only writes are gated.
  if (action === "read") return ctx;

  if (!ctx.user) {
    throw new AuthError(401, "Authentication required");
  }
  if (!can(ctx.user.role, action)) {
    throw new AuthError(403, "You do not have permission to perform this action");
  }
  // Admin may modify any row (bypasses ownership / team checks).
  if (ctx.user.role === "admin") return ctx;

  // Team-aware course ownership (Phase 13b).
  if (opts.courseId != null) {
    const { owner, coTeacher } = await courseTeamRole(ctx.user.id, opts.courseId);
    if (opts.requireOwner) {
      if (!owner) {
        throw new AuthError(403, "Only the course owner can perform this action");
      }
    } else if (!owner && !coTeacher) {
      throw new AuthError(403, "You can only modify your own content");
    }
    return ctx;
  }

  // D-455 F7: update and delete must name an owner scope, and a row with no owner
  // (ownerId null/undefined) is editable by admins only. Create keeps the old rule.
  if (action === "update" || action === "delete") {
    if (!("courseId" in opts) && !("ownerId" in opts)) {
      throw new AuthError(403, "Ownership scope required");
    }
    if (opts.ownerId == null) {
      throw new AuthError(403, "You can only modify your own content");
    }
  }

  // Legacy per-row ownership: a teacher may only modify their own rows.
  const ownsRow = opts.ownerId == null || opts.ownerId === ctx.user.id;
  if (!ownsRow) {
    throw new AuthError(403, "You can only modify your own content");
  }

  return ctx;
}

/**
 * Learner-participation guard (D-150): teachers author, they don't learn.
 * Blocks the `teacher` role from learner-only writes (enroll, lesson progress,
 * quiz attempts, assignment submissions). Admins are exempt (platform
 * operators may test flows end-to-end).
 */
export function assertLearner(user: AuthUser): void {
  if (user.role === "teacher") {
    throw new AuthError(403, "Teachers cannot participate in courses as learners");
  }
}

/** Require an authenticated session (any role); returns the user. */
export async function requireAuth(req: NextRequest): Promise<AuthUser> {
  const ctx = await getAuthContext(req);
  if (!ctx.user) throw new AuthError(401, "Authentication required");
  return ctx.user;
}

/**
 * Require an authenticated admin. The capability matrix (`can`) is action-only
 * and grants teachers write access, so it can't express "admin-only" —
 * user-management routes use this stricter guard. The Better Auth admin
 * endpoints we call via `auth.api.*` re-check the role too (defense in depth).
 */
export async function requireAdmin(req: NextRequest): Promise<AuthUser> {
  const user = await requireAuth(req);
  if (user.role !== "admin") {
    throw new AuthError(403, "Admin access required");
  }
  return user;
}

/**
 * Resolve the current user inside a Server Component / server action (no
 * NextRequest available) by reading the request headers. Returns null when
 * unauthenticated.
 *
 * Wrapped in React.cache so layout + page + nested helpers share a single
 * session lookup per request (cookieCache is disabled, so each call otherwise
 * hits the session table — see auth-server.ts).
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const h = await headers();
  const session = await auth.api.getSession({ headers: h });
  if (!session?.user) return null;
  if ((session.user as { banned?: boolean | null }).banned) return null;
  const rawExpires = (session.user as { tierExpiresAt?: string | Date | null }).tierExpiresAt;
  const impBy = (session.session as { impersonatedBy?: string | null } | undefined)?.impersonatedBy;
  const user: AuthUser = {
    id: session.user.id,
    email: session.user.email,
    role: normalizeRole((session.user as { role?: string }).role),
    tier: (session.user as { tier?: string }).tier ?? "free",
    tierExpiresAt: rawExpires ? new Date(rawExpires) : null,
    themePreset: (session.user as { themePreset?: string | null }).themePreset ?? null,
    patternIntensity:
      (session.user as { patternIntensity?: string | null }).patternIntensity ?? null,
    themeOverrides: (session.user as { themeOverrides?: unknown }).themeOverrides ?? null,
    roleChosenAt: readRoleChosenAt(session.user),
    forcePasswordChange: readForcePasswordChange(session.session, impBy),
    impersonatedBy: impBy ?? null,
  };
  noteSessionUser(h.get("x-lh-rid"), user, impBy);
  return user;
});
