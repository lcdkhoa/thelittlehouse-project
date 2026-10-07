import type { NextRequest } from "next/server";
import { handleUnlock } from "@/lib/access-unlock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/sections/[id]/unlock ─────────────────────────────────────────────
// Mở khoá bằng mật khẩu cho một section (D-410). Toàn bộ luật nằm ở access-unlock.ts.
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handleUnlock(req, "section", id);
}
