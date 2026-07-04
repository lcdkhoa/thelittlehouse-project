import "server-only";
import { headers } from "next/headers";
import type { NextRequest } from "next/server";
import { cache } from "react";
import { auth } from "./auth-server";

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
  | "module"
  | "section"
  | "lesson"
  | "quiz"
  | "bank_question"
  | "assignment"
  | "submission"
  | "discussion"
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

/** Resolve the auth context for a request from the Better Auth session. */
export async function getAuthContext(req: NextRequest): Promise<AuthContext> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) return { user: null };
  const rawExpires = (session.user as { tierExpiresAt?: string | Date | null }).tierExpiresAt;
  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      role: normalizeRole((session.user as { role?: string }).role),
      tier: (session.user as { tier?: string }).tier ?? "free",
      tierExpiresAt: rawExpires ? new Date(rawExpires) : null,
    },
  };
}

interface PermissionOptions {
  /** Owner id of the target row, for per-account ownership checks (writes). */
  ownerId?: string | null;
}

/**
 * Guard a route by required action + resource.
 *
 * - `read` is public (no session required) so published content stays open.
 * - Any write requires a session, the role capability, and (for updates/deletes
 *   on owned rows) ownership — admins bypass the ownership check.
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
  // Ownership: a teacher may only modify their own rows; admin may modify any.
  const ownsRow = opts.ownerId == null || opts.ownerId === ctx.user.id;
  if (!ownsRow && ctx.user.role !== "admin") {
    throw new AuthError(403, "You can only modify your own content");
  }

  return ctx;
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
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  const rawExpires = (session.user as { tierExpiresAt?: string | Date | null }).tierExpiresAt;
  return {
    id: session.user.id,
    email: session.user.email,
    role: normalizeRole((session.user as { role?: string }).role),
    tier: (session.user as { tier?: string }).tier ?? "free",
    tierExpiresAt: rawExpires ? new Date(rawExpires) : null,
  };
});
