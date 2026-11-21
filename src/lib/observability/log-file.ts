import fs from "node:fs";
import path from "node:path";

export type LogFileName = "error.log" | "app.log" | "access.log";

export interface RotatingWriter {
  write(line: string): boolean;
}

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_FILES = 5;

// Dịch bản cũ về .n+1 rồi mới ghi bản mới
function rotate(dir: string, file: LogFileName, maxFiles: number): void {
  if (maxFiles <= 0) {
    fs.rmSync(path.join(/*turbopackIgnore: true*/ dir, file), { force: true });
    return;
  }
  for (let index = maxFiles; index >= 1; index -= 1) {
    const target = path.join(/*turbopackIgnore: true*/ dir, `${file}.${index}`);
    if (index === maxFiles) fs.rmSync(target, { force: true });
    const fromName = index === 1 ? file : `${file}.${index - 1}`;
    const source = path.join(/*turbopackIgnore: true*/ dir, fromName);
    if (fs.existsSync(/*turbopackIgnore: true*/ source)) fs.renameSync(source, target);
  }
}

export function createRotatingWriter(opts: {
  dir: string | undefined;
  file: LogFileName;
  maxBytes?: number;
  maxFiles?: number;
}): RotatingWriter {
  const maxBytes =
    typeof opts.maxBytes === "number" && opts.maxBytes > 0 ? opts.maxBytes : DEFAULT_MAX_BYTES;
  const maxFiles =
    typeof opts.maxFiles === "number" && opts.maxFiles >= 0 ? opts.maxFiles : DEFAULT_MAX_FILES;

  return {
    write(line: string): boolean {
      try {
        const dir = opts.dir;
        if (!dir) return false;
        if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return false;
        if (!fs.statSync(/*turbopackIgnore: true*/ dir).isDirectory()) return false;
        const target = path.join(/*turbopackIgnore: true*/ dir, opts.file);
        const payload = `${line}\n`;
        const size = fs.existsSync(/*turbopackIgnore: true*/ target)
          ? fs.statSync(/*turbopackIgnore: true*/ target).size
          : 0;
        const nextSize = size + Buffer.byteLength(payload, "utf8");
        if (size > 0 && nextSize > maxBytes) rotate(dir, opts.file, maxFiles);
        fs.appendFileSync(target, payload, "utf8");
        return true;
      } catch {
        return false;
      }
    },
  };
}
