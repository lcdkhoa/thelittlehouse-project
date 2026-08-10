# Sinh transcript tự động cho audio (ASR) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` (Inline
> Execution). **KHÔNG dùng `subagent-driven-development`** — đây là luật của repo, xem `CLAUDE.md`
> §Conventions. Các bước dùng cú pháp checkbox (`- [ ]`) để theo dõi.

**Goal:** Giáo viên bấm một nút để Cloudflare Workers AI chép lời file audio thành transcript, chạy
nền, có hạn mức theo gói.

**Architecture:** Next (Vercel) giữ toàn bộ RBAC + hạn mức + Prisma; một Cloudflare Worker riêng
nhận việc qua Queue, đọc file thẳng từ R2 binding, gọi Workers AI, rồi gọi ngược một callback ký
HMAC. Client poll một route trạng thái riêng. Worker **không biết gì về database**.

**Tech Stack:** Next 16 App Router, Prisma 7 + Postgres (schema `littlehouse`), Cloudflare Workers
AI (`@cf/openai/whisper-large-v3-turbo`) + Queues + R2 + KV, wrangler, Vitest (+
`@cloudflare/vitest-pool-workers`), MUI 9.

**Spec:** `docs/superpowers/specs/2026-08-10-audio-asr-transcript-design.md` — đọc trước khi bắt
đầu. Mọi số và tên trong plan này lấy từ đó.

## Global Constraints

- **KHÔNG BỊA CODE.** Task 1 là spike xác minh API Cloudflare. Không task nào sau đó được viết code
  gọi `env.AI.run` khác với thứ Task 1 đã đo được thật.
- Mọi route chạm DB: `export const runtime = "nodejs"` và `export const dynamic = "force-dynamic"`.
- Mọi write bọc try/catch, uỷ cho `handleApiError(err, "<METHOD /path>")`.
- Envelope: `jsonOk(data)` / `jsonError(status, message)` từ `@/lib/api-helpers`.
- Chuỗi người dùng thấy phải có ở **cả** `src/i18n/messages/vi.ts` **và** `en.ts`. Không hardcode.
- Báo lỗi 3 tầng: `FEATURE_LOCKED` ⇒ banner; 500/mạng ⇒ toast. **Không disable nút submit.**
- Test theo **hành vi**, phủ đủ **4 vai**: `student` / teacher-owner / **co-teacher ACCEPTED** /
  `admin` (D-213). Ngưỡng ~70% coverage trên code mới (D-234).
- Bug fix ⇒ test đỏ TRƯỚC, thấy đỏ rồi mới sửa.
- `npx prettier --write` **chỉ trên file vừa sửa**. **Không bao giờ** `npm run format`.
- Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** trailer `Co-Authored-By`.
- Hằng số chốt: `ASR_MAX_FILE_SECONDS = 3600`, **`ASR_DAILY_SECONDS_CAP = 9000`**,
  `ASR_MAX_CONCURRENT_JOBS_PER_OWNER = 1`. Seed `asr_minutes_per_month`: free **10**, premium
  **120**, ultra **600**.
