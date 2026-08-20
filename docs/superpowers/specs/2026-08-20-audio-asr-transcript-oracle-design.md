# Transcript tự động cho audio — thiết kế trên Oracle (2026-08-20)

> **Thay thế** `docs/superpowers/specs/2026-08-10-audio-asr-transcript-design.md`, là **tài liệu
> chết** (epic dừng ở D-367). Đọc kèm **D-394** và `workers/asr/PROBE.md`. Mọi con số trong tài liệu
> này là **số đo thật**, ghi rõ ngày đo; chỗ nào chưa đo đều có nhãn.

## 1. Vì sao mở lại

D-367 dừng epic vì một con số: **55 ms CPU** cho tệp 10 phút, vượt **10 ms** — ngưỡng của
**Cloudflare Workers gói Free**. Ngưỡng đó, cùng trần **128 MB mỗi isolate**, là ràng buộc của **nơi
chạy code**, không phải của model `@cf/openai/whisper-large-v3-turbo`.

Sau D-368 app là một tiến trình Node dài hạn trên máy riêng: không có trần CPU mỗi request, có
11,9 GB RAM, và cron trên host đã là hàng đợi. `PROBE.md` mục 10 **đã** nêu phương án "gọi REST
thẳng" rồi loại nó vì ba lý do — trần thời gian hàm, mất R2 binding, mất Queue — mà **cả ba là đặc
tính của Vercel**.

## 2. Quyết định của owner (D-394)

| Trục | Chốt |
| --- | --- |
| Hướng | **A rồi B**. Không làm C (bảng `AsrDailyUsage` + gate theo tier). |
| Phạm vi | **Chỉ AUDIO**. Không thêm `ffmpeg`, không làm video. |
| Gate | **Miễn phí mọi gói**, như D-251. **Không** thêm khoá `FEATURE_REGISTRY`. |
| VTT | **Làm luôn**, dựng từ `segments[]`. **Không** dùng `result.vtt`. |

## 3. Số đo ràng buộc thiết kế (đo 2026-08-19 từ máy Oracle)

| Đại lượng | Giá trị đo | Hệ quả thiết kế |
| --- | --- | --- |
| Tiêu thụ | **0,7772 neuron/giây** (đúng 3 lần đo độc lập) | Trần free = **214,5 phút/ngày** |
| Thời gian | 600 s → 29,75 s · 3.600 s → 124,4 s · 3.610 s → 105–126 s | **Phải chạy nền** (xem §4) |
| CPU máy | app đứng `0.01%` trong lúc gọi | Không cần giới hạn CPU, không cần hàng đợi nặng |
| Trần payload | 200 MB tệp (base64 266 MB) vẫn **HTTP 200** | **Không cần** cổng chặn 40 MB của PROBE §5 |
| Mốc 3.600 s | **KHÔNG** phải trần cứng (3.610 s trả 200) | Trần độ dài là quyết định **chi phí**, không phải kỹ thuật |
| `result.vtt` | in `60:03.140` (phút = 60) + cue dài 0 | **Tự dựng VTT** từ `segments[]` |
| `duration_after_vad` | **bằng** `duration` kể cả file 82 % lặng | Trả tiền theo độ dài tệp, không theo lượng tiếng nói |
| Lần gọi lỗi | **không tốn neuron** (9 lần gọi, đếm 8) | Thử lại là an toàn về chi phí |
| GraphQL usage | **trễ vài phút** (đã tiêu 9.164, báo 6.358) | Chỉ để đối chiếu, **không** làm cổng chặn |
| `language` | là **lệnh**, ép sai không báo lỗi | Mặc định **để trống** cho tự nhận diện |

**Chưa đo, không được viết như đã biết:** độ chính xác tiếng Việt; định dạng `.m4a`; một lần
**HTTP 500** với tệp 3.645 s gần như toàn lặng (305 s toàn lặng OK, 3.610 s bình thường OK) —
chưa tái hiện.

## 4. Vì sao chạy nền, không đồng bộ

