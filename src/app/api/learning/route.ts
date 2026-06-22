import type { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { learningCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LEARNING_SELECT = {
  id: true,
  title: true,
  excerpt: true,
  coverImage: true,
  slug: true,
  date: true,
  author: true,
  tags: true,
  category: true,
  featured: true,
  readTime: true,
} as const;

// ─── GET /api/learning ────────────────────────────────────────────────────────
// Public. Returns all learning cards in display order.
export async function GET() {
  try {
    const learning = await prisma.learning.findMany({
      select: LEARNING_SELECT,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return jsonOk(learning);
  } catch (error) {
    return handleApiError(error, "GET /api/learning");
  }
}

// ─── POST /api/learning ───────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    await requirePermission(req, "create", "learning");
    const data = learningCreateSchema.parse(await req.json());

    const created = await prisma.learning.create({ data, select: LEARNING_SELECT });
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/learning");
  }
}
