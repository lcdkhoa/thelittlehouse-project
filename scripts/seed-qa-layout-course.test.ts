import { describe, expect, it, vi } from "vitest";

// `src/lib/prisma` ném lúc import nếu thiếu DATABASE_URL, và `share-access` là
// module `server-only`. Test này chỉ soi phần THUẦN của script, nên chặn cả hai
// ở tầng import thay vì kéo cả hạ tầng vào.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/share-access", () => ({ generateShareToken: () => "deadbeefdeadbeef00" }));
vi.mock("@/utils/lesson-content", () => ({ writeLessonContent: vi.fn() }));

const { buildQaLessonDoc, playerPathFor, QA_COURSE_SLUG, QA_PARAGRAPH_COUNT } =
  await import("./seed-qa-layout-course");

describe("buildQaLessonDoc", () => {
  it("dựng doc ProseMirror hợp lệ với đủ số đoạn", () => {
    const doc = buildQaLessonDoc();
    expect(doc.type).toBe("doc");
    // 1 heading + 1 đoạn mở đầu + N đoạn thân.
    expect(doc.content).toHaveLength(QA_PARAGRAPH_COUNT + 2);
  });

  it("KHÔNG chứa ảnh — đây là điều kiện để cổng đo không flaky", () => {
    // Ảnh làm chiều cao phình dần khi tải xong (`ContentImage` không giữ chỗ
    // theo tỉ lệ), đúng cái đã làm cổng đỏ ngẫu nhiên 1/4 lần ở D-393.
    const json = JSON.stringify(buildQaLessonDoc());
    expect(json).not.toContain("contentImage");
    expect(json).not.toContain("videoEmbed");
  });

  it("sinh TẤT ĐỊNH — hai lần gọi cho ra y hệt nhau", () => {
    // Cổng đo so sánh các con số; nội dung đổi giữa hai lần chạy thì chiều cao
    // đổi theo và mọi ngưỡng thành vô nghĩa.
    expect(JSON.stringify(buildQaLessonDoc())).toBe(JSON.stringify(buildQaLessonDoc()));
  });

  it("đủ dài để vượt khung đọc", () => {
    // Ngưỡng của cổng là ruột bài cao hơn khung ≥100px. 40 đoạn ở ~1440px rộng
    // cho ra vài nghìn px — giữ số này lớn để không phải chỉnh theo viewport.
    expect(QA_PARAGRAPH_COUNT).toBeGreaterThanOrEqual(20);
  });
});

describe("playerPathFor", () => {
  it("dựng đường dẫn TƯƠNG ĐỐI mang cả lesson lẫn token", () => {
    // Tương đối chứ không phải URL đầy đủ: Playwright ghép nó với `baseURL`, nên
    // cùng một secret dùng được cho cả localhost lẫn production.
    const p = playerPathFor(QA_COURSE_SLUG, "lesson-1", "tok");
    expect(p).toBe("/courses/qa-layout/learn?lesson=lesson-1&share=tok");
    expect(p.startsWith("/")).toBe(true);
  });
});