App đi qua Cloudflare Tunnel. Biên Cloudflare cắt phản hồi gốc ở khoảng 100 giây (lỗi 524). Tệp
60 phút mất **124 giây**. Bản đồng bộ do đó chết đúng với loại tệp mà tính năng này phục vụ.

*(Con số 100 giây là hành vi có tài liệu của Cloudflare, **chưa đo trên tunnel này**. Kể cả nếu nó
sai, chạy nền vẫn đúng: giữ một kết nối HTTP mở 2 phút là thiết kế tồi.)*

**Hai lớp chạy nền, cố ý dư một lớp:**

1. Route trả **202** rồi chạy tiếp bằng promise trong cùng tiến trình. Nhanh nhất.
2. Cron quét job kẹt. Lớp này cứu khi tiến trình chết giữa chừng — **deploy thay container là
   chuyện thường ngày**, nên đây không phải phần phụ.

## 5. Mô hình dữ liệu

Bốn cột cộng thêm trên `MediaAsset`, thuần cộng, nullable, không default:

| Cột | Kiểu | Nghĩa |
| --- | --- | --- |
| `transcriptStatus` | `String?` | `null` \| `PENDING` \| `RUNNING` \| `DONE` \| `FAILED` |
| `transcriptError` | `String?` | **khoá i18n** của lý do hỏng, không phải câu tiếng Anh |
| `transcriptRequestedAt` | `DateTime?` | Mốc bắt đầu; cron dùng để phát hiện job kẹt |
| `transcriptVtt` | `String?` | WebVTT **do ta dựng**; ~6,1 KB/phút trên tiếng nói thật |

**`transcriptVtt` phải bị loại khỏi mọi `select` danh sách** — một tệp 60 phút cho ~366 KB.

`transcriptStatus` dùng `String?` chứ không phải enum Prisma, để đồng bộ với `transcriptSource`
(cũng `String?`) trên **chính model này**. Tập giá trị đóng được ép ở tầng TypeScript.

`transcriptSource` nhận thêm giá trị `"asr"` bên cạnh `"manual"` đã có.

## 6. Ba lỗi nền móng (đợt A) — đều đã xác nhận trên dữ liệu production

1. **`durationSec` null ở 3/3 tệp thật, và tệp AUDIO không bao giờ rời `UPLOADING`.**
   `src/components/Media/upload-helpers.ts:111` trả `durationSec: null`; `completeMediaAsset` chỉ
   được gọi cho video. Cách sửa: đo độ dài **tại trình duyệt trước khi upload** (đúng khuôn
   `probeVideoHeight`, `src/utils/probe-video-height.ts`), gửi kèm lúc xin presigned URL, rồi ping
   một route hoàn tất sau khi PUT xong.
   **Độ dài do client khai là GỢI Ý, không phải sự thật** — nhưng phản hồi ASR trả
   `transcription_info.duration` là số đo thật, nên đường ASR **ghi đè lại** giá trị đó.
2. **Trợ giảng bị 404 với tệp trong khoá của chủ khoá.**
   `src/app/api/media/assets/[id]/route.ts` so `asset.ownerId !== user.id` ở **cả ba** handler
   (GET:73, PATCH:106, DELETE:154), mà `createMediaAsset` đặt `ownerId` = **chủ khoá**
   (`src/lib/media-assets.ts:13-22`). Tiền lệ sửa: `isCourseTeacher` như
   `src/app/api/media/video/[id]/status/route.ts:32` (D-199).
3. **Thay tệp không dọn transcript.** `assets/[id]/replace/route.ts:88-97` chép
   url/providerKey/sizeBytes/durationSec của B sang A nhưng **giữ nguyên** `transcript` của A.
   **Cách sửa đúng không phải "xoá trắng" mà là "transcript đi theo BITS"**: A nhận transcript của
   B (thường là null vì B vừa upload), và row lưu trữ giữ transcript **cũ của A** — nó đang giữ
   bits cũ của A. Đây là hệ quả trực tiếp của luật "transcript thuộc về FILE"
   (`src/lib/audio-transcript.ts`).

