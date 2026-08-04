import { describe, expect, it } from "vitest";
import { purgeAuthSessions, type SessionRedis } from "./purge-auth-sessions";

/**
 * Điều thật sự phải chứng minh: script chỉ giết session, và KHÔNG chạm
 * `idem:*` (idempotency thanh toán, TTL 24h) hay `rl:*`. Nên test dựng một
 * keyspace giả rồi soi những gì CÒN LẠI — không assert lời gọi mock.
 */
function fakeRedis(initial: Record<string, unknown>) {
  const store = new Map(Object.entries(initial));
  const redis: SessionRedis = {
    async scan(_cursor, opts) {
      const prefix = opts.match.replace(/\*$/, "");
      return ["0", [...store.keys()].filter((k) => k.startsWith(prefix))];
    },
    async get(key) {
      return (store.get(key) ?? null) as never;
    },
    async del(...keys) {
      let n = 0;
      for (const k of keys) if (store.delete(k)) n++;
      return n;
    },
  };
  return { redis, store };
}

const keyspace = () => ({
  "active-sessions-u1": JSON.stringify([
    { token: "tok-a", expiresAt: 1 },
    { token: "tok-b", expiresAt: 2 },
  ]),
  "tok-a": JSON.stringify({ session: {}, user: { id: "u1" } }),
  "tok-b": JSON.stringify({ session: {}, user: { id: "u1" } }),
  "idem:momo-order-1": "1",
  "rl:signin:1.2.3.4": "3",
});

describe("purgeAuthSessions", () => {
  it("chạy thử KHÔNG xoá gì, nhưng vẫn đếm đúng", async () => {
    const { redis, store } = fakeRedis(keyspace());

    const result = await purgeAuthSessions(redis, { apply: false });

    expect(result).toEqual({ indexKeys: 1, tokenKeys: 2, applied: false });
    expect(store.size).toBe(5);
  });

  it("xoá thật thì mất session, còn nguyên idem:* và rl:*", async () => {
    const { redis, store } = fakeRedis(keyspace());

    const result = await purgeAuthSessions(redis, { apply: true });

    expect(result).toEqual({ indexKeys: 1, tokenKeys: 2, applied: true });
    expect([...store.keys()].sort()).toEqual(["idem:momo-order-1", "rl:signin:1.2.3.4"]);
  });

  it("đọc được chỉ mục Upstash đã tự deserialize thành mảng (không chỉ chuỗi JSON)", async () => {
    const { redis, store } = fakeRedis({
      "active-sessions-u2": [{ token: "tok-c", expiresAt: 9 }],
      "tok-c": "{}",
      "idem:x": "1",
    });

    const result = await purgeAuthSessions(redis, { apply: true });

    expect(result.tokenKeys).toBe(1);
    expect([...store.keys()]).toEqual(["idem:x"]);
  });

  it("chỉ mục hỏng/rỗng không làm đổ script — vẫn dọn được key chỉ mục", async () => {
    const { redis, store } = fakeRedis({
      "active-sessions-u3": "khong-phai-json",
      "active-sessions-u4": JSON.stringify([]),
      "idem:y": "1",
    });

    const result = await purgeAuthSessions(redis, { apply: true });

    expect(result).toEqual({ indexKeys: 2, tokenKeys: 0, applied: true });
    expect([...store.keys()]).toEqual(["idem:y"]);
  });

  it("Redis rỗng thì không có gì để làm", async () => {
    const { redis } = fakeRedis({ "idem:z": "1" });
    expect(await purgeAuthSessions(redis, { apply: true })).toEqual({
      indexKeys: 0,
      tokenKeys: 0,
      applied: true,
    });
  });
});
