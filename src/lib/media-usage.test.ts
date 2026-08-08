import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { countUsage, findUsage, usedMediaKeys } from "./media-usage";

beforeEach(() => {
  resetPrismaMock();
  // Mặc định của MỌI test: cầu chì đã đóng và index không có ref nào. Test nào
  // muốn cầu chì mở thì tự ghi đè — xem khối "index thân bài" bên dưới.
  mockIndexComplete();
});

/**
 * Cầu chì của bất biến #5 (pha C): `countUsage` gọi `bodyIndexComplete`, tức hai
 * `count` + một `mediaBodyRef.groupBy`. `prismaMock` là proxy lười — model chưa
 * mock trả `undefined`, KHÔNG trả `[]` — nên đây là default BẮT BUỘC, không phải
 * trang trí. Mặc định: đã index hết (`complete: true`), không ref nào từ index.
 */
function mockIndexComplete() {
  prismaMock.mediaBodyRef.groupBy.mockResolvedValue([]);
  prismaMock.lesson.count.mockResolvedValue(0);
  prismaMock.bankQuestion.count.mockResolvedValue(0);
}

/** Năm cột của audio — mock hết để không nhánh nào nổ vì một model chưa mock. */
function mockNoAudioRefs() {
  mockIndexComplete();
  prismaMock.lesson.groupBy.mockResolvedValue([]);
  prismaMock.question.groupBy.mockResolvedValue([]);
  prismaMock.questionOption.groupBy.mockResolvedValue([]);
  prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
  prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
}

/** Tám cột của ảnh (course.groupBy được gọi hai lần: coverImage rồi bgImage). */
function mockNoImageRefs() {
  mockIndexComplete();
  prismaMock.question.groupBy.mockResolvedValue([]);
  prismaMock.questionOption.groupBy.mockResolvedValue([]);
  prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
  prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
  prismaMock.course.groupBy.mockResolvedValue([]);
  prismaMock.user.groupBy.mockResolvedValue([]);
  prismaMock.discussionMessage.groupBy.mockResolvedValue([]);
}