- **Tài khoản Cloudflare ở gói FREE** (quyết định #17, spec §4.2b). Không trả $5. Hệ quả: vượt
  10.000 neurons/ngày là **LỖI** chứ không phải hoá đơn ⇒ trần ngày của ta là hàng rào **cứng**,
  hạ xuống 150 phút để chừa 64 phút đệm.
- **Free cho 10 ms CPU mỗi lần gọi** (Paid: 30 s) và 128 MB/isolate ở cả hai gói. Chờ mạng không
  tính vào CPU; **tính toán của ta thì có**. Không được vật chất hoá audio thành mảng số — xem
  Task 12 Step 5.
- Tập key lỗi ĐÓNG, không bao giờ đổi tên/xoá: `asr.failed`, `asr.tooLong`,
  `asr.unsupportedFormat`, `asr.providerError`, `asr.jobInFlight`, `asr.dailyCapReached`.

## File Structure

| File                                                           | Trách nhiệm                                                             |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `workers/asr/PROBE.md`                                         | Kết quả spike Task 1 — hợp đồng thật của Workers AI                     |
| `prisma/migrations/<ts>_asr_transcript/migration.sql`          | 5 cột `MediaAsset`, enum, `OwnerUsage.asrSeconds`, bảng `AsrDailyUsage` |
| `src/lib/asr-core.ts`                                          | Logic thuần: hằng số, key lỗi, `dailyKey`, `canStart`                   |
| `src/lib/asr-hmac.ts`                                          | Ký + verify HMAC hai chiều (thuần, dùng `node:crypto`)                  |
| `src/lib/asr-server.ts`                                        | `server-only`: `assertAsrAllowed`, `recordAsrUsage`, `usedAsrSeconds`   |
| `src/app/api/media/assets/[id]/transcribe/route.ts`            | POST khởi job                                                           |
| `src/app/api/media/assets/[id]/transcribe/callback/route.ts`   | POST callback từ Worker                                                 |
| `src/app/api/media/assets/[id]/transcribe/status/route.ts`     | GET trạng thái để poll                                                  |
| `workers/asr/src/index.ts`                                     | Worker: `/enqueue` + queue consumer                                     |
| `src/components/Media/TranscriptGenerator/index.tsx`           | Component dùng chung (nút + ngôn ngữ + dialog + chip)                   |
| `src/components/Media/TranscriptGenerator/useTranscriptJob.ts` | Hook polling                                                            |

---

### Task 1: Spike — đo hợp đồng thật của Workers AI

Không có bước này thì mọi task sau là phỏng đoán. **Không viết code sản phẩm ở task này.**

**Files:**

- Create: `workers/asr/PROBE.md`

- [ ] **Step 1: Tạo tài nguyên (KHÔNG cần nâng gói)**

Owner làm, agent không có quyền dashboard. **Giữ nguyên gói Workers Free** — spec §4.2b:

1. `wrangler queues create asr-jobs`
2. `wrangler kv namespace create ASR_CACHE`
3. Xác nhận bucket R2 `little-house-webapp` **cùng tài khoản** với Worker.

Ghi lại queue id + KV id vào `PROBE.md`. Cả Queues lẫn Workers AI đều có trên gói Free.

- [ ] **Step 2: Gọi thử model bằng REST, đo hợp đồng**

Lấy một file mp3 ngắn thật từ R2 (mở `/teach/multimedia`, copy URL public), rồi:

```bash
curl -s -X POST \
  "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/ai/run/@cf/openai/whisper-large-v3-turbo" \
  -H "Authorization: Bearer $CF_AI_TOKEN" \
  -H "Content-Type: application/octet-stream" \
  --data-binary @sample.mp3 > probe-binary.json ; head -c 800 probe-binary.json
```

Nếu binary bị từ chối, thử biến thể JSON + base64:

```bash
B64=$(base64 -w0 sample.mp3)
curl -s -X POST \
  "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/ai/run/@cf/openai/whisper-large-v3-turbo" \
  -H "Authorization: Bearer $CF_AI_TOKEN" -H "Content-Type: application/json" \
  -d "{\"audio\":\"$B64\",\"task\":\"transcribe\",\"language\":\"en\"}" > probe-json.json
head -c 800 probe-json.json
```

- [ ] **Step 3: Ghi PROBE.md**

Phải trả lời **đúng 6 câu**, mỗi câu kèm trích đoạn JSON thật (câu 6 kèm output `wrangler tail`):

1. Trường `audio` nhận gì (binary stream / mảng số / chuỗi base64)?
2. `task` và `language` có được chấp nhận không, tên chính xác?
3. Đầu ra có `transcription_info.duration` (hoặc tên khác) không? **Nếu KHÔNG có trường độ dài,
   dừng lại và báo owner** — toàn bộ kế toán hạn mức của spec dựa trên số này.
4. `segments[].vtt` là đoạn rời hay tài liệu WebVTT hoàn chỉnh? Nếu rời, ghi cách ghép.
5. File lớn nhất gọi được là bao nhiêu MB / bao nhiêu phút?
6. **CPU time thật của một lần chạy** trên file mp3 ~5 MB. Dựng một Worker tối thiểu chỉ làm
   `BUCKET.get` → `AI.run`, deploy, gọi một lần, rồi đọc `npx wrangler tail --format pretty` — dòng
   log ghi CPU time. **Ngưỡng Free là 10 ms.** Ghi con số đo được, và ghi biến thể truyền audio nào
   cho CPU thấp nhất. Chờ mạng không tính vào CPU, nhưng mọi phép biến đổi buffer của ta thì có.

- [ ] **Step 4: Commit**

```bash
git add workers/asr/PROBE.md
git commit -m "docs(asr): đo hợp đồng thật của Workers AI whisper-large-v3-turbo"
```

**GATE:** dừng cho owner xem `PROBE.md` trước khi sang Task 2.

- Câu 3 trả lời "không có trường độ dài" ⇒ **dừng hẳn**, spec §7 phải thiết kế lại.
- Câu 6 đo > 10 ms CPU với **mọi** biến thể truyền audio ⇒ **dừng hỏi owner**: hoặc nâng lên
  Workers Paid ($5/tháng, ngưỡng 30 s), hoặc bỏ hướng Worker. Không tự quyết chi tiêu.

---

### Task 2: Schema + migration

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260810000000_asr_transcript/migration.sql`

**Interfaces:**

- Produces: `MediaAsset.transcriptVtt|transcriptStatus|transcriptJobId|transcriptLang|transcriptError`,
  enum `TranscriptJobStatus`, `OwnerUsage.asrSeconds`, model `AsrDailyUsage`.

- [ ] **Step 1: Thêm enum + cột vào schema**

Trong `prisma/schema.prisma`, cạnh `enum MediaStatus`:

```prisma
enum TranscriptJobStatus {
  PENDING
  READY
  FAILED

  @@schema("littlehouse")
}
```

Trong `model MediaAsset`, ngay dưới `transcriptSource`:

```prisma
  /// WebVTT có timestamp do ASR trả về. PHẢI về null mỗi khi `transcript` bị ghi
  /// tay, và bị xoá khi thay file (replace) — nếu không nó mô tả một văn bản khác
  /// với `transcript` đang nằm cạnh, tức dữ liệu SAI (spec §4.1).
  transcriptVtt    String?
  /// null = chưa từng chạy ASR (đúng cho mọi asset cũ, kể cả bản gõ tay).
  /// Cố ý KHÔNG có RUNNING: luồng chỉ đi PENDING → READY/FAILED (spec §4.1).
  transcriptStatus TranscriptJobStatus?
  /// Khoá idempotency. Callback mang jobId khác bị bỏ qua — thiếu nó là trừ
  /// hạn mức hai lần khi Queue retry.
  transcriptJobId  String?
  transcriptLang   String?
  /// KEY i18n, không phải câu tiếng Anh. Tập key là ĐÓNG (spec §5.2).
  transcriptError  String?
```

Trong `model OwnerUsage`, dưới `bandwidthNotifiedPct`:

```prisma
  /// Giây audio đã sinh transcript tự động trong kỳ. Chặn CỨNG, nên không có
  /// notifiedPct đi kèm như bandwidth.
  asrSeconds Int @default(0)
```

Cuối file, model mới:

```prisma
/// Trần CHI PHÍ toàn hệ thống cho ASR. Cần vì free tier Workers AI là
/// 10.000 neurons/NGÀY cho CẢ TÀI KHOẢN (~214 phút), không phải cho mỗi giáo
/// viên — hạn mức per-owner không hề bảo vệ nó (spec §4.2b).
model AsrDailyUsage {
  /// Ngày UTC "YYYY-MM-DD". So sánh như chuỗi, không bao giờ parse.
  date    String @id
  seconds Int    @default(0)

  @@map("asr_daily_usage")
  @@schema("littlehouse")
}
```

- [ ] **Step 2: Hand-author migration SQL**

`prisma migrate dev` hỏng ở shadow DB trong môi trường này (schema `auth` của Supabase không tồn
tại). Viết tay `prisma/migrations/20260810000000_asr_transcript/migration.sql`:

```sql
CREATE TYPE "littlehouse"."TranscriptJobStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

ALTER TABLE "littlehouse"."media_assets"
  ADD COLUMN "transcriptVtt" TEXT,
  ADD COLUMN "transcriptStatus" "littlehouse"."TranscriptJobStatus",
  ADD COLUMN "transcriptJobId" TEXT,
  ADD COLUMN "transcriptLang" TEXT,
  ADD COLUMN "transcriptError" TEXT;

ALTER TABLE "littlehouse"."owner_usage"
  ADD COLUMN "asrSeconds" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "littlehouse"."asr_daily_usage" (
  "date" TEXT NOT NULL,
  "seconds" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "asr_daily_usage_pkey" PRIMARY KEY ("date")
);
```

**Kiểm tên bảng thật trước khi chạy:** `grep -n '@@map' prisma/schema.prisma | grep -i 'media_asset\|owner_usage'`. Nếu `@@map` khác `media_assets`/`owner_usage`, sửa SQL theo tên thật.

- [ ] **Step 3: Sinh client + kiểm**

```bash
npm run db:generate
npx tsc --noEmit -p tsconfig.json
```

Expected: không lỗi. Nếu `tsc` im lặng bỏ qua repo, xoá `.next/dev/types` rồi chạy lại (D-200).

- [ ] **Step 4: Áp lên DB**

```bash
npm run db:migrate:deploy
```

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(asr): schema cho transcript tự động + trần chi phí theo ngày"
```

---

### Task 3: `src/lib/asr-core.ts` — logic thuần

**Files:**

- Create: `src/lib/asr-core.ts`
- Test: `src/lib/asr-core.test.ts`

**Interfaces:**

- Produces: `ASR_MAX_FILE_SECONDS`, `ASR_DAILY_SECONDS_CAP`, `ASR_MAX_CONCURRENT_JOBS_PER_OWNER`,
  `ASR_ERROR_KEYS`, `AsrLanguage`, `dailyKey(now: Date): string`,
  `isAsrErrorKey(v: unknown): boolean`.

- [ ] **Step 1: Viết test đỏ**

`src/lib/asr-core.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  ASR_DAILY_SECONDS_CAP,
  ASR_MAX_CONCURRENT_JOBS_PER_OWNER,
  ASR_MAX_FILE_SECONDS,
  dailyKey,
  isAsrErrorKey,
} from "./asr-core";

describe("dailyKey", () => {
  it("bucket theo ngày UTC, đệm 0 hai chữ số", () => {
    expect(dailyKey(new Date("2026-08-09T23:59:59Z"))).toBe("2026-08-09");
    expect(dailyKey(new Date("2026-01-05T00:00:00Z"))).toBe("2026-01-05");
  });

  it("dùng UTC chứ không dùng giờ máy — 07:00 giờ VN vẫn là ngày UTC trước đó", () => {
    // 2026-08-10T00:30+07:00 === 2026-08-09T17:30Z
    expect(dailyKey(new Date("2026-08-09T17:30:00Z"))).toBe("2026-08-09");
  });
});

describe("hằng số trần", () => {
  it("giữ đúng giá trị spec §4.4 — đổi số này là đổi hợp đồng chi phí", () => {
    expect(ASR_MAX_FILE_SECONDS).toBe(3600);
    expect(ASR_DAILY_SECONDS_CAP).toBe(9000);
    expect(ASR_MAX_CONCURRENT_JOBS_PER_OWNER).toBe(1);
  });
});

describe("isAsrErrorKey", () => {
  it("chấp nhận key trong tập đóng", () => {
    expect(isAsrErrorKey("asr.tooLong")).toBe(true);
  });

  it("từ chối key lạ — key lạ lọt vào DB sẽ hiện chuỗi thô cho giáo viên", () => {
    expect(isAsrErrorKey("asr.somethingNew")).toBe(false);
    expect(isAsrErrorKey(null)).toBe(false);
    expect(isAsrErrorKey(42)).toBe(false);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/asr-core.test.ts`
Expected: FAIL — `Failed to resolve import "./asr-core"`.

- [ ] **Step 3: Viết `src/lib/asr-core.ts`**

```ts
/**
 * Logic thuần cho ASR transcript (D-365) — không Prisma, không React, không
 * "server-only". Giữ thuần để cả route Next lẫn test chạy được mà không cần
 * DATABASE_URL (bẫy D-248: import `@/lib/api-helpers` ở đây sẽ kéo theo auth →
 * prisma và ném ngay lúc import).
 */

/** Trần độ dài MỘT file. Hạn mức chỉ kiểm được TRƯỚC khi biết độ dài thật, nên
 *  thiếu trần này thì một file 3 tiếng đốt sạch hạn mức tháng trong một lần bấm. */
export const ASR_MAX_FILE_SECONDS = 3600;

/** Trần toàn hệ thống mỗi ngày: 150 phút, dưới trần free 214 phút.
 *  Ta ở gói Workers FREE, nên vượt trần nhà cung cấp là LỖI chứ không phải hoá
 *  đơn ⇒ đây là hàng rào CỨNG, và 64 phút đệm là để nuốt trọn một file dài nhất
 *  lọt qua vì đếm-sau. Nâng lên Paid rồi thì con số này nới được (spec §4.2b). */
export const ASR_DAILY_SECONDS_CAP = 9_000;

/** Mỗi owner chỉ một job đang bay. Không có nó, N tab bấm cùng lúc đều qua
 *  pre-check và vượt trần N × 60 phút (spec §7.1). */
export const ASR_MAX_CONCURRENT_JOBS_PER_OWNER = 1;

export type AsrLanguage = "en" | "vi" | null;

/**
 * Tập key lỗi ĐÓNG. `transcriptError` lưu key i18n TRONG DB, và `translate()`
 * trả về chính cái key khi thiếu message (src/i18n/index.ts:44) ⇒ đổi tên hay xoá
 * một key ở đây sẽ làm mọi hàng cũ hiện chuỗi thô. Thêm được, không sửa, không xoá.
 */
export const ASR_ERROR_KEYS = [
  "asr.failed",
  "asr.tooLong",
  "asr.unsupportedFormat",
  "asr.providerError",
  "asr.jobInFlight",
  "asr.dailyCapReached",
] as const;

export type AsrErrorKey = (typeof ASR_ERROR_KEYS)[number];

export function isAsrErrorKey(value: unknown): value is AsrErrorKey {
  return typeof value === "string" && (ASR_ERROR_KEYS as readonly string[]).includes(value);
}

/** Ngày UTC "YYYY-MM-DD" — bucket cho AsrDailyUsage. So sánh như chuỗi, không parse. */
export function dailyKey(now: Date): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/asr-core.test.ts`
Expected: PASS, 5 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/asr-core.ts src/lib/asr-core.test.ts
git add src/lib/asr-core.ts src/lib/asr-core.test.ts
git commit -m "feat(asr): hằng số, tập key lỗi đóng và bucket ngày UTC"
```

---

### Task 4: `src/lib/asr-hmac.ts` — ký và xác thực hai chiều

**Files:**

- Create: `src/lib/asr-hmac.ts`
- Test: `src/lib/asr-hmac.test.ts`

**Interfaces:**

- Produces: `signAsrPayload(secret, body, nowMs): { signature, timestamp }`,
  `verifyAsrSignature({ secret, body, signature, timestamp, nowMs }): boolean`,
  `ASR_SIGNATURE_HEADER = "x-asr-signature"`, `ASR_TIMESTAMP_HEADER = "x-asr-timestamp"`,
  `ASR_MAX_SKEW_MS = 300_000`.

- [ ] **Step 1: Viết test đỏ**

`src/lib/asr-hmac.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { ASR_MAX_SKEW_MS, signAsrPayload, verifyAsrSignature } from "./asr-hmac";

const SECRET = "s3cr3t";
const BODY = JSON.stringify({ jobId: "job_1", text: "hello" });
const NOW = 1_760_000_000_000;

describe("signAsrPayload + verifyAsrSignature", () => {
  it("chữ ký hợp lệ được chấp nhận", () => {
    const { signature, timestamp } = signAsrPayload(SECRET, BODY, NOW);
    expect(
      verifyAsrSignature({ secret: SECRET, body: BODY, signature, timestamp, nowMs: NOW }),
    ).toBe(true);
  });

  it("BODY bị sửa một ký tự thì hỏng — chữ ký phải phủ cả body, không chỉ timestamp", () => {
    const { signature, timestamp } = signAsrPayload(SECRET, BODY, NOW);
    const tampered = JSON.stringify({ jobId: "job_1", text: "hellO" });
    expect(
      verifyAsrSignature({ secret: SECRET, body: tampered, signature, timestamp, nowMs: NOW }),
    ).toBe(false);
  });

  it("sai secret thì hỏng", () => {
    const { signature, timestamp } = signAsrPayload(SECRET, BODY, NOW);
    expect(
      verifyAsrSignature({ secret: "other", body: BODY, signature, timestamp, nowMs: NOW }),
    ).toBe(false);
  });

  it("quá hạn lệch giờ thì từ chối — chống replay", () => {
    const { signature, timestamp } = signAsrPayload(SECRET, BODY, NOW);
    const late = NOW + ASR_MAX_SKEW_MS + 1;
    expect(
      verifyAsrSignature({ secret: SECRET, body: BODY, signature, timestamp, nowMs: late }),
    ).toBe(false);
  });

  it("lệch giờ về QUÁ KHỨ cũng bị từ chối — đồng hồ Worker chạy nhanh không phải giấy phép", () => {
    const { signature, timestamp } = signAsrPayload(SECRET, BODY, NOW);
    const early = NOW - ASR_MAX_SKEW_MS - 1;
    expect(
      verifyAsrSignature({ secret: SECRET, body: BODY, signature, timestamp, nowMs: early }),
    ).toBe(false);
  });

  it("timestamp rác không làm nổ hàm", () => {
    expect(
      verifyAsrSignature({
        secret: SECRET,
        body: BODY,
        signature: "deadbeef",
        timestamp: "not-a-number",
        nowMs: NOW,
      }),
    ).toBe(false);
  });

  it("chữ ký khác độ dài không làm timingSafeEqual ném lỗi", () => {
    expect(
      verifyAsrSignature({
        secret: SECRET,
        body: BODY,
        signature: "ab",
        timestamp: String(NOW),
        nowMs: NOW,
      }),
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/asr-hmac.test.ts`
Expected: FAIL — không resolve được `./asr-hmac`.

- [ ] **Step 3: Viết `src/lib/asr-hmac.ts`**

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Ký/xác thực cho kênh máy-với-máy giữa Next và Cloudflare Worker (D-365).
 *
 * Ký CẢ BODY chứ không chỉ dùng bearer token kiểu CRON_SECRET: body của callback
 * mang chính nội dung sẽ được ghi vào DB, nên một token tĩnh chỉ chứng minh
 * "ai đó biết secret", không chứng minh "nội dung này chưa bị sửa".
 */

export const ASR_SIGNATURE_HEADER = "x-asr-signature";
export const ASR_TIMESTAMP_HEADER = "x-asr-timestamp";

/** Cửa sổ chấp nhận lệch giờ, hai chiều. */
export const ASR_MAX_SKEW_MS = 300_000;

function digest(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function signAsrPayload(
  secret: string,
  body: string,
  nowMs: number,
): { signature: string; timestamp: string } {
  const timestamp = String(nowMs);
  return { signature: digest(secret, timestamp, body), timestamp };
}

export function verifyAsrSignature(opts: {
  secret: string;
  body: string;
  signature: string | null;
  timestamp: string | null;
  nowMs: number;
}): boolean {
  const { secret, body, signature, timestamp, nowMs } = opts;
  if (!secret || !signature || !timestamp) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  if (Math.abs(nowMs - ts) > ASR_MAX_SKEW_MS) return false;

  const expected = Buffer.from(digest(secret, timestamp, body), "utf8");
  const received = Buffer.from(signature, "utf8");
  // timingSafeEqual NÉM khi độ dài lệch, nên phải chặn trước — và so độ dài
  // trước là an toàn vì độ dài của hex digest không phải bí mật.
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/asr-hmac.test.ts`
Expected: PASS, 7 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/asr-hmac.ts src/lib/asr-hmac.test.ts
git add src/lib/asr-hmac.ts src/lib/asr-hmac.test.ts
git commit -m "feat(asr): ký HMAC hai chiều phủ cả body, chống replay"
```

---

### Task 5: Feature key `asr_minutes_per_month` + seed + i18n

**Files:**

- Modify: `src/configs/features.ts`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Modify: file seed plan-feature (tìm bằng `grep -rn "storage_max_mb" prisma/ scripts/`)
- Test: `src/configs/features.test.ts` (thêm case; nếu chưa có file thì tạo)

**Interfaces:**

- Produces: `FEATURES.ASR_MINUTES_PER_MONTH === "asr_minutes_per_month"`.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/configs/features.test.ts`:

```ts
import { FEATURE_REGISTRY, FEATURES } from "./features";

describe("asr_minutes_per_month", () => {
  it("có trong registry, kiểu number, fail-closed về 0", () => {
    const def = FEATURE_REGISTRY.asr_minutes_per_month;
    expect(def.type).toBe("number");
    expect(def.default).toBe(0);
    expect(def.unit).toBe("minutes");
  });

  it("lộ ra qua map FEATURES", () => {
    expect(FEATURES.ASR_MINUTES_PER_MONTH).toBe("asr_minutes_per_month");
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/configs/features.test.ts`
Expected: FAIL — `FEATURE_REGISTRY.asr_minutes_per_month` là `undefined`.

- [ ] **Step 3: Thêm key**

Trong `src/configs/features.ts`, ngay sau `storage_max_mb`:

```ts
  // Số PHÚT audio một chủ khoá được sinh transcript TỰ ĐỘNG trong một tháng
  // dương lịch (D-365). Seed free 10 / premium 120 / ultra 600. Resolve trên tier
  // CHỦ ASSET (MediaAsset.ownerId) — tức chủ khoá với upload trong khoá, chính
  // actor với upload ngân hàng câu hỏi. Admin bypass cổng này nhưng KHÔNG bypass
  // trần ngày toàn cục (đó là trần chi phí hạ tầng, không phải cổng bán hàng).
  //
  // KHÔNG mâu thuẫn với D-251 "transcript miễn phí mọi gói": GÕ TAY vẫn miễn phí
  // vĩnh viễn; chỉ việc SINH TỰ ĐỘNG mới bị gate, vì nó tiêu quota Cloudflare
  // dùng chung cho toàn bộ giáo viên của hệ thống.
  //
  // free = 10 chứ không phải 0 là quyết định PM: chặn hẳn thì giáo viên free
  // không bao giờ biết tính năng tồn tại để mà muốn nâng gói.
  asr_minutes_per_month: {
    key: "asr_minutes_per_month",
    type: "number",
    default: 0, // fail-closed khi DB không có hàng — KHÔNG phải giá trị gói free
    unit: "minutes",
    category: FeatureCategory.Authoring,
  },
```

- [ ] **Step 4: Thêm tên hiển thị ở CẢ HAI ngôn ngữ (D-200)**

Tìm khối `features.names` rồi thêm:

`src/i18n/messages/vi.ts` → `"features.names.asr_minutes_per_month": "Phút chép lời tự động / tháng"`
`src/i18n/messages/en.ts` → `"features.names.asr_minutes_per_month": "Auto-transcription minutes / month"`

**Kiểm cấu trúc trước khi sửa:** `grep -n "storage_max_mb" src/i18n/messages/vi.ts` để thấy khối
đó là object lồng hay key phẳng, rồi làm theo đúng dạng đang có.

- [ ] **Step 5: Seed giá trị 10 / 120 / 600**

```bash
grep -rn "storage_max_mb" prisma/ scripts/ --include=*.ts --include=*.sql
```

Thêm hàng theo đúng khuôn file seed tìm được: free `10`, premium `120`, ultra `600`, `enabled: true`
cả ba.

- [ ] **Step 6: Chạy để thấy XANH**

Run: `npx vitest run src/configs/features.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/configs/features.ts src/configs/features.test.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A
git commit -m "feat(asr): feature key asr_minutes_per_month + seed 10/120/600"
```

---

### Task 6: `src/lib/asr-server.ts` — cổng và kế toán

**Files:**

- Create: `src/lib/asr-server.ts`
- Test: `src/lib/asr-server.test.ts`

**Interfaces:**

- Consumes: `asr-core.ts` (Task 3), `getLimitForTier` (`@/lib/entitlements`), `effectiveTier`
  (`@/lib/subscription-core`), `periodKey` (`@/lib/usage-metering-core`), `FeatureError`
  (`@/lib/entitlements-core`).
- Produces: `assertAsrAllowed({ ownerId, isAdmin, now }): Promise<void>`,
  `recordAsrUsage(tx, { ownerId, seconds, now }): Promise<void>`,
  `AsrDailyCapError` (class, `status = 429`, `key = "asr.dailyCapReached"`),
  `AsrJobInFlightError` (class, `status = 409`, `key = "asr.jobInFlight"`).

- [ ] **Step 1: Viết test đỏ**

`src/lib/asr-server.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = {
  user: { findUnique: vi.fn() },
  ownerUsage: { findUnique: vi.fn(), upsert: vi.fn() },
  asrDailyUsage: { findUnique: vi.fn(), upsert: vi.fn() },
  mediaAsset: { count: vi.fn() },
};
vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./entitlements", () => ({ getLimitForTier: vi.fn() }));

import { getLimitForTier } from "./entitlements";
import { AsrDailyCapError, AsrJobInFlightError, assertAsrAllowed } from "./asr-server";
import { FeatureError } from "./entitlements-core";

const NOW = new Date("2026-08-10T10:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.user.findUnique.mockResolvedValue({ tier: "premium", tierExpiresAt: null });
  prismaMock.ownerUsage.findUnique.mockResolvedValue({ asrSeconds: 0 });
  prismaMock.asrDailyUsage.findUnique.mockResolvedValue({ seconds: 0 });
  prismaMock.mediaAsset.count.mockResolvedValue(0);
  vi.mocked(getLimitForTier).mockResolvedValue(120);
});

describe("assertAsrAllowed", () => {
  it("cho qua khi còn hạn mức, không job nào đang bay, chưa chạm trần ngày", async () => {
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: false, now: NOW }),
    ).resolves.toBeUndefined();
  });

  it("hạn mức tháng = 0 ⇒ FeatureError (banner nâng gói)", async () => {
    vi.mocked(getLimitForTier).mockResolvedValue(0);
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: false, now: NOW }),
    ).rejects.toBeInstanceOf(FeatureError);
  });

  it("đã dùng hết phút tháng ⇒ FeatureError", async () => {
    prismaMock.ownerUsage.findUnique.mockResolvedValue({ asrSeconds: 120 * 60 });
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: false, now: NOW }),
    ).rejects.toBeInstanceOf(FeatureError);
  });

  it("SÁT trần vẫn cho chạy đúng một lần — vượt trần tối đa một file là CÓ CHỦ Ý (spec §7.1)", async () => {
    prismaMock.ownerUsage.findUnique.mockResolvedValue({ asrSeconds: 120 * 60 - 1 });
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: false, now: NOW }),
    ).resolves.toBeUndefined();
  });

  it("đã có job của CÙNG OWNER đang bay ⇒ AsrJobInFlightError, kể cả trên asset khác", async () => {
    prismaMock.mediaAsset.count.mockResolvedValue(1);
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: false, now: NOW }),
    ).rejects.toBeInstanceOf(AsrJobInFlightError);
  });

  it("chạm trần ngày toàn cục ⇒ AsrDailyCapError", async () => {
    prismaMock.asrDailyUsage.findUnique.mockResolvedValue({ seconds: 9_000 });
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: false, now: NOW }),
    ).rejects.toBeInstanceOf(AsrDailyCapError);
  });

  it("admin bỏ qua cổng TIER nhưng KHÔNG bỏ qua trần ngày — đó là trần chi phí, không phải cổng bán hàng", async () => {
    vi.mocked(getLimitForTier).mockResolvedValue(0);
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: true, now: NOW }),
    ).resolves.toBeUndefined();

    prismaMock.asrDailyUsage.findUnique.mockResolvedValue({ seconds: 9_000 });
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: true, now: NOW }),
    ).rejects.toBeInstanceOf(AsrDailyCapError);
  });

  it("admin VẪN bị khoá đồng thời — trần đồng thời bảo vệ bất biến vượt trần, không phải bán hàng", async () => {
    prismaMock.mediaAsset.count.mockResolvedValue(1);
    await expect(
      assertAsrAllowed({ ownerId: "u1", isAdmin: true, now: NOW }),
    ).rejects.toBeInstanceOf(AsrJobInFlightError);
  });

  it("gói đã hết hạn đọc như free — tier hết hạn không được cấp hạn mức lớn", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: new Date("2026-01-01T00:00:00Z"),
    });
    await assertAsrAllowed({ ownerId: "u1", isAdmin: false, now: NOW });
    expect(vi.mocked(getLimitForTier).mock.calls[0][0]).toBe("free");
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/asr-server.test.ts`
Expected: FAIL — không resolve được `./asr-server`.

- [ ] **Step 3: Viết `src/lib/asr-server.ts`**

```ts
import "server-only";
import { FeatureError } from "@/lib/entitlements-core";
import { getLimitForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";
import { periodKey } from "@/lib/usage-metering-core";
import { prisma } from "./prisma";
import { ASR_DAILY_SECONDS_CAP, ASR_MAX_CONCURRENT_JOBS_PER_OWNER, dailyKey } from "./asr-core";

/**
 * Cổng + kế toán cho ASR (D-365). BA tầng chặn, mỗi tầng bảo vệ một thứ khác nhau:
 *
 *  1. Hạn mức THÁNG theo tier chủ asset  → bán hàng. Admin bypass.
 *  2. Khoá ĐỒNG THỜI theo owner          → bảo vệ bất biến "vượt trần tối đa một
 *     file" (spec §7.1). Admin KHÔNG bypass: bất biến không phải chuyện gói cước.
 *  3. Trần NGÀY toàn hệ thống            → trần chi phí hạ tầng. Admin KHÔNG bypass.
 *
 * Trộn ba thứ này làm một là cách chắc chắn nhất để sau này ai đó "cho admin bypass
 * hết" rồi phá cả hai bất biến còn lại.
 */

export class AsrDailyCapError extends Error {
  readonly status = 429 as const;
  readonly key = "asr.dailyCapReached" as const;
  constructor() {
    super("Daily ASR capacity reached");
    this.name = "AsrDailyCapError";
  }
}

export class AsrJobInFlightError extends Error {
  readonly status = 409 as const;
  readonly key = "asr.jobInFlight" as const;
  constructor() {
    super("Another transcription is already running");
    this.name = "AsrJobInFlightError";
  }
}

/** Giây ASR owner đã tiêu trong tháng của `now`. */
export async function usedAsrSeconds(ownerId: string, now: Date): Promise<number> {
  const row = await prisma.ownerUsage.findUnique({
    where: { ownerId_period: { ownerId, period: periodKey(now) } },
    select: { asrSeconds: true },
  });
  return row?.asrSeconds ?? 0;
}

export async function assertAsrAllowed(opts: {
  ownerId: string;
  isAdmin: boolean;
  now: Date;
}): Promise<void> {
  const { ownerId, isAdmin, now } = opts;

  // 1) Hạn mức tháng theo tier chủ asset. Admin bypass.
  if (!isAdmin) {
    const owner = await prisma.user.findUnique({
      where: { id: ownerId },
      select: { tier: true, tierExpiresAt: true },
    });
    // Tier đã hết hạn (trước khi cron ngày lật cột) phải đọc như free, nếu không
    // nó vẫn cấp hạn mức của gói đã hết tiền.
    const tier = effectiveTier(owner?.tier, owner?.tierExpiresAt, now);
    const limitMinutes = await getLimitForTier(tier, "asr_minutes_per_month");
    const used = await usedAsrSeconds(ownerId, now);
    if (limitMinutes <= 0 || used >= limitMinutes * 60) {
      throw new FeatureError("asr_minutes_per_month", null, {
        message: "Monthly transcription limit reached",
        limit: limitMinutes,
        current: Math.round(used / 60),
      });
    }
  }

  // 2) Một job mỗi owner. Guard theo ASSET (409 ở route) không chặn được hai
  //    asset khác nhau của cùng người bấm song song — đó chính là lỗ B2.
  const inFlight = await prisma.mediaAsset.count({
    where: { ownerId, transcriptStatus: "PENDING" },
  });
  if (inFlight >= ASR_MAX_CONCURRENT_JOBS_PER_OWNER) throw new AsrJobInFlightError();

  // 3) Trần ngày toàn hệ thống.
  const day = await prisma.asrDailyUsage.findUnique({
    where: { date: dailyKey(now) },
    select: { seconds: true },
  });
  if ((day?.seconds ?? 0) >= ASR_DAILY_SECONDS_CAP) throw new AsrDailyCapError();
}

/**
 * Ghi số giây ĐÃ CHÉP THẬT vào cả hai sổ. Gọi TRONG transaction của callback để
 * nó không thể tách rời việc ghi transcript — ghi transcript mà quên cộng sổ là
 * cho không hạn mức.
 */
export async function recordAsrUsage(
  tx: {
    ownerUsage: { upsert: (args: unknown) => Promise<unknown> };
    asrDailyUsage: { upsert: (args: unknown) => Promise<unknown> };
  },
  opts: { ownerId: string; seconds: number; now: Date },
): Promise<void> {
  const { ownerId, seconds, now } = opts;
  if (seconds <= 0) return;

  await tx.ownerUsage.upsert({
    where: { ownerId_period: { ownerId, period: periodKey(now) } },
    create: { ownerId, period: periodKey(now), asrSeconds: seconds },
    update: { asrSeconds: { increment: seconds } },
  });
  await tx.asrDailyUsage.upsert({
    where: { date: dailyKey(now) },
    create: { date: dailyKey(now), seconds },
    update: { seconds: { increment: seconds } },
  });
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/asr-server.test.ts`
Expected: PASS, 9 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/asr-server.ts src/lib/asr-server.test.ts
git add src/lib/asr-server.ts src/lib/asr-server.test.ts
git commit -m "feat(asr): ba tầng cổng (hạn mức tháng, khoá đồng thời, trần ngày) + kế toán"
```

---

### Task 7: `POST /api/media/assets/[id]/transcribe`

**Files:**

- Create: `src/app/api/media/assets/[id]/transcribe/route.ts`
- Test: `src/app/api/media/assets/[id]/transcribe/route.test.ts`

**Interfaces:**

- Consumes: `assertAsrAllowed` (Task 6), `signAsrPayload` (Task 4), `isCourseTeacher`
  (`@/lib/auth`).
- Produces: 202 `{ jobId }`.

- [ ] **Step 1: Viết test đỏ — phủ đủ 4 vai**

`src/app/api/media/assets/[id]/transcribe/route.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = {
  mediaAsset: { findUnique: vi.fn(), update: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

// LƯU Ý: mock @/lib/auth PHẢI export cả AuthError, nếu không mọi nhánh lỗi (kể cả
// ZodError 400) sẽ nổ bên trong handleApiError thay vì trả status. Đây đúng là bẫy
// đã cắn ở assets/[id]/route.test.ts trong D-251.
class AuthError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const requireAuth = vi.fn();
const isCourseTeacher = vi.fn();
vi.mock("@/lib/auth", () => ({ AuthError, requireAuth, isCourseTeacher }));

const assertAsrAllowed = vi.fn();
vi.mock("@/lib/asr-server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/asr-server")>("@/lib/asr-server");
  return { ...actual, assertAsrAllowed };
});

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

import { POST } from "./route";

const makeReq = (body: unknown = {}) =>
  new Request("http://localhost/api/media/assets/a1/transcribe", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  }) as never;
const params = { params: Promise.resolve({ id: "a1" }) };

const ASSET = {
  id: "a1",
  kind: "AUDIO",
  ownerId: "owner1",
  courseId: "c1",
  providerKey: "courses/c1/audio/x.mp3",
  deletedAt: null,
  transcriptStatus: null,
  transcript: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ASR_WORKER_URL = "https://asr.example.com";
  process.env.ASR_SHARED_SECRET = "s3cr3t";
  prismaMock.mediaAsset.findUnique.mockResolvedValue(ASSET);
  prismaMock.mediaAsset.update.mockResolvedValue({});
  isCourseTeacher.mockResolvedValue(false);
  assertAsrAllowed.mockResolvedValue(undefined);
  fetchMock.mockResolvedValue(new Response("{}", { status: 202 }));
});

describe("POST transcribe — vai trò", () => {
  it("student ⇒ 403", async () => {
    requireAuth.mockResolvedValue({ id: "s1", role: "student" });
    expect((await POST(makeReq(), params)).status).toBe(403);
  });

  it("teacher chủ asset ⇒ 202 và đặt PENDING", async () => {
    requireAuth.mockResolvedValue({ id: "owner1", role: "teacher" });
    const res = await POST(makeReq({ language: "en" }), params);
    expect(res.status).toBe(202);
    expect(prismaMock.mediaAsset.update.mock.calls[0][0].data).toMatchObject({
      transcriptStatus: "PENDING",
      transcriptLang: "en",
      transcriptError: null,
    });
  });

  it("CO-TEACHER của khoá chạy được dù asset thuộc chủ khoá — đây là bẫy 404 của D-251", async () => {
    requireAuth.mockResolvedValue({ id: "coteacher1", role: "teacher" });
    isCourseTeacher.mockResolvedValue(true);
    expect((await POST(makeReq(), params)).status).toBe(202);
  });

  it("cổng resolve trên CHỦ ASSET, không phải người bấm — co-teacher tiêu hạn mức của chủ khoá", async () => {
    requireAuth.mockResolvedValue({ id: "coteacher1", role: "teacher" });
    isCourseTeacher.mockResolvedValue(true);
    await POST(makeReq(), params);
    expect(assertAsrAllowed.mock.calls[0][0]).toMatchObject({ ownerId: "owner1", isAdmin: false });
  });

  it("teacher LẠ (không phải chủ, không trong đội) ⇒ 404, không lộ sự tồn tại", async () => {
    requireAuth.mockResolvedValue({ id: "stranger", role: "teacher" });
    isCourseTeacher.mockResolvedValue(false);
    expect((await POST(makeReq(), params)).status).toBe(404);
  });

  it("admin ⇒ 202 và được đánh dấu isAdmin cho lớp cổng", async () => {
    requireAuth.mockResolvedValue({ id: "adm", role: "admin" });
    isCourseTeacher.mockResolvedValue(false);
    expect((await POST(makeReq(), params)).status).toBe(202);
    expect(assertAsrAllowed.mock.calls[0][0]).toMatchObject({ isAdmin: true });
  });
});

describe("POST transcribe — từ chối", () => {
  beforeEach(() => requireAuth.mockResolvedValue({ id: "owner1", role: "teacher" }));

  it("asset không phải AUDIO ⇒ 400", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, kind: "VIDEO" });
    expect((await POST(makeReq(), params)).status).toBe(400);
  });

  it("asset trong thùng rác ⇒ 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, deletedAt: new Date() });
    expect((await POST(makeReq(), params)).status).toBe(404);
  });

  it("không có providerKey ⇒ 400 — Worker không có khoá R2 thì không đọc được file", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, providerKey: null });
    expect((await POST(makeReq(), params)).status).toBe(400);
  });

  it("job của CHÍNH asset này đang chạy ⇒ 409", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, transcriptStatus: "PENDING" });
    expect((await POST(makeReq(), params)).status).toBe(409);
  });

  it("Worker từ chối nhận ⇒ lật FAILED và trả 502, không để asset kẹt PENDING mãi", async () => {
    fetchMock.mockResolvedValue(new Response("nope", { status: 500 }));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(502);
    const lastUpdate = prismaMock.mediaAsset.update.mock.calls.at(-1)?.[0].data;
    expect(lastUpdate).toMatchObject({ transcriptStatus: "FAILED", transcriptError: "asr.failed" });
  });

  it("gửi cho Worker đúng khoá R2 và ngôn ngữ, kèm header chữ ký", async () => {
    await POST(makeReq({ language: "vi" }), params);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://asr.example.com/enqueue");
    expect(JSON.parse(init.body)).toMatchObject({
      r2Key: "courses/c1/audio/x.mp3",
      language: "vi",
      assetId: "a1",
    });
    expect(init.headers["x-asr-signature"]).toBeTruthy();
    expect(init.headers["x-asr-timestamp"]).toBeTruthy();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run "src/app/api/media/assets/[id]/transcribe/route.test.ts"`
Expected: FAIL — không resolve được `./route`.

- [ ] **Step 3: Viết route**

`src/app/api/media/assets/[id]/transcribe/route.ts`:

```ts
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { assertAsrAllowed, AsrDailyCapError, AsrJobInFlightError } from "@/lib/asr-server";
import { ASR_SIGNATURE_HEADER, ASR_TIMESTAMP_HEADER, signAsrPayload } from "@/lib/asr-hmac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  language: z.enum(["en", "vi"]).nullable().optional(),
});

