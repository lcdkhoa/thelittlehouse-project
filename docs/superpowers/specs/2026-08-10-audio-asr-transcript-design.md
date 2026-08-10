# Sinh transcript tự động cho audio (ASR) — design

**Date:** 2026-08-10
**Status:** thiết kế đã duyệt (owner chốt từng phần), chưa thi hành
**Decision Log entry:** D-365 (dự kiến, ghi khi thi hành xong)
**Extends** `docs/superpowers/specs/2026-07-25-audio-transcript-and-listen-report-design.md` (D-251).
Không đảo quyết định nào của spec đó. Nó chốt "text do giáo viên tự gõ, **ASR để sau**, chừa sẵn
`transcriptSource`" — spec này chính là cái "sau" đó, và dùng đúng chỗ đã chừa.

**Một điểm cần nói rõ vì nghe như mâu thuẫn:** D-251 §2 quyết định "transcript **miễn phí mọi
gói**, không thêm key `FEATURE_REGISTRY`". Quyết định ấy **giữ nguyên** cho việc _gõ tay_. Spec này
thêm cổng cho việc _sinh tự động_, vì đó là chi phí biến đổi thật (quota Cloudflare dùng chung cho
toàn bộ giáo viên của hệ thống). Gõ tay vẫn miễn phí ở mọi gói, vĩnh viễn.

---

## 1. Vấn đề

Transcript hiện phải **gõ tay 100%**. Với khách hàng chính là giáo viên tiếng Anh dạy luyện nghe
(APTIS/IELTS), mỗi bài nghe là 3–10 phút audio ⇒ hàng giờ gõ chép cho một khoá học. Đây là nợ đã
được ghi nhận từ hai vòng trước:

| #   | Hiện trạng                                                                                                                   | Bằng chứng                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Chỉ có đường ghi thủ công; `transcriptSource` luôn là `"manual"` hoặc `null`                                                 | `src/app/api/media/assets/[id]/route.ts:116-122`                                                                                                                 |
| 2   | Schema đã chừa sẵn chỗ cho ASR nhưng chưa ai dùng                                                                            | `prisma/schema.prisma:960-961` — _"'manual' today. Reserved for a future ASR pass so adding it needs no migration"_                                              |
| 3   | Asset AUDIO **không bao giờ rời trạng thái `UPLOADING`** và `durationSec` luôn `null` — server không biết file dài bao nhiêu | `src/components/Media/upload-helpers.ts:108-113` trả `durationSec: null`; `completeMediaAsset` chỉ được gọi từ route status của **video** (`media-assets.ts:83`) |
| 4   | **Trợ giảng upload audio vào khoá chủ khoá thì không GET được asset vừa upload**                                             | asset tạo với `ownerId = chủ khoá` (`media-assets.ts:13-22`) nhưng route chi tiết chặn `asset.ownerId !== user.id` (`assets/[id]/route.ts:73`) ⇒ 404             |

Mục 3 và 4 là lỗi có sẵn mà tính năng này **bắt buộc phải vá** — không vá thì hạn mức không tính
được (3) và nút mới sẽ hỏng im lặng với trợ giảng (4).

## 2. Quyết định (brainstorm 2026-08-10)

| #   | Quyết định                                                                          | Owner chốt          |
| --- | ----------------------------------------------------------------------------------- | ------------------- |
| 1   | Nhà cung cấp = **Cloudflare Workers AI**, model `@cf/openai/whisper-large-v3-turbo` | yes                 |
| 2   | Nút đặt ở **cả hai** bề mặt: drawer `/teach/multimedia` **và** `MediaSourceDialog`  | yes                 |
| 3   | Gate = **một** key số `asr_minutes_per_month`, free = 0 đóng luôn vai boolean       | yes                 |
| 4   | Chạy **bất đồng bộ**, qua **Cloudflare Worker + Queue riêng**, client poll          | yes                 |
| 5   | Worker báo kết quả về bằng **callback HTTP ký HMAC**                                | yes                 |
| 6   | **Lưu cả WebVTT** (`transcriptVtt`), dù chưa dùng ngay                              | yes                 |
| 7   | Giáo viên **chọn ngôn ngữ**, mặc định `en`                                          | yes                 |
| 8   | Đã có transcript ⇒ **hỏi xác nhận rồi ghi đè**                                      | yes                 |
| 9   | Route trạng thái là **route riêng**, không nới quyền route chi tiết sẵn có          | yes (agent đề xuất) |
| 10  | `admin` bypass **cổng chặn** nhưng **vẫn bị ghi** `asrSeconds`                      | yes (agent đề xuất) |

