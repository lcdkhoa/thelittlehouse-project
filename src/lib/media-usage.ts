import "server-only";
import { mediaUsageKey } from "@/lib/media-usage-key";
import { prisma } from "@/lib/prisma";

export interface UsageAsset {
  id: string;
  kind: "VIDEO" | "AUDIO" | "IMAGE";
  bunnyVideoId: string | null;
  url: string | null;
}

export interface UsageRef {
  kind: "lesson" | "course" | "bank" | "avatar";
  lessonId?: string;
  lessonTitle?: string;
  courseId?: string;
  courseSlug?: string;
  /** Nhãn DỮ LIỆU: tên bài học / tên khoá học / đầu câu hỏi ngân hàng. */
  label: string;
  /**
   * Nhãn i18n cho ref KHÔNG mang dữ liệu người dùng (hiện chỉ ảnh đại diện).
   * Client ưu tiên key này; `label` là bản dự phòng cho bề mặt server (thông báo
   * của cron purge, nơi không biết locale của người nhận).
   */
  labelKey?: string;
}

/** Người đang hỏi — quyết định được liệt kê những nơi nào. */
export interface UsageViewer {
  userId: string;
  isAdmin: boolean;
}

export interface UsageListing {
  /** Những nơi người hỏi ĐƯỢC PHÉP xem. */
  refs: UsageRef[];
  /**
   * Những nơi có tham chiếu nhưng người hỏi không được xem ⇒ UI nói "và n nơi
   * khác". Vẫn ĐẾM đủ (con số phục vụ an toàn khi xoá), chỉ giới hạn phần LIỆT KÊ.
   */
  hiddenCount: number;
}

