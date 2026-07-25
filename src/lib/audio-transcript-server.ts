import "server-only";
import { prisma } from "./prisma";

/**
 * Fetch the file-level transcripts for a batch of audio urls in ONE query (D-251).
 *
 * `MediaAsset.url` is the canonical public url and is `@unique`, and it is the exact
 * value stored in `Question.mediaUrl` / `Lesson.audioUrl` — that identity is what
 * lets a transcript follow a reused clip. Audio pasted as an external direct-file
 * url has no asset row at all and simply yields no entry; the per-usage override is
 * how those get a transcript.
 *
 * Returns url → transcript, omitting assets whose transcript is null/blank so
 * callers can treat "present in the map" as "has text".
 */
export async function loadAssetTranscripts(
  urls: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(urls.filter((u): u is string => !!u && u.length > 0))];
  if (unique.length === 0) return new Map();

  const assets = await prisma.mediaAsset.findMany({
    where: { url: { in: unique } },
    select: { url: true, transcript: true },
  });

  const map = new Map<string, string>();
  for (const a of assets) {
    const text = a.transcript?.trim();
    if (a.url && text) map.set(a.url, text);
  }
  return map;
}