### Đã cân nhắc và loại

- **Groq / Gemini.** Groq free tier rộng hơn (8 giờ/ngày so với ~3,5 giờ/ngày của Cloudflare) nhưng
  thêm một nhà cung cấp, thêm một quan hệ thanh toán, và free tier mang tính đánh giá chứ không cam
  kết cho sản phẩm thương mại. Cloudflare đã là nhà cung cấp R2 hiện tại; kể cả khi vượt free tier
  thì giá là **$0,00051/phút** (~$0,031/giờ), tức 100 giờ/tháng ≈ **$3,1**.
- **Bunny Transcribe AI** ($0,10/phút = $6/giờ) — **đắt gấp ~200 lần**. Chỉ còn đáng cân nhắc cho
  VIDEO, nằm ngoài phạm vi spec này.
- **Whisper chạy trong trình duyệt** (transformers.js/WebGPU) — thật sự $0 và không có hạn ngạch
  dùng chung, nhưng tải model 40–200 MB về máy giáo viên, chậm trên laptop yếu, và model nhỏ chép
  tiếng Việt kém. Giữ lại như phương án dự phòng tương lai, không làm bây giờ.
- **`after()` của Next + poll** (không cần Worker) — đơn giản hơn nhiều, không thêm artifact deploy.
  Loại vì vẫn nằm trong ngân sách thời gian function của Vercel và không có retry/dead-letter.
- **Hàng đợi thuần bằng cron** — bền nhưng giáo viên chờ tới 1 phút mới thấy job khởi động, và phụ
  thuộc granularity cron của gói Vercel (**chưa xác minh** đang ở gói nào).
- **Worker ghi thẳng Postgres** — bớt một chặng mạng nhưng nhân bản hiểu biết schema ra ngoài repo;
  một migration sau này sẽ làm Worker hỏng âm thầm.
- **Client poll thẳng Worker rồi PATCH ngược về app** — cho client quyết định nội dung transcript.
  Không chấp nhận được về bảo mật.
- **Đẩy tin thẳng vào Queue từ Vercel bằng REST** — có thể tồn tại, nhưng **chưa đọc tận mắt**, nên
  không xây thiết kế lên trên nó. Vercel gọi Worker; Worker mới là producer.
- **VIDEO** — ngoài phạm vi. Audio của video nằm trong HLS ở Bunny, không có file audio rời.

## 3. Kiến trúc

```
Giáo viên bấm "Tạo transcript"
  │
  ├─1─ POST /api/media/assets/[id]/transcribe             (Next trên Vercel)
  │      requireAuth → quyền → cổng tier CHỦ ASSET → hạn mức còn > 0
  │      ghi transcriptStatus=PENDING, transcriptJobId=<cuid>
  │      HMAC-ký rồi gọi Worker → trả 202 ngay
  │
  ├─2─ POST https://<asr-worker>/enqueue                  (Cloudflare Worker)
  │      verify HMAC → env.QUEUE.send({assetId, jobId, r2Key, lang}) → 202
  │
  ├─3─ Queue consumer                                     (Cloudflare Worker)
  │      env.BUCKET.get(r2Key)      ← bind R2 thẳng, không qua URL public, không egress
  │      env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio, task:"transcribe", language })
  │      Queues tự retry + backoff; hết retry → dead-letter
  │
  ├─4─ POST /api/media/assets/[id]/transcribe/callback     (Next)
  │      verify HMAC + jobId khớp + status còn PENDING/RUNNING  ⇒ idempotent
  │      ghi transcript / transcriptVtt / durationSec / transcriptSource="asr"
  │      cộng OwnerUsage.asrSeconds theo số giây THẬT
  │
  └─5─ Trình duyệt poll GET /api/media/assets/[id]/transcribe/status → READY | FAILED
```

