import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth-server";

export const runtime = "nodejs";

// Mounts every Better Auth endpoint (sign-in/up/out, OAuth callbacks, verify,
// magic-link, reset, admin) under /api/auth/*.
export const { GET, POST } = toNextJsHandler(auth);
