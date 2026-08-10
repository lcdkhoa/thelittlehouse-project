# Sinh transcript tự động cho audio (ASR) — design

**Date:** 2026-08-10
**Status:** thiết kế đã duyệt (owner chốt từng phần), plan đã viết, **chưa thi hành**
**Decision Log entry:** **D-365** (thiết kế) + **D-366** (đảo phần "lên Workers Paid" → giữ gói Free)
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
| 3   | Gate = **một** key số `asr_minutes_per_month` (giá trị free sửa ở #12)              | yes                 |
| 4   | Chạy **bất đồng bộ**, qua **Cloudflare Worker + Queue riêng**, client poll          | yes                 |
| 5   | Worker báo kết quả về bằng **callback HTTP ký HMAC**                                | yes                 |
| 6   | **Lưu cả WebVTT** (`transcriptVtt`), dù chưa dùng ngay                              | yes                 |
| 7   | Giáo viên **chọn ngôn ngữ**, mặc định `en`                                          | yes                 |
| 8   | Đã có transcript ⇒ **hỏi xác nhận rồi ghi đè**                                      | yes                 |
| 9   | Route trạng thái là **route riêng**, không nới quyền route chi tiết sẵn có          | yes (agent đề xuất) |
| 10  | `admin` bypass **cổng chặn** nhưng **vẫn bị ghi** `asrSeconds`                      | yes (agent đề xuất) |

### Bổ sung sau vòng phản biện QA/PM (cùng ngày)

Vòng soi lại tìm ra 13 lỗ; 2 lỗ đủ nặng để chặn. Các quyết định phát sinh:

| #   | Quyết định                                                                                    | Owner chốt        |
| --- | --------------------------------------------------------------------------------------------- | ----------------- |
| 11  | ~~Tài khoản Cloudflare lên **Workers Paid** ($5/tháng)~~ **và** thêm **trần ngày toàn cục**   | **đảo ở #17**     |
| 12  | `asr_minutes_per_month` free = **10** (không phải 0) — cho gói free nếm thử đúng một bài nghe | yes               |
| 13  | `workers/**` **nằm ngoài** phạm vi đo coverage của repo, nhưng **vẫn phải có test chạy thật** | yes               |
| 14  | Làm trong **một plan duy nhất**, không tách pha                                               | yes               |
| 15  | Mỗi owner chỉ được **1 job đang chạy** tại một thời điểm — vá bất biến sai ở §7               | yes (agent tự vá) |
| 16  | Sửa transcript bằng tay ⇒ **xoá `transcriptVtt`**; thay file ⇒ **xoá cả cụm transcript**      | yes (agent tự vá) |

### Đảo một phần #11 — giữ gói Free (D-366)

| #   | Quyết định                                                                                                                                                                | Owner chốt       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 17  | **Giữ Workers Free trước** (người dùng còn ít). Trần ngày hạ 200 → **150 phút** để chừa biên thật. Nâng Paid trở thành **mốc kích hoạt**, không phải điều kiện tiên quyết | yes (2026-08-10) |

Phần "trần ngày toàn cục" của #11 **giữ nguyên**; chỉ phần "lên Paid" bị hoãn. Chi tiết và mốc
kích hoạt ở §4.2b; ràng buộc CPU đi kèm ở §4.2c.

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
  │      requireAuth → quyền → cổng tier CHỦ ASSET → hạn mức tháng còn > 0
  │      → khoá 1-job-mỗi-owner → trần ngày toàn cục
  │      ghi transcriptStatus=PENDING, transcriptJobId=<cuid>
  │      HMAC-ký rồi gọi Worker → trả 202 ngay
  │
  ├─2─ POST https://<asr-worker>/enqueue                  (Cloudflare Worker)
  │      verify HMAC → env.QUEUE.send({assetId, jobId, r2Key, lang}) → 202
  │
  ├─3─ Queue consumer                                     (Cloudflare Worker)
  │      env.BUCKET.get(r2Key)      ← bind R2 thẳng, không qua URL public, không egress
  │      env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio, task:"transcribe", language })
  │      cache kết quả vào KV theo jobId TRƯỚC khi callback  ← để retry không chạy lại AI
  │      Queues tự retry + backoff; hết retry → dead-letter
  │
  ├─4─ POST /api/media/assets/[id]/transcribe/callback     (Next)
  │      verify HMAC + jobId khớp đúng asset + status còn PENDING  ⇒ idempotent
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
| `transcriptStatus` | `TranscriptJobStatus?` | enum mới `PENDING \| READY \| FAILED`. **`null` = chưa từng chạy ASR**, đúng cho mọi asset cũ kể cả bản gõ tay                                                    |
| `transcriptJobId`  | `String?`              | Khoá idempotency; callback mang jobId cũ bị bỏ qua                                                                                                                |
| `transcriptLang`   | `String?`              | `"en"` / `"vi"` / `null` (tự nhận diện)                                                                                                                           |
| `transcriptError`  | `String?`              | **Key i18n**, không phải câu tiếng Anh (quy tắc báo lỗi 3 tầng)                                                                                                   |

