import "server-only";
import { v2 as cloudinary } from "cloudinary";
import { mediaUsageKey } from "@/lib/media-usage-key";
import { reportError } from "@/lib/observability";
import { prisma } from "@/lib/prisma";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export function discussionImageFolder(userId: string): string {
  return `discussion/${userId}`;
}

export function discussionImagePublicId(url: string | null | undefined): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  if (!cloudName) return null;

  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.host !== "res.cloudinary.com") return null;

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 4) return null;
  if (segments[0] !== cloudName || segments[1] !== "image" || segments[2] !== "upload") {
    return null;
  }

  const key = mediaUsageKey(`${parsed.origin}${parsed.pathname}`);
  if (!key || !key.startsWith("discussion/")) return null;
  return key;
}

export function isOwnDiscussionImage(url: string, userId: string): boolean {
  if (!userId) return false;
  return discussionImagePublicId(url)?.startsWith(`${discussionImageFolder(userId)}/`) === true;
}

export async function destroyUnreferencedDiscussionImages(urls: (string | null)[]): Promise<void> {
  const uniqueUrls = [
    ...new Set(urls.filter((u): u is string => typeof u === "string" && u.length > 0)),
  ];

  for (const url of uniqueUrls) {
    const publicId = discussionImagePublicId(url);
    if (!publicId) continue;

    try {
      const refs = await prisma.discussionMessage.count({ where: { imageUrl: url } });
      if (refs > 0) continue;
      await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
    } catch (err) {
      reportError(err, {
        source: "api",
        route: "discussion-image",
        fields: { publicId },
      });
    }
  }
}
