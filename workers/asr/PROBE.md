# PROBE — hợp đồng thật của Workers AI `@cf/openai/whisper-large-v3-turbo`

> # ⛔ EPIC ĐÃ DỪNG HẲN — D-367 (2026-08-10)
>
> **Không có hạ tầng nào còn tồn tại.** Owner chọn dừng sau khi spike này trượt gate CPU (mục 6).
> Queue `asr-jobs`, KV `ASR_CACHE` và Worker `asr-probe` **đều đã xoá** khỏi tài khoản Cloudflare;
> object tạm trong R2 cũng đã dọn. Các id ghi ở mục 0 là **id đã chết**, giữ lại chỉ để đối chiếu.
>
> (Hai file dưới đây đã gỡ khỏi cây ở D-455; đọc bằng `git show 0043196f:<path>`.)
> Spec `docs/superpowers/specs/2026-08-10-audio-asr-transcript-design.md` và plan 16 task là **tài
> liệu chết** — đọc thì phải đọc kèm D-367, vì spike này **bác bỏ ba giả định trong đó**.
>
> Giáo viên vẫn gõ transcript **bằng tay** như D-251; phần đó không bị đụng tới.
>
> **File này giữ lại vì nó là thứ duy nhất còn giá trị của epic:** số đo thật, để phiên sau (hoặc
> epic Worker khác) không phải đốt quota đo lại. Mã trong `src/probe.js` và các script `.mjs` là
> **mã spike**, chưa bao giờ là mã sản phẩm, và hiện **không deploy ở đâu cả**.

> Kết quả spike **Task 1** của `docs/superpowers/plans/2026-08-10-audio-asr-transcript.md`.
> Đo ngày **2026-08-10** trên tài khoản `dc05afdf3ba5eb9557027f9c0cf9b54d`
> (`Lcdkhoa@hotmail.com's Account`), wrangler `4.120.0`, colo `SIN`.
>
> **Mọi con số dưới đây là đo thật, không lấy từ docs.** Chỗ nào là suy luận hay chưa đo được đều
> có nhãn rõ. Đây là nguồn sự thật cho mọi task sau; task nào viết `env.AI.run` khác với mục 1 là
> sai.

## 0. Tài nguyên đã tạo (Step 1)

| Thứ                   | Giá trị                                                    |
| --------------------- | ---------------------------------------------------------- |
| Queue `asr-jobs`      | `f5494e888c9946d5bf1e78a030e8faff`                         |
| KV `ASR_CACHE`        | `b6efb2671246422484e5e52c353a8fe0`                         |
| Bucket R2             | `little-house-webapp` — **cùng tài khoản**, tạo 2026-07-02 |
| workers.dev subdomain | `lcdkhoa`                                                  |

Trước spike này **cả queue lẫn KV đều chưa tồn tại** (`GET /queues` trả `total_count: 0`,
`wrangler kv namespace list` trả `[]`) dù đã có báo là đã tạo. Nguyên nhân gần như chắc chắn:
**wrangler tự nạp `.env.local` của repo** và đè `CLOUDFLARE_API_TOKEN` — `wrangler whoami` in ra
_"The API Token is read from the CLOUDFLARE_API_TOKEN environment variable"_ — mà token đó chỉ có
quyền R2. Bài học cho mọi phiên sau: **chạy wrangler từ `workers/asr/`**, không chạy từ gốc repo.

Token dùng cho spike là biến **mới** `CLOUDFLARE_ASR_TOKEN` trong `.env.local` (Workers AI + Workers
Scripts + Workers Tail + Queues + KV + R2 Read). `CLOUDFLARE_API_TOKEN` cũ **không đụng tới** vì nó
còn là đường dự phòng suy ra secret R2 (`src/utils/cloudflare-bucket.ts:52-58`).

## 1. Trường `audio` nhận gì?

**CHỈ nhận chuỗi base64. Không nhận binary, không nhận stream, không nhận Blob, không nhận mảng số.**

Đo bằng cách gọi `env.AI.run` qua binding thật với 9 hình dạng khác nhau trên cùng một file:

