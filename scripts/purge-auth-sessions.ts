/**
 * D-326 — xoá session Better Auth đang nằm trong Upstash Redis.
 *
 * VÌ SAO CẦN: repo bật `secondaryStorage: redis`, và `findSession`
 * (better-auth/dist/db/internal-adapter.mjs:229-249) trả về **object `user` đã
 * cache**, KHÔNG đọc lại Postgres. Snapshot tạo trước khi cột `roleChosenAt` tồn
 * tại thì không có key đó (`filterOutputFields` chỉ lọc bớt, không thêm field
 * thiếu — @better-auth/core/utils/db.mjs:6-13), nên cổng chọn vai trò sẽ tưởng
 * mọi người đang đăng nhập là "chưa bao giờ được hỏi" và đá hết vào
 * /onboarding/role — dù migration đã backfill đủ. Xoá session = ai cũng đăng
 * nhập lại một lần, snapshot mới đọc từ DB nên có mốc.
 *
 * ⚠️ TUYỆT ĐỐI KHÔNG FLUSH CẢ DATABASE. Cùng một Redis còn giữ:
 *   - `idem:*` — khoá idempotency thanh toán, TTL 24h (src/lib/rate-limit.ts:65).
 *     Xoá là mở đường cho IPN trùng được xử lý lại.
 *   - `rl:*`   — bộ đếm rate-limit.
 * Script này CHỈ đi theo chỉ mục `active-sessions-<userId>` của chính Better
 * Auth: đọc danh sách token trong đó, xoá đúng những token ấy rồi xoá chỉ mục.
 * Không có key nào khác bị chạm tới.
 *
 * MẶC ĐỊNH LÀ CHẠY THỬ (dry-run) — chỉ đếm, không xoá gì:
 *
 *   npx tsx scripts/purge-auth-sessions.ts           # xem sẽ xoá bao nhiêu
 *   npx tsx scripts/purge-auth-sessions.ts --apply   # xoá thật
 *
 * Chạy SAU khi deploy code có cột mốc, không phải trước (xoá trước thì session
 * mới tạo lại vẫn từ code cũ).
 */
import { config } from "dotenv";

config({ path: ".env.local" });
config();

/** Bề mặt Redis tối thiểu mà script cần — đủ để test bằng một keyspace giả. */
export interface SessionRedis {
  scan(cursor: string, opts: { match: string; count?: number }): Promise<[string, string[]]>;
  get<T = unknown>(key: string): Promise<T | null>;
  del(...keys: string[]): Promise<number>;
}

export interface PurgeResult {
  /** Số key chỉ mục `active-sessions-*` tìm thấy. */
  indexKeys: number;
  /** Số key token session tìm thấy trong các chỉ mục đó. */
  tokenKeys: number;
  /** false = chạy thử, không xoá gì. */
  applied: boolean;
}

const INDEX_PREFIX = "active-sessions-";

/**
 * Upstash tự deserialize JSON khi `get`, nên giá trị chỉ mục có thể về dạng
 * chuỗi HOẶC đã là mảng. Chấp cả hai thay vì đoán một kiểu — đoán sai thì script
 * lặng lẽ xoá 0 token và người ta tưởng đã dọn xong.
 */
function readTokens(raw: unknown): string[] {
  const parsed = typeof raw === "string" ? safeParse(raw) : raw;
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((entry) => (entry as { token?: unknown })?.token)
    .filter((token): token is string => typeof token === "string");
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export async function purgeAuthSessions(
  redis: SessionRedis,
  opts: { apply: boolean },
): Promise<PurgeResult> {
  // Con trỏ giữ dưới dạng CHUỖI cho cả vòng lặp: Upstash nhận `string | number`
  // nhưng luôn TRẢ VỀ chuỗi, nên khai `string | number` rồi so với `0` khiến TS
  // báo "no overlap" (đã làm đổ `npm run build` một lần).
  let cursor = "0";
  const indexKeys: string[] = [];
  do {
    const [next, keys] = await redis.scan(cursor, { match: `${INDEX_PREFIX}*`, count: 500 });
    indexKeys.push(...keys);
    cursor = String(next);
  } while (cursor !== "0");

  let tokenKeys = 0;
  for (const indexKey of indexKeys) {
    const tokens = readTokens(await redis.get(indexKey));
    tokenKeys += tokens.length;
    if (!opts.apply) continue;
    // Xoá token TRƯỚC, chỉ mục SAU: đứt giữa chừng thì chỉ mục vẫn còn để chạy
    // lại; đảo lại là mất đường tìm token và chúng nằm mồ côi tới khi hết TTL.
    if (tokens.length) await redis.del(...tokens);
    await redis.del(indexKey);
  }

  return { indexKeys: indexKeys.length, tokenKeys, applied: opts.apply };
}

async function main() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error("Thiếu UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN trong .env.local");
  }
  const apply = process.argv.includes("--apply");
  const { Redis } = await import("@upstash/redis");
  const redis = new Redis({ url, token }) as unknown as SessionRedis;

  const result = await purgeAuthSessions(redis, { apply });
  console.log(
    apply
      ? `✓ Đã xoá ${result.tokenKeys} session của ${result.indexKeys} người dùng. Mọi người cần đăng nhập lại.`
      : `(chạy thử) Sẽ xoá ${result.tokenKeys} session của ${result.indexKeys} người dùng. Thêm --apply để xoá thật.`,
  );
  console.log("  Không chạm tới `idem:*` (idempotency thanh toán) hay `rl:*` (rate limit).");
}

// Chỉ chạy khi gọi trực tiếp bằng tsx; import từ test thì không tự thi hành.
if (process.argv[1]?.includes("purge-auth-sessions")) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
