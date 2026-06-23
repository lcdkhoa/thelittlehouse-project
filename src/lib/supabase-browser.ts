"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client, used ONLY for Realtime (notification inbox push).
 *
 * All data reads/writes still go through the Prisma API + Better Auth — Supabase
 * here is a realtime transport, not the auth/data layer. We disable session
 * persistence/auto-refresh (we don't use Supabase Auth) and authenticate the
 * realtime socket per-user via `realtime.setAuth(mintedToken)`.
 *
 * Returns null if the public env vars aren't set, so callers degrade to polling.
 */
let client: SupabaseClient | null = null;

export function getSupabaseBrowser(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  if (client) return client;
  client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