**Ranh giới đơn vị.** Worker **không biết gì về database**: đầu vào `{r2Key, lang}`, đầu ra
`{text, vtt, durationSec}` hoặc `{error}`. Toàn bộ hiểu biết về schema, RBAC và hạn mức ở lại trong
Next + Prisma. Đổi schema sau này không cần đụng Worker.

**Vì sao Vercel gọi Worker chứ không đẩy thẳng vào Queue:** Worker có producer binding
`env.QUEUE.send()` — chắc chắn chạy được. Xem mục "đã loại" ở trên.

## 4. Mô hình dữ liệu

Một migration **additive**, không đụng dữ liệu cũ, không drop gì.

### 4.1 `MediaAsset` — thêm 5 cột nullable

| Cột                | Kiểu                   | Vai trò                                                                                                                                                           |
| ------------------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `transcriptVtt`    | `String?`              | WebVTT có timestamp. Chưa dùng ngay; lưu để sau này làm transcript click-to-seek mà **không phải chạy lại ASR** (tức không trả hạn mức hai lần cho cùng một việc) |
| `transcriptStatus` | `TranscriptJobStatus?` | enum mới `PENDING \| RUNNING \| READY \| FAILED`. **`null` = chưa từng chạy ASR**, đúng cho mọi asset cũ kể cả bản gõ tay                                         |
| `transcriptJobId`  | `String?`              | Khoá idempotency; callback mang jobId cũ bị bỏ qua                                                                                                                |
| `transcriptLang`   | `String?`              | `"en"` / `"vi"` / `null` (tự nhận diện)                                                                                                                           |
| `transcriptError`  | `String?`              | **Key i18n**, không phải câu tiếng Anh (quy tắc báo lỗi 3 tầng)                                                                                                   |

`transcript`, `transcriptSource`, `durationSec` **giữ nguyên định nghĩa**, chỉ được ghi thêm giá
trị: `transcriptSource` lần đầu nhận `"asr"`, và `durationSec` của audio lần đầu có giá trị — vá
luôn lỗ #3 ở §1.

### 4.2 `OwnerUsage` — thêm 1 cột

`asrSeconds Int @default(0)`.

Dùng lại nguyên khuôn sẵn có: `@@unique([ownerId, period])` (`prisma/schema.prisma:1780`) và
`periodKey(now)` từ `src/lib/usage-metering-core.ts`. **Không** thêm `asrNotifiedPct`: hạn mức ASR
là **chặn cứng**, không phải cảnh báo mềm như `bandwidthBytes`.

### 4.3 `FEATURE_REGISTRY` — thêm đúng 1 key

```ts
// Số phút audio một chủ khoá được sinh transcript tự động trong MỘT tháng dương lịch
// (D-365). free 0 (= khoá hẳn) / premium 120 / ultra 600. Resolve trên tier CHỦ ASSET;
// admin bypass cổng nhưng vẫn được ghi usage. Gõ tay transcript vẫn miễn phí mọi gói (D-251).
asr_minutes_per_month: {
  key: "asr_minutes_per_month",
  type: "number",
  default: 0,            // fail-closed
  unit: "minutes",
  category: FeatureCategory.Authoring,
}
```

`default: 0` là fail-closed. Giá trị seed đề xuất **free 0 / premium 120 / ultra 600**. Theo D-200:
registry + seed + `features.names` ở **cả** `vi` và `en`.

### 4.4 Hằng số, không phải feature key

`ASR_MAX_FILE_SECONDS = 3600` — trần độ dài một file. Nó tồn tại vì hạn mức chỉ kiểm được **trước**
khi biết độ dài thật; thiếu nó thì một file 3 tiếng đốt sạch hạn mức tháng trong một lần bấm.

## 5. Hợp đồng API

### 5.1 `POST /api/media/assets/[id]/transcribe`

Body: `{ language?: "en" | "vi" | null }`. Trả **202** `{ jobId }`.