`transcript`, `transcriptSource`, `durationSec` **giữ nguyên định nghĩa**, chỉ được ghi thêm giá
trị: `transcriptSource` lần đầu nhận `"asr"`, và `durationSec` của audio lần đầu có giá trị — vá
luôn lỗ #3 ở §1.

**Không có trạng thái `RUNNING`.** Bản nháp đầu có 4 trạng thái, nhưng luồng §3 chỉ ghi
`PENDING` → `READY`/`FAILED`; không chỗ nào set `RUNNING`. Một state chết trong enum là mời gọi
hiểu nhầm ở phiên sau. "Đang xếp hàng" và "đang chạy" không khác nhau về mặt UI (đều là spinner),
nên gộp làm một.

**Bất biến `transcriptVtt` ⇔ `transcript` (quan trọng).** VTT chỉ đúng khi nó mô tả **đúng chuỗi
text đang nằm cạnh nó**. Có **hai** đường làm nó lệch, cả hai đều phải bịt trong phạm vi spec này:

1. **Giáo viên sửa tay.** PATCH sẵn có ghi `transcript` + `transcriptSource:"manual"` và không đụng
   VTT (`assets/[id]/route.ts:118-122`) ⇒ sửa một chữ là VTT thành mô tả sai. **PATCH phải set
   `transcriptVtt: null`** mỗi khi `transcript` được ghi tay.
2. **Thay file (replace).** `replace/route.ts:88-97` chép `url`/`providerKey`/`sizeBytes`/
   `durationSec` của B lên A nhưng **giữ nguyên `transcript`** ⇒ transcript cũ dính vào bản ghi
   MỚI. Đây là **lỗi có sẵn từ D-251**, spec này làm nặng thêm nên phải sửa luôn: transaction
   replace phải xoá cả cụm `transcript` / `transcriptVtt` / `transcriptSource` / `transcriptStatus`
   / `transcriptJobId` / `transcriptLang` / `transcriptError` của A.

Không bịt hai đường này thì dữ liệu VTT ta cố công lưu lại trở thành dữ liệu **sai** — tệ hơn hẳn
việc không lưu, và phá đúng cái lý do đã dùng để thuyết phục lưu nó.

### 4.2 `OwnerUsage` — thêm 1 cột

`asrSeconds Int @default(0)`.

Dùng lại nguyên khuôn sẵn có: `@@unique([ownerId, period])` (`prisma/schema.prisma:1780`) và
`periodKey(now)` từ `src/lib/usage-metering-core.ts`. **Không** thêm `asrNotifiedPct`: hạn mức ASR
là **chặn cứng**, không phải cảnh báo mềm như `bandwidthBytes`.

### 4.2b `AsrDailyUsage` — bảng mới, trần chi phí toàn hệ thống

```prisma
model AsrDailyUsage {
  /// Ngày UTC dạng "YYYY-MM-DD". So sánh như chuỗi, không bao giờ parse.
  date    String @id
  seconds Int    @default(0)
  @@map("asr_daily_usage")
  @@schema("littlehouse")
}
```

**Vì sao phải có, dù đã có hạn mức per-owner:** free tier Workers AI là **10.000 neurons/ngày cho
CẢ TÀI KHOẢN** (~214 phút audio), không phải cho mỗi giáo viên. Hai giáo viên Ultra dùng dồn hạn
mức tháng (600 phút/người) trong cùng một ngày là 1.200 phút — gấp gần 6 lần trần ngày. Hạn mức
per-owner **không hề** bảo vệ trần dùng chung; đây là lỗ **B1** của vòng phản biện.

