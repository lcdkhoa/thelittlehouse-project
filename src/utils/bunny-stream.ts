import "server-only";
import { createHash } from "crypto";

/**
 * Bunny Stream server helpers (D-193). Mirrors the shape of cloudflare-bucket.ts.
 *
 * Required env (.env.local / Vercel):
 *   BUNNY_STREAM_LIBRARY_ID   Numeric video library id.
 *   BUNNY_STREAM_API_KEY      Library API key (server-only — never sent to the client).
 *   BUNNY_STREAM_PULL_ZONE    Playback host, e.g. vz-xxxx.b-cdn.net.
 */

const API_BASE = "https://video.bunnycdn.com";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}. Please add it to .env.local.`);
  }
  return value;
}

function libraryId(): string {
  return requireEnv("BUNNY_STREAM_LIBRARY_ID");
}

/** Normalized pull-zone host (no protocol, no trailing slash). */
function pullZoneHost(): string {
  return requireEnv("BUNNY_STREAM_PULL_ZONE")
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
}

/** HLS playlist URL for a Bunny video. */
export function bunnyHlsUrl(videoId: string): string {
  return `https://${pullZoneHost()}/${videoId}/playlist.m3u8`;
}

/**
 * A TUS upload signature so the browser can PUT the file straight to Bunny
 * without the API key: sha256(libraryId + apiKey + expiration + videoId).
 */
export function signTusUpload(
  videoId: string,
  expirySeconds = 3600,
): { signature: string; expiration: number; libraryId: string } {
  const lib = libraryId();
  const expiration = Math.floor(Date.now() / 1000) + expirySeconds;
  const signature = createHash("sha256")
    .update(lib + requireEnv("BUNNY_STREAM_API_KEY") + expiration + videoId)
    .digest("hex");
  return { signature, expiration, libraryId: lib };
}

/** Create an empty Bunny video object and return its GUID. */
export async function createBunnyVideo(
  title: string,
): Promise<{ videoId: string; libraryId: string }> {
  const lib = libraryId();
  const res = await fetch(`${API_BASE}/library/${lib}/videos`, {
    method: "POST",
    headers: {
      AccessKey: requireEnv("BUNNY_STREAM_API_KEY"),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error(`Bunny create video failed: ${res.status}`);
  const json = (await res.json()) as { guid?: string };
  if (!json.guid) throw new Error("Bunny create video returned no guid");
  return { videoId: json.guid, libraryId: lib };
}

/** Bunny encoding status code (0..4 finished, 5 failed). */
export async function getBunnyVideoStatus(videoId: string): Promise<number> {
  const res = await fetch(`${API_BASE}/library/${libraryId()}/videos/${videoId}`, {
    headers: { AccessKey: requireEnv("BUNNY_STREAM_API_KEY"), Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Bunny status failed: ${res.status}`);
  const json = (await res.json()) as { status?: number };
  return typeof json.status === "number" ? json.status : -1;
}

/** Delete a Bunny video. Idempotent — a 404 (already gone) is not an error. */
export async function deleteBunnyVideo(videoId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/library/${libraryId()}/videos/${videoId}`, {
    method: "DELETE",
    headers: { AccessKey: requireEnv("BUNNY_STREAM_API_KEY"), Accept: "application/json" },
  });
  if (!res.ok && res.status !== 404) throw new Error(`Bunny delete failed: ${res.status}`);
}