// POST /api/media/assets/[id]/transcribe — khởi một job chép lời (D-365).
// Trả 202 ngay; Worker làm việc thật rồi gọi callback. Client poll route status.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: {
        id: true,
        kind: true,
        ownerId: true,
        courseId: true,
        providerKey: true,
        deletedAt: true,
        transcriptStatus: true,
      },
    });
    if (!asset || asset.deletedAt) return jsonError(404, "Asset not found");

    // Quyền đọc/ghi asset: chủ asset HOẶC đội giáo viên của khoá, admin bypass.
    // Nhánh isCourseTeacher là chỗ vá bẫy 404 với co-teacher — asset upload trong
    // khoá thuộc CHỦ KHOÁ chứ không thuộc người bấm (media-assets.ts:13-22).
    const isAdmin = user.role === "admin";
    const allowed =
      isAdmin ||
      asset.ownerId === user.id ||
      (asset.courseId ? await isCourseTeacher(user.id, asset.courseId) : false);
    if (!allowed) return jsonError(404, "Asset not found");

    if (asset.kind !== "AUDIO") return jsonError(400, "Only audio files can be transcribed");
    if (!asset.providerKey) return jsonError(400, "This audio has no stored file");
    if (asset.transcriptStatus === "PENDING") return jsonError(409, "asr.jobInFlight");

    const { language } = bodySchema.parse(await req.json().catch(() => ({})));
    const now = new Date();

    try {
      await assertAsrAllowed({ ownerId: asset.ownerId, isAdmin, now });
    } catch (err) {
      if (err instanceof AsrJobInFlightError) return jsonError(409, err.key);
      if (err instanceof AsrDailyCapError) return jsonError(429, err.key);
      throw err; // FeatureError → handleApiError → FEATURE_LOCKED
    }

    const jobId = randomUUID();
    await prisma.mediaAsset.update({
      where: { id },
      data: {
        transcriptStatus: "PENDING",
        transcriptJobId: jobId,
        transcriptLang: language ?? null,
        transcriptError: null,
      },
    });

    const workerUrl = process.env.ASR_WORKER_URL?.trim();
    const secret = process.env.ASR_SHARED_SECRET?.trim();
    const body = JSON.stringify({
      assetId: asset.id,
      jobId,
      r2Key: asset.providerKey,
      language: language ?? null,
    });

    let accepted = false;
    if (workerUrl && secret) {
      const { signature, timestamp } = signAsrPayload(secret, body, now.getTime());
      try {
        const res = await fetch(`${workerUrl}/enqueue`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            [ASR_SIGNATURE_HEADER]: signature,
            [ASR_TIMESTAMP_HEADER]: timestamp,
          },
          body,
        });
        accepted = res.ok;
      } catch {
        accepted = false;
      }
    }

    if (!accepted) {
      // Không lật FAILED ở đây thì asset kẹt PENDING cho tới khi cron dọn 30 phút
      // sau, và khoá đồng thời của owner cũng kẹt theo — họ không bấm lại được.
      await prisma.mediaAsset.update({
        where: { id },
        data: { transcriptStatus: "FAILED", transcriptError: "asr.failed" },
      });
      return jsonError(502, "asr.failed");
    }

    return jsonOk({ jobId });
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/transcribe");
  }
}
```

**Lưu ý:** `jsonOk` trả 200. Nếu hợp đồng cần đúng 202, kiểm `src/lib/api-helpers.ts` xem `jsonOk`
có tham số status không; nếu không có thì **sửa test về 200** chứ **không** thêm tham số vào helper
dùng chung chỉ vì một route.

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run "src/app/api/media/assets/[id]/transcribe/route.test.ts"`
Expected: PASS, 12 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/transcribe/route.ts" "src/app/api/media/assets/[id]/transcribe/route.test.ts"
git add "src/app/api/media/assets/[id]/transcribe"
git commit -m "feat(asr): route khởi job, phủ đủ 4 vai và vá bẫy 404 của co-teacher"
```

---

### Task 8: `POST .../transcribe/callback` — idempotency là bất biến số một

**Files:**

- Create: `src/app/api/media/assets/[id]/transcribe/callback/route.ts`
- Test: `src/app/api/media/assets/[id]/transcribe/callback/route.test.ts`

**Interfaces:**

- Consumes: `verifyAsrSignature` (Task 4), `recordAsrUsage` (Task 6), `isAsrErrorKey`,
  `ASR_MAX_FILE_SECONDS` (Task 3).

- [ ] **Step 1: Viết test đỏ**

`src/app/api/media/assets/[id]/transcribe/callback/route.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { signAsrPayload } from "@/lib/asr-hmac";

