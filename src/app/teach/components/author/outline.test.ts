import { describe, expect, it } from "vitest";
import { buildCourseOutline, flattenOutline, outlineNeighbors } from "./outline";

type ModuleInput = Parameters<typeof buildCourseOutline>[0][number];

/** Lấy phần tử theo chỉ số, tránh phải xử lý undefined ở nơi gọi. */
const at = <T>(items: readonly T[], index: number): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`Không có phần tử thứ ${index}`);
  return item;
};

const modules: ModuleInput[] = [
  {
    id: "m1",
    title: "Chương 1",
    lessons: [
      { id: "l1", title: "Bài 1", type: "VIDEO", sectionId: null },
      { id: "l2", title: "Bài 2", type: "VIDEO", sectionId: "s1" },
      { id: "l3", title: "Bài 3", type: "QUIZ", sectionId: "s2" },
      { id: "l4", title: "Bài 4", type: "VIDEO", sectionId: "s1" },
      { id: "l5", title: "Bài 5", type: "VIDEO", sectionId: "khong-ton-tai" },
    ],
    sections: [
      { id: "s1", title: "Nhóm A" },
      { id: "s2", title: "Nhóm B" },
    ],
  },
  {
    id: "m2",
    title: "Chương 2",
    lessons: [],
    sections: [{ id: "s3", title: "Nhóm C" }],
  },
];

const lockedModules: ModuleInput[] = [
  {
    id: "locked-module",
    title: "Chương có mật khẩu",
    hasPassword: true,
    lessons: [
      { id: "free-lesson", title: "Bài tự do", type: "VIDEO", sectionId: null },
      { id: "section-lesson", title: "Bài trong nhóm", type: "VIDEO", sectionId: "locked-section" },
    ],
    sections: [{ id: "locked-section", title: "Nhóm có lịch", availableFrom: "2025-01-01" }],
  },
  {
    id: "open-module",
    title: "Chương mở",
    lessons: [
      {
        id: "lesson-locked",
        title: "Bài có hạn",
        type: "QUIZ",
        sectionId: "open-section",
        availableUntil: "2025-12-31",
      },
      { id: "lesson-open", title: "Bài mở", type: "VIDEO", sectionId: "open-section" },
    ],
    sections: [{ id: "open-section", title: "Nhóm mở" }],
  },
];

const orderedModules: ModuleInput[] = [
  {
    id: "c1",
    title: "Chương 1",
    lessons: [
      { id: "u1", title: "Bài tự do 1", type: "VIDEO", sectionId: null },
      { id: "g1a", title: "Bài nhóm 1a", type: "VIDEO", sectionId: "g1" },
      { id: "g1b", title: "Bài nhóm 1b", type: "VIDEO", sectionId: "g1" },
    ],
    sections: [{ id: "g1", title: "Nhóm 1" }],
  },
  {
    id: "c2",
    title: "Chương 2",
    lessons: [
      { id: "u2", title: "Bài tự do 2", type: "VIDEO", sectionId: null },
      { id: "g2a", title: "Bài nhóm 2a", type: "VIDEO", sectionId: "g2" },
    ],
    sections: [{ id: "g2", title: "Nhóm 2" }],
  },
];