## 7. Bề mặt giao diện — MỘT chỗ, không phải hai

Spec chết ghi "nút ở cả Trung tâm tệp lẫn `MediaSourceDialog`". **Sai với code hiện tại:**

- `src/app/teach/components/CourseFileHub.tsx` là **tệp đính kèm bài học** (D-329/331), không có
  một tham chiếu nào tới `MediaAsset`/AUDIO.
- `src/components/Media/MediaSourceDialog.tsx` là hộp **chọn/tải lên**: nó trả
  `{url, bunnyVideoId, assetId}` rồi đóng, không có giao diện transcript.

Chỗ **đã** sở hữu việc sửa transcript là `src/app/teach/multimedia/MediaManager.tsx` (ô transcript
ở dòng ~1024, lưu qua `PATCH /api/media/assets/[id]`). Nút ASR đặt **ở đó**. Thêm nút vào
`MediaSourceDialog` sẽ buộc phải dựng thêm một khung transcript thứ hai — đúng thứ luật
"reuse shared components" cấm.

## 8. Trần chi phí — hai tầng, cả hai suy ra từ dữ liệu sẵn có

Owner đã loại bảng `AsrDailyUsage`. Trần vẫn phải có, nên nó được **suy ra** thay vì lưu riêng:
tổng `durationSec` của các asset có `transcriptRequestedAt` trong ngày UTC hiện tại.

| Trần | Giá trị | Lý do |
| --- | --- | --- |
| Toàn hệ thống | **7.200 s/ngày** (120 phút) | Dưới hẳn 214,5 phút đo được, chừa biên cho phép đếm xấp xỉ |
| Mỗi chủ sở hữu | **3.600 s/ngày** (60 phút) | Một giáo viên không đốt hết phần của người khác |
| Mỗi tệp | **3.600 s** và **100 MB** | Chi phí một lần bấm ≤ 28 % hạn mức ngày; 100 MB đã đo là chạy được |

**Phép đếm này là XẤP XỈ và phải nói thẳng:** thử lại cùng một tệp trong ngày ghi đè
`transcriptRequestedAt` nên chỉ đếm một lần, dù mỗi lần chạy đều tiêu neuron. Biên 214,5 − 120 =
94,5 phút là thứ hấp thụ sai số đó.

**Rủi ro còn mở, owner phải biết:** `PROBE.md` §6 ghi `GET /accounts/{id}/subscriptions` trả **401**
với token này, nên **không xác định được tài khoản đang ở Workers Free hay Paid**. Nếu là Paid thì
phần vượt hạn mức bị tính $0,011/1.000 neurons thay vì lỗi. Trần 120 phút/ngày giữ khoản đó ở mức
tối đa vài xu ngay cả khi phép đếm sai.

## 9. Hợp đồng ASR

```
POST https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/openai/whisper-large-v3-turbo
Authorization: Bearer {CLOUDFLARE_ASR_TOKEN}
Content-Type: application/json
{ "audio": "<base64>" }          ← audio BẮT BUỘC là chuỗi base64 (PROBE §1)
```

Phản hồi dùng tới: `result.text`, `result.segments[]` (`start`/`end`/`text` dạng số),
`result.transcription_info.duration`, `result.usage.neurons`.
**Không dùng `result.vtt`** (§3).

Cả hai biến env **đã có sẵn trong container production** — đã kiểm 2026-08-19:
`ai/models/search` trả 200 trong 840 ms từ trong `littlehouse-app-1`.

## 10. Thứ CỐ Ý không làm

- Không gate theo tier, không thêm khoá `FEATURE_REGISTRY`.
- Không transcript cho VIDEO, không `ffmpeg`.
- Không bảng job riêng, không Cloudflare Queue, không Worker.
- Không cổng chặn 40 MB (đo được là thừa).
- Không tự chọn ngôn ngữ thay giáo viên: để trống cho model tự nhận diện, rồi **hiện ngôn ngữ đã
  nhận** ra giao diện.