| Hình dạng truyền vào                              | Kết quả                                                                     |
| ------------------------------------------------- | --------------------------------------------------------------------------- |
| `{ audio: await obj.arrayBuffer() }`              | ❌ `AiError: 5006: ... Type mismatch of '/audio', 'string' not in 'object'` |
| `{ audio: new Uint8Array(buf) }`                  | ❌ cùng lỗi                                                                 |
| `{ audio: new Blob([buf], {type:'audio/mpeg'}) }` | ❌ cùng lỗi                                                                 |
| `{ audio: [...new Uint8Array(buf)] }`             | ❌ `Type mismatch of '/audio', 'string' not in 'array','binary'`            |
| `{ audio: obj.body }` (ReadableStream)            | ❌ `AiInternalError: Content-Type is required with ReadableStream inputs`   |
| `{ audio: obj.body, contentType: 'audio/mpeg' }`  | ❌ **vẫn** `Content-Type is required with ReadableStream inputs`            |
| `AI.run(MODEL, obj.body, { contentType })`        | ❌ `required properties at '/' are 'audio'`                                 |
| `AI.run(MODEL, blob, { contentType })`            | ❌ `required properties at '/' are 'audio'`                                 |
| **`{ audio: <chuỗi base64> }`**                   | ✅ **200**                                                                  |

REST API cũng vậy: `Content-Type: application/octet-stream` + `--data-binary @sample.mp3` trả
**400** `AiError: Invalid input`; chỉ JSON `{"audio":"<base64>"}` trả 200.

> **Điều này ĐẢO một kết luận của D-366.** D-366 ghi _"Đã sửa thành truyền thẳng `ArrayBuffer`"_ và
> spec §4.2c ghi _"Hướng đúng: truyền thẳng `ArrayBuffer`/stream từ R2 sang binding AI"_. **Hướng đó
> không tồn tại.** Schema của model bắt buộc `audio` là `string`. Việc mã hoá base64 — tức chính cái
> CPU mà D-366 muốn né — là **bắt buộc**, không có đường vòng. Xem mục 6 về hệ quả.

## 2. `task` và `language`

Cả hai đều được chấp nhận, đúng tên đó, đặt ngang hàng với `audio`:

```json
{ "audio": "<base64>", "task": "transcribe", "language": "en" }
```

- Bỏ trống cả hai ⇒ **tự nhận diện**: `"language":"en","language_probability":1`.
- `language: "vi"` được chấp nhận (HTTP 200).
- Giá trị lạ (`task:"nonsense"`, `language:"zz"`) ⇒ **400** `AiError: Invalid input` ⇒ tập giá trị
  là đóng và có kiểm.

> **Bẫy đã đo được:** ép `language:"vi"` lên một file **tiếng Anh** **không** báo lỗi. Kết quả trả
> `"language":"vi","language_probability":1` trong khi `text` vẫn là tiếng Anh. Tức `language` là
> **lệnh**, không phải phỏng đoán, và `language_probability` khi bị ép là **vô nghĩa** — đừng dùng
> nó làm tín hiệu tin cậy. Nếu giáo viên chọn nhầm ngôn ngữ, hệ thống im lặng cho ra transcript sai
> chứ không cảnh báo.

## 3. Trường độ dài — **CÓ** (gate 1 qua)

```json
"transcription_info": {
  "language": "en",
  "language_probability": 1,
  "duration": 20.3765625,
  "duration_after_vad": 20.3765625
}
```

`transcription_info.duration` là **giây, số thực**. Kế toán hạn mức của spec §7 dùng được, không
phải thiết kế lại.

Kiểm chứng trên file dài thật (4,68 MB / 10,2 phút): `duration: 612.8326875` — khớp.

**Thêm một trường không có trong spec nhưng rất đáng dùng:** `usage.neurons`.

```json
"usage": { "prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0, "neurons": 476.2755648484358 }
```

Tỉ lệ đo được **bất biến** qua hai cỡ file cách nhau 30 lần:

| File            | duration (s) | neurons | neurons/giây |
| --------------- | ------------ | ------- | ------------ |
| mẫu 163 KB      | 20,3766      | 15,836  | **0,7772**   |
| mẫu dài 4,68 MB | 612,8327     | 476,276 | **0,7772**   |

⇒ Trần free 10.000 neurons/ngày = **12.867 giây = 214,5 phút**. Con số 214 phút mà spec §4.2b
phỏng đoán là **đúng**, nay đã có số đo. `ASR_DAILY_SECONDS_CAP = 9.000` s tiêu hết 6.995 neurons
≈ **70 %** hạn mức ngày — biên còn lại rộng, chốt chặn này hợp lý.

Ngoài ra `usage.neurons` **trả về ngay trong mỗi response**, nên `AsrDailyUsage` có thể cộng thẳng
neuron thật thay vì quy đổi từ giây. Chính xác hơn hẳn, và miễn nhiễm nếu Cloudflare đổi giá.

## 4. `vtt` — **tài liệu WebVTT hoàn chỉnh, nhưng ở `result`, KHÔNG ở `segments[]`**

