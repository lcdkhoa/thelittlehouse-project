import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  assertSafeEntryNames,
  buildManifest,
  buildZip,
  collectMemoryFiles,
  deriveProjectSlug,
  formatStamp,
  pickBackupDirPath,
  readZip,
  resolveMemoryDir,
  sha256,
} from "./memory-archive";

/**
 * Điều thật sự phải chứng minh ở đây: nội dung memory đi qua zip rồi trở về
 * **nguyên byte** (135 file tiếng Việt UTF-8), và đường dẫn đích được SUY ra
 * lúc chạy chứ không hardcode — máy mới đặt repo ở đường dẫn khác là slug khác
 * ngay, và một slug sai thì restore ghi vào thư mục không ai đọc.
 */

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(path.join(tmpdir(), prefix));
}

describe("deriveProjectSlug", () => {
  it("khớp đúng slug thật của repo này (đo từ tên thư mục memory đang tồn tại)", () => {
    expect(deriveProjectSlug("D:\\personal_repo\\littlehouse-project")).toBe(
      "D--personal-repo-littlehouse-project",
    );
  });

  it("đổi MỌI ký tự không phải chữ/số thành dấu gạch, kể cả trên đường dẫn POSIX", () => {
    expect(deriveProjectSlug("/home/lcdkhoa/personal_repo/littlehouse-project")).toBe(
      "-home-lcdkhoa-personal-repo-littlehouse-project",
    );
  });

  it("không gộp nhiều ký tự lạ liền nhau thành một dấu gạch", () => {
    // "C:\\a" có 2 ký tự lạ liền nhau (":" và "\\") ⇒ phải ra 2 dấu gạch.
    // Gộp lại là bug: slug lệch một ký tự thì restore ghi vào thư mục khác.
    expect(deriveProjectSlug("C:\\a")).toBe("C--a");
  });
});

describe("resolveMemoryDir", () => {
  it("dựng <home>/.claude/projects/<slug>/memory", () => {
    expect(resolveMemoryDir("D:\\repo\\x", "C:\\Users\\lcdkhoa")).toBe(
      path.join("C:\\Users\\lcdkhoa", ".claude", "projects", "D--repo-x", "memory"),
    );
  });
});

describe("collectMemoryFiles", () => {
  it("thu file đệ quy, tên tương đối kiểu POSIX, sắp xếp, giữ nguyên byte UTF-8", async () => {
    const dir = await tempDir("mem-collect-");
    await writeFile(path.join(dir, "MEMORY.md"), "# Mục lục\n- [Bo góc](a.md)\n", "utf8");
    await writeFile(path.join(dir, "a.md"), "nội dung tiếng Việt có dấu — em dash\n", "utf8");
    await mkdir(path.join(dir, "sub"), { recursive: true });
    await writeFile(path.join(dir, "sub", "b.md"), "lồng một cấp\n", "utf8");

    const entries = await collectMemoryFiles(dir);

    expect(entries.map((e) => e.name)).toEqual(["MEMORY.md", "a.md", "sub/b.md"]);
    expect(entries[1].data.toString("utf8")).toBe("nội dung tiếng Việt có dấu — em dash\n");
  });

  it("trả mảng rỗng khi thư mục rỗng (để script gọi biết mà từ chối, không zip rỗng)", async () => {
    const dir = await tempDir("mem-empty-");
    expect(await collectMemoryFiles(dir)).toEqual([]);
  });
});

