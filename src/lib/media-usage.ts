import "server-only";
import { prisma } from "@/lib/prisma";

export interface UsageAsset {
  id: string;
  kind: "VIDEO" | "AUDIO" | "IMAGE";
  bunnyVideoId: string | null;
  url: string | null;
}

export interface UsageRef {
  kind: "lesson" | "question";
  lessonId?: string;
  lessonTitle?: string;
  courseId?: string;
  courseSlug?: string;
  label: string;
}

/**
 * How many lessons/questions reference each asset. Computed live from the
 * reference columns — never a stored count (spec §3). IMAGE is intentionally
 * absent from the result: an image can be embedded in block JSON that SQL can't
 * read, so "unused" would be a lie (spec §6).
 */
export async function countUsage(assets: UsageAsset[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();

  const videoIds = assets
    .filter((a) => a.kind === "VIDEO" && a.bunnyVideoId)
    .map((a) => a.bunnyVideoId as string);
  const audioUrls = assets.filter((a) => a.kind === "AUDIO" && a.url).map((a) => a.url as string);

  if (videoIds.length) {
    const rows = await prisma.lesson.groupBy({
      by: ["bunnyVideoId"],
      where: { bunnyVideoId: { in: videoIds } },
      _count: { _all: true },
    });
    const byVideo = new Map(rows.map((r) => [r.bunnyVideoId as string, r._count._all]));
    for (const a of assets) {
      if (a.kind === "VIDEO" && a.bunnyVideoId) counts.set(a.id, byVideo.get(a.bunnyVideoId) ?? 0);
    }
  }

  if (audioUrls.length) {
    // Sum the five columns an audio URL can appear in.
    const [lesson, q, qo, bq, bqo] = await Promise.all([
      prisma.lesson.groupBy({
        by: ["audioUrl"],
        where: { audioUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
      prisma.question.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
      prisma.questionOption.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
      prisma.bankQuestion.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
      prisma.bankQuestionOption.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
    ]);
    const tally = new Map<string, number>();
    const add = (
      rows: Array<Record<string, unknown> & { _count: { _all: number } }>,
      keyField: string,
    ) => {
      for (const r of rows) {
        const key = r[keyField] as string | null;
        if (key) tally.set(key, (tally.get(key) ?? 0) + r._count._all);
      }
    };
    add(lesson as never, "audioUrl");
    add(q as never, "mediaUrl");
    add(qo as never, "mediaUrl");
    add(bq as never, "mediaUrl");
    add(bqo as never, "mediaUrl");
    for (const a of assets) {
      if (a.kind === "AUDIO" && a.url) counts.set(a.id, tally.get(a.url) ?? 0);
    }
  }

  return counts;
}

/**
 * Khoá của những tài nguyên ĐANG được dùng, tính trên toàn bộ dữ liệu — để
 * `unusedOnly` lọc được ngay trong câu truy vấn, TRƯỚC khi phân trang.
 *
 * Vì sao cần: `countUsage` chỉ tính cho đúng trang đang tải, nên lọc "chưa dùng"
 * bằng nó là lọc SAU phân trang — trang 1 hụt dòng, `total` đếm cả dòng đã bị
 * loại, và bề mặt không có nút sang trang (`MediaLibraryPicker`) thì thấy rỗng
 * dù vẫn còn tệp chưa dùng ở trang sau.
 *
 * Tập khoá phải khớp ĐÚNG những cột `countUsage` soi, nếu không hai con số sẽ
 * nói khác nhau: VIDEO đối chiếu `Lesson.bunnyVideoId`; AUDIO đối chiếu `url`
 * trên năm cột mà một tệp âm thanh có thể xuất hiện. IMAGE không có ở đây —
 * ảnh nhúng trong block JSON mà SQL không đọc được, nên "chưa dùng" cho ảnh là
 * một lời nói dối (spec §6); nơi gọi phải tự loại ảnh ra.
 */
export async function usedMediaKeys(want: { video: boolean; audio: boolean }): Promise<{
  videoIds: string[];
  audioUrls: string[];
}> {
  const [videoRows, audioRows] = await Promise.all([
    want.video
      ? prisma.lesson.findMany({
          where: { bunnyVideoId: { not: null } },
          select: { bunnyVideoId: true },
          distinct: ["bunnyVideoId"],
        })
      : Promise.resolve([]),
    want.audio
      ? Promise.all([
          prisma.lesson.findMany({
            where: { audioUrl: { not: null } },
            select: { audioUrl: true },
            distinct: ["audioUrl"],
          }),
          prisma.question.findMany({
            where: { mediaUrl: { not: null } },
            select: { mediaUrl: true },
            distinct: ["mediaUrl"],
          }),
          prisma.questionOption.findMany({
            where: { mediaUrl: { not: null } },
            select: { mediaUrl: true },
            distinct: ["mediaUrl"],
          }),
          prisma.bankQuestion.findMany({
            where: { mediaUrl: { not: null } },
            select: { mediaUrl: true },
            distinct: ["mediaUrl"],
          }),
          prisma.bankQuestionOption.findMany({
            where: { mediaUrl: { not: null } },
            select: { mediaUrl: true },
            distinct: ["mediaUrl"],
          }),
        ])
      : Promise.resolve([]),
  ]);

  const audioUrls = new Set<string>();
  for (const rows of audioRows as Array<Array<Record<string, string | null>>>) {
    for (const r of rows) {
      const value = r.audioUrl ?? r.mediaUrl;
      if (value) audioUrls.add(value);
    }
  }

  return {
    videoIds: (videoRows as Array<{ bunnyVideoId: string | null }>)
      .map((r) => r.bunnyVideoId)
      .filter((v): v is string => !!v),
    audioUrls: [...audioUrls],
  };
}

/** The specific lessons an asset is used in (detail view). */
export async function findUsage(asset: UsageAsset): Promise<UsageRef[]> {
  const where =
    asset.kind === "VIDEO" && asset.bunnyVideoId
      ? { bunnyVideoId: asset.bunnyVideoId }
      : asset.kind === "AUDIO" && asset.url
        ? { audioUrl: asset.url }
        : null;
  if (!where) return [];

  const lessons = await prisma.lesson.findMany({
    where,
    select: {
      id: true,
      title: true,
      module: { select: { course: { select: { id: true, slug: true } } } },
    },
  });
  return lessons.map((l) => ({
    kind: "lesson" as const,
    lessonId: l.id,
    lessonTitle: l.title,
    courseId: l.module?.course?.id,
    courseSlug: l.module?.course?.slug,
    label: l.title,
  }));
  // Question/bank references contribute to the count but aren't individually
  // linkable in Phase 1 — the detail list shows lessons, the actionable set.
}