Spec §4.1 và plan Task 1 câu 4 đều giả định `segments[].vtt`. **Sai.** Cấu trúc thật:

```
result: { transcription_info, text, word_count, segments, vtt, usage }
segments[i]: { start, end, text, temperature, avg_logprob, compression_ratio,
               no_speech_prob, words, word_count }        ← KHÔNG có khoá `vtt`
```

`result.vtt` là **một chuỗi WebVTT hoàn chỉnh, có sẵn header `WEBVTT`** ⇒ **không phải ghép gì cả**,
lưu thẳng vào `transcriptVtt`.

```
WEBVTT

00:00.000 --> 00:00.200
 Hi,

00:00.300 --> 00:00.500
 Emma.
```

**Hai đặc điểm phải biết trước khi dùng:**

1. **Mỗi cue là MỘT TỪ**, không phải một câu — 68 từ ⇒ 68 cue. Rất hợp cho transcript
   click-to-seek (lý do spec đưa ra để lưu VTT), nhưng **không** dùng làm phụ đề đọc được.
   Muốn cue theo câu thì tự dựng từ `segments[]` (`start`/`end`/`text`), dữ liệu có sẵn.
2. **Kích thước:** 62,3 KB cho 10,2 phút ⇒ **≈ 6,1 KB mỗi phút** ⇒ một file 60 phút cho
   **≈ 366 KB** VTT nằm trong một cột `TEXT` của Postgres. Mọi truy vấn `select` chạm
   `transcriptVtt` sẽ kéo ngần đó. Task sau **phải** loại `transcriptVtt` khỏi mọi `select` danh
   sách, chỉ đọc khi thật sự cần.

**Chưa đo được (rủi ro nhỏ, cố ý không tiêu quota để đo):** mốc 60 phút. Dấu thời gian đang là
`MM:SS.mmm` (`10:12.400`), không có phần giờ. Từ 60:00 trở đi WebVTT bắt buộc dạng `HH:MM:SS.mmm`;
chưa rõ model tự đổi hay in `60:00.000` (sai chuẩn). **Ảnh hưởng thực tế gần như bằng 0** vì
`ASR_MAX_FILE_SECONDS = 3600` khiến file ≥ 60 phút bị loại **sau khi** biết độ dài, VTT bị vứt.

## 5. Trần kích thước

Đo bằng file mp3 có tag ID3v2 rỗng khổng lồ ở đầu (lớn về byte, audio vẫn 20 s ⇒ mỗi lần gọi chỉ
tốn ~16 neuron thay vì hàng trăm):

| Kích thước file | base64 payload | `AI.run`                       | Ghi chú                                                                                |
| --------------- | -------------- | ------------------------------ | -------------------------------------------------------------------------------------- |
| 5 MB            | 6,99 MB        | ✅ 200                         |                                                                                        |
| 10 MB           | 13,98 MB       | ✅ 200                         |                                                                                        |
| 25 MB           | 34,95 MB       | ✅ 200                         |                                                                                        |
| 50 MB           | 69,91 MB       | ✅ (mã hoá xong, không gọi AI) | CPU 120 ms                                                                             |
| **100 MB**      | —              | ❌ **VỠ**                      | `obj.arrayBuffer()` trả `undefined` ⇒ `TypeError: Cannot read properties of undefined` |

**Trần thật nằm giữa 50 MB và 100 MB**, khớp với giới hạn **128 MB/isolate** (file N byte cần
N + 1,33 N ≈ 2,33 N bộ nhớ). **Trần này áp cho CẢ HAI gói Free và Paid** — nâng gói không cứu.

> **Hệ quả bắt buộc cho thiết kế, chưa có trong spec:** trần upload hiện tại là **200 MB**, thừa sức
> tạo file làm vỡ Worker. Mà mp3 60 phút ở 128 kbps đã là **~57 MB** — tức **ngay trong vùng cho
> phép của spec đã có file làm chết Worker**. Cần thêm một cổng chặn theo **sizeBytes** ở route
> `transcribe` (đề xuất ~40 MB, chừa biên dưới mốc 50 MB đo được), **trước** khi enqueue. Không có
> nó, giáo viên bấm nút và nhận `FAILED` không lý do.
>
> Chú ý cái bẫy: chặn theo byte để phòng **OOM** thì hợp lệ, nhưng **không** được dùng byte để suy
> ra **độ dài** — spec §7 đã nói đúng rằng `sizeBytes` không chặn trên được thời lượng.

## 6. CPU time — **gate 2 KHÔNG qua**