describe("countUsage", () => {
  it("counts a video by matching lessons on bunnyVideoId", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([{ bunnyVideoId: "g", _count: { _all: 3 } }]);
    const map = await countUsage([{ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null }]);
    expect(map.get("m1")).toEqual({ count: 3, complete: true });
  });

  it("reports zero for a video no lesson references", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([]);
    const map = await countUsage([{ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null }]);
    expect(map.get("m1")).toEqual({ count: 0, complete: true });
  });

  it("sums an audio across lesson + question + bank references", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([{ audioUrl: "u", _count: { _all: 1 } }]);
    prismaMock.question.groupBy.mockResolvedValue([{ mediaUrl: "u", _count: { _all: 2 } }]);
    prismaMock.questionOption.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
    const map = await countUsage([{ id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "u" }]);
    expect(map.get("a1")).toEqual({ count: 3, complete: true });
  });

  it("đếm ảnh trên CẢ TÁM cột SQL — bỏ sót một cột là số 0 sai ⇒ mất ảnh", async () => {
    prismaMock.question.groupBy.mockResolvedValue([{ mediaUrl: "i.png", _count: { _all: 1 } }]);
    prismaMock.questionOption.groupBy.mockResolvedValue([
      { mediaUrl: "i.png", _count: { _all: 1 } },
    ]);
    prismaMock.bankQuestion.groupBy.mockResolvedValue([{ mediaUrl: "i.png", _count: { _all: 1 } }]);
    prismaMock.bankQuestionOption.groupBy.mockResolvedValue([
      { mediaUrl: "i.png", _count: { _all: 1 } },
    ]);
    // `course.groupBy` được gọi HAI lần (coverImage rồi bgImage), theo đúng thứ tự
    // trong Promise.all.
    prismaMock.course.groupBy
      .mockResolvedValueOnce([{ coverImage: "i.png", _count: { _all: 1 } }])
      .mockResolvedValueOnce([{ bgImage: "i.png", _count: { _all: 1 } }]);
    prismaMock.user.groupBy.mockResolvedValue([{ image: "i.png", _count: { _all: 1 } }]);
    prismaMock.discussionMessage.groupBy.mockResolvedValue([
      { imageUrl: "i.png", _count: { _all: 1 } },
    ]);

    const map = await countUsage([{ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" }]);
    // `complete: true` ở đây là do CẦU CHÌ đã đóng (mặc định của beforeEach), chứ
    // không phải do kind — pha C đã bỏ hằng `kind !== "IMAGE"`.
    expect(map.get("i1")).toEqual({ count: 8, complete: true });
  });

  /**
   * ĐỔI CÓ CHỦ Ý ở pha C. Trước đây chốt này nói "ảnh KHÔNG BAO GIỜ complete" —
   * đúng với pha B, khi `complete` là hằng `kind !== "IMAGE"`. Từ pha C câu trả
   * lời không còn phụ thuộc kind mà phụ thuộc CẦU CHÌ: chưa index xong ⇒ false;
   * index xong ⇒ true, kể cả với ảnh. Đó chính là thứ pha C tồn tại để làm.
   */
  it("ảnh: complete quyết định bởi CẦU CHÌ chứ không phải kind (đảo hằng của pha B)", async () => {
    mockNoImageRefs();
    prismaMock.lesson.count.mockResolvedValue(1); // còn bài học chưa index
    const open = await countUsage([{ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" }]);
    // count 0 + complete false ⇒ UI nói "Không xác định", KHÔNG nói "Chưa dùng".
    expect(open.get("i1")).toEqual({ count: 0, complete: false });

    prismaMock.lesson.count.mockResolvedValue(0); // đã index hết
    const closed = await countUsage([
      { id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" },
    ]);
    expect(closed.get("i1")).toEqual({ count: 0, complete: true });
  });

  it("không đụng cột ảnh khi chỉ có audio — audio giữ đúng 5 cột như usedMediaKeys", async () => {
    mockNoAudioRefs();
    prismaMock.lesson.groupBy.mockResolvedValue([{ audioUrl: "a.mp3", _count: { _all: 1 } }]);
    const map = await countUsage([{ id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "a.mp3" }]);
    expect(map.get("a1")).toEqual({ count: 1, complete: true });
    expect(prismaMock.course.groupBy).not.toHaveBeenCalled();
    expect(prismaMock.user.groupBy).not.toHaveBeenCalled();
    expect(prismaMock.discussionMessage.groupBy).not.toHaveBeenCalled();
  });

  it("reports zero for an audio no reference matches, ignoring null-key rows", async () => {
    // A groupBy can return a row whose grouped column is null — it must be
    // skipped (the `if (key)` guard), not counted against the asset.
    prismaMock.lesson.groupBy.mockResolvedValue([{ audioUrl: null, _count: { _all: 9 } }]);
    prismaMock.question.groupBy.mockResolvedValue([]);
    prismaMock.questionOption.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
    const map = await countUsage([{ id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "u" }]);
    expect(map.get("a1")).toEqual({ count: 0, complete: true });
  });

  it("đặt entry cho MỌI asset, kể cả cái không có khoá nào để đếm", async () => {
    const map = await countUsage([{ id: "v1", kind: "VIDEO", bunnyVideoId: null, url: null }]);
    expect(map.get("v1")).toEqual({ count: 0, complete: true });
    expect(prismaMock.lesson.groupBy).not.toHaveBeenCalled();
  });
});

// ── Index thân bài học + cầu chì thật (spec 2026-08-08 §7, pha C) ────────────
describe("countUsage — index thân bài", () => {
  const CLOUDINARY = "https://res.cloudinary.com/d/image/upload/v1/courses/a.png";

  it("cộng ref từ MediaBodyRef vào con số đếm", async () => {
    mockNoImageRefs();
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([
      { usageKey: "courses/a", _count: { _all: 2 } },
    ]);
    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: CLOUDINARY },
    ]);
    expect(map.get("m1")).toEqual({ count: 2, complete: true });
  });

  /**
   * KỊCH BẢN CHỈ PHA C MỚI CÓ, và là lý do cả pha này tồn tại.
   *
   * Một ảnh CHỈ được nhúng trong thân bài học — không nằm ở bất kỳ cột SQL nào —
   * thì tới hết pha B vẫn đếm ra 0. Số 0 đó cho phép nó vào thùng rác rồi bị
   * purge, trong khi bài học vẫn trỏ vào nó. Từ pha C số đếm > 0, và đó chính là
   * đầu vào mà `assets/[id]/route.ts` dùng để trả 409 IN_USE.
   */
  it("ảnh CHỈ nằm trong thân bài (không ở cột SQL nào) ⇒ count > 0 ⇒ đủ để chốt 409 chặn", async () => {
    mockNoImageRefs(); // TẤT CẢ tám cột SQL đều rỗng
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([
      { usageKey: "courses/a", _count: { _all: 1 } },
    ]);

    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: CLOUDINARY },
    ]);

    expect(map.get("m1")?.count).toBe(1);
    expect(map.get("m1")!.count > 0).toBe(true);
  });

  it("ref index CỘNG THÊM vào số đếm SQL — hai tập rời nhau theo thiết kế", async () => {
    mockNoImageRefs();
    prismaMock.question.groupBy.mockResolvedValue([{ mediaUrl: CLOUDINARY, _count: { _all: 1 } }]);
    prismaMock.mediaBodyRef.groupBy.mockResolvedValue([
      { usageKey: "courses/a", _count: { _all: 2 } },
    ]);
    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: CLOUDINARY },
    ]);
    expect(map.get("m1")?.count).toBe(3);
  });

  it("`complete` là CẦU CHÌ THẬT, không còn là hằng theo kind: còn bài học chưa index ⇒ false", async () => {
    mockNoImageRefs();
    prismaMock.lesson.count.mockResolvedValue(3);
    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" },
    ]);
    expect(map.get("m1")).toEqual({ count: 0, complete: false });
  });

  it("cầu chì mở + có ref SQL ⇒ VẪN giữ con số (nhãn 'Ít nhất n nơi', không rơi về Không xác định)", async () => {
    mockNoImageRefs();
    prismaMock.question.groupBy.mockResolvedValue([
      { mediaUrl: "https://cdn/a.png", _count: { _all: 2 } },
    ]);
    prismaMock.lesson.count.mockResolvedValue(1);
    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" },
    ]);
    expect(map.get("m1")).toEqual({ count: 2, complete: false });
  });

  it("câu hỏi ngân hàng chưa index cũng mở cầu chì — JSONB của nó cũng là chỗ SQL không đọc được", async () => {
    mockNoImageRefs();
    prismaMock.bankQuestion.count.mockResolvedValue(2);
    const map = await countUsage([
      { id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" },
    ]);
    expect(map.get("m1")?.complete).toBe(false);
  });

  it("cầu chì áp cho MỌI loại, không riêng ảnh: audio dán vào videoEmbed cũng là ref trong thân bài", async () => {
    mockNoAudioRefs();
    prismaMock.lesson.count.mockResolvedValue(1);
    const map = await countUsage([
      { id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "https://cdn/a.mp3" },
    ]);
    expect(map.get("a1")?.complete).toBe(false);
  });

  it("khoá tra ref là khoá CHUẨN HOÁ, không phải url thô", async () => {
    // Asset lưu secure_url; ref trong thân bài có thể mang URL kèm transformation.
    // Tra bằng url thô là trượt — và trượt ở đây nghĩa là báo "Chưa dùng" cho ảnh
    // đang dùng.
    mockNoImageRefs();
    await countUsage([{ id: "m1", kind: "IMAGE", bunnyVideoId: null, url: CLOUDINARY }]);
    expect(prismaMock.mediaBodyRef.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { usageKey: { in: ["courses/a"] } } }),
    );
  });

  it("scope theo owner: chỉ soi bài học của khoá học người đó sở hữu", async () => {
    mockNoImageRefs();
    await countUsage([{ id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" }], {
      ownerId: "u1",
    });
    expect(prismaMock.lesson.count).toHaveBeenCalledWith({
      where: { bodyIndexedAt: null, module: { course: { ownerId: "u1" } } },
    });
    expect(prismaMock.bankQuestion.count).toHaveBeenCalledWith({
      where: { indexedAt: null, ownerId: "u1" },
    });
  });

  it("ownerId null = phạm vi TOÀN HỆ THỐNG (admin)", async () => {
    mockNoImageRefs();
    await countUsage([{ id: "m1", kind: "IMAGE", bunnyVideoId: null, url: "https://cdn/a.png" }], {
      ownerId: null,
    });
    expect(prismaMock.lesson.count).toHaveBeenCalledWith({ where: { bodyIndexedAt: null } });
  });

  it("VIDEO Bunny (url null) không có khoá index ⇒ không hỏi bảng ref", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([]);
    await countUsage([{ id: "v1", kind: "VIDEO", bunnyVideoId: "g", url: null }]);
    expect(prismaMock.mediaBodyRef.groupBy).not.toHaveBeenCalled();
  });
});

