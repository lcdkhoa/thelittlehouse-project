import "server-only";
import { randomUUID } from "node:crypto";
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

export function discussionImageName(now = Date.now(), uuid = randomUUID()): string {
  return `${now}-${uuid.slice(0, 8)}`;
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isOwnDiscussionImage(url: string, userId: string): boolean {
  if (typeof url !== "string" || !userId) return false;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  if (!cloudName) return false;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.host !== "res.cloudinary.com") return false;
  if (parsed.search !== "" || parsed.hash !== "") return false;

  const pattern = new RegExp(
    `^/${escapeRegExp(cloudName)}/image/upload/v\\d+/discussion/${escapeRegExp(userId)}/\\d+-[0-9a-f]{8}\\.[a-z0-9]+$`,
  );
  return pattern.test(parsed.pathname);
}

function decodeSafeDiscussionKey(rawKey: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawKey);
  } catch {
    return null;
  }
  if (!decoded.startsWith("discussion/") || decoded.includes("\\")) return null;
  const segments = decoded.split("/");
  if (segments.some((s) => !s || s === "." || s === "..")) return null;
  return decoded;
}

export async function destroyUnreferencedDiscussionImages(urls: (string | null)[]): Promise<void> {
  const uniqueUrls = [
    ...new Set(urls.filter((u): u is string => typeof u === "string" && u.length > 0)),
  ];

  const targetsByPublicId = new Map<string, string>();
  for (const url of uniqueUrls) {
    const rawKey = discussionImagePublicId(url);
    if (!rawKey) continue;
    const publicId = decodeSafeDiscussionKey(rawKey);
    if (!publicId || targetsByPublicId.has(publicId)) continue;
    targetsByPublicId.set(publicId, rawKey);
  }

  await Promise.allSettled(
    Array.from(targetsByPublicId.entries()).map(async ([publicId, rawKey]) => {
      try {
        const refs = await prisma.discussionMessage.count({
          where: { imageUrl: { contains: `/${rawKey}`, mode: "insensitive" } },
        });
        if (refs > 0) return;
        await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
      } catch (err) {
        reportError(err, {
          source: "api",
          route: "discussion-image",
          fields: { publicId },
        });
      }
    }),
  );
}