Đo bằng `npx wrangler tail asr-probe --format json`, đọc trường `cpuTime` của từng sự kiện. Worker
đo chỉ làm đúng `BUCKET.get` → (mã hoá) → `AI.run`.

**Ngưỡng Workers Free là 10 ms** — xác nhận lại từ
<https://developers.cloudflare.com/workers/platform/limits/>: Free `10 ms`, Paid `5 min (default: 30 seconds)`.

### 6a. CPU của RIÊNG phép mã hoá (không gọi AI)

| File                   | Vòng lặp JS + `btoa` | **`Buffer.toString("base64")`** (nodejs_compat) |
| ---------------------- | -------------------- | ----------------------------------------------- |
| 4,68 MB (10 phút thật) | 44 ms · 60 ms        | **9 ms · 9 ms**                                 |
| 5 MB                   | 60 ms · 75 ms        | **21 ms**                                       |
| 25 MB                  | 236 ms · 263 ms      | **41 ms**                                       |
| 50 MB                  | —                    | 120 ms                                          |

`Buffer.toString("base64")` (mã hoá native trong runtime) **rẻ hơn ~5–6 lần** vòng lặp JS. Đây là
biến thể cho CPU thấp nhất — nhưng **kể cả nó, chỉ riêng việc mã hoá đã chạm/vượt 10 ms**.

### 6b. CPU của TOÀN bộ một lần chạy (đọc R2 + mã hoá + `AI.run`)

| Biến thể                      | File                  | **cpuTime** | wallTime  |
| ----------------------------- | --------------------- | ----------- | --------- |
| base64 vòng lặp JS            | 163 KB                | 6 ms        | 2.574 ms  |
| base64 vòng lặp JS            | **4,68 MB / 10 phút** | **87 ms**   | 33.609 ms |
| **`Buffer` native (rẻ nhất)** | **4,68 MB / 10 phút** | **55 ms**   | 30.628 ms |
| base64 vòng lặp JS            | 5 MB                  | 90–107 ms   |           |
| base64 vòng lặp JS            | 25 MB                 | 426 ms      |           |

Hiệu số: mã hoá 9 ms + **~46 ms là CPU của chính lời gọi `AI.run`** (runtime tuần tự hoá chuỗi
base64 6,5 MB qua binding). Phần 46 ms đó **không tối ưu được từ phía ta**.

### Kết luận đo được

> **Ca sản xuất điển hình — một file 10 phút — tốn 55 ms CPU ở biến thể rẻ nhất, tức 5,5× ngưỡng
> 10 ms của gói Free. MỌI biến thể truyền audio đều vượt.** Đây đúng là điều kiện dừng số 2 của
> Task 1.

**Vì sao không lần nào bị giết dù vượt 5–43 lần?** Không phải vì ngưỡng không có. Docs Cloudflare
nói thẳng:

> _"Each isolate has some built-in flexibility to allow for cases where your Worker **infrequently**
> runs over the configured limit. **If your Worker starts hitting the limit consistently, its
> execution will be terminated** according to the limit configured."_

40 lần gọi rải rác của spike này đúng là "infrequently". Chạy sản xuất thì **mọi** job đều vượt —
đó là "consistently". Nói cách khác: **`outcome: "ok"` ở trên là ân hạn cho tải thưa, không phải
giấy phép.** Coi nó là bằng chứng "Free chạy được" là đọc sai số đo.

Cũng không tự khẳng định được tài khoản đang ở gói nào: `GET /accounts/{id}/subscriptions` trả
**401** với token này (thiếu quyền Billing). `workers/account-settings` chỉ cho biết
`default_usage_model: "standard"`, không cho biết Free hay Paid.

## 7. Hai thứ khác đo được, nằm ngoài 6 câu hỏi

**a) Wall time có thể chạm trần Queue consumer.** File 10,2 phút mất **33,6 giây** wall
(≈ 3,3 s xử lý cho mỗi phút audio). Ngoại suy tuyến tính, file **60 phút ⇒ ≈ 200 giây**. Chưa đo
trực tiếp giới hạn thời gian của một lần consumer chạy, nhưng con số này đủ lớn để **phải kiểm
trước khi viết consumer**, không được giả định là thoải mái.

**b) Mẫu nối file KHÔNG dùng để thử audio dài được.** Nối 32 bản mp3 thành 5 MB thì whisper vẫn chỉ
chép **20,4 giây đầu** (68 từ, 4 segment — y hệt bản gốc), vì frame Xing/Info của file đầu khai báo
tổng số frame và bộ giải mã tin nó. Phải bóc ID3, **bỏ frame Xing**, rồi lặp phần frame audio thuần
(`workers/asr/make-long.mjs`) mới ra file dài thật. Ghi lại để phiên sau khỏi mất công đo lại — và
để cảnh báo rằng `duration` model trả về đi theo **metadata container**, nên một file dựng lạ có
thể khai báo ngắn hơn audio thật.