1. `requireAuth`; `role === "student"` ⇒ **403**.
2. Quyền: `admin` bypass; ngược lại `asset.ownerId === user.id` **hoặc**
   `isCourseTeacher(user.id, asset.courseId)`. Không khớp ⇒ **404** (không lộ sự tồn tại). Nhánh
   `isCourseTeacher` chính là chỗ vá lỗ #4 ở §1, theo đúng tiền lệ `media/video/[id]/status`
   (`route.ts:25-35`, D-199).
3. Từ chối: `kind !== "AUDIO"` ⇒ 400; `deletedAt != null` ⇒ 404;
   `transcriptStatus ∈ {PENDING, RUNNING}` ⇒ **409**.
4. Cổng + hạn mức resolve trên **tier chủ asset** = `effectiveTier` của `MediaAsset.ownerId` —
   tức **chủ khoá** với upload trong khoá, và **chính actor** với upload ngân hàng câu hỏi
   (`resolveOwnerId`, `media-assets.ts:13-22`). `admin` bỏ qua bước này. Với các vai còn lại,
   `limit === 0` hoặc `usedSeconds >= limit × 60` ⇒ `FeatureError("asr_minutes_per_month", …)`
   ⇒ `handleApiError` trả `FEATURE_LOCKED` kèm `limit`/`current`.
5. Ghi `PENDING` + `transcriptJobId`, gọi Worker. Worker không nhận ⇒ lật `FAILED` ngay + **502**.

### 5.2 `POST /api/media/assets/[id]/transcribe/callback`

Máy-với-máy, **không session**, `runtime = "nodejs"`.

Body thành công: `{ jobId, text, vtt, durationSec, detectedLang? }`.
Body thất bại: `{ jobId, error: "<key i18n>" }`.

Guard idempotency — **bắt buộc**: chỉ ghi khi `transcriptJobId` khớp **và** `transcriptStatus` còn
`PENDING`/`RUNNING`. Queues **sẽ** gửi lại khi retry; thiếu guard này là **trừ hạn mức hai lần**.

Thành công ⇒ trong **một** transaction: ghi `transcript`, `transcriptVtt`, `durationSec`,
`transcriptSource="asr"`, `transcriptStatus=READY`, và `OwnerUsage.asrSeconds += durationSec` cho
`periodKey(now)`.

`durationSec > ASR_MAX_FILE_SECONDS` ⇒ `FAILED`, **không ghi transcript, không trừ hạn mức**.

### 5.3 `GET /api/media/assets/[id]/transcribe/status`

Trả `{ status, error, hasTranscript }`. Cùng quy tắc quyền như §5.1.

**Cố ý là route riêng.** Nhét trạng thái vào `GET /api/media/assets/[id]` sẽ buộc phải nới scope
route đó để trợ giảng poll được — mà nới thì họ đọc luôn được `transcript` đầy đủ và toàn bộ
`usage` của asset chủ khoá, tức mở rộng quyền ngoài phạm vi yêu cầu.

## 6. Bảo mật hai chiều

Env mới trên Vercel: `ASR_WORKER_URL`, `ASR_SHARED_SECRET`. Cùng secret nạp vào Worker bằng
`wrangler secret put`. Worker giữ binding R2 + AI trong `wrangler.toml` ⇒ **không** có API token
Cloudflare nào phải nằm trên Vercel.

Chữ ký cho **cả hai** chiều: `HMAC-SHA256(secret, timestamp + "." + rawBody)`, gửi qua
`X-ASR-Signature` + `X-ASR-Timestamp`. Lệch quá **5 phút** ⇒ từ chối (chống replay). So sánh bằng
`crypto.timingSafeEqual`, **không** dùng `===`.

Ký **cả body**, không chỉ bearer token kiểu `CRON_SECRET`, vì body callback mang chính nội dung sẽ
được ghi vào DB.

## 7. Kế toán hạn mức

- **Kiểm trước:** `usedSeconds < limit × 60`. **Không** ước lượng độ dài từ `sizeBytes` — đoán sai
  thì hoặc chặn oan hoặc cho lọt.
