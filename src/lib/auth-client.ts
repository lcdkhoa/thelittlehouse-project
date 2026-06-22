"use client";
import { createAuthClient } from "better-auth/react";
import { adminClient, magicLinkClient, oneTimeTokenClient } from "better-auth/client/plugins";

/**
 * Better Auth browser client. Mirrors the server plugins (admin, magic link).
 * Use the exported helpers (`signIn`, `signUp`, `signOut`, `useSession`) or the
 * `authClient` instance directly. The app-wide reactive session lives in
 * `src/contexts/AuthContext.tsx` — prefer `useAuth()` there for shared state.
 */
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL ?? undefined,
  plugins: [adminClient(), magicLinkClient(), oneTimeTokenClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
