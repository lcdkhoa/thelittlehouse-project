/**
 * One-off backfill: register pre-existing Bunny/R2 uploads as MediaAsset rows so
 * the /teach/multimedia manager can see files uploaded before D-198 shipped.
 *
 * Source of truth is the PROVIDER (Bunny library + R2 bucket), not our DB — a
 * file with no matching Lesson is still real storage we're paying for, so it's
 * registered as an orphan (ownerId=null) we can attribute later. Idempotent:
 * re-running skips anything already registered (matched by bunnyVideoId / url).
 * Images are NOT backfilled (they live inside block JSON; phase 2).
 *
 *   npm run backfill:media -- --dry-run     # log only, write nothing
 *   npm run backfill:media                  # register for real
 *
 * The `--conditions=react-server` flag (see package.json) neutralizes the
 * `server-only` guard in the provider helpers so this runs under tsx.
 */

// Raw-client script: scoped rows must name their tenant (single root, P1a).
const ROOT_TENANT_ID = "root";

type Kind = "VIDEO" | "AUDIO" | "IMAGE";
type Provider = "BUNNY" | "R2" | "CLOUDINARY";

export interface BackfillAsset {
  kind: Kind;
  provider: Provider;
  status: "READY";
  bunnyVideoId: string | null;
  url: string | null;
  providerKey: string | null;
  name: string;
  sizeBytes: number | null;
  durationSec: number | null;
  ownerId: string | null;
  courseId: string | null;
}

/** Map a Bunny video + a resolved owner/course into a MediaAsset row. */
export function buildAssetFromBunnyVideo(
  video: { guid: string; title: string; storageSize: number; length: number },
  match: { ownerId: string | null; courseId: string | null; title?: string },
): BackfillAsset {
  return {
    kind: "VIDEO",
    provider: "BUNNY",
    status: "READY",
    bunnyVideoId: video.guid,
    // A Bunny video derives its playback url from the id at request time (spec §4).
    url: null,
    providerKey: null,
    name: match.title ?? video.title,
    sizeBytes: video.storageSize > 0 ? video.storageSize : null,
    durationSec: video.length > 0 ? video.length : null,
    ownerId: match.ownerId,
    courseId: match.courseId,
  };
}

/**
 * Attribute an R2 audio object from its key layout (buildAudioKey, D-192):
 *   courses/<courseId>/audio/<file>  → course-scoped (owner resolved via the course)
 *   audio/<userId>/<file>            → user/bank-scoped (owner = the uploader)
 */
export function parseAudioKeyOwner(key: string): {
  courseId: string | null;
  ownerId: string | null;
} {
  const course = key.match(/^courses\/([^/]+)\/audio\//);
  if (course) return { courseId: course[1], ownerId: null };
  const user = key.match(/^audio\/([^/]+)\//);
  if (user) return { courseId: null, ownerId: user[1] };
  return { courseId: null, ownerId: null };
}

/** Build an AUDIO MediaAsset row from an R2 object + its public url. */
export function buildAssetFromR2Object(
  obj: { key: string; size: number },
  publicUrl: string,
): BackfillAsset {
  const { courseId, ownerId } = parseAudioKeyOwner(obj.key);
  return {
    kind: "AUDIO",
    provider: "R2",
    status: "READY",
    bunnyVideoId: null,
    url: publicUrl,
    providerKey: obj.key,
    name: obj.key.split("/").pop() ?? obj.key,
    sizeBytes: obj.size > 0 ? obj.size : null,
    durationSec: null,
    ownerId,
    courseId,
  };
}

/** True only when this file is the tsx entrypoint (not imported by a test). */
function invokedDirectly(): boolean {
  const entry = process.argv[1]?.replace(/\\/g, "/") ?? "";
  return entry.includes("scripts/backfill-media-assets");
}

async function main() {
  const { config: loadEnv } = await import("dotenv");
  loadEnv({ path: ".env.local" });
  loadEnv();

  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaClient } = await import("@prisma/client");
  const { listBunnyVideos } = await import("@/utils/bunny-stream");
  const { listObjects, publicUrlFor } = await import("@/utils/cloudflare-bucket");

  const dryRun = process.argv.includes("--dry-run");
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  let created = 0;
  let skipped = 0;
  const log = (msg: string) => console.log(`${dryRun ? "[dry-run] " : ""}${msg}`);

  const register = async (asset: BackfillAsset) => {
    // Idempotency: a video is keyed by bunnyVideoId, audio by url (both @unique).
    const where =
      asset.kind === "VIDEO"
        ? { bunnyVideoId: asset.bunnyVideoId }
        : { url: asset.url ?? undefined };
    const existing = await prisma.mediaAsset.findFirst({ where });
    if (existing) {
      skipped += 1;
      return;
    }
    if (dryRun) {
      log(
        `would register ${asset.kind} ${asset.bunnyVideoId ?? asset.providerKey} → owner ${asset.ownerId ?? "(orphan)"}`,
      );
      created += 1;
      return;
    }
    await prisma.mediaAsset.create({
      data: { tenantId: ROOT_TENANT_ID, ...asset, uploadedById: asset.ownerId },
    });
    created += 1;
  };

  try {
    // ── Bunny videos ─────────────────────────────────────────────────────────
    const videos = await listBunnyVideos();
    const guids = videos.map((v) => v.guid);
    const lessons = guids.length
      ? await prisma.lesson.findMany({
          where: { bunnyVideoId: { in: guids } },
          select: {
            bunnyVideoId: true,
            title: true,
            module: { select: { course: { select: { id: true, ownerId: true } } } },
          },
        })
      : [];
    const byGuid = new Map(lessons.map((l) => [l.bunnyVideoId as string, l]));
    for (const v of videos) {
      const l = byGuid.get(v.guid);
      await register(
        buildAssetFromBunnyVideo(v, {
          ownerId: l?.module?.course?.ownerId ?? null,
          courseId: l?.module?.course?.id ?? null,
          title: l?.title,
        }),
      );
    }
    log(`Bunny: ${videos.length} videos scanned`);

    // ── R2 audio (course-scoped + user-scoped only; never lesson JSON / uploads) ─
    const courseAudio = (await listObjects("courses/")).filter((o) =>
      /^courses\/[^/]+\/audio\//.test(o.key),
    );
    const userAudio = await listObjects("audio/");
    const audioObjects = [...courseAudio, ...userAudio];

    // Resolve owners for course-scoped audio in one query.
    const courseIds = [
      ...new Set(
        audioObjects
          .map((o) => parseAudioKeyOwner(o.key).courseId)
          .filter((id): id is string => !!id),
      ),
    ];
    const courses = courseIds.length
      ? await prisma.course.findMany({
          where: { id: { in: courseIds } },
          select: { id: true, ownerId: true },
        })
      : [];
    const ownerByCourse = new Map(courses.map((c) => [c.id, c.ownerId]));

    for (const o of audioObjects) {
      const asset = buildAssetFromR2Object(o, publicUrlFor(o.key));
      if (asset.courseId && !asset.ownerId) {
        asset.ownerId = ownerByCourse.get(asset.courseId) ?? null;
      }
      await register(asset);
    }
    log(`R2: ${audioObjects.length} audio objects scanned`);

    log(`Done. Registered ${created}, skipped ${skipped} already-registered.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (invokedDirectly()) {
  void main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