- **Trừ sau:** theo `durationSec` **thật** do ASR báo về, cùng transaction với việc ghi transcript.
- Job `FAILED` ⇒ **không trừ**.
- **Hệ quả có chủ ý:** một giáo viên sát trần vẫn chạy được thêm đúng **một** file, vượt trần tối đa
  60 phút. Đó chính là lý do `ASR_MAX_FILE_SECONDS` tồn tại; chấp nhận đánh đổi này thay vì đoán mò
  độ dài trước.
- Trần 60 phút thi hành **ở Worker sau khi biết độ dài thật**. Đánh đổi: lần đó vẫn tốn quota
  Cloudflare một lần. Không có cách nào biết trước độ dài mà không tải file về.

## 8. UI — một component, hai bề mặt

`src/components/Media/TranscriptGenerator/`: nút + dropdown ngôn ngữ + dialog xác nhận ghi đè +
chip trạng thái + hook `useTranscriptJob(assetId)` lo polling. Dùng **nguyên vẹn** ở cả drawer
`MediaManager` (`MediaManager.tsx:981-995`, ngay cạnh ô transcript) và `MediaSourceDialog`. Không
fork hai bản trạng thái — đây là điều kiện để quyết định #2 không biến thành nợ.

**Cổng phía client khác nhau ở hai chỗ, và đây là chỗ dễ sai nhất:**

- **`MediaManager`** (`/teach/multimedia`): danh sách scope `ownerId: user.id`
  (`assets/route.ts:55`) ⇒ actor **chính là** chủ asset ⇒ `useLimit` là đúng.
- **`MediaSourceDialog`** trong khoá: asset thuộc **chủ khoá** ⇒ **bắt buộc** `useOwnerLimit` từ
  `OwnerEntitlementContext` (D-219). Dùng nhầm `useLimit` thì trợ giảng gói thấp thấy ổ khoá dù
  server chấp nhận.

Nút bấm có spinner (D-347/348). **Không disable nút** để "chặn" lỗi. Báo lỗi theo 3 tầng:
`FEATURE_LOCKED` ⇒ banner `ModernAlert severity="error"` đầu form (tầng 2); 500 / mất mạng ⇒ toast
`ModernSnackbar` (tầng 3). Mọi chuỗi hiển thị có ở **cả** `vi` và `en`.

## 9. Hành vi theo vai

| Vai                       | Hành vi                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `student`                 | 403 ở cả ba route                                                                                                               |
| `teacher` (chủ khoá)      | Chạy được; trừ hạn mức của chính mình                                                                                           |
| **co-teacher** (ACCEPTED) | Chạy được qua `isCourseTeacher`; cổng **và** hạn mức đều resolve trên **tier + `OwnerUsage` của CHỦ KHOÁ**, không phải của mình |
| `admin`                   | Bypass cổng chặn, nhưng **vẫn ghi** `asrSeconds` vào `OwnerUsage` của chủ asset — số liệu phải đúng                             |

## 10. Trường hợp biên

| Tình huống                                             | Xử lý                                                                                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **Callback đến hai lần** (Queues retry)                | Guard `transcriptJobId` + status ở §5.2. **Đây là bất biến quan trọng nhất của cả tính năng**                                   |
| **Job treo** — Worker chết, callback không bao giờ tới | Thêm bước dọn vào cron `media-purge` **sẵn có**: `PENDING/RUNNING` mà `updatedAt` cũ hơn 30 phút ⇒ `FAILED`. Không tạo cron mới |
| **Double-click nút**                                   | 409 ở server (§5.1 bước 3), không phải bằng cách disable nút                                                                    |
| **Audio dán URL ngoài** (không có row `MediaAsset`)    | **Không có nút**. Giới hạn kế thừa nguyên từ D-251 — không có row thì không có chỗ lưu                                          |
| **Asset trong thùng rác** (`deletedAt != null`)        | Từ chối                                                                                                                         |
| **`kind !== "AUDIO"`**                                 | 400                                                                                                                             |
| **Whisper đoán sai ngôn ngữ**                          | Giáo viên chọn ngôn ngữ trước khi chạy; mặc định `en`                                                                           |
| **Ghi đè bản đã sửa tay**                              | Dialog xác nhận trước khi chạy                                                                                                  |

