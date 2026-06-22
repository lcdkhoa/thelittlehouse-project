import { PutObjectCommand } from "@aws-sdk/client-s3";
import { type NextRequest, NextResponse } from "next/server";
import { buildObjectKey, getR2Bucket, getR2Client } from "@/utils/cloudflare-bucket";

export const runtime = "nodejs";

// ─── POST /api/r2/upload ──────────────────────────────────────────────────────
// Uploads a file to Cloudflare R2.
// Accepts multipart/form-data with:
//   - folder: string  (destination folder/prefix inside the bucket, e.g. "docs/2026")
//   - file:   File    (the file to store)
// Returns: { success, key, bucket, size, contentType }
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const folder = (formData.get("folder") as string | null)?.trim() ?? "";
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ success: false, error: "Missing 'file' field" }, { status: 400 });
    }

    if (!folder) {
      return NextResponse.json(
        { success: false, error: "Missing 'folder' field" },
        { status: 400 },
      );
    }

    const key = buildObjectKey(folder, file.name);
    const buffer = Buffer.from(await file.arrayBuffer());
    const bucket = getR2Bucket();

    await getR2Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: file.type || "application/octet-stream",
      }),
    );

    return NextResponse.json(
      {
        success: true,
        key,
        bucket,
        size: buffer.length,
        contentType: file.type || "application/octet-stream",
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("[POST /api/r2/upload] Upload failed:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to upload file to R2",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