## 8. Chi phí spike này

≈ **1.080 neurons** trong ngày 2026-08-10, tức ~10,8 % hạn mức free 10.000/ngày. Phần lớn nằm ở hai
lần chạy file 10 phút (476 neurons mỗi lần).

## 9. Dọn dẹp đã làm

- Đã **xoá** Worker `asr-probe` (`wrangler delete`) — nó là endpoint **công khai không xác thực**
  đọc được **bất kỳ key nào** trong bucket sản xuất và đốt quota AI. Xác nhận URL nay trả 404 và
  `GET /workers/scripts` trả `[]`.
- Đã **xoá** toàn bộ object tạm dưới tiền tố `tmp-asr-probe/` trong R2 (kiểm lại: 0 object).
- Đã **xoá** queue `asr-jobs` và KV `ASR_CACHE` sau khi owner chốt dừng epic (D-367). Kiểm lại:
  `GET /queues`, `GET /storage/kv/namespaces`, `GET /workers/scripts` đều trả mảng rỗng.
- Mã của Worker đo và các script phụ trợ còn trong `workers/asr/` (`src/probe.js`,
  `make-samples.mjs`, `make-long.mjs`, `upload-one.mjs`, `parse-tail.mjs`, `wrangler.toml`) để dựng
  lại phép đo được. **Đây là mã spike, không phải mã sản phẩm.**

## 10. Quyết định — **DỪNG HẲN** (owner chốt 2026-08-10, D-367)

Gate 1 (có trường độ dài) **qua**. Gate 2 (CPU ≤ 10 ms) **trượt ở mọi biến thể** ⇒ theo plan, dừng
hỏi owner. Ba hướng đã trình, kèm cái giá thật:

1. **Nâng Workers Paid — $5/tháng.** Ngưỡng CPU thành 30 s (chỉnh được tới 5 phút) ⇒ 55 ms không
   còn là vấn đề. Trần 10.000 neurons/ngày cũng thành trần **chi phí** thay vì lỗi, nên
   `ASR_DAILY_SECONDS_CAP` nới lại 12.000 s được. **Không** sửa được trần 128 MB — cổng chặn theo
   `sizeBytes` ở mục 5 vẫn phải làm.
2. **Bỏ Worker, gọi REST Workers AI thẳng từ Vercel.** REST đã đo là chạy được (mục 1). Không còn
   ngưỡng CPU của Worker, nhưng: mất R2 binding ⇒ phải tải file qua mạng vào hàm Vercel (tốn egress
   - thời gian), mất Queue ⇒ phải tự làm hàng đợi, và hàm Vercel có trần thời gian riêng trong khi
     file 60 phút cần ~200 s. Đổi một ràng buộc lấy ba ràng buộc.
3. **Giữ Free và thu hẹp phạm vi** — chỉ cho phép file nhỏ. Không cứu được: ngay cả mẫu **163 KB**
   cũng đã tốn 6 ms, tức sát ngưỡng; và cái 46 ms của `AI.run` là hằng số theo kích thước payload
   chứ không giảm về 0.

Khuyến nghị của tôi lúc đó là **(1)**. **Owner chọn phương án thứ tư: dừng hẳn**, không làm
transcript tự động nữa. Đây là quyết định chi tiêu/ưu tiên, không phải kết luận kỹ thuật — nếu sau
này quay lại, **hướng (1) vẫn là hướng rẻ nhất**, và mọi số trong file này vẫn dùng được.

**Nếu phiên sau hồi sinh epic, ba thứ PHẢI sửa trong spec/plan trước khi viết dòng code đầu tiên:**

1. Worker phải mã hoá base64 (`Buffer.toString("base64")` + `nodejs_compat`) — **không** có đường
   truyền thẳng buffer/stream như spec §4.2c viết.
2. `transcriptVtt` lấy từ `result.vtt`, **không** ghép từ `segments[].vtt` như spec §4.1 viết; và
   phải loại cột này khỏi mọi `select` danh sách vì nó ~366 KB cho file 60 phút.
3. Thêm cổng chặn theo `sizeBytes` (~40 MB) **trước** khi enqueue, nếu không file lớn hợp lệ sẽ
   làm vỡ Worker ở trần 128 MB — trần này **không** phụ thuộc gói cước.
