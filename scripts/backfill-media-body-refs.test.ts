import { describe, expect, it } from "vitest";
import { planLessonRefs } from "./backfill-media-body-refs";

describe("planLessonRefs", () => {
  it("thân đọc được ⇒ rút khoá và ĐÓNG DẤU", () => {
    const body = JSON.stringify({
      type: "doc",
      content: [{ type: "contentImage", attrs: { src: "https://cdn/a.png" } }],
    });
    expect(planLessonRefs({ body, bodyMissing: false, questions: [] })).toEqual({
      bodyKeys: ["https://cdn/a.png"],
      quizKeys: [],
      stamp: true,
    });
  });

  it("KHÔNG có object trên R2 ⇒ 0 ref nhưng VẪN đóng dấu (bài học không có thân là chứng minh được)", () => {
    // `getObjectText` chỉ trả null cho `NoSuchKey` và NÉM với mọi lỗi S3 khác,
    // nên "không có object" thật sự nghĩa là bài học không có thân — 0 ref, đã
    // chứng minh được.
    expect(planLessonRefs({ body: null, bodyMissing: true, questions: [] })).toEqual({
      bodyKeys: [],
      quizKeys: [],
      stamp: true,
    });
  });

  it("thân KHÔNG parse được ⇒ 0 ref và KHÔNG đóng dấu — chưa chứng minh được thì đừng nói 0", () => {
    // Bất biến #5. Đóng dấu ở đây là khai "đã soi hết" cho một bài học mà ta
    // không đọc nổi ⇒ ảnh trong đó bị báo "Chưa dùng" ⇒ purge mất ảnh.
    expect(
      planLessonRefs({ body: "{ khong-phai-json", bodyMissing: false, questions: [] }),
    ).toEqual({ bodyKeys: [], quizKeys: [], stamp: false });
  });

  it("gom cả media JSONB của quiz trong cùng một lượt (không tốn thêm R2 GET)", () => {
    expect(
      planLessonRefs({
        body: null,
        bodyMissing: true,
        questions: [{ data: { classification: { cards: [{ mediaUrl: "https://cdn/c.png" }] } } }],
      }),
    ).toEqual({ bodyKeys: [], quizKeys: ["https://cdn/c.png"], stamp: true });
  });

  it("thân hỏng vẫn KHÔNG chặn việc rút khoá quiz — hai nguồn độc lập", () => {
    const plan = planLessonRefs({
      body: "khong-phai-json",
      bodyMissing: false,
      questions: [{ data: { classification: { cards: [{ mediaUrl: "https://cdn/c.png" }] } } }],
    });
    expect(plan.quizKeys).toEqual(["https://cdn/c.png"]);
    expect(plan.stamp).toBe(false);
  });

  it("thân là JSON hợp lệ nhưng rỗng ⇒ 0 ref, VẪN đóng dấu", () => {
    expect(
      planLessonRefs({
        body: JSON.stringify({ type: "doc", content: [] }),
        bodyMissing: false,
        questions: [],
      }),
    ).toEqual({ bodyKeys: [], quizKeys: [], stamp: true });
  });
});