Hai lớp bảo vệ, owner chốt làm **cả hai**:

**Quyết định 2026-08-10: chạy trên Workers FREE trước.** Lượng người dùng hiện còn nhỏ, và
`AsrDailyUsage` một mình đã đủ làm hàng rào — miễn là nó được đặt **dưới** trần của nhà cung cấp
để **thông điệp của ta bắn trước lỗi của Cloudflare**. Đó đúng là lý do hằng số này tồn tại.

Hệ quả của việc ở Free — phải hiểu đúng, vì nó **đảo** lập luận của §7.2 bản đầu:

|                          | Workers Free (đang chọn)                | Workers Paid ($5/tháng)                    |
| ------------------------ | --------------------------------------- | ------------------------------------------ |
| Vượt 10.000 neurons/ngày | **Lỗi**, tính năng chết tới 00:00 UTC   | Tính tiền ($0,011/1.000 neurons), vẫn chạy |
| Trần ngày của ta là      | **hàng rào cứng** — phải chừa biên thật | trần **chi phí**, xấp xỉ là đủ             |
| Chi phí                  | $0                                      | $5/tháng + dùng bao nhiêu trả bấy nhiêu    |

Vì vượt trần ở Free là **lỗi chứ không phải hoá đơn**, `ASR_DAILY_SECONDS_CAP` hạ từ 12.000 s
(200 phút) xuống **9.000 s (150 phút)**: biên 64 phút so với trần free 214 phút, đủ hấp thụ trọn
một file dài nhất (60 phút) lọt qua vì đếm-sau.

**Mốc nâng lên Paid** — nâng khi **một trong hai** xảy ra, đừng nâng sớm hơn:

1. Log ghi nhận `asr.dailyCapReached` **từ 2 ngày trở lên trong một tuần** ⇒ trần đang cản người
   dùng thật, không còn là hàng rào lý thuyết.
2. Task 1 đo được CPU time vượt ngưỡng Free (xem ngay dưới).

### 4.2c Giới hạn 10 ms CPU của Workers Free — ràng buộc thật, và nó lộ một lỗi thiết kế

**Workers Free cho 10 ms CPU mỗi lần gọi** (Paid: 30 s), và **128 MB bộ nhớ mỗi isolate ở cả hai
gói**. Thời gian **chờ mạng** (gọi AI, đọc R2) theo thiết kế của Cloudflare **không** tính vào CPU
— nhưng thứ ta **tự tính toán** thì có.

Bản nháp Worker chuyển audio thành mảng số kiểu `[...new Uint8Array(buffer)]`. Với một file mp3
5 MB, đó là một mảng JS **5,2 triệu phần tử**: vừa là CPU thuần vừa nở bộ nhớ gấp nhiều lần. Nó
gần như chắc chắn phá 10 ms ở Free, và **có thể phá luôn trần 128 MB ở cả hai gói** với file lớn
hơn — tức đây **không** phải vấn đề của riêng gói Free, mà là một lỗi cần sửa dù chọn gói nào.

Hướng đúng: truyền thẳng `ArrayBuffer`/stream từ R2 sang binding AI, **không** vật chất hoá thành
mảng số. Hình dạng chính xác do **Task 1 của plan** đo, và Task 1 nay phải đo **cả CPU time**
(`wrangler tail` báo số này) chứ không chỉ hình dạng payload.

### 4.3 `FEATURE_REGISTRY` — thêm đúng 1 key

```ts
// Số phút audio một chủ khoá được sinh transcript tự động trong MỘT tháng dương lịch
// (D-365). free 10 / premium 120 / ultra 600. Resolve trên tier CHỦ ASSET;
// admin bypass cổng nhưng vẫn được ghi usage. Gõ tay transcript vẫn miễn phí mọi gói (D-251).
asr_minutes_per_month: {
  key: "asr_minutes_per_month",
  type: "number",
  default: 0,            // fail-closed
  unit: "minutes",
  category: FeatureCategory.Authoring,
}
```

