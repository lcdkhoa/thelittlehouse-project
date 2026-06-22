import "server-only";
import type { NextRequest } from "next/server";

/**
 * Authorization layer — PLACEHOLDER.
 *
 * No authentication is wired up yet (per current product decision). This module
 * is the single chokepoint every write endpoint flows through, so login + RBAC
 * + per-account ownership can be turned on later by filling in the marked TODOs
 * without touching the route handlers.
 *
 * Future flow:
 *   1. `getAuthContext` resolves the session (cookie / JWT / Supabase Auth) and
 *      loads the matching User (see the `User` model + nullable `ownerId` FKs).
 *   2. `requirePermission` enforces role capability + resource ownership and
 *      throws `AuthError` (401/403), which `handleApiError` maps to a response.
 */

export type Role = "ADMIN" | "EDITOR" | "VIEWER";

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
}

export interface AuthContext {
  /** The authenticated user, or null when unauthenticated. */
  user: AuthUser | null;
}

export type Action = "read" | "create" | "update" | "delete";
export type Resource = "learning";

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
 * Capability matrix for future RBAC. Kept here so the policy lives in one place.
 * ADMIN: everything. EDITOR: read/write content. VIEWER: read only.
 */
const ROLE_CAPABILITIES: Record<Role, Action[]> = {
  ADMIN: ["read", "create", "update", "delete"],
  EDITOR: ["read", "create", "update", "delete"],
  VIEWER: ["read"],
};

export function can(role: Role, action: Action): boolean {
  return ROLE_CAPABILITIES[role]?.includes(action) ?? false;
}

/**
 * Resolve the auth context for a request.
 *
 * PLACEHOLDER: returns an anonymous context (no user). Replace the body with
 * real session resolution when authentication is implemented.
 */
export async function getAuthContext(_req: NextRequest): Promise<AuthContext> {
  // TODO(auth): read session token, verify it, load the User, and return it.
  return { user: null };
}

interface PermissionOptions {
  /** Owner id of the target row, for future per-account ownership checks. */
  ownerId?: string | null;
}

/**
 * Guard a route by required action + resource.
 *
 * PLACEHOLDER: currently allows every request and returns the (anonymous)
 * context. The commented block is the intended enforcement — uncomment once
 * `getAuthContext` returns real users.
 */
export async function requirePermission(
  req: NextRequest,
  _action: Action,
  _resource: Resource,
  _opts: PermissionOptions = {},
): Promise<AuthContext> {
  const ctx = await getAuthContext(req);

  // FUTURE enforcement (enable when auth is live):
  //
  // if (!ctx.user) {
  //   throw new AuthError(401, "Authentication required");
  // }
  // if (!can(ctx.user.role, _action)) {
  //   throw new AuthError(403, "You do not have permission to perform this action");
  // }
  // const ownsRow =
  //   _opts.ownerId == null || _opts.ownerId === ctx.user.id;
  // if (!ownsRow && ctx.user.role !== "ADMIN") {
  //   throw new AuthError(403, "You can only modify your own content");
  // }

  return ctx;
}
