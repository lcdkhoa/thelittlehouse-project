import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createRotatingWriter } from "./log-file";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "obs-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("createRotatingWriter", () => {
  it("xoay vòng khi vượt maxBytes và bỏ bản thứ 6", () => {
    const writer = createRotatingWriter({ dir, file: "error.log", maxBytes: 200, maxFiles: 5 });
    for (let index = 0; index < 10; index += 1) {
      expect(writer.write("b".repeat(50))).toBe(true);
    }
    const files = fs.readdirSync(dir).sort();
    expect(files).toContain("error.log");
    expect(files).toContain("error.log.1");
    expect(files).not.toContain("error.log.6");
    for (const name of files) {
      expect(fs.statSync(path.join(dir, name)).size).toBeLessThanOrEqual(200);
    }
  });

  it("trả false khi không có thư mục", () => {
    const noDir = createRotatingWriter({ dir: undefined, file: "app.log" });
    expect(noDir.write("x")).toBe(false);
    const missing = createRotatingWriter({ dir: path.join(dir, "missing"), file: "app.log" });
    expect(missing.write("x")).toBe(false);
  });
});
