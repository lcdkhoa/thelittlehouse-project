import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { auth } from "@/lib/auth-server";
import { updateProfileSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── PATCH /api/account/profile ───────────────────────────────────────────────
// Self-service profile update: name, username, phone, dateOfBirth, gender, image.
// All fields are optional (PATCH semantics). Username uniqueness is enforced by the DB.
async function PATCH$route(req: NextRequest) {
  try {
    const authUser = await requireAuth(req);

    const body = await req.json();
    const data = updateProfileSchema.parse(body);

    if (Object.keys(data).length === 0) {
      return jsonError(400, "No fields provided to update");
    }

    // Username uniqueness check. `username` is re-scoped to the composite
    // `tenant_username` (P1a) — findFirst so the tenant extension scopes the
    // check to the current tenant (uniqueness is per-tenant).
    if (data.username) {
      const existing = await getTenantDb().user.findFirst({
        where: { username: data.username },
        select: { id: true },
      });
      if (existing && existing.id !== authUser.id) {
        return jsonError(409, "Username is already taken");
      }
    }

    // Update using Better Auth API to invalidate/update session cache (Redis).
    // Pass the zod-validated `data` (never the raw body) so unknown/protected
    // fields — tier, tierExpiresAt, role — can never be mass-assigned here.
    await auth.api.updateUser({
      body: data,
      headers: req.headers,
    });

    const updated = await getTenantDb().user.findUniqueOrThrow({
      where: { id: authUser.id },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        username: true,
        phone: true,
        dateOfBirth: true,
        gender: true,
        role: true,
      },
    });

    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/account/profile");
  }
}

export const PATCH = withTenant(PATCH$route);
