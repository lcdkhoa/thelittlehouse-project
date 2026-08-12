/**
 * memory-archive — hạ tầng chung cho `memory:pack` và `memory:restore` (D-385).
 *
 * Bài toán: memory của Claude Code cho repo này nằm NGOÀI repo, ở
 * `<home>/.claude/projects/<slug>/memory/`. Đổi máy là mất sạch ngữ cảnh. Hai
 * script kia gói nó thành một zip commit vào repo rồi giải nén lại ở máy mới.
 *
 * ─── HAI THỨ DỄ LÀM SAI, ĐỌC TRƯỚC KHI SỬA ─────────────────────────────────
 *
 * 1. **Slug phải SUY lúc chạy, không hardcode.** `D--personal-repo-littlehouse-
 *    project` chỉ đúng khi repo nằm ở `D:\personal_repo\littlehouse-project`.
 *    Máy mới clone vào `C:\work\littlehouse-project` là slug khác hoàn toàn, và
 *    một slug sai thì restore ghi đúng nội dung vào một thư mục không ai đọc —
 *    thất bại IM LẶNG, tệ hơn lỗi.
 *
 * 2. **Zip phải TẤT ĐỊNH.** Mặc định mọi thư viện zip nhét mtime hiện tại vào
 *    từng entry, nên chạy lại với y nguyên nội dung vẫn ra bytes khác ⇒ git thấy
 *    diff ⇒ mỗi lần chạy là một commit rỗng nghĩa. Vì vậy entry được sắp xếp
 *    theo thứ tự code-unit (KHÔNG `localeCompare` — thứ tự của nó đổi theo ICU
 *    locale của máy) và mọi entry mang chung một `date` cố định.
 */

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";

export type MemoryEntry = { name: string; data: Buffer };

export type MemoryManifest = {
  packedAt: string;
  fileCount: number;
  totalBytes: number;
  zipBytes: number;
  zipSha256: string;
  files: { name: string; bytes: number }[];
};

/**
 * Ngày cố định cho mọi entry — xem lý do (2) ở đầu file. Phải ≥ 1980: định dạng
 * DOS time của zip không biểu diễn được năm trước đó, nên `new Date(0)` (1970)
 * là một cái bẫy.
 */
const FIXED_ENTRY_DATE = new Date(Date.UTC(2020, 0, 1, 0, 0, 0));

/** So theo code unit, không theo locale — xem lý do (2) ở đầu file. */
const byName = (a: { name: string }, b: { name: string }) => (a.name < b.name ? -1 : 1);

/**
 * Quy ước đặt tên thư mục dự án của Claude Code: mọi ký tự không phải chữ/số
 * trong đường dẫn tuyệt đối của repo đổi thành một dấu gạch ngang. Không gộp
 * các ký tự lạ liền nhau — `D:\x` ra `D--x`, hai dấu gạch.
 */
export function deriveProjectSlug(repoPath: string): string {
  return repoPath.replace(/[^a-zA-Z0-9]/g, "-");
}

export function resolveMemoryDir(repoPath: string, homeDir: string): string {
  return path.join(homeDir, ".claude", "projects", deriveProjectSlug(repoPath), "memory");
}

/** Đọc đệ quy toàn bộ file trong thư mục memory, tên tương đối kiểu POSIX. */
export async function collectMemoryFiles(dir: string): Promise<MemoryEntry[]> {
  const out: MemoryEntry[] = [];

  async function walk(current: string, prefix: string): Promise<void> {
    const items = await readdir(current, { withFileTypes: true });
    for (const item of items) {
      const abs = path.join(current, item.name);
      // Tên trong zip luôn dùng "/" kể cả khi pack trên Windows: đó là quy ước
      // của định dạng zip, và là thứ giúp restore trên máy Linux/macOS chạy được.
      const rel = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.isDirectory()) await walk(abs, rel);
      else if (item.isFile()) out.push({ name: rel, data: await readFile(abs) });
    }
  }

  await walk(dir, "");
  return out.sort(byName);
}

export async function buildZip(entries: MemoryEntry[]): Promise<Buffer> {
  const zip = new JSZip();
  for (const entry of [...entries].sort(byName)) {
    zip.file(entry.name, entry.data, { date: FIXED_ENTRY_DATE, createFolders: false });
  }
  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });
}

export async function readZip(buf: Buffer): Promise<MemoryEntry[]> {
  const zip = await JSZip.loadAsync(buf);
  const objects: JSZip.JSZipObject[] = [];
  zip.forEach((_relativePath, file) => {
    if (!file.dir) objects.push(file);
  });
  const entries = await Promise.all(
    objects.map(async (file) => ({ name: file.name, data: await file.async("nodebuffer") })),
  );
  return entries.sort(byName);
}

/**
 * Chặn zip-slip — phòng tuyến thứ hai, và **đây là hành vi đã đo của jszip
 * 3.10.1, không phải suy đoán** (typings của nó ở `index.d.ts:77` nói tên entry
 * "có thể chứa .." — đo ra thì không hẳn):
 *
 *  - `../evil.md`, `a/../../b.md` → jszip **tự triệt `..`** ở CẢ hai chiều ghi
 *    và đọc, trả về `evil.md` / `b.md`. Vector kinh điển này không tới được đây.
 *  - `/etc/passwd`, `C:\x.md` → jszip **giữ nguyên**. Đây là vector còn sống,
 *    và là lý do hàm này tồn tại chứ không phải code chết.
 *
 * Ném cho cả mảng chứ không lọc bỏ entry xấu — một snapshot có entry lạ là
 * snapshot không đáng tin, restore một nửa còn khó gỡ hơn.
 */
export function assertSafeEntryNames(names: string[]): void {
  for (const name of names) {
    const bad =
      name === "" ||
      name.startsWith("/") ||
      name.startsWith("\\") ||
      /^[a-zA-Z]:/.test(name) ||
      name.includes("\\") ||
      name.split("/").some((seg) => seg === ".." || seg === "");
    if (bad) throw new Error(`Tên entry không an toàn trong zip: ${JSON.stringify(name)}`);
  }
}

/** `20260813-090503` — KHÔNG có ":" vì Windows không cho ký tự đó trong tên file. */
export function formatStamp(date: Date): string {
  const iso = date.toISOString(); // 2026-08-13T09:05:03.000Z
  return `${iso.slice(0, 10).replace(/-/g, "")}-${iso.slice(11, 19).replace(/:/g, "")}`;
}

/**
 * Tên thư mục backup cho memory cũ ở máy đích. Hậu tố tăng dần để hai lần chạy
 * trong cùng một giây không đè mất bản backup của lần trước.
 */
export function pickBackupDirPath(
  memoryDir: string,
  stamp: string,
  exists: (candidate: string) => boolean,
): string {
  const base = `${memoryDir}.bak-${stamp}`;
  if (!exists(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!exists(candidate)) return candidate;
  }
}

export function sha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

/**
 * Manifest là bản kê TEXT đi kèm zip. Lý do tồn tại: zip là binary nên
 * `git diff` không nói được gì; manifest cho thấy ngay số file và tên file thay
 * đổi, và phiên Claude sau grep được "trong snapshot có gì" mà không phải giải nén.
 */
export function buildManifest(entries: MemoryEntry[], zip: Buffer, packedAt: Date): MemoryManifest {
  const files = entries.map((e) => ({ name: e.name, bytes: e.data.length })).sort(byName);
  return {
    packedAt: packedAt.toISOString(),
    fileCount: files.length,
    totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
    zipBytes: zip.length,
    zipSha256: sha256(zip),
    files,
  };
}