## 11. Test

Theo D-213 (test theo **hành vi**, đủ **mọi vai**) và ngưỡng ~70% coverage trên code mới (D-234).

- Cả ba route: phủ **cả 4 vai** — `student` / chủ khoá / **co-teacher ACCEPTED** / `admin`.
- **Callback lặp không được cộng hạn mức hai lần** — test bắt buộc, đây là bất biến §10.
- HMAC: chữ ký sai ⇒ 401; timestamp quá hạn ⇒ 401; body bị sửa ⇒ 401.
- Hạn mức: `limit = 0` ⇒ FEATURE_LOCKED; sát trần ⇒ vẫn cho chạy đúng một lần (khẳng định hành vi
  vượt trần **có chủ ý**, không phải bug).
- `durationSec > ASR_MAX_FILE_SECONDS` ⇒ FAILED và `asrSeconds` **không đổi**.
- 409 khi job đang chạy.
- Worker: unit test cho verify HMAC + ánh xạ kết quả ASR → payload callback.

> **Bẫy hạ tầng, phải xử lý ở task đầu:** thư mục `workers/asr/` nằm **ngoài `src/`** nên không
> khớp project nào trong `vitest.config.ts` ⇒ test ở đó **im lặng không chạy** và báo "No test
> files found" chứ không báo lỗi. Phải thêm project tương ứng.

## 12. Deploy

- Worker ở `workers/asr/` (`wrangler.toml` + binding `BUCKET` (R2), `AI`, `QUEUE`, secret
  `ASR_SHARED_SECRET`).
- **`wrangler deploy` là bước TÁCH RỜI `git push`.** Vercel deploy không ship Worker. Quên deploy
  sau khi sửa Worker ⇒ tính năng chết im lặng. Phải ghi vào README + checklist deploy.
- Env mới trên Vercel: `ASR_WORKER_URL`, `ASR_SHARED_SECRET`. Bổ sung vào `.env.sample`.
- Migration additive ⇒ hand-author SQL dưới `prisma/migrations/` rồi chạy
  `npm run db:migrate:deploy`. `prisma migrate dev` hỏng ở bước shadow DB trong môi trường này
  (schema `auth` của Supabase không tồn tại trong shadow) — lỗi hạ tầng cố hữu, không phải bug mới.
- Seed lại ma trận `asr_minutes_per_month` trong `/admin/plans`.

## 13. Phải xác minh trước khi viết code (chưa đọc tận mắt)

Ba thứ dưới đây **chưa được xác minh** và **không** được viết code dựa trên phỏng đoán. Task đầu
tiên của plan là chạy thử thật rồi mới thiết kế chi tiết bước 3:

1. Shape đầu vào chính xác của `env.AI.run("@cf/openai/whisper-large-v3-turbo", …)` — trường
   `audio` nhận mảng byte, base64, hay `ReadableStream`. Trang docs Cloudflare **không ghi rõ**.
2. Trần kích thước / độ dài audio của Workers AI cho model này.
3. Shape đầu ra: `transcription_info` và `segments[].vtt` — cần biết `vtt` là từng đoạn rời hay đã
   là một tài liệu WebVTT hoàn chỉnh, để quyết định có phải ghép ở Worker không.

## 14. Cố ý KHÔNG làm

- **Transcript cho VIDEO** — audio nằm trong HLS ở Bunny, không có file rời. Nợ riêng.
- **Transcript click-to-seek / karaoke** — D-251 đã từ chối cho quiz audio (`LimitedAudioPlayer` cố
  tình không có thanh tua). `transcriptVtt` chỉ là chuẩn bị dữ liệu, không có UI trong phạm vi này.
- **Dịch transcript** (`task: "translate"` mà model có hỗ trợ).
- **Chạy tự động ngay khi upload** — đốt hạn mức cả khi giáo viên không cần transcript.
- **Sinh hàng loạt cho cả thư viện.**
- **Cảnh báo mềm 80% hạn mức** như `bandwidthNotifiedPct` — ASR là chặn cứng.
