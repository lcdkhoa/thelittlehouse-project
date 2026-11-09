import { describe, expect, it } from "vitest";
import { buildCourseOutline } from "./outline";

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
    expect(at(second.groups, 0)).toEqual({ id: "s3", title: "Nhóm C", lessons: [] });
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
