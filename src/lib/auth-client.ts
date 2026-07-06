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
  // No baseURL: the client must call /api/auth on the origin the user is on.
  // The app serves every brand domain (D-154), so pinning NEXT_PUBLIC_APP_URL
  // here would make brand domains fetch cross-origin (CORS) and set the
  // session cookie on the wrong domain.
  plugins: [adminClient(), magicLinkClient(), oneTimeTokenClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
