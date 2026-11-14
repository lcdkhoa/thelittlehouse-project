import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth-server";
import { updateProfileSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── PATCH /api/account/profile ───────────────────────────────────────────────
// Self-service profile update: name, phone, dateOfBirth, gender, image.
// All fields are optional (PATCH semantics). Nothing here is unique — account
// identity is `email` (unique + verified) and the immutable `id` (D-313).
export async function PATCH(req: NextRequest) {
  try {
    const authUser = await requireAuth(req);

    const body = await req.json();
    const data = updateProfileSchema.parse(body);

    if (Object.keys(data).length === 0) {
      return jsonError(400, "No fields provided to update");
    }

    // Update using Better Auth API to invalidate/update session cache (Redis).
    // Pass the zod-validated `data` (never the raw body) so unknown/protected
    // fields — tier, tierExpiresAt, role — can never be mass-assigned here.
    await auth.api.updateUser({
      body: data,
      headers: req.headers,
    });

    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: authUser.id },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        phone: true,
        dateOfBirth: true,
        gender: true,
        role: true,
      },
    });

    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/account/profile", req);
  }
}
