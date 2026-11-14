import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Chạy `fn` trong một transaction giữ advisory lock của Postgres theo `key` (D-441).
 * Hai request cùng key xếp hàng: request sau chỉ chạy khi transaction trước commit/rollback.
 * Dùng cho "đếm rồi tạo" / "lọc trùng rồi tạo" — chặn đua giữa hai request song song.
 */
export async function withAdvisoryLock<T>(
  key: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      return fn(tx);
    },
    // Vòng tạo thông báo + thời gian chờ khoá đều tính vào timeout.
    { maxWait: 10_000, timeout: 30_000 },
  );
}
