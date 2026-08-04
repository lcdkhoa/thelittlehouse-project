"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { beginIntentionalSignOut } from "@/lib/signout-intent";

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
  image?: string;
  phone?: string;
  dateOfBirth?: string; // ISO string (serialized from Date)
  gender?: string;
  role: AuthRole;
  emailVerified?: boolean;
  createdAt?: string; // ISO string (serialized from Date) — account join date
}

export interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signOut: () => Promise<void>;
  /** Re-fetch Better Auth session into the reactive store (useSession atom). */
  refetchSession: () => Promise<void>;
}

const ANONYMOUS: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  signOut: async () => {},
  refetchSession: async () => {},
};

function normalizeRole(role: string | null | undefined): AuthRole {
  return role === "admin" || role === "teacher" ? role : "student";
}

const AuthContext = createContext<AuthState>(ANONYMOUS);

export function AuthProvider({ children }: { children: ReactNode }) {
  // `refetch` updates the nanostore atom that backs this hook. Calling
  // `authClient.getSession()` alone does NOT — the session header on /account
  // stayed stale until a full remount (F5) after profile save.
  const { data: session, isPending, refetch } = authClient.useSession();

  const value = useMemo<AuthState>(() => {
    const sessionUser = session?.user;
    const extUser = sessionUser as
      | (typeof sessionUser & {
          role?: string;
          image?: string;
          phone?: string;
          dateOfBirth?: string | Date | null;
          gender?: string;
          emailVerified?: boolean;
          createdAt?: string | Date | null;
        })
      | undefined;
    return {
      user: extUser
        ? {
            id: extUser.id,
            email: extUser.email,
            name: extUser.name ?? undefined,
            image: extUser.image ?? undefined,
            phone: extUser.phone ?? undefined,
            dateOfBirth: extUser.dateOfBirth
              ? typeof extUser.dateOfBirth === "string"
                ? extUser.dateOfBirth
                : extUser.dateOfBirth.toISOString()
              : undefined,
            gender: extUser.gender ?? undefined,
            role: normalizeRole(extUser.role),
            emailVerified: extUser.emailVerified ?? undefined,
            createdAt: extUser.createdAt
              ? typeof extUser.createdAt === "string"
                ? extUser.createdAt
                : extUser.createdAt.toISOString()
              : undefined,
          }
        : null,
      isAuthenticated: Boolean(extUser),
      isLoading: isPending,
      signOut: async () => {
        // Đánh dấu TRƯỚC khi session biến mất: `SessionSentinel` đá về /login
        // ngay khi thấy mất session, còn luồng đăng xuất có đích riêng (trang
        // chủ). Không đánh dấu là hai bên giành đường điều hướng.
        // Mọi chỗ đăng xuất phải đi qua đây, đừng gọi `authClient.signOut()` thẳng.
        beginIntentionalSignOut();
        await authClient.signOut();
      },
      refetchSession: async () => {
        await refetch();
      },
    };
  }, [session, isPending, refetch]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Đọc trạng thái auth ở client. */
export function useAuth(): AuthState {
  return useContext(AuthContext);
}