const OWNER = { userId: "u1", isAdmin: false };
const ADMIN = { userId: "adm", isAdmin: true };
const VIDEO_ASSET = { id: "m1", kind: "VIDEO" as const, bunnyVideoId: "g", url: null };
const IMAGE_ASSET = { id: "i1", kind: "IMAGE" as const, bunnyVideoId: null, url: "i.png" };

/** Không nhánh nào của findUsage được phép nổ vì một model chưa được mock. */
function mockNoRefs() {
  prismaMock.lesson.findMany.mockResolvedValue([]);
  prismaMock.question.findMany.mockResolvedValue([]);
  prismaMock.questionOption.findMany.mockResolvedValue([]);
  prismaMock.bankQuestion.findMany.mockResolvedValue([]);
  prismaMock.bankQuestionOption.findMany.mockResolvedValue([]);
  prismaMock.course.findMany.mockResolvedValue([]);
  prismaMock.user.findMany.mockResolvedValue([]);
  prismaMock.discussionMessage.count.mockResolvedValue(0);
  // Pha C: findUsage hỏi thêm bảng index. Proxy lười trả `undefined`, không `[]`.
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
}

describe("findUsage", () => {
  beforeEach(mockNoRefs);

  it("liệt kê bài học của video khi người hỏi dạy khoá đó", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", title: "Lesson 1", module: { course: { id: "c1", slug: "s1" } } },
    ]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
    const { refs, hiddenCount } = await findUsage(VIDEO_ASSET, OWNER);
    expect(refs).toEqual([
      {
        kind: "lesson",
        lessonId: "l1",
        lessonTitle: "Lesson 1",
        courseId: "c1",
        courseSlug: "s1",
        label: "Lesson 1",
      },
    ]);
    expect(hiddenCount).toBe(0);
  });

  it("KHÔNG lộ bài học của khoá học người hỏi không dạy — gộp vào 'n nơi khác'", async () => {
    // Bug #6: ref chéo chủ sở hữu là có thật (restore copy `mediaUrl` nguyên văn),
    // và findUsage cũ trả tên bài học + slug khoá học cho bất kỳ ai xem được asset.
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l9", title: "Bí mật của người khác", module: { course: { id: "cX", slug: "sx" } } },
    ]);
    prismaMock.course.findMany.mockResolvedValue([]); // cX không thuộc quyền u1
    const { refs, hiddenCount } = await findUsage(VIDEO_ASSET, OWNER);
    expect(refs).toEqual([]);
    expect(hiddenCount).toBe(1);
  });

  it("admin thấy hết, không có nơi nào bị ẩn", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l9", title: "L9", module: { course: { id: "cX", slug: "sx" } } },
    ]);
    const { refs, hiddenCount } = await findUsage(VIDEO_ASSET, ADMIN);
    expect(refs).toHaveLength(1);
    expect(hiddenCount).toBe(0);
    // Admin bỏ qua hẳn truy vấn quyền.
    expect(prismaMock.course.findMany).not.toHaveBeenCalled();
  });

  it("co-teacher ACCEPTED được tính là xem được (truy vấn nêu đúng điều kiện)", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", title: "L1", module: { course: { id: "c1", slug: "s1" } } },
    ]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
    await findUsage(VIDEO_ASSET, OWNER);
    expect(prismaMock.course.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["c1"] },
        OR: [{ ownerId: "u1" }, { teachers: { some: { userId: "u1", status: "ACCEPTED" } } }],
      },
      select: { id: true },
    });
  });

  it("audio khớp theo audioUrl và vẫn qua cổng quyền", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l2", title: "Audio lesson", module: { course: { id: "c2", slug: "s2" } } },
    ]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c2" }]);
    const { refs } = await findUsage(
      { id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "u" },
      OWNER,
    );
    expect(prismaMock.lesson.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { audioUrl: "u" } }),
    );
    expect(refs[0]).toMatchObject({ lessonId: "l2", courseSlug: "s2" });
  });

  it("ảnh: gom bài học + khoá học + ngân hàng + avatar, dedup bài học trùng", async () => {
    // Cùng một bài học vừa dùng ảnh ở câu hỏi vừa ở đáp án ⇒ chỉ một ref.
    const lesson = { id: "l1", title: "L1", module: { course: { id: "c1", slug: "s1" } } };
    prismaMock.question.findMany.mockResolvedValue([{ id: "q1", quiz: { lesson } }]);
    prismaMock.questionOption.findMany.mockResolvedValue([
      { id: "qo1", question: { quiz: { lesson } } },
    ]);
    prismaMock.course.findMany
      .mockResolvedValueOnce([{ id: "c2", slug: "s2", title: "Khoá 2" }]) // cover/bg
      .mockResolvedValueOnce([{ id: "c1" }, { id: "c2" }]); // truy vấn quyền
    prismaMock.bankQuestion.findMany.mockResolvedValue([
      { id: "b1", prompt: "Câu hỏi ngân hàng", ownerId: "u1" },
    ]);
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1" }]);

    const { refs, hiddenCount } = await findUsage(IMAGE_ASSET, OWNER);
    expect(refs.map((r) => r.kind).sort()).toEqual(["avatar", "bank", "course", "lesson"]);
    expect(refs.filter((r) => r.kind === "lesson")).toHaveLength(1); // dedup
    expect(refs.find((r) => r.kind === "avatar")).toMatchObject({
      labelKey: "teach.media.usageAvatar",
    });
    expect(refs.find((r) => r.kind === "course")).toMatchObject({
      courseId: "c2",
      label: "Khoá 2",
    });
    expect(hiddenCount).toBe(0);
  });

  it("ảnh dùng làm avatar của NGƯỜI KHÁC ⇒ chỉ đếm, không liệt kê", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "someone-else" }]);
    const { refs, hiddenCount } = await findUsage(IMAGE_ASSET, OWNER);
    expect(refs).toEqual([]);
    expect(hiddenCount).toBe(1);
  });

  it("tin nhắn thảo luận chỉ cộng vào 'n nơi khác', không bao giờ liệt kê", async () => {
    prismaMock.discussionMessage.count.mockResolvedValue(3);
    const { refs, hiddenCount } = await findUsage(IMAGE_ASSET, ADMIN);
    expect(refs).toEqual([]);
    expect(hiddenCount).toBe(3);
  });

  it("ngân hàng câu hỏi của người khác không lộ prompt", async () => {
    prismaMock.bankQuestion.findMany.mockResolvedValue([
      { id: "b9", prompt: "Đề thi mật", ownerId: "other" },
    ]);
    const { refs, hiddenCount } = await findUsage(IMAGE_ASSET, OWNER);
    expect(refs).toEqual([]);
    expect(hiddenCount).toBe(1);
  });

  it("đáp án ngân hàng gộp về chính câu hỏi ngân hàng đó (dedup)", async () => {
    const bank = { id: "b1", prompt: "Câu hỏi", ownerId: "u1" };
    prismaMock.bankQuestion.findMany.mockResolvedValue([bank]);
    prismaMock.bankQuestionOption.findMany.mockResolvedValue([{ bankQuestion: bank }]);
    const { refs } = await findUsage(IMAGE_ASSET, OWNER);
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({ kind: "bank", label: "Câu hỏi" });
  });

  it("bài học không có khoá học ⇒ ẩn với giáo viên, hiện với admin", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l3", title: "Orphan", module: null }]);
    const asTeacher = await findUsage(VIDEO_ASSET, OWNER);
    expect(asTeacher).toEqual({ refs: [], hiddenCount: 1 });
    const asAdmin = await findUsage(VIDEO_ASSET, ADMIN);
    expect(asAdmin.refs[0]).toMatchObject({ lessonId: "l3", courseId: undefined });
  });

  it("asset chưa có khoá tham chiếu ⇒ không truy vấn gì", async () => {
    const out = await findUsage({ id: "v1", kind: "VIDEO", bunnyVideoId: null, url: null }, OWNER);
    expect(out).toEqual({ refs: [], hiddenCount: 0 });
    expect(prismaMock.lesson.findMany).not.toHaveBeenCalled();
  });

  it("ảnh không có url ⇒ không truy vấn gì", async () => {
    const out = await findUsage({ id: "i2", kind: "IMAGE", bunnyVideoId: null, url: null }, OWNER);
    expect(out).toEqual({ refs: [], hiddenCount: 0 });
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
  });

  // ── Ref phát hiện qua index thân bài (spec 2026-08-08 §7, pha C) ──────────
  const L1 = { id: "l1", title: "Bài 1", module: { course: { id: "c1", slug: "s" } } };

  it("liệt kê bài học phát hiện qua MediaBodyRef, dùng CHUNG cổng quyền", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([
      { lessonId: "l1", bankQuestionId: null, lesson: L1, bankQuestion: null },
    ]);
    // `course.findMany` phục vụ HAI truy vấn khác nhau trong findUsage: lần 1 là
    // tra cover/bg, lần 2 là cổng quyền của `gateCandidates`. Mock chung một giá
    // trị sẽ đẻ ra một ref "course" giả — nên phải xếp theo thứ tự gọi.
    prismaMock.course.findMany
      .mockResolvedValueOnce([]) // cover/bg: ảnh này không làm ảnh bìa
      .mockResolvedValueOnce([{ id: "c1" }]); // gate: người hỏi dạy khoá c1

    const out = await findUsage(IMAGE_ASSET, OWNER);

    expect(out.refs).toEqual([
      expect.objectContaining({ kind: "lesson", lessonId: "l1", label: "Bài 1" }),
    ]);
    expect(out.hiddenCount).toBe(0);
  });

  it("ref ở khoá học người hỏi KHÔNG được xem ⇒ vào hiddenCount, KHÔNG lộ tên bài", async () => {
    // Bịt lỗ #6 phải áp cho cả nguồn mới: index không được là cửa sau đi vòng
    // qua `gateCandidates`.
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([
      {
        lessonId: "l9",
        bankQuestionId: null,
        lesson: { id: "l9", title: "Bí mật", module: { course: { id: "cX", slug: "x" } } },
        bankQuestion: null,
      },
    ]);
    prismaMock.course.findMany.mockResolvedValue([]); // không thấy khoá nào

    const out = await findUsage(IMAGE_ASSET, OWNER);

    expect(out.refs).toEqual([]);
    expect(out.hiddenCount).toBe(1);
    expect(JSON.stringify(out)).not.toContain("Bí mật");
  });

  it("một bài học vừa có ref SQL vừa có ref index ⇒ CHỈ liệt kê một lần", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([L1]);
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([
      { lessonId: "l1", bankQuestionId: null, lesson: L1, bankQuestion: null },
    ]);
    // Lần 1 = tra cover/bg, lần 2 = cổng quyền (xem ghi chú ở test trên).
    prismaMock.course.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "c1" }]);

    const out = await findUsage(
      { id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "a.mp3" },
      OWNER,
    );

    expect(out.refs).toHaveLength(1);
  });

  it("liệt kê câu hỏi ngân hàng phát hiện qua index, gate theo chủ sở hữu bank", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([
      {
        lessonId: null,
        bankQuestionId: "b1",
        lesson: null,
        bankQuestion: { id: "b1", prompt: "Câu hỏi A", ownerId: "u1" },
      },
    ]);

    const out = await findUsage(IMAGE_ASSET, OWNER);

    expect(out.refs).toEqual([{ kind: "bank", label: "Câu hỏi A" }]);
  });

  it("admin thấy hết ref index, không có cái nào bị ẩn", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([
      { lessonId: "l1", bankQuestionId: null, lesson: L1, bankQuestion: null },
    ]);

    const out = await findUsage(IMAGE_ASSET, ADMIN);

    expect(out.refs).toHaveLength(1);
    expect(out.hiddenCount).toBe(0);
  });

  it("tra index bằng khoá CHUẨN HOÁ, không phải url thô", async () => {
    await findUsage(
      {
        id: "i9",
        kind: "IMAGE",
        bunnyVideoId: null,
        url: "https://res.cloudinary.com/d/image/upload/v1/courses/a.png",
      },
      OWNER,
    );
    expect(prismaMock.mediaBodyRef.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { usageKey: "courses/a" } }),
    );
  });
});

