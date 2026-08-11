import { describe, expect, it } from "vitest";
import { FEATURE_REGISTRY } from "../src/configs/features";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";

/**
 * `backfill-lesson-attachment-feature.ts` (D-329) chạy side effect ở top level —
 * nó mở kết nối DB thật lúc import — nên không import vào test được. Cùng khuôn
 * với `backfill-subject-icon-pack-feature.test.ts`:
 *
 * Thứ THỰC SỰ vỡ là DỮ LIỆU script đọc. Bỏ key khỏi `SEED_FEATURES` hoặc khỏi
 * `SEED_MATRIX` thì script vẫn "chạy thành công" mà không ghi gì — no-op im lặng,
 * và `/admin/plans` sẽ không vẽ key (nó lọc bỏ entry registry chưa có row DB), nên
 * mọi tier fail-closed về default 10 MB của registry mà không ai biết tại sao.
 */
const KEY = "lesson_attachment_max_mb";

describe("seed data mà backfill-lesson-attachment-feature.ts phụ thuộc", () => {
  it("SEED_FEATURES có entry với đủ MỌI field script đọc", () => {
    const def = SEED_FEATURES.find((f) => f.key === KEY);
    expect(def).toBeDefined();
    // Script dựng `data` từ đúng 7 field này (dòng 35-43); thiếu một cái là
    // `prisma.feature.upsert` ném vì cột NOT NULL.
    expect(def?.name).toBeTruthy();
    expect(def?.category).toBeTruthy();
    expect(def?.icon).toBeTruthy();
    expect(typeof def?.order).toBe("number");
    expect(def?.valueType).toBe("number");
    expect(def?.enumOptions).toEqual([]);
    expect(def?.unit).toBe("MB");
  });

  it("order không trùng feature nào khác — trùng là hai hàng đổi chỗ giữa các request", () => {
    const def = SEED_FEATURES.find((f) => f.key === KEY);
    const sameOrder = SEED_FEATURES.filter((f) => f.order === def?.order);
    expect(sameOrder.map((f) => f.key)).toEqual([KEY]);
  });

  it("cả ba gói đều có cell, và đều BẬT (đây là hạn mức, không phải tính năng trả phí)", () => {
    for (const plan of ["free", "premium", "ultra"] as const) {
      expect(SEED_MATRIX[plan]?.[KEY], `thiếu cell cho gói ${plan}`).toBeDefined();
      expect(SEED_MATRIX[plan]?.[KEY]?.enabled).toBe(true);
    }
  });

  it("là feature dạng number nên mỗi gói PHẢI mang value, và value phải là số dương", () => {
    for (const plan of ["free", "premium", "ultra"] as const) {
      const raw = SEED_MATRIX[plan]?.[KEY]?.value;
      // Script ghi `value: cell.value ?? null`; `null` ở feature number nghĩa là
      // hạn mức "không xác định" — `getLimit` sẽ rơi về default registry.
      expect(raw, `gói ${plan} không có value`).toBeTruthy();
      expect(Number(raw)).toBeGreaterThan(0);
    }
  });

  it("hạn mức tăng dần free < premium < ultra — gói cao hơn không bao giờ được ít hơn", () => {
    const mb = (plan: "free" | "premium" | "ultra") => Number(SEED_MATRIX[plan]?.[KEY]?.value);
    expect(mb("free")).toBeLessThan(mb("premium"));
    expect(mb("premium")).toBeLessThan(mb("ultra"));
  });

  it("khớp FEATURE_REGISTRY: cùng valueType, cùng unit, và free = default fail-closed", () => {
    // D-200: registry là nguồn sự thật cho TẬP feature, seed chỉ giữ GIÁ TRỊ.
    // Lệch `type`/`unit` giữa hai nơi là màn admin hiện sai kiểu ô nhập.
    const reg = FEATURE_REGISTRY[KEY];
    expect(reg).toBeDefined();
    expect(reg.type).toBe("number");
    expect(reg.unit).toBe("MB");
    // Default của registry là mức fail-closed khi chưa seed; gói free phải bằng nó,
    // nếu không thì trước và sau khi chạy backfill người dùng free thấy hai hạn mức
    // khác nhau.
    expect(Number(SEED_MATRIX.free?.[KEY]?.value)).toBe(reg.default);
  });
});