describe("buildZip / readZip", () => {
  const entries = [
    { name: "MEMORY.md", data: Buffer.from("# Mục lục\n", "utf8") },
    { name: "sub/b.md", data: Buffer.from("lồng — nested\n", "utf8") },
    { name: "a.md", data: Buffer.from("Ơ Ư Đ ế ỗ 𝕏\n", "utf8") },
  ];

  it("roundtrip giữ nguyên từng byte, kể cả tên lồng thư mục", async () => {
    const zip = await buildZip(entries);
    const back = await readZip(zip);

    expect(back.map((e) => e.name)).toEqual(["MEMORY.md", "a.md", "sub/b.md"]);
    for (const e of back) {
      const original = entries.find((x) => x.name === e.name);
      expect(e.data.equals(original!.data)).toBe(true);
    }
  });

  it("TẤT ĐỊNH: cùng nội dung ⇒ cùng byte, không phụ thuộc thứ tự đầu vào", async () => {
    // Vì sao quan trọng: zip mặc định nhét mtime hiện tại vào từng entry, nên
    // chạy lại là bytes đổi ⇒ git thấy diff và sinh commit rỗng vô nghĩa mỗi lần.
    const a = await buildZip(entries);
    const b = await buildZip([...entries].reverse());
    expect(a.equals(b)).toBe(true);
  });

  it("mọi entry mang NGÀY CỐ ĐỊNH, không phải mtime lúc chạy", async () => {
    // Vì sao cần test riêng dù đã có phép so bytes ở trên: DOS time trong zip chỉ
    // chính xác tới 2 GIÂY, nên hai lần buildZip liên tiếp trong cùng một giây
    // vẫn ra bytes giống nhau kể cả khi ngày là "lúc chạy" — phép so kia có thể
    // xanh DO MAY. Chỗ này soi thẳng cơ chế. (Đo: jszip roundtrip ngày đối xứng,
    // ra đúng ISO gốc bất kể múi giờ máy.)
    const zip = await JSZip.loadAsync(await buildZip(entries));
    const dates = Object.values(zip.files).map((f) => f.date.toISOString());
    expect(dates).toHaveLength(3);
    expect(new Set(dates)).toEqual(new Set(["2020-01-01T00:00:00.000Z"]));
  });

  it("đổi nội dung ⇒ đổi byte (chứng minh phép so trên không xanh rỗng)", async () => {
    const a = await buildZip(entries);
    const c = await buildZip([...entries.slice(1), { name: "a.md", data: Buffer.from("khác\n") }]);
    expect(a.equals(c)).toBe(false);
  });

  it("readZip bỏ qua entry thư mục, chỉ trả file", async () => {
    const zip = await buildZip([{ name: "sub/b.md", data: Buffer.from("x") }]);
    const back = await readZip(zip);
    expect(back).toHaveLength(1);
    expect(back[0].name).toBe("sub/b.md");
  });
});

describe("assertSafeEntryNames", () => {
  it("nhận tên hợp lệ", () => {
    expect(() => assertSafeEntryNames(["MEMORY.md", "a.md", "sub/b.md"])).not.toThrow();
  });

  it.each([
    ["../evil.md", "thoát lên thư mục cha"],
    ["a/../../evil.md", "thoát lên qua đoạn giữa"],
    ["/etc/passwd", "đường dẫn tuyệt đối POSIX"],
    ["\\Windows\\x.md", "đường dẫn tuyệt đối Windows"],
    ["C:\\x.md", "có ký tự ổ đĩa"],
    ["", "tên rỗng"],
  ])("từ chối %s (%s)", (name) => {
    expect(() => assertSafeEntryNames([name])).toThrow();
  });
});

describe("formatStamp", () => {
  it("không chứa ':' — Windows không cho ':' trong tên file, tên .bak sẽ không tạo được", () => {
    const stamp = formatStamp(new Date(Date.UTC(2026, 7, 13, 9, 5, 3)));
    expect(stamp).toBe("20260813-090503");
    expect(stamp).not.toMatch(/[:.]/);
  });
});

describe("pickBackupDirPath", () => {
  const memoryDir = path.join("C:", "h", ".claude", "projects", "P", "memory");

  it("dùng tên gốc khi chưa bị chiếm", () => {
    expect(pickBackupDirPath(memoryDir, "20260813-090503", () => false)).toBe(
      `${memoryDir}.bak-20260813-090503`,
    );
  });

  it("thêm hậu tố tăng dần khi tên đã bị chiếm (chạy 2 lần trong cùng một giây)", () => {
    const taken = new Set([
      `${memoryDir}.bak-20260813-090503`,
      `${memoryDir}.bak-20260813-090503-2`,
    ]);
    expect(pickBackupDirPath(memoryDir, "20260813-090503", (p) => taken.has(p))).toBe(
      `${memoryDir}.bak-20260813-090503-3`,
    );
  });
});

describe("buildManifest", () => {
  it("ghi số file, tổng byte, sha256 của zip và danh sách tên — để git diff đọc được mà không cần giải nén", async () => {
    const entries = [
      { name: "a.md", data: Buffer.from("12345") },
      { name: "MEMORY.md", data: Buffer.from("123") },
    ];
    const zip = await buildZip(entries);

    const manifest = buildManifest(entries, zip, new Date(Date.UTC(2026, 7, 13, 9, 0, 0)));

    expect(manifest.fileCount).toBe(2);
    expect(manifest.totalBytes).toBe(8);
    expect(manifest.zipBytes).toBe(zip.length);
    expect(manifest.zipSha256).toBe(createHash("sha256").update(zip).digest("hex"));
    expect(manifest.packedAt).toBe("2026-08-13T09:00:00.000Z");
    expect(manifest.files).toEqual([
      { name: "MEMORY.md", bytes: 3 },
      { name: "a.md", bytes: 5 },
    ]);
  });
});

describe("sha256", () => {
  it("khớp với crypto chuẩn", () => {
    expect(sha256(Buffer.from("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
