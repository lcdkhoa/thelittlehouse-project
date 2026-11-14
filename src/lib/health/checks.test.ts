import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { checkLogDir, pingDb } from "./checks";

describe("pingDb", () => {
  beforeEach(() => {
    resetPrismaMock();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns ok: true and measured ms when SELECT 1 succeeds", async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ 1: 1 }]);
    const res = await pingDb();
    expect(res.ok).toBe(true);
    expect(typeof res.ms).toBe("number");
    expect(res.ms).toBeGreaterThanOrEqual(0);
  });

  it("returns ok: false and ms: null when query throws without throwing outward", async () => {
    prismaMock.$queryRaw.mockRejectedValue(new Error("Connection refused"));
    const res = await pingDb();
    expect(res.ok).toBe(false);
    expect(res.ms).toBeNull();
  });

  it("times out if query exceeds 5 seconds and returns ok: false", async () => {
    vi.useFakeTimers();
    prismaMock.$queryRaw.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 10_000)),
    );
    const promise = pingDb();
    await vi.advanceTimersByTimeAsync(5_100);
    const res = await promise;
    expect(res.ok).toBe(false);
    expect(res.ms).toBeNull();
    vi.useRealTimers();
  });
});

describe("checkLogDir", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "health-check-test-"));
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it("returns ok: false and nulls when dir is undefined", () => {
    const res = checkLogDir(undefined);
    expect(res).toEqual({ ok: false, usedBytes: null, freeBytes: null });
  });

  it("returns ok: false and nulls when dir does not exist", () => {
    const res = checkLogDir(path.join(tmpDir, "non-existent-sub-folder"));
    expect(res).toEqual({ ok: false, usedBytes: null, freeBytes: null });
  });

  it("probes write/delete, sums *.log* files and gets freeBytes on valid dir", () => {
    // create some dummy log files
    fs.writeFileSync(path.join(tmpDir, "error.log"), "hello 10 bytes");
    fs.writeFileSync(path.join(tmpDir, "error.log.1"), "five5");
    fs.writeFileSync(path.join(tmpDir, "app.log"), "1234");
    fs.writeFileSync(path.join(tmpDir, "other.txt"), "should not be counted");

    const expectedUsed = 14 + 5 + 4; // size of error.log, error.log.1, app.log

    const res = checkLogDir(tmpDir);
    expect(res.ok).toBe(true);
    expect(res.usedBytes).toBe(expectedUsed);
    expect(typeof res.freeBytes).toBe("number");
    expect(res.freeBytes).toBeGreaterThan(0);

    // .health-probe must be cleaned up
    expect(fs.existsSync(path.join(tmpDir, ".health-probe"))).toBe(false);
  });
});
