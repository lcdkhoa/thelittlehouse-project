"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

/**
 * AuthContext — PLACEHOLDER cho phần đăng nhập tương lai.
 *
 * Hiện trả về trạng thái ẩn danh. Đây là điểm nối phía client cho auth:
 *   - Server: lớp uỷ quyền ở `src/lib/auth.ts` (`requirePermission`).
 *   - Cấu hình: cờ + route ở `AUTH` trong `src/configs/constants.ts`.
 *
 * Khi làm auth thật: resolve phiên (Supabase Auth / OAuth / JWT cookie) → set
 * `user`, hiện thực `signIn`/`signOut`, và bật `AUTH.enabled`. Mọi UI auth nên
 * đọc trạng thái qua `useAuth()` thay vì tự kiểm tra.
 */

/** Vai trò — khớp enum `Role` ở prisma + `src/lib/auth.ts`. */
export type AuthRole = "ADMIN" | "EDITOR" | "VIEWER";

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
  /** PLACEHOLDER — sẽ nối với luồng đăng nhập thật. */
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const ANONYMOUS: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  signIn: async () => {},
  signOut: async () => {},
};

const AuthContext = createContext<AuthState>(ANONYMOUS);

export function AuthProvider({ children }: { children: ReactNode }) {
  // PLACEHOLDER: trạng thái ẩn danh + no-op. Thay phần này bằng resolve phiên thật.
  const value = useMemo<AuthState>(
    () => ({
      ...ANONYMOUS,
      signIn: async () => {
        if (process.env.NODE_ENV !== "production") {
          console.info("[Auth] signIn() chưa được implement — placeholder.");
        }
      },
      signOut: async () => {
        if (process.env.NODE_ENV !== "production") {
          console.info("[Auth] signOut() chưa được implement — placeholder.");
        }
      },
    }),
    [],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Đọc trạng thái auth ở client. Hiện luôn trả về ẩn danh (placeholder). */
export function useAuth(): AuthState {
  return useContext(AuthContext);
}
