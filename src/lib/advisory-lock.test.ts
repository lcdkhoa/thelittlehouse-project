import { beforeEach, describe, expect, it, vi } from "vitest";

const { executeRawMock, txMock, transactionMock, calls } = vi.hoisted(() => {
  const calls: string[] = [];
  const executeRawMock = vi.fn(async () => {
    calls.push("lock");
    return 0;
  });
  const txMock = { $executeRaw: executeRawMock };
  const transactionMock = vi.fn(async (fn: (tx: unknown) => Promise<unknown>, _options?: unknown) =>
    fn(txMock),
  );
  return { executeRawMock, txMock, transactionMock, calls };
});

// `server-only` chỉ chạy được trong môi trường Next.js ⇒ stub trong test.
vi.mock("server-only", () => ({}));

vi.mock("./prisma", () => ({
  prisma: { $transaction: transactionMock },
}));

import { withAdvisoryLock } from "./advisory-lock";

beforeEach(() => {
  calls.length = 0;
  executeRawMock.mockClear();
  transactionMock.mockClear();
});

describe("withAdvisoryLock", () => {
  it("trả về giá trị của fn", async () => {
    const result = await withAdvisoryLock("khoá-1", async () => "xong");

    expect(result).toBe("xong");
  });

  it("truyền timeout đủ lớn cho transaction", async () => {
    await withAdvisoryLock("khoá-timeout", async () => null);

    expect(transactionMock).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 10_000,
      timeout: 30_000,
    });
  });

  it("giữ advisory lock trước khi chạy fn và truyền key qua tagged template", async () => {
    await withAdvisoryLock("khoá-1", async () => {
      calls.push("fn");
      return null;
    });

    expect(executeRawMock).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["lock", "fn"]);

    const [strings, ...values] = executeRawMock.mock.calls[0] as unknown as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(Array.isArray(strings)).toBe(true);
    expect(values).toEqual(["khoá-1"]);
  });

  it("fn nhận đúng tx của transaction", async () => {
    const seen: unknown[] = [];
    await withAdvisoryLock("khoá-2", async (tx) => {
      seen.push(tx);
      return null;
    });

    expect(seen).toEqual([txMock]);
  });

  it("fn ném lỗi ⇒ lỗi lan ra ngoài", async () => {
    const boom = new Error("boom");

    await expect(
      withAdvisoryLock("khoá-3", async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
  });
});
