import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Resolve the real length (seconds) of a video URL so the lesson editor can
 * auto-fill the duration. YouTube uses the Data API (YTB_API_KEY); Vimeo uses
 * keyless oEmbed. Direct/uploaded files are measured client-side (the browser
 * reads the file's metadata), so this route returns null for them.
 *
 * GET /api/media/video-duration?url=<videoUrl>  →  { seconds: number | null }
 */

function youTubeId(url: string): string | null {
  const patterns = [
    /youtube\.com\/watch\?v=([^&?/\s]+)/,
    /youtu\.be\/([^&?/\s]+)/,
    /youtube\.com\/embed\/([^&?/\s]+)/,
    /youtube\.com\/shorts\/([^&?/\s]+)/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

/** Parse an ISO-8601 duration ("PT1H2M3S") into seconds. */
function iso8601ToSeconds(d: string): number {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

async function youtubeDuration(id: string): Promise<number | null> {
  const key = process.env.YTB_API_KEY?.trim();
  if (!key) return null;
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${id}&key=${key}`,
  );
  if (!res.ok) return null;
  const json = await res.json();
  const iso = json?.items?.[0]?.contentDetails?.duration as string | undefined;
  return iso ? iso8601ToSeconds(iso) : null;
}

async function vimeoDuration(url: string): Promise<number | null> {
  const res = await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`);
  if (!res.ok) return null;
  const json = await res.json();
  return typeof json?.duration === "number" ? json.duration : null;
}

async function GET$route(req: NextRequest) {
  try {
    // Editor-only helper that spends a metered YouTube API quota — require a
    // session (teacher/admin author the editor) and throttle to stop anonymous
    // quota exhaustion.
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    await enforceRateLimit(user.id, { name: "video-duration", limit: 30, windowSec: 60 });

    const url = req.nextUrl.searchParams.get("url")?.trim();
    if (!url) return jsonError(400, "Missing url");

    let seconds: number | null = null;
    const yt = youTubeId(url);
    if (yt) {
      seconds = await youtubeDuration(yt);
    } else if (/vimeo\.com\/\d+/.test(url)) {
      seconds = await vimeoDuration(url);
    }
    return jsonOk({ seconds });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video-duration");
  }
}

export const GET = withTenant(GET$route);
