import { randomBytes } from "crypto";
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TTL_MS = 3 * 60 * 1000; // 3 minutes

// ─── POST /api/device-link ────────────────────────────────────────────────────
// Unauthenticated. Creates a pending login request for a device showing a QR.
// `requestId` is the high-entropy secret encoded in the QR.
export async function POST(req: NextRequest) {
  try {
    const requestId = randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + TTL_MS);
    await prisma.deviceLoginRequest.create({
      data: {
        requestId,
        expiresAt,
        userAgent: req.headers.get("user-agent"),
        ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      },
    });
    return jsonOk({ requestId, expiresAt }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/device-link");
  }
}
