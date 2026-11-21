import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getLogDir, logEvent, reportError } from "./index";

let dir: string;
const originalLogDir = process.env.LOG_DIR;

function readLines(file: string): Array<Record<string, unknown>> {
  const target = path.join(dir, file);
  if (!fs.existsSync(target)) return [];
  return fs
    .readFileSync(target, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "obs-"));
  process.env.LOG_DIR = dir;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
  if (originalLogDir === undefined) delete process.env.LOG_DIR;
  else process.env.LOG_DIR = originalLogDir;
});

describe("getLogDir", () => {
  it("đọc LOG_DIR ở mỗi lần gọi", () => {
    expect(getLogDir()).toBe(dir);
    process.env.LOG_DIR = "   ";
    expect(getLogDir()).toBeUndefined();
    delete process.env.LOG_DIR;
    expect(getLogDir()).toBeUndefined();
  });
});

describe("reportError", () => {
  it("ghi lỗi kèm thông tin request", () => {
    reportError(new Error("boom"), {
      source: "api",
      status: 500,
      req: new Request("http://x/api/a?token=s", { headers: { "cf-ray": "r1" } }),
    });
    const lines = readLines("error.log");
    expect(lines).toHaveLength(1);
    const line = lines[0];
    expect(line?.level).toBe("error");
    expect(line?.url).toBe("/api/a?token=***");
    expect(line?.requestId).toBe("r1");
    expect(line?.method).toBe("GET");
    expect(String(line?.fp)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("ghi ip đã che từ request", () => {
    reportError(new Error("boom"), {
      source: "api",
      req: new Request("https://x.dev/api/a", {
        headers: { "cf-connecting-ip": "203.0.113.9" },
      }),
    });
    const line = readLines("error.log")[0];
    const fields = line?.fields as Record<string, unknown> | undefined;
    expect(fields?.ip).toBe("203.0.113.0");
    const raw = fs.readFileSync(path.join(dir, "error.log"), "utf8");
    expect(raw).not.toContain("203.0.113.9");
  });

  it("không ném với lỗi lạ", () => {
    expect(() => reportError("chuỗi thường", { source: "cron" })).not.toThrow();
    expect(() => reportError(undefined, { source: "render" })).not.toThrow();
    expect(readLines("error.log")).toHaveLength(2);
  });

  it("vẫn ghi JSON hợp lệ khi dữ liệu quá lớn", () => {
    const error = new Error("m".repeat(50 * 1024));
    error.stack = "s".repeat(50 * 1024);
    reportError(error, {
      source: "api",
      status: 500,
      fields: { big: "f".repeat(50 * 1024) },
      req: new Request("http://x/api/a"),
    });
    const raw = fs.readFileSync(path.join(dir, "error.log"), "utf8").trim();
    expect(() => JSON.parse(raw)).not.toThrow();
    expect(Buffer.byteLength(raw, "utf8")).toBeLessThanOrEqual(16384);
  });

  it("mask email trong url", () => {
    reportError(new Error("boom"), {
      source: "api",
      req: new Request("http://x/api/users/by-email/khoa@gmail.com?q=a@b.vn"),
    });
    const line = readLines("error.log")[0];
    const url = String(line?.url);
    expect(url).toContain("k***@gmail.com");
    expect(url).toContain("a***@b.vn");
    expect(url).not.toContain("khoa@");
  });
});

describe("logEvent", () => {
  it("info chỉ vào app.log, warn vào cả hai", () => {
    logEvent("info", "email", "sent to khoa@gmail.com");
    const appLines = readLines("app.log");
    expect(appLines).toHaveLength(1);
    expect(String(appLines[0]?.msg)).toContain("k***@gmail.com");
    expect(readLines("error.log")).toHaveLength(0);

    logEvent("warn", "api", "sent to khoa@gmail.com");
    expect(readLines("app.log")).toHaveLength(2);
    expect(readLines("error.log")).toHaveLength(1);
  });

  it("warn có fp ổn định", () => {
    logEvent("warn", "r2", "slow 4210ms");
    logEvent("warn", "r2", "slow 9999ms");
    const lines = readLines("error.log");
    expect(lines).toHaveLength(2);
    const fp1 = lines[0]?.fp;
    const fp2 = lines[1]?.fp;
    expect(typeof fp1).toBe("string");
    expect(fp1).toBe(fp2);
    expect(String(fp1).length).toBeGreaterThan(0);
  });
});