describe("usedMediaKeys", () => {
  it("gom id video đang dùng, bỏ dòng null", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { bunnyVideoId: "g1" },
      { bunnyVideoId: null },
      { bunnyVideoId: "g2" },
    ]);
    const keys = await usedMediaKeys({ video: true, audio: false });
    expect(keys).toEqual({ videoIds: ["g1", "g2"], audioUrls: [], imageUrls: [] });
  });

  it("gộp url audio từ cả năm cột và khử trùng lặp", async () => {
    // Cùng một tệp có thể vừa là audio của bài học, vừa là media của câu hỏi —
    // đếm hai lần thì `notIn` phình vô ích, mà thiếu một cột thì tệp ĐANG dùng
    // lại lọt vào danh sách "chưa dùng".
    prismaMock.lesson.findMany.mockResolvedValue([{ audioUrl: "a.mp3" }]);
    prismaMock.question.findMany.mockResolvedValue([{ mediaUrl: "a.mp3" }]);
    prismaMock.questionOption.findMany.mockResolvedValue([{ mediaUrl: "b.mp3" }]);
    prismaMock.bankQuestion.findMany.mockResolvedValue([{ mediaUrl: null }]);
    prismaMock.bankQuestionOption.findMany.mockResolvedValue([{ mediaUrl: "c.mp3" }]);
    const keys = await usedMediaKeys({ video: false, audio: true });
    expect(keys.audioUrls.sort()).toEqual(["a.mp3", "b.mp3", "c.mp3"]);
    expect(keys.videoIds).toEqual([]);
  });

  it("không hỏi DB nhánh không cần — lọc theo VIDEO thì không truy vấn cột audio", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([{ bunnyVideoId: "g1" }]);
    await usedMediaKeys({ video: true, audio: false });
    expect(prismaMock.question.findMany).not.toHaveBeenCalled();
    expect(prismaMock.bankQuestionOption.findMany).not.toHaveBeenCalled();
  });

  it("không cần khoá nào thì không chạm DB", async () => {
    const keys = await usedMediaKeys({ video: false, audio: false });
    expect(keys).toEqual({ videoIds: [], audioUrls: [], imageUrls: [] });
    expect(prismaMock.lesson.findMany).not.toHaveBeenCalled();
  });

  // ── Nhánh ảnh, mở từ pha C (spec §7) ──────────────────────────────────────
  it("gom URL ảnh từ ĐỦ TÁM cột — phải khớp đúng tập cột countUsage soi cho IMAGE", async () => {
    prismaMock.question.findMany.mockResolvedValue([{ mediaUrl: "q.png" }]);
    prismaMock.questionOption.findMany.mockResolvedValue([{ mediaUrl: "qo.png" }]);
    prismaMock.bankQuestion.findMany.mockResolvedValue([{ mediaUrl: "bq.png" }]);
    prismaMock.bankQuestionOption.findMany.mockResolvedValue([{ mediaUrl: "bqo.png" }]);
    prismaMock.course.findMany
      .mockResolvedValueOnce([{ coverImage: "cover.png" }])
      .mockResolvedValueOnce([{ bgImage: "bg.png" }]);
    prismaMock.user.findMany.mockResolvedValue([{ image: "avatar.png" }]);
    prismaMock.discussionMessage.findMany.mockResolvedValue([{ imageUrl: "chat.png" }]);

    const keys = await usedMediaKeys({ video: false, audio: false, image: true });

    expect(keys.imageUrls.sort()).toEqual([
      "avatar.png",
      "bg.png",
      "bq.png",
      "bqo.png",
      "chat.png",
      "cover.png",
      "q.png",
      "qo.png",
    ]);
  });

  it("không hỏi cột ảnh khi không xin nhánh ảnh", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);
    await usedMediaKeys({ video: true, audio: false });
    expect(prismaMock.course.findMany).not.toHaveBeenCalled();
    expect(prismaMock.discussionMessage.findMany).not.toHaveBeenCalled();
  });
});
