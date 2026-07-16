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

/** HLS playlist URL for a Bunny video (unsigned — the canonical, storable form). */
export function bunnyHlsUrl(videoId: string): string {
  return `https://${pullZoneHost()}/${videoId}/playlist.m3u8`;
}

/** How long a minted playback token stays valid — long enough to outlive a sitting. */
const PLAYBACK_TOKEN_TTL_SEC = 12 * 3600;

/**
 * A **directory-scoped** Bunny CDN token for everything under `/{videoId}/`.
 *
 * Scheme (verified against the live CDN on 2026-07-16 — Bunny's other documented
 * variants all 403):
 *   token = base64url(sha256(tokenKey + dir + expires + "token_path=" + dir))
 * and the URL carries `token`, `expires` and a url-encoded `token_path`.
 *
 * It MUST be directory-scoped, not per-file: hls.js (and native HLS) resolve the
 * relative URIs inside playlist.m3u8 — `1080p/video.m3u8`, `video1.m4s` — against
 * the playlist URL, which drops the query string. Bunny does not rewrite those
 * URIs, so a per-file token plays the master playlist and then 403s on the first
 * rendition. One directory token covers the playlist, every rendition, every
 * segment and the MP4 fallbacks.
 */
function signBunnyDir(videoId: string, ttlSeconds = PLAYBACK_TOKEN_TTL_SEC): string | null {
  const key = process.env.BUNNY_STREAM_TOKEN_AUTH_KEY?.trim();
  // Token auth is optional (a pull zone may serve these files unprotected).
  if (!key) return null;
  const dir = `/${videoId}/`;
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const token = createHash("sha256")
    .update(`${key}${dir}${expires}token_path=${dir}`)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");
  return `token=${token}&expires=${expires}&token_path=${encodeURIComponent(dir)}`;
}

/**
 * Playback URL for a Bunny video, signed when the pull zone has token auth on.
 *
 * Minted per request rather than persisted: the token expires, so a stored URL
 * would rot. `Lesson.bunnyVideoId` is the durable source of truth — the host
 * comes from env, so a pull-zone change needs no data migration (D-193).
 */
export function bunnySignedHlsUrl(videoId: string, ttlSeconds?: number): string {
  const auth = signBunnyDir(videoId, ttlSeconds);
  const url = bunnyHlsUrl(videoId);
  return auth ? `${url}?${auth}` : url;
}

/** Signed thumbnail URL for a Bunny video (same directory token as playback). */
export function bunnySignedThumbUrl(videoId: string): string {
  const auth = signBunnyDir(videoId);
  const url = `https://${pullZoneHost()}/${videoId}/thumbnail.jpg`;
  return auth ? `${url}?${auth}` : url;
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

/** Bunny encoding status (0..4 finished, 5 failed) plus encoded length in seconds. */
export async function getBunnyVideoStatus(
  videoId: string,
): Promise<{ status: number; length: number }> {
  const res = await fetch(`${API_BASE}/library/${libraryId()}/videos/${videoId}`, {
    headers: { AccessKey: requireEnv("BUNNY_STREAM_API_KEY"), Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Bunny status failed: ${res.status}`);
  const json = (await res.json()) as { status?: number; length?: number };
  return {
    status: typeof json.status === "number" ? json.status : -1,
    length: typeof json.length === "number" ? json.length : 0,
  };
}

/** One video as returned by Bunny's library listing (only the fields we register). */
export interface BunnyVideoSummary {
  guid: string;
  title: string;
  storageSize: number;
  length: number;
}

/**
 * Enumerate every video in the library, paging until exhausted. Used by the
 * one-off media-asset backfill (D-198) to register pre-existing uploads — not on
 * any request path.
 */
export async function listBunnyVideos(): Promise<BunnyVideoSummary[]> {
  const lib = libraryId();
  const out: BunnyVideoSummary[] = [];
  const itemsPerPage = 100;
  for (let page = 1; ; page += 1) {
    const res = await fetch(
      `${API_BASE}/library/${lib}/videos?page=${page}&itemsPerPage=${itemsPerPage}&orderBy=date`,
      { headers: { AccessKey: requireEnv("BUNNY_STREAM_API_KEY"), Accept: "application/json" } },
    );
    if (!res.ok) throw new Error(`Bunny list videos failed: ${res.status}`);
    const json = (await res.json()) as {
      items?: { guid?: string; title?: string; storageSize?: number; length?: number }[];
      totalItems?: number;
    };
    const items = json.items ?? [];
    for (const it of items) {
      if (!it.guid) continue;
      out.push({
        guid: it.guid,
        title: it.title ?? it.guid,
        storageSize: typeof it.storageSize === "number" ? it.storageSize : 0,
        length: typeof it.length === "number" ? it.length : 0,
      });
    }
    if (items.length < itemsPerPage) break;
  }
  return out;
}

/** Delete a Bunny video. Idempotent — a 404 (already gone) is not an error. */
export async function deleteBunnyVideo(videoId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/library/${libraryId()}/videos/${videoId}`, {
    method: "DELETE",
    headers: { AccessKey: requireEnv("BUNNY_STREAM_API_KEY"), Accept: "application/json" },
  });
  if (!res.ok && res.status !== 404) throw new Error(`Bunny delete failed: ${res.status}`);
}
