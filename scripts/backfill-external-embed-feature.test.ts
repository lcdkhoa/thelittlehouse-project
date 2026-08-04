import { describe, expect, it } from "vitest";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";

/**
 * `backfill-external-embed-feature.ts` chạy side-effect ở top level (kết nối DB
 * thật) nên không import được để test trực tiếp — cùng dạng với
 * backfill-storage-feature.ts.
 *
 * Cái thực sự dễ vỡ là DỮ LIỆU script đọc: nếu ai đó xoá `external_embed` khỏi
 * SEED_FEATURES hoặc khỏi SEED_MATRIX, script vẫn "chạy xong" nhưng **không bật
 * gì cả** — hỏng im lặng. Các test dưới đây khoá đúng những bất biến đó.
 */
const KEY = "external_embed";

describe("dữ liệu seed mà backfill-external-embed-feature.ts phụ thuộc", () => {
  it("SEED_FEATURES có entry external_embed, đủ trường script đọc", () => {
    const def = SEED_FEATURES.find((f) => f.key === KEY);
    expect(def).toBeDefined();
    expect(def?.valueType).toBe("boolean");
    expect(def?.name).toBeTruthy();
    expect(def?.category).toBeTruthy();
    expect(def?.icon).toBeTruthy();
    expect(typeof def?.order).toBe("number");
  });

  it("order không đụng entry khác (admin sắp theo order)", () => {
    const def = SEED_FEATURES.find((f) => f.key === KEY);
    const sameOrder = SEED_FEATURES.filter((f) => f.order === def?.order);
    expect(sameOrder).toHaveLength(1);
  });

  it("premium và ultra đều BẬT", () => {
    expect(SEED_MATRIX.premium?.[KEY]?.enabled).toBe(true);
    expect(SEED_MATRIX.ultra?.[KEY]?.enabled).toBe(true);
  });

  it("free KHÔNG có cell — script bỏ qua, không tạo row thừa", () => {
    expect(SEED_MATRIX.free?.[KEY]).toBeUndefined();
  });

  it("là feature boolean nên không mang value per-plan", () => {
    expect(SEED_MATRIX.premium?.[KEY]?.value ?? null).toBeNull();
    expect(SEED_MATRIX.ultra?.[KEY]?.value ?? null).toBeNull();
  });
});
