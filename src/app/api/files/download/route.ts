import { GetObjectCommand } from "@aws-sdk/client-s3";
import { type NextRequest, NextResponse } from "next/server";
import { buildObjectKey, getR2Bucket, getR2Client } from "@/utils/cloudflare-bucket";

export const runtime = "nodejs";

// ─── GET /api/r2/download?folder=...&file=... ─────────────────────────────────
// Downloads a file from Cloudflare R2 and streams it back to the client.
// Query params:
//   - folder: string  (folder/prefix the file lives under)
//   - file:   string  (the file name)
// Returns: the raw file bytes with the original content type, as an attachment.
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const folder = searchParams.get("folder")?.trim() ?? "";
    const file = searchParams.get("file")?.trim() ?? "";

    if (!folder || !file) {
      return NextResponse.json(
        { success: false, error: "Both 'folder' and 'file' query params are required" },
        { status: 400 },
      );
    }

    const key = buildObjectKey(folder, file);

    const result = await getR2Client().send(
      new GetObjectCommand({
        Bucket: getR2Bucket(),
        Key: key,
      }),
    );

    if (!result.Body) {
      return NextResponse.json(
        { success: false, error: "File not found or empty" },
        { status: 404 },
      );
    }

    // result.Body is a web ReadableStream in the Next.js/Node runtime.
    const stream = result.Body.transformToWebStream();
    const fileName = key.split("/").pop() || "download";

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": result.ContentType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(fileName)}"`,
        ...(result.ContentLength ? { "Content-Length": String(result.ContentLength) } : {}),
      },
    });
  } catch (error) {
    // The S3 SDK throws NoSuchKey when the object does not exist.
    if (error instanceof Error && error.name === "NoSuchKey") {
      return NextResponse.json({ success: false, error: "File not found" }, { status: 404 });
    }

    console.error("[GET /api/r2/download] Download failed:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to download file from R2",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
