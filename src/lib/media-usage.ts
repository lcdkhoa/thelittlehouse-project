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

export interface UsageCount {
  /** Số dòng SQL đang trỏ vào tài nguyên này — trên MỌI cột đọc được. */
  count: number;
  /**
   * Đã soi hết mọi nơi chưa (bất biến #5, spec §3). Pha B: `true` cho VIDEO/AUDIO
   * (mọi cột của chúng đều là cột SQL), `false` cho IMAGE — ảnh còn nhúng được
   * trong block JSON trên R2 mà SQL không đọc được. Pha C thay hằng này bằng cầu
   * chì `Lesson.bodyIndexedAt`.
   *
   * `count` và `complete` phải đi CÙNG NHAU tới UI: `complete && 0` ⇒ "Chưa dùng";
   * `!complete && n>0` ⇒ "Ít nhất n nơi"; `!complete && 0` ⇒ "Không xác định".
   */
  complete: boolean;
}

/** Cộng dồn kết quả groupBy vào một bảng đếm chung, khoá là giá trị cột. */
function tallyRows(
  tally: Map<string, number>,
  rows: Array<Record<string, unknown> & { _count: { _all: number } }>,
  keyField: string,
) {
  for (const r of rows) {
    const key = r[keyField] as string | null;
    // Một groupBy có thể trả dòng khoá null — bỏ qua, không cộng nhầm cho asset.
    if (key) tally.set(key, (tally.get(key) ?? 0) + r._count._all);
  }
}

/**
 * Bao nhiêu nơi đang tham chiếu mỗi tài nguyên. Tính LIVE từ các cột tham chiếu —
 * không bao giờ là số đếm lưu sẵn (spec §3): số đếm lệch ở đúng chỗ chết người là
 * số 0 sai ⇒ purge mất ảnh.
 *
 * Nguyên tắc chọn cột (spec §6): **đếm MỌI cột SQL có thể chứa URL**, không loại
 * trừ bằng suy đoán "đường UI đó không tới được". Thêm một query song song tốn vài
 * ms; bỏ sót một cột thì mất ảnh của giáo viên.
 *
 * Hàm này đặt entry cho MỌI asset truyền vào — nơi gọi không phải đoán nghĩa của
 * một khoá vắng mặt.
 */
export async function countUsage(assets: UsageAsset[]): Promise<Map<string, UsageCount>> {
  const videoIds = assets
    .filter((a) => a.kind === "VIDEO" && a.bunnyVideoId)
    .map((a) => a.bunnyVideoId as string);
  const audioUrls = assets.filter((a) => a.kind === "AUDIO" && a.url).map((a) => a.url as string);
  const imageUrls = assets.filter((a) => a.kind === "IMAGE" && a.url).map((a) => a.url as string);

  const byVideo = new Map<string, number>();
  // Một bảng đếm chung cho AUDIO + IMAGE: `url` là `@unique` nên hai tập khoá rời
  // nhau, không có chuyện một URL vừa được đếm theo luật audio vừa theo luật ảnh.
  const byUrl = new Map<string, number>();

  const jobs: Promise<void>[] = [];

  if (videoIds.length) {
    jobs.push(
      prisma.lesson
        .groupBy({
          by: ["bunnyVideoId"],
          where: { bunnyVideoId: { in: videoIds } },
          _count: { _all: true },
        })
        .then((rows) => {
          for (const r of rows as Array<{ bunnyVideoId: string | null; _count: { _all: number } }>)
            if (r.bunnyVideoId) byVideo.set(r.bunnyVideoId, r._count._all);
        }),
    );
  }

  if (audioUrls.length) {
    // Năm cột một tệp âm thanh có thể xuất hiện. Tập cột này phải khớp ĐÚNG
    // `usedMediaKeys` — hai con số nói khác nhau là bộ lọc "chưa dùng" nói dối.
    jobs.push(
      Promise.all([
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
      ]).then(([lesson, q, qo, bq, bqo]) => {
        tallyRows(byUrl, lesson as never, "audioUrl");
        tallyRows(byUrl, q as never, "mediaUrl");
        tallyRows(byUrl, qo as never, "mediaUrl");
        tallyRows(byUrl, bq as never, "mediaUrl");
        tallyRows(byUrl, bqo as never, "mediaUrl");
      }),
    );
  }

  if (imageUrls.length) {
    // Tám cột SQL một URL ảnh có thể nằm (spec §6). `User.image` có mặt vì tab
    // "URL trực tiếp" của ImagePickerDialog vẫn dán được URL thư viện làm avatar;
    // `DiscussionMessage.imageUrl` có mặt theo cùng nguyên tắc không-suy-đoán.
    jobs.push(
      Promise.all([
        prisma.question.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.questionOption.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.bankQuestion.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.bankQuestionOption.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.course.groupBy({
          by: ["coverImage"],
          where: { coverImage: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.course.groupBy({
          by: ["bgImage"],
          where: { bgImage: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.user.groupBy({
          by: ["image"],
          where: { image: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.discussionMessage.groupBy({
          by: ["imageUrl"],
          where: { imageUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
      ]).then(([q, qo, bq, bqo, cover, bg, avatar, discussion]) => {
        tallyRows(byUrl, q as never, "mediaUrl");
        tallyRows(byUrl, qo as never, "mediaUrl");
        tallyRows(byUrl, bq as never, "mediaUrl");
        tallyRows(byUrl, bqo as never, "mediaUrl");
        tallyRows(byUrl, cover as never, "coverImage");
        tallyRows(byUrl, bg as never, "bgImage");
        tallyRows(byUrl, avatar as never, "image");
        tallyRows(byUrl, discussion as never, "imageUrl");
      }),
    );
  }

  await Promise.all(jobs);

  const counts = new Map<string, UsageCount>();
  for (const a of assets) {
    const count =
      a.kind === "VIDEO"
        ? a.bunnyVideoId
          ? (byVideo.get(a.bunnyVideoId) ?? 0)
          : 0
        : a.url
          ? (byUrl.get(a.url) ?? 0)
          : 0;
    counts.set(a.id, { count, complete: a.kind !== "IMAGE" });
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
 * trên năm cột mà một tệp âm thanh có thể xuất hiện.
 *
 * IMAGE cố ý vắng mặt ở đây KỂ CẢ SAU PHA B: `countUsage` đã đếm được ảnh từ 8
 * cột SQL, nhưng thân bài học (block JSON trên R2) thì chưa — nên "chưa dùng" cho
 * ảnh vẫn là lời nói dối cho tới khi pha C có index + cầu chì `bodyIndexedAt`.
 * Nơi gọi phải tự loại ảnh ra.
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