describe("buildCourseOutline", () => {
  it("đánh số chương từ 1 và đếm đủ số bài của mỗi chương", () => {
    const outline = buildCourseOutline(modules, null);
    expect(outline.map((chapter) => chapter.number)).toEqual([1, 2]);
    expect(outline.map((chapter) => chapter.lessonCount)).toEqual([5, 0]);
  });

  it("giữ thứ tự nhóm và đánh số bài liên tục theo thứ tự hiển thị", () => {
    const first = at(buildCourseOutline(modules, null), 0);
    expect(first.groups.map((group) => group.id)).toEqual([null, "s1", "s2"]);
    expect(first.groups.map((group) => group.title)).toEqual([null, "Nhóm A", "Nhóm B"]);
    expect(at(first.groups, 0).lessons.map((lesson) => lesson.number)).toEqual([1, 2]);
    expect(at(first.groups, 1).lessons.map((lesson) => lesson.number)).toEqual([3, 4]);
    expect(at(first.groups, 2).lessons.map((lesson) => lesson.number)).toEqual([5]);
  });

  it("bỏ nhóm bài tự do khi rỗng nhưng vẫn giữ nhóm chương rỗng", () => {
    const second = at(buildCourseOutline(modules, null), 1);
    expect(second.groups).toHaveLength(1);
    expect(at(second.groups, 0)).toEqual({ id: "s3", title: "Nhóm C", lessons: [], locked: false });
  });

  it("đưa bài trỏ tới chương không tồn tại vào nhóm bài tự do", () => {
    const first = at(buildCourseOutline(modules, null), 0);
    const freeGroup = at(first.groups, 0);
    expect(freeGroup.title).toBeNull();
    expect(freeGroup.lessons.map((lesson) => lesson.id)).toEqual(["l1", "l5"]);
  });

  it("coi mọi bài là đã có nội dung khi chưa có dữ liệu sẵn sàng", () => {
    const first = at(buildCourseOutline(modules, null), 0);
    const lessons = first.groups.flatMap((group) => group.lessons);
    expect(lessons.every((lesson) => lesson.hasContent)).toBe(true);
  });

  it("tôn trọng cờ thiếu nội dung từ dữ liệu sẵn sàng", () => {
    const first = at(buildCourseOutline(modules, { l2: false }), 0);
    const lessons = first.groups.flatMap((group) => group.lessons);
    const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]));
    expect(byId.get("l2")?.hasContent).toBe(false);
    expect(byId.get("l1")?.hasContent).toBe(true);
  });
});

describe("cờ khoá truy cập", () => {
  it("chỉ đánh dấu khoá đúng cấp của từng mục và không lan xuống cấp con", () => {
    const outline = buildCourseOutline(lockedModules, null);
    const lockedChapter = at(outline, 0);
    expect(lockedChapter.locked).toBe(true);
    expect(flattenOutline([lockedChapter]).every((lesson) => !lesson.locked)).toBe(true);
    expect(at(lockedChapter.groups, 1).locked).toBe(true);

    const openChapter = at(outline, 1);
    expect(openChapter.locked).toBe(false);
    expect(at(openChapter.groups, 0).locked).toBe(false);
    const openLessons = flattenOutline([openChapter]);
    expect(at(openLessons, 0).locked).toBe(true);
    expect(at(openLessons, 1).locked).toBe(false);
  });

  it("nhóm bài không thuộc nhóm nào luôn không bị khoá", () => {
    const first = at(buildCourseOutline(lockedModules, null), 0);
    expect(at(first.groups, 0).id).toBeNull();
    expect(at(first.groups, 0).locked).toBe(false);
  });

  it("mặc định mọi mục đều không bị khoá khi thiếu trường khoá", () => {
    const outline = buildCourseOutline(modules, null);
    expect(outline.every((chapter) => !chapter.locked)).toBe(true);
    expect(outline.flatMap((chapter) => chapter.groups).every((group) => !group.locked)).toBe(true);
    expect(flattenOutline(outline).every((lesson) => !lesson.locked)).toBe(true);
  });
});

describe("flattenOutline", () => {
  it("duyệt chương, nhóm, bài đúng thứ tự hiển thị", () => {
    const outline = buildCourseOutline(orderedModules, null);
    expect(flattenOutline(outline).map((lesson) => lesson.id)).toEqual([
      "u1",
      "g1a",
      "g1b",
      "u2",
      "g2a",
    ]);
  });
});

describe("outlineNeighbors", () => {
  const outline = buildCourseOutline(orderedModules, null);

  it("vượt ranh giới chương khi tìm bài trước và sau", () => {
    const neighbors = outlineNeighbors(outline, "u2");
    expect(neighbors.prev?.id).toBe("g1b");
    expect(neighbors.next?.id).toBe("g2a");
  });

  it("trả về null ở bài đầu và bài cuối", () => {
    expect(outlineNeighbors(outline, "u1").prev).toBeNull();
    expect(outlineNeighbors(outline, "g2a").next).toBeNull();
  });

  it("trả về cả hai null khi không tìm thấy bài", () => {
    expect(outlineNeighbors(outline, "khong-ton-tai")).toEqual({ prev: null, next: null });
  });
});
