import { describe, expect, it } from "vitest";
import {
  changedPaths,
  isLoadBearing,
  LOAD_BEARING,
  normalize,
  report,
  touchedLoadBearing,
} from "./check-layout-guard";

describe("check-layout-guard", () => {
  it("nhận diện file chịu lực, kể cả khi git trả đường dẫn Windows", () => {
    expect(isLoadBearing("src/components/ClientWrapper/index.tsx")).toBe(true);
    expect(isLoadBearing("src\\components\\ClientWrapper\\index.tsx")).toBe(true);
  });

  it("nhận diện các file khung và theme mới bổ sung vào danh sách chịu lực (F8)", () => {
    expect(isLoadBearing("src/components/AppShell/TeachShell.tsx")).toBe(true);
    expect(isLoadBearing("src/components/AppShell/LearnShell.tsx")).toBe(true);
    expect(isLoadBearing("src/components/AppShell/AdminShell.tsx")).toBe(true);
    expect(isLoadBearing("src/styles/theme.ts")).toBe(true);
    expect(isLoadBearing("src/app/fonts.ts")).toBe(true);
  });

  it("KHÔNG báo động với file thường", () => {
    // Cảnh báo cho mọi thứ thì chẳng khác gì không cảnh báo — người ta sẽ tắt hook.
    expect(isLoadBearing("src/app/courses/components/QuizRunner.tsx")).toBe(false);
    expect(isLoadBearing("src/lib/validation.ts")).toBe(false);
  });

  it("không khớp nhầm theo tiền tố hay hậu tố", () => {
    expect(isLoadBearing("src/components/ClientWrapper/index.test.tsx")).toBe(false);
    expect(isLoadBearing("other/src/app/Providers.tsx")).toBe(false);
  });

  it("đọc được mọi dạng dòng của `git status --porcelain`", () => {
    const porcelain = [
      " M src/app/Providers.tsx",
      "?? src/lib/player-route.ts",
      "A  src/components/Footer/index.tsx",
      'R  "src/old.tsx" -> src/components/ClientWrapper/index.tsx',
      " M src/app/courses/components/QuizRunner.tsx",
      "",
    ].join("\n");
    expect(touchedLoadBearing(changedPaths(porcelain)).sort()).toEqual([
      "src/app/Providers.tsx",
      "src/components/ClientWrapper/index.tsx",
      "src/components/Footer/index.tsx",
      "src/lib/player-route.ts",
    ]);
  });

  it("mọi đường dẫn trong danh sách đều đã chuẩn hoá", () => {
    // Một mục viết bằng dấu `\` sẽ không bao giờ khớp — cảnh báo im lặng biến mất.
    for (const p of LOAD_BEARING) expect(normalize(p)).toBe(p);
  });

  it("bản tin nhắc đủ ba việc phải làm, không chỉ nói 'có lỗi'", () => {
    const text = report(["src/components/ClientWrapper/index.tsx"]);
    expect(text).toContain("npm run test:layout");
    expect(text).toContain("Decision Log");
    expect(text).toContain("KHÔNG sửa assertion");
  });
});
