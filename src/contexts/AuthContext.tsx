"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";

/**
 * AuthContext — client-side session state, backed by Better Auth.
 *
 *   - Server authorization: `requirePermission` in src/lib/auth.ts.
 *   - Config (flag + routes): `AUTH` in src/configs/constants.ts.
 *
 * Reads the reactive Better Auth session and exposes a small, stable surface.
 * UI should read auth state via `useAuth()` rather than calling the client
 * directly, so there is one shared source of truth.
 */

/** Vai trò — khớp `Role` ở prisma + src/lib/auth.ts. */
export type AuthRole = "admin" | "teacher" | "student";

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  role: AuthRole;
}

export interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signOut: () => Promise<void>;
}

const ANONYMOUS: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  signOut: async () => {},
};

function normalizeRole(role: string | null | undefined): AuthRole {
  return role === "admin" || role === "teacher" ? role : "student";
}

const AuthContext = createContext<AuthState>(ANONYMOUS);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending } = authClient.useSession();

  const value = useMemo<AuthState>(() => {
    const sessionUser = session?.user;
    return {
      user: sessionUser
        ? {
            id: sessionUser.id,
            email: sessionUser.email,
            name: sessionUser.name ?? undefined,
            role: normalizeRole((sessionUser as { role?: string }).role),
          }
        : null,
      isAuthenticated: Boolean(sessionUser),
      isLoading: isPending,
      signOut: async () => {
        await authClient.signOut();
      },
    };
  }, [session, isPending]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Đọc trạng thái auth ở client. */
export function useAuth(): AuthState {
  return useContext(AuthContext);
}