const txMock = {
  mediaAsset: { update: vi.fn() },
  ownerUsage: { upsert: vi.fn() },
  asrDailyUsage: { upsert: vi.fn() },
};
const prismaMock = {
  mediaAsset: { findUnique: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<void>) => fn(txMock)),
};
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { POST } from "./route";

const SECRET = "s3cr3t";
const ASSET = {
  id: "a1",
  ownerId: "owner1",
  transcriptJobId: "job_1",
  transcriptStatus: "PENDING",
};

function makeReq(payload: unknown, opts: { secret?: string; nowMs?: number } = {}) {
  const body = JSON.stringify(payload);
  const { signature, timestamp } = signAsrPayload(
    opts.secret ?? SECRET,
    body,
    opts.nowMs ?? Date.now(),
  );
  return new Request("http://localhost/api/media/assets/a1/transcribe/callback", {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      "x-asr-signature": signature,
      "x-asr-timestamp": timestamp,
    },
  }) as never;
}
const params = { params: Promise.resolve({ id: "a1" }) };
const OK_PAYLOAD = {
  jobId: "job_1",
  text: "Woman: Good morning.",
  vtt: "WEBVTT\n\n...",
  durationSec: 90,
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ASR_SHARED_SECRET = SECRET;
  prismaMock.mediaAsset.findUnique.mockResolvedValue(ASSET);
});