`default: 0` **vẫn là 0** — đó là giá trị fail-closed khi DB không có hàng, không phải giá trị của
gói free. Giá trị seed: **free 10 / premium 120 / ultra 600** phút/tháng.

Free = 10 chứ không phải 0 là quyết định **PM**: chặn hẳn ở gói free thì giáo viên free không bao
giờ biết tính năng tồn tại để mà muốn nâng gói. 10 phút đủ chép đúng một bài nghe — vừa đủ thấy giá
trị rồi đụng trần.

Theo D-200: registry + seed + `features.names` ở **cả** `vi` và `en`.

### 4.4 Hằng số, không phải feature key

| Hằng số                             | Giá trị | Vì sao                                                                                                                                                                                             |
| ----------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ASR_MAX_FILE_SECONDS`              | `3600`  | Trần độ dài một file. Hạn mức chỉ kiểm được **trước** khi biết độ dài thật; thiếu trần này thì một file 3 tiếng đốt sạch hạn mức tháng trong một lần bấm                                           |
| `ASR_DAILY_SECONDS_CAP`             | `9000`  | 150 phút/ngày toàn hệ thống. Ở Workers Free, vượt trần nhà cung cấp là **LỖI** chứ không phải hoá đơn, nên biên phải đủ nuốt trọn một file 60 phút lọt qua vì đếm-sau: 214 − 150 = 64 phút (§4.2b) |
| `ASR_MAX_CONCURRENT_JOBS_PER_OWNER` | `1`     | Vá lỗ **B2**: không có nó, N tab bấm cùng lúc đều qua pre-check và vượt trần N × 60 phút                                                                                                           |

## 5. Hợp đồng API

### 5.1 `POST /api/media/assets/[id]/transcribe`

Body: `{ language?: "en" | "vi" | null }`. Trả **202** `{ jobId }`.

1. `requireAuth`; `role === "student"` ⇒ **403**.
2. Quyền: `admin` bypass; ngược lại `asset.ownerId === user.id` **hoặc**
   `isCourseTeacher(user.id, asset.courseId)`. Không khớp ⇒ **404** (không lộ sự tồn tại). Nhánh
   `isCourseTeacher` chính là chỗ vá lỗ #4 ở §1, theo đúng tiền lệ `media/video/[id]/status`
   (`route.ts:25-35`, D-199).
3. Từ chối: `kind !== "AUDIO"` ⇒ 400; `deletedAt != null` ⇒ 404; `providerKey == null` ⇒ 400
   (không có khoá R2 thì Worker không đọc được file); `transcriptStatus === "PENDING"` ⇒ **409**.
   3b. **Khoá đồng thời theo OWNER** (lỗ B2): đếm asset của `asset.ownerId` đang `PENDING`;
   `>= ASR_MAX_CONCURRENT_JOBS_PER_OWNER` ⇒ **409** với key lỗi riêng (`asr.jobInFlight`). Guard ở
   bước 3 là **theo asset** nên không chặn được hai asset khác nhau bấm cùng lúc.
   3c. **Trần ngày toàn hệ thống:** `AsrDailyUsage(today).seconds >= ASR_DAILY_SECONDS_CAP` ⇒ **429**
   với key `asr.dailyCapReached`. Đây là lỗi **của hệ thống, không phải của giáo viên** ⇒ thông
   điệp phải nói "thử lại ngày mai", **không** dẫn sang trang nâng gói. `admin` cũng **không**
   bypass bước này — nó là trần chi phí, không phải cổng bán hàng.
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

Guard idempotency — **bắt buộc**: chỉ ghi khi `transcriptJobId` khớp, jobId đó thuộc **đúng asset
trong URL**, **và** `transcriptStatus` còn `PENDING`. Queues **sẽ** gửi lại khi retry; thiếu guard
này là **trừ hạn mức hai lần**.

**Nhánh "đã xử lý rồi" phải trả `200`, không phải lỗi.** Nếu trả lỗi, Worker coi là thất bại, Queue
retry tiếp, và cuối cùng đẩy một message **đã thành công** vào dead-letter — báo động giả. Idempotent
nghĩa là _gọi lại cho cùng kết quả_, không phải _gọi lại thì từ chối_.

Thành công ⇒ trong **một** transaction: ghi `transcript`, `transcriptVtt`, `durationSec`,
`transcriptSource="asr"`, `transcriptStatus=READY`, cộng `OwnerUsage.asrSeconds += durationSec` cho
`periodKey(now)`, **và** cộng `AsrDailyUsage(today).seconds += durationSec`.

`durationSec > ASR_MAX_FILE_SECONDS` ⇒ `FAILED`, **không ghi transcript, không trừ hạn mức nào**.

**Tập key lỗi là ĐÓNG và không bao giờ được xoá.** `transcriptError` lưu key i18n **trong DB**, mà
`translate()` trả về chính cái key khi thiếu message (`src/i18n/index.ts:44`) ⇒ đổi tên hay xoá key
sau này sẽ làm mọi hàng cũ hiện chuỗi thô cho giáo viên. Tập ban đầu: `asr.failed`,
`asr.tooLong`, `asr.unsupportedFormat`, `asr.providerError`. Thêm được, **không** đổi tên, **không**
xoá.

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

- **Kiểm trước:** `usedSeconds < limit × 60`. **Không** ước lượng độ dài từ `sizeBytes` — với trần
  upload tới 200 MB và bitrate có thể xuống 32 kbps, một file hợp lệ vẫn có thể dài ~14 giờ, nên
  `sizeBytes` **không chặn trên được** độ dài. Đoán từ nó thì hoặc chặn oan hoặc cho lọt.
- **Trừ sau:** theo `durationSec` **thật** do ASR báo về, cùng transaction với việc ghi transcript.
- Job `FAILED` ⇒ **không trừ**.
- Trần 60 phút/file thi hành **ở Worker sau khi biết độ dài thật**. Đánh đổi: lần đó vẫn tốn quota
  Cloudflare một lần. Không có cách nào biết trước độ dài mà không tải file về.

### 7.1 Biên độ vượt trần — phát biểu ĐÚNG

> **Bản nháp đầu của spec này viết "vượt trần tối đa 60 phút". Câu đó SAI** và đã bị vòng phản biện
> bắt (lỗ B2). Nó chỉ đúng khi mỗi lần đúng một job. Hai tab bấm trên hai asset khác nhau cùng lúc:
> cả hai đều đọc `asrSeconds` cũ, cả hai đều qua pre-check ⇒ vượt trần **N × 60 phút**. Guard 409 ở
> §5.1 bước 3 là **theo asset**, nên nó không chặn được.

Phát biểu đúng sau khi thêm `ASR_MAX_CONCURRENT_JOBS_PER_OWNER = 1` (§5.1 bước 3b):

**Một owner vượt hạn mức tháng tối đa `ASR_MAX_FILE_SECONDS` = 60 phút**, vì tại mỗi thời điểm chỉ
có đúng một job của họ đang bay.

### 7.2 Trần ngày toàn cục là trần CHI PHÍ, không phải trần chính xác

`AsrDailyUsage` cũng cộng **sau** (không biết trước độ dài), và **nhiều owner** vẫn chạy song song
được ⇒ ngày có thể vượt `ASR_DAILY_SECONDS_CAP` một biên bằng (số owner đang chạy × 60 phút).

> **Bản đầu của mục này biện minh cho sự xấp xỉ đó bằng câu "phần vượt tính tiền chứ không lỗi vì
> đã ở Workers Paid". Lập luận đó KHÔNG còn đúng** sau quyết định #17 (giữ Workers Free): ở Free,
> vượt trần nhà cung cấp là **lỗi**, tính năng chết tới 00:00 UTC.

Cách xử lý sau khi đổi sang Free: **biên chứ không phải tiền**. Trần hạ xuống 9.000 s (150 phút),
để lại 64 phút đệm dưới trần free 214 phút — đủ hấp thụ trọn một file dài nhất lọt qua vì đếm-sau.
Với lượng người dùng hiện tại, số owner chạy đồng thời thực tế là 1–2 và file thật dài 3–10 phút,
nên biên này rất rộng. Khi nó hết rộng, đó chính là **mốc nâng lên Paid** ở §4.2b.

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
`ModernSnackbar` (tầng 3). `asr.dailyCapReached` ⇒ banner **không** kèm nút nâng gói (lỗi của hệ
thống, không phải của giáo viên). Mọi chuỗi hiển thị có ở **cả** `vi` và `en`.

### 8.1 Cảnh báo override — nếu không có, giáo viên bị lừa

`resolveTranscript` cho **override tại chỗ dùng thắng** transcript của file
(`audio-transcript.ts:38-43`). Nếu câu hỏi/bài học đang dùng clip này đã có
`Question.data.audioTranscript` hoặc `Lesson.audioTranscript`, thì sinh ASR xong UI báo "Thành
công" mà **người học vẫn đọc bản cũ** — không có gì thay đổi ở nơi họ nhìn.

Vì vậy dialog xác nhận phải kiểm **hai** thứ, không phải một:

1. Asset đã có `transcript` ⇒ "sẽ ghi đè bản hiện có của tệp này".
2. **Có ít nhất một chỗ dùng đang có override** (dùng `findUsage` sẵn có ở `assets/[id]/route.ts:77`
   để đếm) ⇒ nói rõ "n chỗ đang dùng bản riêng và sẽ **không** đổi theo", kèm đường dẫn tới các chỗ
   đó.

### 8.2 Hiển thị hạn mức còn lại — `/teach/usage`

`UsagePanel.tsx` đã hiển thị ghế / bandwidth / storage, và `getUsageSummary` (`usage-metering.ts:73`)
đã là nơi tập trung mọi dòng. Thêm **một** dòng `asrMinutes: UsageLine` vào đó.

Thiếu nó thì giáo viên chỉ biết có trần **đúng lúc bị chặn** — trải nghiệm mà quy tắc báo lỗi 3
tầng đang cố tránh, và với hạn mức free chỉ 10 phút thì họ chạm trần rất nhanh.

## 9. Hành vi theo vai

| Vai                       | Hành vi                                                                                                                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `student`                 | 403 ở cả ba route                                                                                                                                                                                                 |
| `teacher` (chủ khoá)      | Chạy được; trừ hạn mức của chính mình                                                                                                                                                                             |
| **co-teacher** (ACCEPTED) | Chạy được qua `isCourseTeacher`; cổng **và** hạn mức đều resolve trên **tier + `OwnerUsage` của CHỦ KHOÁ**, không phải của mình                                                                                   |
| `admin`                   | Bypass cổng **tier**, nhưng **vẫn ghi** `asrSeconds` vào `OwnerUsage` của chủ asset — số liệu phải đúng. **Không** bypass trần ngày toàn cục (§5.1 bước 3c): đó là trần chi phí hạ tầng, không phải cổng bán hàng |

## 10. Trường hợp biên

| Tình huống                                             | Xử lý                                                                                                                                                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Callback đến hai lần** (Queues retry)                | Guard `transcriptJobId` + asset + status ở §5.2, trả **200**. **Đây là bất biến quan trọng nhất của cả tính năng**                                                                                                                               |
| **Queue retry chạy lại `env.AI.run`**                  | Worker **cache kết quả theo `jobId`** (KV) **trước** khi gọi callback. Không cache thì mỗi lần callback lỗi mạng là ASR chạy lại: quota Cloudflare bị đốt hai lần trong khi `asrSeconds` chỉ cộng một ⇒ kế toán nội bộ **thấp hơn hoá đơn thật** |
| **Job treo** — Worker chết, callback không bao giờ tới | Thêm bước dọn vào cron `media-purge` **sẵn có**: `PENDING` mà `updatedAt` cũ hơn 30 phút ⇒ `FAILED`. Không tạo cron mới                                                                                                                          |
| **Double-click nút**                                   | 409 ở server (§5.1 bước 3), không phải bằng cách disable nút                                                                                                                                                                                     |
| **Hai tab, hai asset, bấm cùng lúc**                   | 409 theo OWNER (§5.1 bước 3b). Guard theo asset **không** chặn được ca này — xem §7.1                                                                                                                                                            |
| **Sửa transcript bằng tay sau khi ASR xong**           | PATCH xoá `transcriptVtt` (§4.1). `transcriptSource` tự về `"manual"` như code sẵn có                                                                                                                                                            |
| **Thay file bằng bản khác** (replace)                  | Transaction replace xoá cả cụm transcript của A (§4.1). Không xoá = transcript cũ dính vào bản ghi mới                                                                                                                                           |
| **Chỗ dùng có override riêng**                         | Dialog xác nhận nói rõ những chỗ đó **không** đổi theo (§8.1)                                                                                                                                                                                    |
| **Asset không có `providerKey`**                       | 400 — Worker không có khoá R2 thì không đọc được file                                                                                                                                                                                            |
| **Audio dán URL ngoài** (không có row `MediaAsset`)    | **Không có nút**. Giới hạn kế thừa nguyên từ D-251 — không có row thì không có chỗ lưu                                                                                                                                                           |
| **Asset trong thùng rác** (`deletedAt != null`)        | Từ chối                                                                                                                                                                                                                                          |
| **`kind !== "AUDIO"`**                                 | 400                                                                                                                                                                                                                                              |
| **Whisper đoán sai ngôn ngữ**                          | Giáo viên chọn ngôn ngữ trước khi chạy; mặc định `en`                                                                                                                                                                                            |
| **Ghi đè bản đã sửa tay**                              | Dialog xác nhận trước khi chạy                                                                                                                                                                                                                   |

## 11. Test

Theo D-213 (test theo **hành vi**, đủ **mọi vai**) và ngưỡng ~70% coverage trên code mới (D-234).

- Cả ba route: phủ **cả 4 vai** — `student` / chủ khoá / **co-teacher ACCEPTED** / `admin`.
- **Callback lặp không được cộng hạn mức hai lần, và phải trả 200** — test bắt buộc, đây là bất biến
  §10. Trượt nó là sai số tiền.
- HMAC: chữ ký sai ⇒ 401; timestamp quá hạn ⇒ 401; body bị sửa ⇒ 401; jobId **thuộc asset khác** ⇒
  từ chối.
- Hạn mức: `limit = 0` ⇒ FEATURE_LOCKED; sát trần ⇒ vẫn cho chạy đúng một lần (khẳng định hành vi
  vượt trần **có chủ ý**, không phải bug — §7.1).
- **409 theo OWNER** khi đã có một job đang bay trên asset **khác**. Đây là test tái hiện lỗ B2;
  không có nó thì bất biến §7.1 không được bảo vệ bởi bất cứ thứ gì.
- **Trần ngày:** chạm `ASR_DAILY_SECONDS_CAP` ⇒ 429 kể cả với `admin`, và thông điệp **không** dẫn
  sang trang nâng gói.
- `durationSec > ASR_MAX_FILE_SECONDS` ⇒ FAILED, `asrSeconds` **và** `AsrDailyUsage` đều không đổi.
- **PATCH transcript bằng tay ⇒ `transcriptVtt` về null.**
- **Replace file ⇒ cụm transcript của A bị xoá sạch.**
- Worker: unit test cho verify HMAC + ánh xạ kết quả ASR → payload callback + cache theo jobId.

> **Hai bẫy hạ tầng, phải xử lý ở task đầu:**
>
> 1. Thư mục `workers/asr/` nằm **ngoài `src/`** nên không khớp project nào trong `vitest.config.ts`
>    ⇒ test ở đó **im lặng không chạy**, báo "No test files found" chứ không báo lỗi.
> 2. Code Worker dùng global của runtime Cloudflare (`env`, binding R2/AI/Queue) — pool `node` mặc
>    định của vitest **không** chạy được. Cần `@cloudflare/vitest-pool-workers` (devDependency mới)
>    và một project riêng dùng pool đó.
>
> **Coverage:** owner chốt `workers/**` **nằm ngoài** phạm vi đo coverage của repo (thêm vào
> `coverage.exclude`), vì floor cứng 90% toàn repo đang sát mép. Loại khỏi phép **đo**, không phải
> loại khỏi việc **có test** — test Worker vẫn phải chạy thật trong CI.

## 12. Deploy

- **Tài khoản Cloudflare ở gói Workers FREE** (quyết định #17). Không cần trả gì để bật tính năng.
  Hạn mức Free liên quan: 10.000 neurons/ngày (~214 phút audio), 100.000 request/ngày, **10 ms CPU
  mỗi lần gọi**, 128 MB/isolate, Queues 10.000 thao tác/ngày, giữ tin tối đa 24 giờ. Request và
  Queue ops thừa thãi so với nhu cầu; hai thứ **thật sự** chật là neurons/ngày (đã có
  `ASR_DAILY_SECONDS_CAP` chặn) và **CPU 10 ms** (xem §4.2c). Mốc nâng lên Paid ở §4.2b.
- Worker ở `workers/asr/` (`wrangler.toml` + binding `BUCKET` (R2), `AI`, `QUEUE`, `KV` cho cache
  theo jobId, secret `ASR_SHARED_SECRET`).
- **Kiểm tra tiên quyết:** Worker và bucket R2 `little-house-webapp` phải nằm **cùng một tài khoản
  Cloudflare**, nếu không `env.BUCKET` không bind được.
- **`wrangler deploy` là bước TÁCH RỜI `git push`.** Vercel deploy không ship Worker. Quên deploy
  sau khi sửa Worker ⇒ tính năng chết im lặng. Phải ghi vào README + checklist deploy.
- Env mới trên Vercel: `ASR_WORKER_URL`, `ASR_SHARED_SECRET`. Bổ sung vào `.env.sample`.
- Migration additive ⇒ hand-author SQL dưới `prisma/migrations/` rồi chạy
  `npm run db:migrate:deploy`. `prisma migrate dev` hỏng ở bước shadow DB trong môi trường này
  (schema `auth` của Supabase không tồn tại trong shadow) — lỗi hạ tầng cố hữu, không phải bug mới.
- Seed ma trận `asr_minutes_per_month` (10 / 120 / 600) trong `/admin/plans`.

## 13. Phải xác minh trước khi viết code (chưa đọc tận mắt)

Ba thứ dưới đây **chưa được xác minh** và **không** được viết code dựa trên phỏng đoán. Task đầu
tiên của plan là chạy thử thật rồi mới thiết kế chi tiết bước 3:

1. Shape đầu vào chính xác của `env.AI.run("@cf/openai/whisper-large-v3-turbo", …)` — trường
   `audio` nhận mảng byte, base64, hay `ReadableStream`. Trang docs Cloudflare **không ghi rõ**.
   **Ưu tiên biến thể KHÔNG phải vật chất hoá mảng số** (§4.2c).
2. Trần kích thước / độ dài audio của Workers AI cho model này.
3. Shape đầu ra: `transcription_info` và `segments[].vtt` — cần biết `vtt` là từng đoạn rời hay đã
   là một tài liệu WebVTT hoàn chỉnh, để quyết định có phải ghép ở Worker không.
4. **CPU time thật của một lần chạy** (`wrangler tail` báo số này) trên một file mp3 ~5 MB. Ngưỡng
   Free là **10 ms**. Vượt ⇒ hoặc sửa cách truyền audio, hoặc đó là mốc nâng lên Paid (§4.2b).

## 14. Cố ý KHÔNG làm

- **Transcript cho VIDEO** — audio nằm trong HLS ở Bunny, không có file rời. Nợ riêng.
- **Transcript click-to-seek / karaoke** — D-251 đã từ chối cho quiz audio (`LimitedAudioPlayer` cố
  tình không có thanh tua). `transcriptVtt` chỉ là chuẩn bị dữ liệu, không có UI trong phạm vi này.
- **Dịch transcript** (`task: "translate"` mà model có hỗ trợ).
- **Chạy tự động ngay khi upload** — đốt hạn mức cả khi giáo viên không cần transcript.
- **Sinh hàng loạt cho cả thư viện** — sẽ đụng ngay trần ngày toàn cục (§4.2b) và làm hỏng trải
  nghiệm của mọi giáo viên khác trong ngày hôm đó.
- **Cảnh báo mềm 80% hạn mức** như `bandwidthNotifiedPct` — hạn mức tháng là chặn cứng, và §8.2 đã
  cho giáo viên nhìn thấy số còn lại bất cứ lúc nào.
- **Tách hai pha.** Đã cân nhắc (Pha A = backend + Trung tâm tệp, Pha B = `MediaSourceDialog` +
  `/teach/usage`); owner chốt làm **một plan duy nhất**.