export interface UsageCount {
  /** Số dòng SQL đang trỏ vào tài nguyên này — trên MỌI cột đọc được. */
  count: number;
  /**
   * Đã soi hết mọi nơi chưa (bất biến #5, spec §3). Từ PHA C đây là **cầu chì
   * thật** (`bodyIndexComplete`), không còn là hằng theo kind như pha B: còn bài
   * học `bodyIndexedAt = null` hoặc câu hỏi ngân hàng `indexedAt = null` trong
   * phạm vi đang hỏi ⇒ `false`.
   *
   * Áp cho MỌI loại, không riêng ảnh: một URL audio/video dán vào khối
   * `videoEmbed` của thân bài cũng là tham chiếu mà SQL không đọc được, nên khai
   * "đã soi hết" cho chúng khi chưa index cũng là nói dối.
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
 * Cầu chì của bất biến #5 (spec §3): đã soi hết mọi nơi CHƯA?
 *
 * Còn bất kỳ bài học (thân bài trên R2) hoặc câu hỏi ngân hàng (media trong
 * JSONB) chưa được đánh index trong phạm vi này ⇒ `false` ⇒ nền tảng KHÔNG được
 * phép nói "Chưa dùng". Bài học và câu hỏi tạo MỚI được đóng dấu ngay lúc tạo,
 * nên sau khi backfill chạy xong cầu chì này đóng và ở yên đó — nếu không, mỗi
 * bài học mới sẽ mở lại cầu chì cho cả thư viện.
 *
 * `ownerId = null` ⇒ phạm vi TOÀN HỆ THỐNG (admin). Phạm vi owner cố ý KHÔNG
 * phủ được ref chéo chủ sở hữu (restore copy `mediaUrl` nguyên văn) — chỉ
 * backfill mới đóng được lỗ đó; xem §10 của spec.
 */
export async function bodyIndexComplete(ownerId: string | null): Promise<boolean> {
  const [lessons, bank] = await Promise.all([
    prisma.lesson.count({
      where: ownerId
        ? { bodyIndexedAt: null, module: { course: { ownerId } } }
        : { bodyIndexedAt: null },
    }),
    prisma.bankQuestion.count({
      where: ownerId ? { indexedAt: null, ownerId } : { indexedAt: null },
    }),
  ]);
  return lessons === 0 && bank === 0;
}

/**
 * Bao nhiêu nơi đang tham chiếu mỗi tài nguyên. Tính LIVE từ các cột tham chiếu —
 * không bao giờ là số đếm lưu sẵn (spec §3): số đếm lệch ở đúng chỗ chết người là
 * số 0 sai ⇒ purge mất ảnh.
 *
 * Nguyên tắc chọn cột (spec §6): **đếm MỌI cột SQL có thể chứa URL**, không loại
 * trừ bằng suy đoán "đường UI đó không tới được". Thêm một query song song tốn vài
 * ms; bỏ sót một cột thì mất ảnh của giáo viên. Từ pha C cộng thêm ref từ
 * `MediaBodyRef` — những nơi SQL không đọc được (thân bài học, media trong JSONB).
 *
 * `scope.ownerId` chỉ quyết định CẦU CHÌ (`complete`), không lọc con số đếm: số
 * đếm phục vụ an toàn khi xoá nên luôn tính trên toàn bộ dữ liệu.
 *
 * Hàm này đặt entry cho MỌI asset truyền vào — nơi gọi không phải đoán nghĩa của
 * một khoá vắng mặt.
 */
export async function countUsage(
  assets: UsageAsset[],
  scope: { ownerId: string | null } = { ownerId: null },
): Promise<Map<string, UsageCount>> {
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

  // Khoá index của từng asset (spec §7). VIDEO Bunny không có `url` nên không có
  // khoá — một video Bunny không bao giờ nằm trong thân bài dưới dạng URL của
  // chính nó. Khoá phải CHUẨN HOÁ: asset lưu `secure_url`, còn ref trong thân bài
  // có thể mang URL kèm transformation; tra bằng url thô là trượt, và trượt ở đây
  // nghĩa là báo "Chưa dùng" cho một ảnh đang dùng.
  const keyByAsset = new Map<string, string>();
  for (const a of assets) {
    const k = mediaUsageKey(a.url);
    if (k) keyByAsset.set(a.id, k);
  }
  const refKeys = [...new Set(keyByAsset.values())];
  const byKey = new Map<string, number>();

  if (refKeys.length) {
    jobs.push(
      prisma.mediaBodyRef
        .groupBy({
          by: ["usageKey"],
          where: { usageKey: { in: refKeys } },
          _count: { _all: true },
        })
        .then((rows) => tallyRows(byKey, rows as never, "usageKey")),
    );
  }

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

  const [, complete] = await Promise.all([Promise.all(jobs), bodyIndexComplete(scope.ownerId)]);

  const counts = new Map<string, UsageCount>();
  for (const a of assets) {
    const sqlCount =
      a.kind === "VIDEO"
        ? a.bunnyVideoId
          ? (byVideo.get(a.bunnyVideoId) ?? 0)
          : 0
        : a.url
          ? (byUrl.get(a.url) ?? 0)
          : 0;
    const key = keyByAsset.get(a.id);
    // Ref từ index CỘNG THÊM vào con số SQL, không thay thế: hai tập rời nhau
    // theo thiết kế — `collectQuestionMediaUrls` cố ý bỏ `mediaUrl` cấp câu
    // hỏi/option vì pha B đã đếm chúng từ cột SQL (chống đếm đôi).
    const refCount = key ? (byKey.get(key) ?? 0) : 0;
    counts.set(a.id, { count: sqlCount + refCount, complete });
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
 * IMAGE CÓ MẶT TỪ PHA C: 8 cột SQL ở đây, cộng với `bodyRefs: { none: {} }` phía
 * nơi gọi cho phần thân bài. Hai vế phải đi CÙNG NHAU — chỉ một vế là lọc nói
 * dối. `notIn` của tập ảnh vẫn là điểm cần ĐO LẠI nếu số ảnh làm cover/bg/media
 * câu hỏi vượt ~2000 (spec §10), khi đó chuyển sang `NOT EXISTS` raw.
 */
export async function usedMediaKeys(want: {
  video: boolean;
  audio: boolean;
  image?: boolean;
}): Promise<{
  videoIds: string[];
  audioUrls: string[];
  imageUrls: string[];
}> {
  const [videoRows, audioRows, imageRows] = await Promise.all([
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
    // TÁM cột của ảnh — phải khớp ĐÚNG tập cột `countUsage` soi cho IMAGE, nếu
    // không con số đếm và bộ lọc "chưa dùng" sẽ nói khác nhau.
    want.image
      ? Promise.all([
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
          prisma.course.findMany({
            where: { coverImage: { not: null } },
            select: { coverImage: true },
            distinct: ["coverImage"],
          }),
          prisma.course.findMany({
            where: { bgImage: { not: null } },
            select: { bgImage: true },
            distinct: ["bgImage"],
          }),
          prisma.user.findMany({
            where: { image: { not: null } },
            select: { image: true },
            distinct: ["image"],
          }),
          prisma.discussionMessage.findMany({
            where: { imageUrl: { not: null } },
            select: { imageUrl: true },
            distinct: ["imageUrl"],
          }),
        ])
      : Promise.resolve([]),
  ]);

  /** Gom giá trị không-null của mọi cột trong một nhóm kết quả findMany. */
  const collect = (groups: unknown): Set<string> => {
    const out = new Set<string>();
    for (const rows of groups as Array<Array<Record<string, string | null>>>) {
      for (const r of rows) {
        for (const value of Object.values(r)) if (value) out.add(value);
      }
    }
    return out;
  };

  return {
    videoIds: (videoRows as Array<{ bunnyVideoId: string | null }>)
      .map((r) => r.bunnyVideoId)
      .filter((v): v is string => !!v),
    audioUrls: [...collect(audioRows)],
    imageUrls: [...collect(imageRows)],
  };
}

type LessonShape = {
  id: string;
  title: string;
  module?: { course?: { id: string; slug: string } | null } | null;
};

const LESSON_SELECT = {
  id: true,
  title: true,
  module: { select: { course: { select: { id: true, slug: true } } } },
} as const;

/** Một nơi có thể liệt kê, kèm căn cứ để xét quyền xem. */
interface Candidate {
  /** Khoá dedup — hai dòng SQL cùng trỏ vào một bài học chỉ ra một ref. */
  key: string;
  ref: UsageRef;
  /** Quyền xem quyết định bởi khoá học này (bài học / ảnh bìa / ảnh nền). */
  courseId?: string | null;
  /** Quyền xem quyết định bởi chính người này (ngân hàng câu hỏi, ảnh đại diện). */
  userId?: string | null;
}

function lessonCandidate(l: LessonShape): Candidate {
  const courseId = l.module?.course?.id;
  return {
    key: `lesson:${l.id}`,
    courseId: courseId ?? null,
    ref: {
      kind: "lesson",
      lessonId: l.id,
      lessonTitle: l.title,
      courseId,
      courseSlug: l.module?.course?.slug,
      label: l.title,
    },
  };
}

/**
 * Lọc danh sách theo quyền XEM của người hỏi (bịt lỗ rò #6: `findUsage` cũ trả
 * tên bài học + slug khoá học cho bất kỳ ai xem được asset, mà ref chéo chủ sở
 * hữu là có thật — `course-backup-restore` copy `mediaUrl` nguyên văn).
 */
async function gateCandidates(candidates: Candidate[], viewer: UsageViewer): Promise<UsageListing> {
  const unique = new Map<string, Candidate>();
  for (const c of candidates) if (!unique.has(c.key)) unique.set(c.key, c);
  const list = [...unique.values()];

  if (viewer.isAdmin) return { refs: list.map((c) => c.ref), hiddenCount: 0 };

  const courseIds = [...new Set(list.map((c) => c.courseId).filter((v): v is string => !!v))];
  const visibleCourses = new Set<string>(
    courseIds.length
      ? (
          await prisma.course.findMany({
            where: {
              id: { in: courseIds },
              // Chủ khoá học HOẶC co-teacher ĐÃ NHẬN LỜI — đúng tập người được xem
              // nội dung khoá học đó ở /teach.
              OR: [
                { ownerId: viewer.userId },
                { teachers: { some: { userId: viewer.userId, status: "ACCEPTED" } } },
              ],
            },
            select: { id: true },
          })
        ).map((c) => c.id)
      : [],
  );

  const refs: UsageRef[] = [];
  let hiddenCount = 0;
  for (const c of list) {
    // Không có căn cứ nào (bài học mồ côi, không có khoá học) ⇒ ẩn: chưa chứng
    // minh được quyền thì không nói ra.
    const visible = c.courseId
      ? visibleCourses.has(c.courseId)
      : c.userId
        ? c.userId === viewer.userId
        : false;
    if (visible) refs.push(c.ref);
    else hiddenCount += 1;
  }
  return { refs, hiddenCount };
}

/**
 * Những nơi cụ thể đang dùng một tài nguyên (khung chi tiết + câu 409 + báo lỗ
 * khi purge).
 *
 * VIDEO khớp theo `bunnyVideoId`; AUDIO/IMAGE khớp theo `url` trên mọi bề mặt
 * liệt kê được: bài học (`audioUrl`), bài học qua media câu hỏi (`quiz.lesson`),
 * khoá học (ảnh bìa / ảnh nền), ngân hàng câu hỏi, ảnh đại diện.
 *
 * `DiscussionMessage.imageUrl` cố ý CHỈ ĐẾM, không liệt kê cho ai — kể cả admin:
 * nó là nội dung của người khác và giáo viên không có bề mặt nào để sửa nó. Nó
 * chỉ cộng vào `hiddenCount` để con số hiện ra không nhỏ hơn sự thật.
 */
export async function findUsage(asset: UsageAsset, viewer: UsageViewer): Promise<UsageListing> {
  if (asset.kind === "VIDEO") {
    if (!asset.bunnyVideoId) return { refs: [], hiddenCount: 0 };
    const lessons = (await prisma.lesson.findMany({
      where: { bunnyVideoId: asset.bunnyVideoId },
      select: LESSON_SELECT,
    })) as LessonShape[];
    return gateCandidates(lessons.map(lessonCandidate), viewer);
  }

  const url = asset.url;
  if (!url) return { refs: [], hiddenCount: 0 };
  // Khoá index — CÙNG hàm chuẩn hoá mà `syncBodyMediaRefs` dùng để ghi. Hai bên
  // lệch khoá thì `findUsage` im lặng bỏ sót đúng những nơi chỉ index mới biết.
  const key = mediaUsageKey(url);

  const [
    lessons,
    questions,
    questionOptions,
    bankQuestions,
    bankOptions,
    courses,
    avatars,
    discussions,
    bodyRefs,
  ] = await Promise.all([
    prisma.lesson.findMany({ where: { audioUrl: url }, select: LESSON_SELECT }),
    prisma.question.findMany({
      where: { mediaUrl: url },
      select: { id: true, quiz: { select: { lesson: { select: LESSON_SELECT } } } },
    }),
    prisma.questionOption.findMany({
      where: { mediaUrl: url },
      select: {
        id: true,
        question: { select: { quiz: { select: { lesson: { select: LESSON_SELECT } } } } },
      },
    }),
    prisma.bankQuestion.findMany({
      where: { mediaUrl: url },
      select: { id: true, prompt: true, ownerId: true },
    }),
    prisma.bankQuestionOption.findMany({
      where: { mediaUrl: url },
      select: { bankQuestion: { select: { id: true, prompt: true, ownerId: true } } },
    }),
    prisma.course.findMany({
      where: { OR: [{ coverImage: url }, { bgImage: url }] },
      select: { id: true, slug: true, title: true },
    }),
    prisma.user.findMany({ where: { image: url }, select: { id: true } }),
    prisma.discussionMessage.count({ where: { imageUrl: url } }),
    // Ref ở chỗ SQL không đọc được (spec §7): thân bài học và media trong JSONB.
    key
      ? prisma.mediaBodyRef.findMany({
          where: { usageKey: key },
          select: {
            lessonId: true,
            bankQuestionId: true,
            lesson: { select: LESSON_SELECT },
            bankQuestion: { select: { id: true, prompt: true, ownerId: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const candidates: Candidate[] = [];
  for (const l of lessons as LessonShape[]) candidates.push(lessonCandidate(l));
  for (const q of questions as Array<{ quiz?: { lesson?: LessonShape | null } | null }>) {
    if (q.quiz?.lesson) candidates.push(lessonCandidate(q.quiz.lesson));
  }
  for (const qo of questionOptions as Array<{
    question?: { quiz?: { lesson?: LessonShape | null } | null } | null;
  }>) {
    if (qo.question?.quiz?.lesson) candidates.push(lessonCandidate(qo.question.quiz.lesson));
  }

  type BankShape = { id: string; prompt: string; ownerId: string };
  const bankRows: BankShape[] = [
    ...(bankQuestions as BankShape[]),
    ...(bankOptions as Array<{ bankQuestion?: BankShape | null }>)
      .map((o) => o.bankQuestion)
      .filter((b): b is BankShape => !!b),
  ];
  for (const b of bankRows) {
    candidates.push({
      key: `bank:${b.id}`,
      userId: b.ownerId,
      // Cắt prompt: nhãn nằm trong một dòng danh sách, không phải một đoạn văn.
      ref: { kind: "bank", label: b.prompt.slice(0, 80) },
    });
  }
  for (const c of courses as Array<{ id: string; slug: string; title: string }>) {
    candidates.push({
      key: `course:${c.id}`,
      courseId: c.id,
      ref: { kind: "course", courseId: c.id, courseSlug: c.slug, label: c.title },
    });
  }
  for (const u of avatars as Array<{ id: string }>) {
    candidates.push({
      key: `avatar:${u.id}`,
      userId: u.id,
      ref: { kind: "avatar", label: "Ảnh đại diện", labelKey: "teach.media.usageAvatar" },
    });
  }

  // Ứng viên từ INDEX. Đi qua ĐÚNG `gateCandidates` như mọi nguồn khác — index
  // không được là cửa sau đi vòng qua cổng quyền (lỗ #6, spec §6). Dedup theo
  // `key` nên một bài học vừa có ref SQL vừa có ref index chỉ hiện MỘT lần.
  for (const r of bodyRefs as Array<{
    lesson?: LessonShape | null;
    bankQuestion?: { id: string; prompt: string; ownerId: string } | null;
  }>) {
    if (r.lesson) candidates.push(lessonCandidate(r.lesson));
    else if (r.bankQuestion) {
      candidates.push({
        key: `bank:${r.bankQuestion.id}`,
        userId: r.bankQuestion.ownerId,
        ref: { kind: "bank", label: r.bankQuestion.prompt.slice(0, 80) },
      });
    }
  }

  const gated = await gateCandidates(candidates, viewer);
  return { refs: gated.refs, hiddenCount: gated.hiddenCount + (discussions as number) };
}
