import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { countLiterals, regressions, scanRepo, shouldScan } from "./check-style-literals";

const BASELINE_PATH = join(import.meta.dirname, "style-literals-baseline.json");

describe("countLiterals", () => {
  it("đếm đúng borderRadius", () => {
    expect(countLiterals('sx={{ borderRadius: "10px" }}').radius).toBe(1);
    expect(countLiterals("borderRadius: 2").radius).toBe(0);
    expect(countLiterals('borderRadius: "50%"').radius).toBe(0);
    expect(countLiterals('borderRadius: "var(--lh-radius-sm)"').radius).toBe(0);
  });

  it("đếm đúng fontSize", () => {
    expect(countLiterals("fontSize: 11").fontSize).toBe(1);
    expect(countLiterals('fontSize: "0.85rem"').fontSize).toBe(1);
    expect(countLiterals('fontSize: "var(--lh-text-sm)"').fontSize).toBe(0);
  });

  it("đếm đúng boxShadow", () => {
    expect(countLiterals('boxShadow: "0 1px 2px rgba(0,0,0,0.05)"').shadow).toBe(1);
    expect(countLiterals("boxShadow: 1").shadow).toBe(0);
  });
});

describe("shouldScan", () => {
  it("chỉ quét file nguồn .ts/.tsx thuộc phạm vi giao diện", () => {
    expect(shouldScan("src/lib/cert-generator.ts")).toBe(false);
    expect(shouldScan("src/components/Foo/index.tsx")).toBe(true);
    expect(shouldScan("src/components/Foo/index.test.tsx")).toBe(false);
  });

  it("loại trừ các thư mục hạ tầng và backend", () => {
    expect(shouldScan("src/utils/math.ts")).toBe(false);
    expect(shouldScan("src/styles/theme.ts")).toBe(false);
    expect(shouldScan("src/themes/registry.ts")).toBe(false);
    expect(shouldScan("src/brands/nha-nho.ts")).toBe(false);
    expect(shouldScan("src/app/api/courses/route.ts")).toBe(false);
  });
});

describe("regressions", () => {
  it("bắt hồi quy khi số lượng literal tăng trong file có sẵn", () => {
    const res = regressions(
      { a: { radius: 2, fontSize: 0, shadow: 0 } },
      { a: { radius: 1, fontSize: 0, shadow: 0 } },
    );
    expect(res).toHaveLength(1);
    expect(res[0]).toContain("a");
  });

  it("bắt hồi quy khi file mới có literal > 0 (file mới phải bằng 0)", () => {
    const res = regressions({ b: { radius: 1, fontSize: 0, shadow: 0 } }, {});
    expect(res).toHaveLength(1);
    expect(res[0]).toContain("b");
  });

  it("cho phép số đếm giảm hoặc giữ nguyên", () => {
    expect(
      regressions(
        { a: { radius: 0, fontSize: 0, shadow: 0 } },
        { a: { radius: 1, fontSize: 0, shadow: 0 } },
      ),
    ).toEqual([]);
    expect(
      regressions(
        { a: { radius: 1, fontSize: 0, shadow: 0 } },
        { a: { radius: 1, fontSize: 0, shadow: 0 } },
      ),
    ).toEqual([]);
  });
});

describe("live repo scan", () => {
  it("quét repo thật và so với baseline (phải có file mốc)", () => {
    expect(existsSync(BASELINE_PATH), `Thiếu file mốc: ${BASELINE_PATH}`).toBe(true);
    const current = scanRepo();
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
    expect(regressions(current, baseline)).toEqual([]);
  });
});