describe("callback — bảo mật", () => {
  it("sai secret ⇒ 401", async () => {
    expect((await POST(makeReq(OK_PAYLOAD, { secret: "wrong" }), params)).status).toBe(401);
  });

  it("thiếu header chữ ký ⇒ 401", async () => {
    const req = new Request("http://localhost/x", {
      method: "POST",
      body: JSON.stringify(OK_PAYLOAD),
    }) as never;
    expect((await POST(req, params)).status).toBe(401);
  });

  it("timestamp quá hạn ⇒ 401", async () => {
    expect((await POST(makeReq(OK_PAYLOAD, { nowMs: Date.now() - 600_000 }), params)).status).toBe(
      401,
    );
  });
});

describe("callback — idempotency (bất biến số một)", () => {
  it("ghi transcript và CỘNG CẢ HAI sổ hạn mức trong một transaction", async () => {
    const res = await POST(makeReq(OK_PAYLOAD), params);
    expect(res.status).toBe(200);
    expect(txMock.mediaAsset.update.mock.calls[0][0].data).toMatchObject({
      transcript: "Woman: Good morning.",
      transcriptVtt: "WEBVTT\n\n...",
      transcriptSource: "asr",
      transcriptStatus: "READY",
      durationSec: 90,
    });
    expect(txMock.ownerUsage.upsert).toHaveBeenCalledTimes(1);
    expect(txMock.asrDailyUsage.upsert).toHaveBeenCalledTimes(1);
  });

  it("GỬI LẠI cùng jobId khi đã READY ⇒ 200 và KHÔNG cộng hạn mức lần hai", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, transcriptStatus: "READY" });
    const res = await POST(makeReq(OK_PAYLOAD), params);
    // 200 chứ không phải lỗi: trả lỗi thì Queue retry rồi đẩy một message ĐÃ THÀNH
    // CÔNG vào dead-letter — báo động giả.
    expect(res.status).toBe(200);
    expect(txMock.ownerUsage.upsert).not.toHaveBeenCalled();
    expect(txMock.asrDailyUsage.upsert).not.toHaveBeenCalled();
  });

  it("jobId cũ (job đã bị thay bằng lần bấm mới) ⇒ 200 và không ghi gì", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...ASSET, transcriptJobId: "job_2" });
    expect((await POST(makeReq(OK_PAYLOAD), params)).status).toBe(200);
    expect(txMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("jobId thuộc asset KHÁC ⇒ không ghi — URL và jobId phải khớp nhau", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null);
    expect((await POST(makeReq(OK_PAYLOAD), params)).status).toBe(200);
    expect(txMock.mediaAsset.update).not.toHaveBeenCalled();
  });
});

