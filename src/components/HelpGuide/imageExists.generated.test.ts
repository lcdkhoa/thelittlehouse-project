import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { IMAGE_EXISTS } from "./imageExists.generated";

/**
 * `imageExists.generated.ts` KHÔNG còn được sinh tự động (D-377): `5459e28e` đã xoá
 * `scripts/generate-help-image-exists.ts` và `npm run help:manifest` cũng bị xoá
 * theo vì nó chỉ có thể lỗi. Danh sách giờ bảo trì tay, nên bảo đảm mà generator
 * từng cho chuyển sang cho suite này giữ.
 *
 * Lệch theo hai chiều, hai hậu quả khác nhau, nên soi cả hai:
 *  · khai mà không có ảnh ⇒ `HelpImage` tưởng ảnh tồn tại và học viên ăn 404;
 *  · có ảnh mà không khai ⇒ ảnh đúng locale bị bỏ, rơi về bản tiếng Việt dù bản
 *    dịch đã có.
 */
const HELP_IMAGES = join(process.cwd(), "public", "images", "help");
const IMAGE_RE = /\.(png|webp|jpe?g)$/i;

function screenshotsOnDisk(dir: string = HELP_IMAGES): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...screenshotsOnDisk(p));
    else if (IMAGE_RE.test(e.name)) {
      out.push(relative(HELP_IMAGES, p).split(sep).join("/").replace(IMAGE_RE, ""));
    }
  }
  return out;
}

describe("IMAGE_EXISTS khớp ảnh thật dưới public/images/help", () => {
  // Chặn chế độ hỏng "xanh rỗng": đường dẫn sai / đổi đuôi file ⇒ quét 0 ảnh ⇒ hai
  // ca dưới vẫn xanh vì so mảng rỗng với mảng rỗng.
  it("quét ra ảnh thật (đường dẫn còn đúng)", () => {
    expect(screenshotsOnDisk().length).toBeGreaterThan(0);
    expect(IMAGE_EXISTS.size).toBeGreaterThan(0);
  });

  it("mọi khoá đã khai đều có ảnh trên đĩa", () => {
    const disk = new Set(screenshotsOnDisk());
    const declaredButMissing = [...IMAGE_EXISTS].filter((k) => !disk.has(k));
    expect(
      declaredButMissing,
      "khai trong IMAGE_EXISTS nhưng không có file ⇒ HelpImage 404",
    ).toEqual([]);
  });

  it("mọi ảnh trên đĩa đều được khai", () => {
    const undeclared = screenshotsOnDisk().filter((k) => !IMAGE_EXISTS.has(k));
    expect(undeclared, "có ảnh nhưng chưa khai ⇒ bị bỏ qua, rơi về ảnh tiếng Việt").toEqual([]);
  });
});
