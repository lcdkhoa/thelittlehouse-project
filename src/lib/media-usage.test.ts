import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { countUsage, findUsage, usedMediaKeys } from "./media-usage";

beforeEach(resetPrismaMock);

/** Năm cột của audio — mock hết để không nhánh nào nổ vì một model chưa mock. */
function mockNoAudioRefs() {
  prismaMock.lesson.groupBy.mockResolvedValue([]);
  prismaMock.question.groupBy.mockResolvedValue([]);
  prismaMock.questionOption.groupBy.mockResolvedValue([]);
  prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
  prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
}

/** Tám cột của ảnh (course.groupBy được gọi hai lần: coverImage rồi bgImage). */
function mockNoImageRefs() {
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
    expect(map.get("i1")).toEqual({ count: 8, complete: false });
  });

  it("ảnh KHÔNG BAO GIỜ complete ở pha B — thân bài học chưa được index (bất biến #5)", async () => {
    mockNoImageRefs();
    const map = await countUsage([{ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" }]);
    // count 0 + complete false ⇒ UI nói "Không xác định", KHÔNG nói "Chưa dùng".
    expect(map.get("i1")).toEqual({ count: 0, complete: false });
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

describe("findUsage", () => {
  it("lists the lessons a video is used in", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", title: "Lesson 1", module: { course: { id: "c1", slug: "s1" } } },
    ]);
    const refs = await findUsage({ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null });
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
  });

  it("lists the lessons an audio is used in (by audioUrl)", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l2", title: "Audio lesson", module: { course: { id: "c2", slug: "s2" } } },
    ]);
    const refs = await findUsage({ id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "u" });
    expect(prismaMock.lesson.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { audioUrl: "u" } }),
    );
    expect(refs[0]).toMatchObject({ lessonId: "l2", courseSlug: "s2" });
  });

  it("tolerates a lesson with no module/course (partial data)", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l3", title: "Orphan", module: null }]);
    const refs = await findUsage({ id: "v1", kind: "VIDEO", bunnyVideoId: "g", url: null });
    expect(refs[0]).toMatchObject({ lessonId: "l3", courseId: undefined, courseSlug: undefined });
  });

  it("returns nothing for an image", async () => {
    const refs = await findUsage({ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "u" });
    expect(refs).toEqual([]);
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
    expect(keys).toEqual({ videoIds: ["g1", "g2"], audioUrls: [] });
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
    expect(keys).toEqual({ videoIds: [], audioUrls: [] });
    expect(prismaMock.lesson.findMany).not.toHaveBeenCalled();
  });
});