describe("callback — nhánh lỗi", () => {
  it("quá dài ⇒ FAILED, KHÔNG ghi transcript, KHÔNG trừ hạn mức nào", async () => {
    await POST(makeReq({ ...OK_PAYLOAD, durationSec: 3601 }), params);
    expect(prismaMock.mediaAsset.update.mock.calls[0][0].data).toMatchObject({
      transcriptStatus: "FAILED",
      transcriptError: "asr.tooLong",
    });
    expect(txMock.ownerUsage.upsert).not.toHaveBeenCalled();
  });

  it("Worker báo lỗi ⇒ FAILED với đúng key, không trừ hạn mức", async () => {
    await POST(makeReq({ jobId: "job_1", error: "asr.providerError" }), params);
    expect(prismaMock.mediaAsset.update.mock.calls[0][0].data).toMatchObject({
      transcriptStatus: "FAILED",
      transcriptError: "asr.providerError",
    });
    expect(txMock.ownerUsage.upsert).not.toHaveBeenCalled();
  });

  it("key lỗi LẠ bị quy về asr.failed — key lạ lọt vào DB sẽ hiện chuỗi thô cho giáo viên", async () => {
    await POST(makeReq({ jobId: "job_1", error: "totally.made.up" }), params);
    expect(prismaMock.mediaAsset.update.mock.calls[0][0].data).toMatchObject({
      transcriptError: "asr.failed",
    });
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run "src/app/api/media/assets/[id]/transcribe/callback/route.test.ts"`
Expected: FAIL — không resolve được `./route`.

- [ ] **Step 3: Viết route**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { ASR_MAX_FILE_SECONDS, isAsrErrorKey } from "@/lib/asr-core";
import { ASR_SIGNATURE_HEADER, ASR_TIMESTAMP_HEADER, verifyAsrSignature } from "@/lib/asr-hmac";
import { recordAsrUsage } from "@/lib/asr-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/media/assets/[id]/transcribe/callback — Worker báo kết quả về.
// MÁY-VỚI-MÁY: không session, xác thực bằng HMAC phủ cả body.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const secret = process.env.ASR_SHARED_SECRET?.trim() ?? "";
    const raw = await req.text();
    const ok = verifyAsrSignature({
      secret,
      body: raw,
      signature: req.headers.get(ASR_SIGNATURE_HEADER),
      timestamp: req.headers.get(ASR_TIMESTAMP_HEADER),
      nowMs: Date.now(),
    });
    if (!ok) return jsonError(401, "Unauthorized");

    const { id } = await params;
    const payload = JSON.parse(raw) as {
      jobId?: string;
      text?: string;
      vtt?: string;
      durationSec?: number;
      error?: string;
    };

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: { id: true, ownerId: true, transcriptJobId: true, transcriptStatus: true },
    });

    // BẤT BIẾN SỐ MỘT. Queues SẼ gửi lại; ba điều kiện dưới đây là thứ duy nhất
    // ngăn một lần retry cộng hạn mức lần thứ hai. Và nhánh này trả 200 chứ không
    // phải lỗi: trả lỗi thì Worker coi là thất bại, Queue retry tiếp, rồi đẩy một
    // message ĐÃ THÀNH CÔNG vào dead-letter.
    const fresh =
      asset != null &&
      payload.jobId != null &&
      asset.transcriptJobId === payload.jobId &&
      asset.transcriptStatus === "PENDING";
    if (!fresh) return jsonOk({ ignored: true });

    const now = new Date();

    if (payload.error != null) {
      await prisma.mediaAsset.update({
        where: { id },
        data: {
          transcriptStatus: "FAILED",
          // Key lạ quy về asr.failed: transcriptError lưu KEY i18n trong DB và
          // translate() trả về chính key khi thiếu message, nên một key lạ hiện ra
          // màn hình giáo viên dưới dạng chuỗi thô.
          transcriptError: isAsrErrorKey(payload.error) ? payload.error : "asr.failed",
        },
      });
      return jsonOk({ ok: true });
    }

    const durationSec = Math.round(payload.durationSec ?? 0);
    if (durationSec > ASR_MAX_FILE_SECONDS) {
      await prisma.mediaAsset.update({
        where: { id },
        data: { transcriptStatus: "FAILED", transcriptError: "asr.tooLong" },
      });
      return jsonOk({ ok: true });
    }

    await prisma.$transaction(async (tx) => {
      await tx.mediaAsset.update({
        where: { id },
        data: {
          transcript: payload.text?.trim() || null,
          transcriptVtt: payload.vtt?.trim() || null,
          transcriptSource: "asr",
          transcriptStatus: "READY",
          transcriptError: null,
          durationSec: durationSec > 0 ? durationSec : undefined,
        },
      });
      // Trong CÙNG transaction với việc ghi transcript: tách ra là có đường ghi
      // transcript mà quên cộng sổ, tức cho không hạn mức.
      await recordAsrUsage(tx, { ownerId: asset.ownerId, seconds: durationSec, now });
    });

    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/transcribe/callback");
  }
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run "src/app/api/media/assets/[id]/transcribe/callback/route.test.ts"`
Expected: PASS, 10 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/transcribe/callback/route.ts" "src/app/api/media/assets/[id]/transcribe/callback/route.test.ts"
git add "src/app/api/media/assets/[id]/transcribe/callback"
git commit -m "feat(asr): callback ký HMAC, idempotent, trả 200 ở nhánh gửi lại"
```

---

### Task 9: `GET .../transcribe/status`

**Files:**

- Create: `src/app/api/media/assets/[id]/transcribe/status/route.ts`
- Test: `src/app/api/media/assets/[id]/transcribe/status/route.test.ts`

- [ ] **Step 1: Viết test đỏ**

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = { mediaAsset: { findUnique: vi.fn() } };
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

class AuthError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const requireAuth = vi.fn();
const isCourseTeacher = vi.fn();
vi.mock("@/lib/auth", () => ({ AuthError, requireAuth, isCourseTeacher }));

import { GET } from "./route";

const req = new Request("http://localhost/x") as never;
const params = { params: Promise.resolve({ id: "a1" }) };
const ASSET = {
  ownerId: "owner1",
  courseId: "c1",
  transcriptStatus: "READY",
  transcriptError: null,
  transcript: "xin chào",
};

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.mediaAsset.findUnique.mockResolvedValue(ASSET);
  isCourseTeacher.mockResolvedValue(false);
});

describe("GET transcribe status", () => {
  it("student ⇒ 403", async () => {
    requireAuth.mockResolvedValue({ id: "s1", role: "student" });
    expect((await GET(req, params)).status).toBe(403);
  });

  it("chủ asset đọc được trạng thái", async () => {
    requireAuth.mockResolvedValue({ id: "owner1", role: "teacher" });
    const body = await (await GET(req, params)).json();
    expect(body.data).toEqual({ status: "READY", error: null, hasTranscript: true });
  });

  it("CO-TEACHER poll được — không có nhánh này thì nút ở MediaSourceDialog quay mãi", async () => {
    requireAuth.mockResolvedValue({ id: "co1", role: "teacher" });
    isCourseTeacher.mockResolvedValue(true);
    expect((await GET(req, params)).status).toBe(200);
  });

  it("KHÔNG trả nội dung transcript, chỉ trả có hay không — route này cố ý hẹp hơn route chi tiết", async () => {
    requireAuth.mockResolvedValue({ id: "owner1", role: "teacher" });
    const body = await (await GET(req, params)).json();
    expect(JSON.stringify(body)).not.toContain("xin chào");
  });

  it("teacher lạ ⇒ 404", async () => {
    requireAuth.mockResolvedValue({ id: "stranger", role: "teacher" });
    expect((await GET(req, params)).status).toBe(404);
  });

  it("admin ⇒ 200", async () => {
    requireAuth.mockResolvedValue({ id: "adm", role: "admin" });
    expect((await GET(req, params)).status).toBe(200);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run "src/app/api/media/assets/[id]/transcribe/status/route.test.ts"`
Expected: FAIL.

- [ ] **Step 3: Viết route**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/media/assets/[id]/transcribe/status — chỉ trạng thái, để client poll.
//
// CỐ Ý là route riêng thay vì nhét vào GET /api/media/assets/[id]: route chi tiết
// scope cứng `asset.ownerId !== user.id` (assets/[id]/route.ts:73), nên muốn
// co-teacher poll được thì phải nới nó — mà nới thì họ đọc luôn transcript đầy đủ
// và toàn bộ usage của asset chủ khoá. Route này hẹp: status/error/có-hay-không.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: {
        ownerId: true,
        courseId: true,
        transcriptStatus: true,
        transcriptError: true,
        transcript: true,
      },
    });
    if (!asset) return jsonError(404, "Asset not found");

    const allowed =
      user.role === "admin" ||
      asset.ownerId === user.id ||
      (asset.courseId ? await isCourseTeacher(user.id, asset.courseId) : false);
    if (!allowed) return jsonError(404, "Asset not found");

    return jsonOk({
      status: asset.transcriptStatus,
      error: asset.transcriptError,
      hasTranscript: Boolean(asset.transcript?.trim()),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/media/assets/[id]/transcribe/status");
  }
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run "src/app/api/media/assets/[id]/transcribe/status/route.test.ts"`
Expected: PASS, 6 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/transcribe/status/route.ts" "src/app/api/media/assets/[id]/transcribe/status/route.test.ts"
git add "src/app/api/media/assets/[id]/transcribe/status"
git commit -m "feat(asr): route trạng thái hẹp để poll, không nới quyền route chi tiết"
```

---

### Task 10: BUG FIX — chặn `transcriptVtt` lệch khỏi `transcript`

Hai đường làm dữ liệu sai. **Bug fix ⇒ test ĐỎ trước, phải thấy đỏ rồi mới sửa.**

**Files:**

- Modify: `src/app/api/media/assets/[id]/route.ts:113-124`
- Modify: `src/app/api/media/assets/[id]/replace/route.ts:88-97`
- Test: cả hai file `.test.ts` cạnh chúng

- [ ] **Step 1: Viết hai test tái hiện bug**

Thêm vào `src/app/api/media/assets/[id]/route.test.ts`:

```ts
it("sửa transcript bằng tay PHẢI xoá transcriptVtt — nếu không, VTT mô tả một văn bản khác", async () => {
  setupTeacherOwner();
  await PATCH(makeReq({ transcript: "Bản đã sửa tay" }), params);
  expect(updateData()).toMatchObject({
    transcript: "Bản đã sửa tay",
    transcriptSource: "manual",
    transcriptVtt: null,
  });
});

it("xoá transcript cũng xoá transcriptVtt", async () => {
  setupTeacherOwner();
  await PATCH(makeReq({ transcript: null }), params);
  expect(updateData()).toMatchObject({ transcript: null, transcriptVtt: null });
});

it("patch chỉ đổi tên KHÔNG được đụng transcriptVtt", async () => {
  setupTeacherOwner();
  await PATCH(makeReq({ name: "Tên mới" }), params);
  expect(updateData()).not.toHaveProperty("transcriptVtt");
});
```

Thêm vào `src/app/api/media/assets/[id]/replace/route.test.ts`:

```ts
it("thay file PHẢI xoá cả cụm transcript của A — nếu không, lời chép cũ dính vào bản ghi MỚI", async () => {
  await runReplace();
  const patch = assetUpdateData();
  expect(patch).toMatchObject({
    transcript: null,
    transcriptVtt: null,
    transcriptSource: null,
    transcriptStatus: null,
    transcriptJobId: null,
    transcriptLang: null,
    transcriptError: null,
  });
});
```

> Ba helper `setupTeacherOwner` / `updateData` / `runReplace` / `assetUpdateData` **đã có sẵn hoặc
> tương đương** trong hai file test đó. Mở file, dùng đúng tên đang có; **không** tạo helper mới
> trùng vai.

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run:

```bash
npx vitest run "src/app/api/media/assets/[id]/route.test.ts" "src/app/api/media/assets/[id]/replace/route.test.ts"
```

Expected: 4 test mới FAIL. **Phải thấy đỏ.** Nếu xanh ngay thì test chưa chạm vào hành vi — sửa
test trước, đừng đi tiếp.

- [ ] **Step 3: Sửa PATCH**

Trong `src/app/api/media/assets/[id]/route.ts`, nhánh transcript:

```ts
        // transcriptSource đánh dấu máy hay người; transcriptVtt PHẢI về null vì
        // VTT chỉ đúng khi nó mô tả đúng chuỗi text nằm cạnh nó. Giáo viên sửa một
        // chữ là bản VTT của máy thành mô tả sai — dữ liệu sai tệ hơn không có
        // dữ liệu (spec 2026-08-10 §4.1).
        ...(patch.transcript !== undefined
          ? patch.transcript === null || patch.transcript.trim() === ""
            ? { transcript: null, transcriptSource: null, transcriptVtt: null }
            : { transcript: patch.transcript, transcriptSource: "manual", transcriptVtt: null }
          : {}),
```

- [ ] **Step 4: Sửa replace**

Trong `src/app/api/media/assets/[id]/replace/route.ts`, khối `tx.mediaAsset.update` cho A:

```ts
        data: {
          bunnyVideoId: B.bunnyVideoId,
          url: B.url,
          providerKey: B.providerKey,
          sizeBytes: B.sizeBytes,
          durationSec: B.durationSec,
          // Bits đã là của file KHÁC, nên mọi thứ mô tả nội dung file cũ đều sai.
          // Giữ lại `transcript` là để lời chép của bản ghi cũ dính vào bản ghi mới
          // — lỗi có sẵn từ D-251, vá tại đây.
          transcript: null,
          transcriptVtt: null,
          transcriptSource: null,
          transcriptStatus: null,
          transcriptJobId: null,
          transcriptLang: null,
          transcriptError: null,
        },
```

- [ ] **Step 5: Chạy để thấy XANH**

Run: cùng lệnh Step 2.
Expected: PASS toàn bộ, kể cả các test cũ của hai file.

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/route.ts" "src/app/api/media/assets/[id]/route.test.ts" "src/app/api/media/assets/[id]/replace/route.ts" "src/app/api/media/assets/[id]/replace/route.test.ts"
git add "src/app/api/media/assets/[id]"
git commit -m "fix(media): transcript không được sống sót qua sửa tay và thay file"
```

---

### Task 11: Cron dọn job treo

**Files:**

- Modify: `src/app/api/cron/media-purge/route.ts`
- Test: `src/app/api/cron/media-purge/route.test.ts`

- [ ] **Step 1: Viết test đỏ**

```ts
it("lật FAILED cho job PENDING treo quá 30 phút — không có bước này, khoá đồng thời kẹt vĩnh viễn", async () => {
  await GET(authorizedReq());
  const call = prismaMock.mediaAsset.updateMany.mock.calls.find(
    (c) => c[0]?.data?.transcriptStatus === "FAILED",
  );
  expect(call).toBeDefined();
  expect(call![0].where).toMatchObject({ transcriptStatus: "PENDING" });
  expect(call![0].data).toMatchObject({ transcriptError: "asr.failed" });
});

it("KHÔNG đụng job PENDING còn mới", async () => {
  await GET(authorizedReq());
  const call = prismaMock.mediaAsset.updateMany.mock.calls.find(
    (c) => c[0]?.data?.transcriptStatus === "FAILED",
  );
  // Ngưỡng phải là một mốc thời gian, không phải "mọi PENDING".
  expect(call![0].where.updatedAt?.lt).toBeInstanceOf(Date);
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/app/api/cron/media-purge/route.test.ts`
Expected: FAIL — không tìm thấy lời gọi nào đặt `transcriptStatus: "FAILED"`.

- [ ] **Step 3: Thêm bước dọn**

Trong `src/app/api/cron/media-purge/route.ts`, sau các bước sẵn có:

```ts
// Dọn job ASR treo (D-365). Worker chết / callback không bao giờ tới thì asset
// kẹt PENDING, và khoá "một job mỗi owner" kẹt theo — giáo viên không bấm lại
// được nữa. Gộp vào cron sẵn có thay vì thêm một cron mới.
const ASR_STUCK_MS = 30 * 60 * 1000;
const stuckAsr = await prisma.mediaAsset.updateMany({
  where: {
    transcriptStatus: "PENDING",
    updatedAt: { lt: new Date(now.getTime() - ASR_STUCK_MS) },
  },
  data: { transcriptStatus: "FAILED", transcriptError: "asr.failed" },
});
```

Thêm `stuckAsr: stuckAsr.count` vào payload `jsonOk` của route.

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/app/api/cron/media-purge/route.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/api/cron/media-purge/route.ts src/app/api/cron/media-purge/route.test.ts
git add src/app/api/cron/media-purge
git commit -m "feat(asr): cron dọn job treo, giải phóng khoá đồng thời của owner"
```

---

### Task 12: Cloudflare Worker + hạ tầng test riêng

**Files:**

- Create: `workers/asr/wrangler.toml`, `workers/asr/src/index.ts`, `workers/asr/src/index.test.ts`,
  `workers/asr/package.json`, `workers/asr/vitest.config.ts`
- Modify: `vitest.config.ts` (loại `workers/**` khỏi coverage), `package.json` (script
  `test:worker`), `README.md`

- [ ] **Step 1: Cài pool và dựng khung**

```bash
npm i -D @cloudflare/vitest-pool-workers wrangler
```

`workers/asr/wrangler.toml` (điền id thật từ `PROBE.md` Task 1):

```toml
name = "littlehouse-asr"
main = "src/index.ts"
compatibility_date = "2026-08-01"

[ai]
binding = "AI"

[[r2_buckets]]
binding = "BUCKET"
bucket_name = "little-house-webapp"

[[queues.producers]]
binding = "QUEUE"
queue = "asr-jobs"

[[queues.consumers]]
queue = "asr-jobs"
max_retries = 3
dead_letter_queue = "asr-jobs-dlq"

[[kv_namespaces]]
binding = "ASR_CACHE"
id = "<điền từ PROBE.md>"
```

`workers/asr/vitest.config.ts`:

```ts
import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

// Worker chạy trên runtime Cloudflare (env, binding R2/AI/Queue/KV). Pool `node`
// mặc định của vitest KHÔNG chạy được, nên đây là config riêng chứ không phải một
// project trong vitest.config.ts gốc.
export default defineWorkersConfig({
  test: {
    include: ["src/**/*.test.ts"],
    poolOptions: { workers: { wrangler: { configPath: "./wrangler.toml" } } },
  },
});
```

Thêm vào `package.json` gốc: `"test:worker": "vitest run --config workers/asr/vitest.config.ts"`.

- [ ] **Step 2: Loại `workers/**` khỏi coverage repo**

Trong `vitest.config.ts` gốc, `coverage.include` đã là `["src/**/*.{ts,tsx}"]` nên `workers/`
**đã** nằm ngoài. Thêm ghi chú để phiên sau không "sửa cho nhất quán":

```ts
// workers/** CỐ Ý nằm ngoài phạm vi đo (include chỉ có src/**). Code Worker
// chạy trên runtime Cloudflare, đo bằng pool khác; kéo nó vào đây sẽ tụt
// floor 90% vốn đã sát mép. Loại khỏi phép ĐO, không phải khỏi việc CÓ TEST
// — `npm run test:worker` vẫn phải xanh (spec 2026-08-10 §11).
```

- [ ] **Step 3: Viết test đỏ cho Worker**

`workers/asr/src/index.test.ts`:

```ts
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import worker from "./index";
import { signAsrPayload } from "./hmac";

const SECRET = "s3cr3t";
const BODY = JSON.stringify({ assetId: "a1", jobId: "j1", r2Key: "k.mp3", language: "en" });

function req(body = BODY, secret = SECRET) {
  const { signature, timestamp } = signAsrPayload(secret, body, Date.now());
  return new Request("https://asr.example.com/enqueue", {
    method: "POST",
    body,
    headers: { "x-asr-signature": signature, "x-asr-timestamp": timestamp },
  });
}

describe("/enqueue", () => {
  it("chữ ký sai ⇒ 401 và KHÔNG đẩy tin vào queue", async () => {
    const send = vi.spyOn(env.QUEUE, "send");
    const ctx = createExecutionContext();
    const res = await worker.fetch(req(BODY, "wrong"), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });

  it("chữ ký đúng ⇒ 202 và đẩy đúng payload vào queue", async () => {
    const send = vi.spyOn(env.QUEUE, "send");
    const ctx = createExecutionContext();
    const res = await worker.fetch(req(), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(202);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ jobId: "j1", r2Key: "k.mp3" }));
  });

  it("đường dẫn lạ ⇒ 404", async () => {
    const ctx = createExecutionContext();
    const res = await worker.fetch(new Request("https://asr.example.com/nope"), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 4: Chạy để thấy ĐỎ**

Run: `npm run test:worker`
Expected: FAIL — chưa có `./index`.

- [ ] **Step 5: Viết Worker**

`workers/asr/src/hmac.ts` — bản WebCrypto của `src/lib/asr-hmac.ts` (runtime Worker không có
`node:crypto`):

```ts
export const ASR_MAX_SKEW_MS = 300_000;

async function digest(secret: string, timestamp: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${body}`),
  );
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signAsrPayload(secret: string, body: string, nowMs: number) {
  const timestamp = String(nowMs);
  return { signature: await digest(secret, timestamp, body), timestamp };
}

export async function verifyAsrSignature(opts: {
  secret: string;
  body: string;
  signature: string | null;
  timestamp: string | null;
  nowMs: number;
}): Promise<boolean> {
  const { secret, body, signature, timestamp, nowMs } = opts;
  if (!secret || !signature || !timestamp) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs - ts) > ASR_MAX_SKEW_MS) return false;
  const expected = await digest(secret, timestamp, body);
  if (expected.length !== signature.length) return false;
  // So từng ký tự với thời gian không đổi — WebCrypto không có timingSafeEqual.
  let diff = 0;
  for (let i = 0; i < expected.length; i++)
    diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
```

`workers/asr/src/index.ts`:

```ts
import { signAsrPayload, verifyAsrSignature } from "./hmac";

/**
 * Worker chép lời (D-365). Nó KHÔNG biết gì về database: nhận {r2Key, language},
 * trả {text, vtt, durationSec}. Mọi hiểu biết về schema, RBAC, hạn mức ở lại trong
 * Next + Prisma, nên đổi schema sau này không cần đụng file này.
 */

interface Env {
  AI: { run: (model: string, input: unknown) => Promise<unknown> };
  BUCKET: R2Bucket;
  QUEUE: Queue<AsrJob>;
  ASR_CACHE: KVNamespace;
  ASR_SHARED_SECRET: string;
  APP_CALLBACK_BASE: string;
}

interface AsrJob {
  assetId: string;
  jobId: string;
  r2Key: string;
  language: string | null;
}

const MODEL = "@cf/openai/whisper-large-v3-turbo";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/enqueue" || request.method !== "POST") {
      return new Response("Not found", { status: 404 });
    }

    const body = await request.text();
    const ok = await verifyAsrSignature({
      secret: env.ASR_SHARED_SECRET,
      body,
      signature: request.headers.get("x-asr-signature"),
      timestamp: request.headers.get("x-asr-timestamp"),
      nowMs: Date.now(),
    });
    if (!ok) return new Response("Unauthorized", { status: 401 });

    await env.QUEUE.send(JSON.parse(body) as AsrJob);
    return new Response(null, { status: 202 });
  },

  async queue(batch: MessageBatch<AsrJob>, env: Env): Promise<void> {
    for (const msg of batch.messages) {
      const job = msg.body;
      try {
        // Cache theo jobId TRƯỚC khi callback. Không có nó, một lần callback lỗi
        // mạng làm Queue retry cả message ⇒ AI chạy LẠI ⇒ quota Cloudflare bị đốt
        // hai lần trong khi sổ hạn mức của app chỉ cộng một (spec §10).
        const cached = await env.ASR_CACHE.get(job.jobId, "json");
        const result = cached ?? (await transcribe(env, job));
        if (!cached) {
          await env.ASR_CACHE.put(job.jobId, JSON.stringify(result), { expirationTtl: 86_400 });
        }
        await callBack(env, job, result);
        msg.ack();
      } catch (err) {
        // Để Queue retry. Hết retry thì message rơi vào dead-letter, và cron dọn
        // job treo của app sẽ lật asset về FAILED sau 30 phút.
        console.error("asr job failed", job.jobId, err);
        msg.retry();
      }
    }
  },
};

async function transcribe(env: Env, job: AsrJob): Promise<unknown> {
  const object = await env.BUCKET.get(job.r2Key);
  if (!object) throw new Error(`R2 miss: ${job.r2Key}`);

  // HÌNH DẠNG INPUT/OUTPUT: điền theo workers/asr/PROBE.md (Task 1). KHÔNG đoán.
  //
  // TUYỆT ĐỐI KHÔNG viết `audio: [...new Uint8Array(buf)]`. Một file mp3 5 MB thành
  // mảng JS 5,2 TRIỆU phần tử: đó là CPU thuần (gói Free chỉ cho 10 ms mỗi lần gọi)
  // và nở bộ nhớ gấp nhiều lần (trần 128 MB/isolate ở CẢ HAI gói). Truyền thẳng
  // buffer/stream — biến thể cho CPU thấp nhất đã được Task 1 đo và ghi trong
  // PROBE.md câu 6.
  return env.AI.run(MODEL, {
    audio: await object.arrayBuffer(),
    task: "transcribe",
    ...(job.language ? { language: job.language } : {}),
  });
}

async function callBack(env: Env, job: AsrJob, result: unknown): Promise<void> {
  const payload = mapResult(job.jobId, result);
  const body = JSON.stringify(payload);
  const { signature, timestamp } = await signAsrPayload(env.ASR_SHARED_SECRET, body, Date.now());
  const res = await fetch(
    `${env.APP_CALLBACK_BASE}/api/media/assets/${job.assetId}/transcribe/callback`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-asr-signature": signature,
        "x-asr-timestamp": timestamp,
      },
      body,
    },
  );
  if (!res.ok) throw new Error(`callback ${res.status}`);
}

/** Ánh xạ output của model sang hợp đồng callback. Tên trường lấy từ PROBE.md. */
export function mapResult(jobId: string, result: unknown): Record<string, unknown> {
  const r = result as {
    text?: string;
    transcription_info?: { duration?: number };
    segments?: { vtt?: string }[];
  };
  return {
    jobId,
    text: r.text ?? "",
    vtt: (r.segments ?? []).map((s) => s.vtt ?? "").join("\n"),
    durationSec: Math.round(r.transcription_info?.duration ?? 0),
  };
}
```

> **Trước khi chạy Step 6:** mở `workers/asr/PROBE.md` và sửa `transcribe()` + `mapResult()` cho
> khớp hợp đồng **đã đo được**. Nếu tên trường khác, sửa ở đây và **sửa cả test**. Không giữ nguyên
> vì "trông hợp lý".
>
> **Nếu PROBE.md nói model CHỈ nhận mảng số** (không nhận buffer/stream): dừng hỏi owner. Lúc đó
> phải chọn giữa nâng lên Workers Paid (30 s CPU) và một hướng khác — nhưng trần **128 MB/isolate**
> áp cho cả hai gói, nên file lớn vẫn rủi ro và có thể phải chặn kích thước file cho ASR thấp hơn
> `audio_upload_max_mb`. Đây là quyết định của owner, không phải của agent.

- [ ] **Step 6: Chạy để thấy XANH**

Run: `npm run test:worker`
Expected: PASS, 3 test.

- [ ] **Step 7: Deploy + secret**

```bash
cd workers/asr
npx wrangler secret put ASR_SHARED_SECRET
npx wrangler deploy
```

Ghi URL Worker trả về; đặt lên Vercel làm `ASR_WORKER_URL`, và đặt `APP_CALLBACK_BASE` cho Worker
(`wrangler secret put APP_CALLBACK_BASE`) là origin production.

- [ ] **Step 8: Ghi vào README + `.env.sample`**

Thêm mục "Cloudflare ASR Worker" vào `README.md`:

> **`wrangler deploy` là bước TÁCH RỜI `git push`.** Vercel deploy **không** ship Worker. Sửa
> `workers/asr/**` mà quên `npx wrangler deploy` ⇒ tính năng chép lời chết im lặng, không có lỗi
> nào hiện ra.

Thêm vào `.env.sample`: `ASR_WORKER_URL=`, `ASR_SHARED_SECRET=`.

- [ ] **Step 9: Commit**

```bash
npx prettier --write workers/asr/src vitest.config.ts package.json README.md .env.sample
git add workers package.json vitest.config.ts README.md .env.sample
git commit -m "feat(asr): Cloudflare Worker + Queue, cache theo jobId, pool test riêng"
```

---

### Task 13: `TranscriptGenerator` — component dùng chung

**Files:**

- Create: `src/components/Media/TranscriptGenerator/useTranscriptJob.ts`,
  `src/components/Media/TranscriptGenerator/index.tsx`
- Test: `src/components/Media/TranscriptGenerator/index.test.tsx`

**Interfaces:**

- Produces: `<TranscriptGenerator assetId limitMinutes hasTranscript overrideCount onDone />`.
  `limitMinutes` do **chỗ gọi** truyền vào — vì hai bề mặt resolve tier khác nhau (Task 14).

- [ ] **Step 1: Viết test đỏ**

`src/components/Media/TranscriptGenerator/index.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TranscriptGenerator from ".";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const ok = (data: unknown) =>
  Promise.resolve(new Response(JSON.stringify({ success: true, data }), { status: 200 }));

function renderIt(props: Partial<React.ComponentProps<typeof TranscriptGenerator>> = {}) {
  return render(
    <TranscriptGenerator
      assetId="a1"
      limitMinutes={120}
      hasTranscript={false}
      overrideCount={0}
      onDone={props.onDone ?? vi.fn()}
      {...props}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockImplementation((url: string) =>
    url.includes("/status")
      ? ok({ status: "READY", error: null, hasTranscript: true })
      : ok({ jobId: "j1" }),
  );
});

describe("TranscriptGenerator", () => {
  it("hạn mức 0 ⇒ hiện ổ khoá, KHÔNG bắn request", async () => {
    renderIt({ limitMinutes: 0 });
    fireEvent.click(screen.getByRole("button", { name: /transcript/i }));
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });

  it("chưa có transcript ⇒ bấm là chạy ngay, không hỏi", async () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: /transcript/i }));
    await waitFor(() => expect(fetchMock.mock.calls[0][0]).toBe("/api/media/assets/a1/transcribe"));
  });

  it("ĐÃ có transcript ⇒ phải hỏi xác nhận TRƯỚC, chưa bắn request", async () => {
    renderIt({ hasTranscript: true });
    fireEvent.click(screen.getByRole("button", { name: /transcript/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("có chỗ dùng ghi đè riêng ⇒ dialog PHẢI nói rõ chúng không đổi theo", async () => {
    renderIt({ hasTranscript: true, overrideCount: 2 });
    fireEvent.click(screen.getByRole("button", { name: /transcript/i }));
    const dialog = await screen.findByRole("dialog");
    // Không cảnh báo thì giáo viên thấy "Thành công" mà học sinh vẫn đọc bản cũ.
    expect(dialog.textContent).toMatch(/2/);
  });

  it("đang chạy thì nút hiện spinner", async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes("/status")
        ? ok({ status: "PENDING", error: null, hasTranscript: false })
        : ok({ jobId: "j1" }),
    );
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: /transcript/i }));
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
  });

  it("xong thì gọi onDone để chỗ gọi nạp lại text", async () => {
    const onDone = vi.fn();
    renderIt({ onDone });
    fireEvent.click(screen.getByRole("button", { name: /transcript/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it("job FAILED ⇒ hiện thông điệp theo KEY trả về, không hiện chuỗi thô", async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes("/status")
        ? ok({ status: "FAILED", error: "asr.tooLong", hasTranscript: false })
        : ok({ jobId: "j1" }),
    );
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: /transcript/i }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("asr.tooLong")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/Media/TranscriptGenerator/index.test.tsx`
Expected: FAIL — không resolve được component.

- [ ] **Step 3: Viết hook**

`src/components/Media/TranscriptGenerator/useTranscriptJob.ts`:

```ts
"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type JobState = "idle" | "running" | "done" | "error";

const POLL_MS = 3000;
const DEADLINE_MS = 15 * 60 * 1000;

/**
 * Khởi job rồi poll route trạng thái tới READY/FAILED. Luôn phải KẾT THÚC: deadline
 * là thứ ngăn spinner quay mãi khi Worker chết mà cron chưa kịp dọn (cùng lý do
 * upload-helpers.ts:27-31 chặn vòng poll của Bunny).
 */
export function useTranscriptJob(assetId: string, onDone: () => void) {
  const [state, setState] = useState<JobState>("idle");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopped = useRef(false);

  useEffect(() => {
    return () => {
      stopped.current = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const poll = useCallback(
    async (deadline: number) => {
      if (stopped.current) return;
      if (Date.now() > deadline) {
        setState("error");
        setErrorKey("asr.failed");
        return;
      }
      try {
        const res = await fetch(`/api/media/assets/${assetId}/transcribe/status`);
        const json = await res.json();
        const status = json?.data?.status;
        if (status === "READY") {
          setState("done");
          onDone();
          return;
        }
        if (status === "FAILED") {
          setState("error");
          setErrorKey(json?.data?.error ?? "asr.failed");
          return;
        }
      } catch {
        // Một lần poll hỏng là tạm thời cho tới khi deadline nói khác.
      }
      timer.current = setTimeout(() => void poll(deadline), POLL_MS);
    },
    [assetId, onDone],
  );

  const start = useCallback(
    async (language: "en" | "vi" | null) => {
      setState("running");
      setErrorKey(null);
      try {
        const res = await fetch(`/api/media/assets/${assetId}/transcribe`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language }),
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          // KHÔNG vứt body lỗi: server trả key i18n để UI định tuyến 3 tầng.
          setState("error");
          setErrorKey(typeof json?.error === "string" ? json.error : "asr.failed");
          return;
        }
      } catch {
        setState("error");
        setErrorKey("asr.failed");
        return;
      }
      void poll(Date.now() + DEADLINE_MS);
    },
    [assetId, poll],
  );

  return { state, errorKey, start };
}
```

- [ ] **Step 4: Viết component**

`src/components/Media/TranscriptGenerator/index.tsx` — nút + `Select` ngôn ngữ (mặc định `en`) +
`ModernConfirmDialog` (dùng dialog xác nhận **đang có** trong repo; tìm bằng
`grep -rln "confirm" src/components | head`) + `ModernAlert` cho lỗi. Nút dùng prop `loading` native
của MUI Button — `ModernButton` đã forward sẵn, **không tự chế spinner**.

Bắt buộc:

- `limitMinutes <= 0` ⇒ render nút có ổ khoá, `onClick` **không** gọi `start`.
- `hasTranscript || overrideCount > 0` ⇒ mở dialog trước.
- `overrideCount > 0` ⇒ dialog nêu số đó và nói rõ chúng **không** đổi theo.
- Lỗi ⇒ `<ModernAlert severity="error" role="alert">{t(errorKey)}</ModernAlert>`; **không bao giờ**
  render thẳng `errorKey`.
- Mọi chuỗi qua `useTranslation()`.

- [ ] **Step 5: Thêm chuỗi i18n ở CẢ HAI file**

`vi.ts` / `en.ts`, khối `teach.media.*` và `asr.*`:

| key                                     | vi                                                               | en                                                                      |
| --------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `teach.media.generateTranscript`        | Tạo transcript tự động                                           | Auto-generate transcript                                                |
| `teach.media.transcriptLanguage`        | Ngôn ngữ audio                                                   | Audio language                                                          |
| `teach.media.transcriptOverwriteTitle`  | Ghi đè transcript hiện có?                                       | Overwrite existing transcript?                                          |
| `teach.media.transcriptOverrideWarning` | {count} nơi đang dùng bản riêng và sẽ không đổi theo             | {count} places use their own version and will not change                |
| `asr.failed`                            | Không chép lời được. Thử lại sau.                                | Transcription failed. Please try again.                                 |
| `asr.tooLong`                           | File dài quá 60 phút.                                            | The file is longer than 60 minutes.                                     |
| `asr.unsupportedFormat`                 | Định dạng audio không hỗ trợ.                                    | Unsupported audio format.                                               |
| `asr.providerError`                     | Dịch vụ chép lời đang lỗi.                                       | The transcription service is unavailable.                               |
| `asr.jobInFlight`                       | Đang chép lời một file khác. Đợi xong rồi thử lại.               | Another transcription is running. Wait for it to finish.                |
| `asr.dailyCapReached`                   | Hệ thống đã dùng hết hạn mức chép lời hôm nay. Thử lại ngày mai. | The system has used today's transcription capacity. Try again tomorrow. |

- [ ] **Step 6: Chạy để thấy XANH**

Run: `npx vitest run src/components/Media/TranscriptGenerator`
Expected: PASS, 7 test.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/components/Media/TranscriptGenerator src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/components/Media/TranscriptGenerator src/i18n/messages
git commit -m "feat(asr): component dùng chung cho nút tạo transcript + polling"
```

---

### Task 14: Gắn vào hai bề mặt — **cổng tier khác nhau ở hai chỗ**

**Files:**

- Modify: `src/app/teach/multimedia/MediaManager.tsx` (cạnh ô transcript, ~dòng 981)
- Modify: `src/components/Media/MediaSourceDialog.tsx`
- Modify: `src/app/api/media/assets/[id]/route.ts` (thêm `overrideCount` vào response chi tiết)
- Test: `MediaManager.test.tsx`, `MediaSourceDialog.test.tsx`

- [ ] **Step 1: Viết test đỏ cho khác biệt cổng**

Thêm vào `src/app/teach/multimedia/MediaManager.test.tsx`:

```tsx
it("Trung tâm tệp dùng hạn mức của CHÍNH người đang xem — danh sách vốn scope ownerId = user.id", async () => {
  renderWithLimit({ asr_minutes_per_month: 120 });
  await openAudioDrawer();
  expect(screen.getByRole("button", { name: /transcript/i })).toBeEnabled();
});
```

Thêm vào `src/components/Media/MediaSourceDialog.test.tsx`:

```tsx
it("trong khoá phải dùng hạn mức của CHỦ KHOÁ, không phải của trợ giảng đang bấm", async () => {
  // Trợ giảng gói free (0 phút) trong khoá của chủ gói ultra (600 phút).
  renderInCourse({ actorLimit: 0, ownerLimit: 600 });
  await uploadAudio();
  // Dùng nhầm useLimit ở đây thì trợ giảng thấy ổ khoá dù server chấp nhận (D-219).
  expect(screen.getByRole("button", { name: /transcript/i })).toBeEnabled();
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run:

```bash
npx vitest run src/app/teach/multimedia/MediaManager.test.tsx src/components/Media/MediaSourceDialog.test.tsx
```

Expected: FAIL — chưa có nút.

- [ ] **Step 3: Gắn vào `MediaManager`**

Trong nhánh `selected.kind === "AUDIO"`, ngay trên `ModernTextField` transcript:

```tsx
{
  /* Trung tâm tệp: danh sách scope `ownerId: user.id` (assets/route.ts:55), nên
    người đang xem CHÍNH LÀ chủ asset ⇒ useLimit (tier của actor) là đúng ở đây. */
}
<TranscriptGenerator
  assetId={selected.id}
  limitMinutes={useLimit(FEATURES.ASR_MINUTES_PER_MONTH)}
  hasTranscript={Boolean(editTranscript.trim())}
  overrideCount={overrideCount}
  onDone={() => void reloadSelected()}
/>;
```

`overrideCount` lấy từ response chi tiết (Step 5).

- [ ] **Step 4: Gắn vào `MediaSourceDialog`**

```tsx
{
  /* Trong khoá, asset thuộc CHỦ KHOÁ (resolveOwnerId), và server resolve cổng trên
    tier chủ khoá ⇒ BẮT BUỘC useOwnerLimit. Dùng useLimit ở đây là bug D-219:
    trợ giảng gói thấp thấy ổ khoá dù server sẽ chấp nhận. */
}
<TranscriptGenerator
  assetId={uploadedAssetId}
  limitMinutes={useOwnerLimit(FEATURES.ASR_MINUTES_PER_MONTH)}
  hasTranscript={false}
  overrideCount={0}
  onDone={onTranscriptReady}
/>;
```

- [ ] **Step 5: Thêm `overrideCount` vào route chi tiết**

Trong `src/app/api/media/assets/[id]/route.ts`, `findUsage` đã trả `refs` (dòng 77). Đếm những ref
có transcript riêng và trả kèm:

```ts
// Số chỗ dùng đang có transcript RIÊNG. Cần vì resolveTranscript cho override
// tại chỗ dùng THẮNG bản của file (audio-transcript.ts:38-43): sinh ASR xong mà
// không cảnh báo thì giáo viên thấy "Thành công" trong khi học sinh vẫn đọc bản cũ.
const overrideCount = refs.filter((r) => r.hasOwnTranscript).length;
```

Bổ sung `hasOwnTranscript` vào thứ `findUsage` trả về (dùng `readQuestionTranscript` từ
`@/lib/audio-transcript` cho câu hỏi, và `lesson.audioTranscript` cho bài học). Thêm
`overrideCount` vào payload `jsonOk`.

- [ ] **Step 6: Chạy để thấy XANH**

Run: cùng lệnh Step 2, cộng `npx vitest run "src/app/api/media/assets/[id]/route.test.ts"`.
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/app/teach/multimedia/MediaManager.tsx src/components/Media/MediaSourceDialog.tsx "src/app/api/media/assets/[id]/route.ts"
git add -A
git commit -m "feat(asr): gắn nút vào Trung tâm tệp và dialog media, cổng theo đúng tier từng chỗ"
```

---

### Task 15: Dòng hạn mức ASR ở `/teach/usage`

**Files:**

- Modify: `src/lib/usage-metering.ts` (`UsageSummary` + `getUsageSummary`)
- Modify: `src/app/teach/usage/UsagePanel.tsx`
- Test: `src/lib/usage-metering.test.ts`, `src/app/teach/usage/UsagePanel.test.tsx`

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/lib/usage-metering.test.ts`:

```ts
it("trả dòng asrMinutes theo tier chủ khoá — giáo viên phải thấy số còn lại TRƯỚC khi bị chặn", async () => {
  prismaMock.ownerUsage.findUnique.mockResolvedValue({ bandwidthBytes: 0n, asrSeconds: 1800 });
  vi.mocked(getLimitForTier).mockImplementation(async (_t, key) =>
    key === "asr_minutes_per_month" ? 120 : 0,
  );
  const s = await getUsageSummary("owner1", new Date("2026-08-10T00:00:00Z"));
  expect(s.asrMinutes).toEqual({ used: 30, limit: 120, pct: 25 });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/usage-metering.test.ts`
Expected: FAIL — `s.asrMinutes` là `undefined`.

- [ ] **Step 3: Thêm dòng vào `getUsageSummary`**

Thêm `asrMinutes: UsageLine;` vào interface `UsageSummary`, và trong `getUsageSummary`:

```ts
const asrLimitMinutes = await getLimitForTier(tier, FEATURES.ASR_MINUTES_PER_MONTH);
const asrUsedMinutes = Math.round(((usageRow?.asrSeconds ?? 0) / 60) * 100) / 100;
```

```ts
    asrMinutes: {
      used: asrUsedMinutes,
      limit: asrLimitMinutes,
      pct: usagePct(asrUsedMinutes, asrLimitMinutes),
    },
```

`getMonthlyBandwidthBytes` hiện chỉ `select: { bandwidthBytes: true }` — mở rộng select để lấy cả
`asrSeconds` trong **cùng một** truy vấn thay vì thêm một lượt đọc.

- [ ] **Step 4: Thêm thanh vào `UsagePanel`**

Đặt cạnh thanh dung lượng, nhãn `t("teach.usage.asrMinutes")` (thêm vi + en). Dùng đúng component
thanh đang có cho storage — **không** dựng thanh mới.

- [ ] **Step 5: Chạy để thấy XANH**

Run: `npx vitest run src/lib/usage-metering.test.ts src/app/teach/usage/UsagePanel.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/usage-metering.ts src/app/teach/usage/UsagePanel.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A
git commit -m "feat(asr): hiện phút chép lời còn lại ở trang Mức sử dụng"
```

---

### Task 16: Cổng cuối — toàn bộ suite + build

- [ ] **Step 1: Chạy toàn bộ**

```bash
npm test
npm run test:worker
npm run lint
npm run build
```

Expected: cả bốn xanh. `npm test` (repo **không có** script `test:run`). Nếu build hỏng vì type cũ
trên route đã xoá, xoá `.next` rồi build lại.

- [ ] **Step 2: Đối chiếu mốc đỏ**

Mốc đỏ của repo là **0** (D-296/D-350). Bất kỳ test đỏ nào cũng là của nhánh này — **không** được
coi là "nợ có sẵn" mà bỏ qua.

- [ ] **Step 3: Kiểm tay 4 vai trên môi trường thật**

| Vai                     | Phải thấy                                                                     |
| ----------------------- | ----------------------------------------------------------------------------- |
| `student`               | Không có nút ở bất cứ đâu; gọi thẳng API ⇒ 403                                |
| teacher chủ khoá        | Sinh được, `/teach/usage` tăng đúng số phút                                   |
| **co-teacher ACCEPTED** | Sinh được trong khoá chủ khoá; hạn mức trừ vào **chủ khoá**, không phải mình  |
| `admin`                 | Sinh được kể cả khi tier chủ asset = 0 phút; nhưng chạm trần ngày vẫn bị chặn |

Cộng thêm: bấm nhanh hai lần ⇒ 409; bấm trên hai asset ở hai tab ⇒ 409; sửa transcript bằng tay ⇒
`transcriptVtt` về null (kiểm bằng truy vấn DB).

- [ ] **Step 4: Ghi Decision Log**

Thêm entry `D-365` vào cuối mảng `DECISIONS[]` trong `docs/changelogs.html` bằng cách `Edit` phần
đuôi `];` — **không đọc cả file** (~100k token).

- [ ] **Step 5: Commit + merge**

```bash
git add -A
git commit -m "docs(asr): ghi D-365 vào Decision Log"
```

---

## Self-review

**Phủ spec:** §3 → Task 7/8/9/12. §4.1 → Task 2 + 10. §4.2b → Task 2 + 6. §4.3 → Task 5. §4.4 →
Task 3. §5 → Task 7/8/9. §6 → Task 4 + 12. §7 → Task 6. §8 → Task 13/14. §8.1 → Task 13 + 14
Step 5. §8.2 → Task 15. §9 → test 4 vai ở Task 7/8/9 + Task 16. §10 → Task 8 (idempotency), 11
(job treo), 10 (VTT lệch + replace), 6 (đồng thời). §11 → Task 12 Step 1-2. §12 → Task 12 Step
7-8. §13 → Task 1. §14 → không có task, đúng ý đồ.

**Tên xuyên suốt:** `assertAsrAllowed`, `recordAsrUsage`, `usedAsrSeconds`, `signAsrPayload`,
`verifyAsrSignature`, `dailyKey`, `isAsrErrorKey`, `ASR_MAX_FILE_SECONDS`,
`ASR_DAILY_SECONDS_CAP`, `ASR_MAX_CONCURRENT_JOBS_PER_OWNER` — dùng nhất quán từ Task 3 tới Task 15.

**Hai chỗ plan CỐ Ý để ngỏ, và nói rõ là để ngỏ:** (1) hình dạng input/output của `env.AI.run`,
chốt ở Task 1 rồi mới sửa Task 12; (2) tên helper sẵn có trong hai file test của Task 10 và
component dialog xác nhận ở Task 13 — phải mở file đọc tên thật, không đặt tên mới trùng vai.
