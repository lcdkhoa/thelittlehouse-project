# Thiết kế: Khối nhúng nội dung ngoài (external embed) trong bài đọc

> Ngày: 2026-08-04 · Trạng thái: **ĐÃ IMPLEMENT pha 1 (D-325)** — chưa merge, chưa kiểm tay production.
> Quyết định của owner trong phiên 2026-08-04 (7 lựa chọn, xem §9).
> Kế hoạch thi hành: `docs/superpowers/plans/2026-08-04-external-embed-block.md`.

## 1. Vấn đề — có chứng cứ, không suy đoán

Giáo viên soạn bài "Hoạt động 2 – Trải nghiệm Mô phỏng PhET" (khoá _Khám phá Thế giới Sóng và
Dao động_) viết nguyên văn trong thân bài:

> _"(Mô phỏng đang tải bên dưới, các em hãy xoay ngang màn hình điện thoại để thao tác dễ hơn nhé!)"_

…rồi bên dưới chỉ là **một link trần** `https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html`.

Tức là giáo viên **đã soạn bài theo giả định có nhúng**, và đang tự vá bằng văn xuôi. Đây là nhu
cầu thật đã xuất hiện trong nội dung production, không phải giả thuyết.

### Hiện trạng kỹ thuật (quét 2026-08-04)

1. **App đã nhúng iframe, nhưng chỉ theo whitelist cứng của trình phân tích URL.**
   `src/components/content/VideoEmbed.tsx:14-33` — `parseVideoUrl` khớp YouTube → `youtube-nocookie.com/embed/…`,
   khớp Vimeo → `player.vimeo.com`, **mọi URL khác rơi vào `type: "direct"`** và render
   `<video src>` (`VideoEmbed.tsx:98-113`). Dán link PhET vào khối video hôm nay ⇒ một thẻ
   `<video>` hỏng. **Không có đường nào chèn iframe tuỳ ý.**
2. **Renderer của học sinh là whitelist theo `case`.** `src/components/BlockEditor/render/renderDoc.tsx`
   phủ ~29 node type; nhánh `default:` (`renderDoc.tsx:298-299`) trả
   `<span>{renderChildren(node.content)}</span>` — với **atom node không có children thì ra rỗng**.
   ⇒ Thêm node mới mà quên khai ở `renderDoc` thì **giáo viên preview vẫn thấy bình thường** (đi
   qua NodeView của editor, ví dụ `VideoNode.tsx:43-45`) còn **học sinh thấy trống**. Đúng lớp bug
   D-213 (hai vai đi hai đường code khác nhau).
3. **App chưa có CSP nào.** `next.config.ts` không khai `headers()`; `src/proxy.ts` chỉ set
   `x-brand` và các header brand (`proxy.ts:132-143`). Không `frame-src`, và cũng **không
   `frame-ancestors`** ⇒ hiện bất kỳ ai cũng nhúng ngược `ngoinhanho.com.vn` vào trang của họ.
4. **Đường lưu thân bài không lọc nội dung.** `PUT /api/lessons/[id]/content`
   (`src/app/api/lessons/[id]/content/route.ts:39-53`) chỉ `requirePermission("update","lesson")`
   rồi `lessonContentSchema.parse(...)` → `writeLessonContent` thẳng vào R2. Đây là **chokepoint
   duy nhất** cần bổ sung kiểm tra.

## 2. Định vị sản phẩm — vì sao nên làm

Theo mô hình 3 tầng (D-306/307): đây là **LMS kiểu Moodle**. Moodle sống được nhờ **không tự làm
mọi thứ** — nó làm cái khung, còn chuyên môn từng môn để plugin/embed lo. Tự viết mô phỏng vật lý
là cuộc chiến không thắng nổi PhET và cũng không phải chỗ khách hàng trả tiền.

**Nhưng:** khoảnh khắc cho phép iframe tuỳ ý, sản phẩm chuyển từ _nền tảng_ thành _nhà xuất bản_ —
nội dung bên thứ ba hiển thị trong khung mang logo brand, cho học sinh phổ thông, trên tên miền
đang bán. Trách nhiệm nội dung thuộc về chủ nền tảng, không phải giáo viên.

⇒ **Nhúng có kiểm soát (curated allowlist)**, không phải "dán URL nào cũng nhúng".

## 3. Phân tích rủi ro

### 3.1 Bảo mật

**Không** phải rủi ro: iframe cross-origin không đọc được DOM / cookie / session của app.
Same-origin policy chặn cứng. Nó không "hack" được app.

Rủi ro **thật**, xếp theo mức độ:

| Rủi ro                                              | Cơ chế                                                                                              | Biện pháp                                                                                        |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Phishing trong khung**                            | Học sinh không phân biệt vùng nào là của brand; iframe hiện form "phiên hết hạn, nhập lại mật khẩu" | Allowlist + **nhãn nguồn luôn hiển thị** ("Nội dung từ `phet.colorado.edu`")                     |
| **Top-navigation hijack**                           | iframe gán `top.location` đẩy cả trang đi nơi khác; popup / auto-download                           | `sandbox` **không** có `allow-top-navigation`, `allow-popups`, `allow-downloads`, `allow-modals` |
| **`postMessage` không kiểm `origin`**               | Chưa dùng hôm nay; sẽ là lỗ hổng kinh điển nếu sau này nhận tín hiệu từ H5P/LTI                     | Ghi vào spec ngay: **cấm** thêm listener `message` không kiểm `event.origin`                     |
| **Tracking bên thứ ba trên học sinh vị thành niên** | Quyền riêng tư hơn là bảo mật; khách hàng trường học sẽ hỏi                                         | `referrerpolicy="no-referrer"`                                                                   |
| **App bị nhúng ngược (clickjacking)**               | Chưa có `frame-ancestors` — xem §1.3                                                                | `frame-ancestors 'self'` — nên vá **bất kể** có làm tính năng này hay không                      |

**Ghi chú về `sandbox`:** PhET/GeoGebra cần JS nên bắt buộc `allow-scripts`. Cặp
`allow-scripts allow-same-origin` chỉ nguy hiểm khi iframe **cùng origin** với trang cha; với nguồn
cross-origin nó chỉ trả lại quyền của một trang web bình thường, không thoát sandbox được.

**CSP `frame-src` mới là lớp thực thi thật** (trình duyệt chặn ở tầng tải tài nguyên); `sandbox`
là lớp 2. Cảnh báo triển khai: **chỉ thêm `frame-src` + `frame-ancestors`**, tuyệt đối không đụng
`script-src`/`style-src` trong đợt này — Emotion inject inline `<style>` và Next inject inline
script cần nonce, thêm vào là vỡ toàn app.

### 3.2 Tương thích — chỗ đau nhất, và đau âm thầm

- **Site chặn nhúng bằng `X-Frame-Options: DENY` / `frame-ancestors 'none'`** ⇒ khung trắng trơn,
  và **JS không bắt được sự kiện lỗi nào** (`onerror` của iframe không bắn trong trường hợp này).
  Runtime không tự phát hiện được. Với allowlist cứng thì rủi ro này gần bằng 0 vì mỗi nguồn đều
  được thử tay trước khi đưa vào danh sách.
- **Mixed content:** URL `http://` trong trang `https://` bị chặn cứng ⇒ allowlist chỉ nhận `https`.
- **Link rot:** sim đổi URL / site sập ⇒ bài giảng chết lặng lẽ sau vài tháng. Tối thiểu phải có
  thông báo lỗi rõ ràng + nút mở tab mới, thay vì ô trắng.
- **Mạng trường học chặn domain lạ** — rủi ro vận hành thật ở VN: chạy ngon ở nhà, chết trong lớp.
- **Backup/restore khoá học, xuất PDF, chứng chỉ:** iframe không xuất ra được. Chấp nhận.

#### Kết quả kiểm header thật (curl, 2026-08-04)

| URL đã thử                                                                       | `X-Frame-Options` / `frame-ancestors`                        | Kết luận                                                                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html` | không có                                                     | nhúng được                                                                           |
| `www.geogebra.org/classic`                                                       | có CSP nhưng **không có `frame-ancestors`**                  | nhúng được                                                                           |
| `www.desmos.com/calculator/<hash>?embed`                                         | không có                                                     | nhúng được                                                                           |
| `scratch.mit.edu/projects/10128407/embed`                                        | không có                                                     | nhúng được                                                                           |
| `padlet.com/`                                                                    | chỉ `CSP-Report-Only`, không XFO                             | nhúng được                                                                           |
| `wordwall.net/`, `quizizz.com/`, `azota.vn/`, `azota.vn/de-thi`                  | không có                                                     | **chưa đủ kết luận** — mới thử trang gốc, chưa thử URL bài/trò chơi thật             |
| `docs.google.com/` (trang gốc)                                                   | **`X-Frame-Options: SAMEORIGIN`**                            | phải giới hạn theo **path nhúng** (`/embed`, `?embedded=true`), không phải cả domain |
| `view.genially.com/` (trang gốc)                                                 | **`X-Frame-Options: SAMEORIGIN`** (do redirect về trang chủ) | chưa xác minh — cần URL có id thật                                                   |
| `codepen.io/team/codepen/embed/PNaGbb`                                           | curl không trả header                                        | chưa xác minh                                                                        |

**Bài học rút ra và phải ghi vào quy trình:** _header ở trang gốc KHÔNG đại diện cho URL nhúng._
Mỗi nguồn phải được xác minh bằng **URL nhúng thật** trước khi vào allowlist, và entry của Google
Docs/Genially phải ràng buộc theo **pattern đường dẫn**, không phải theo domain trần.

### 3.3 Trải nghiệm người dùng

- **Mobile là vấn đề nghiêm trọng nhất.** PhET là canvas gần cố định tỉ lệ; dưới ~500px chiều rộng
  UI của nó không dùng nổi. Bằng chứng: chính giáo viên đã phải viết _"xoay ngang màn hình"_.
- **Bẫy cuộn (scroll trap).** Canvas trong iframe nuốt cử chỉ vuốt ⇒ học sinh trên điện thoại kẹt
  cứng giữa bài, không cuộn qua được. Không tự nhìn ra khi test trên desktop.
- **Nặng.** Một sim PhET cỡ 5–20MB. Ba khối trong một bài ⇒ không mở nổi trên 3G.
- **Hố đen đánh giá.** App không biết học sinh có tương tác không. Với gradebook kiểu Moodle, embed
  **không đóng góp gì** cho tiến độ hay điểm (xem §9 quyết định 3).

## 4. Phạm vi pha 1

**Có:**

- Node Tiptap mới `externalEmbed` + nút chèn trên toolbar `BlockEditor`.
- Allowlist code-owned + nhận diện nguồn từ URL.
- Renderer phía học sinh (`renderDoc`) + component chung dùng cho cả editor và player.
- Gate `external_embed` cho `premium`+, resolve trên **tier của chủ khoá học**, **chỉ ở client**.
- Validate **allowlist** ở server khi lưu thân bài (vô điều kiện, không phụ thuộc tier).
- CSP tối thiểu: `frame-src` + `frame-ancestors`.
- i18n vi/en; test đủ 4 vai.

**Không (cố ý để lại):**

- **Không** kiểm `X-Frame-Options` lúc lưu bài — với allowlist cứng thì thừa; chỉ cần khi mở
  allowlist cho giáo viên tự xin (pha 2). Quyết định của owner §9.4.
- **Không** gate tier ở server (§6.2, §9.6) — chấp nhận việc chủ khoá `free` gọi API thẳng thì lách
  được phí.
- **Không** đưa Azota vào allowlist pha 1 (§9.7) — chưa xác minh được bằng URL đề thi thật.
- **Không** đóng góp tiến độ / điểm số (§9.3). Học sinh nộp kết quả qua bài tập / ảnh chụp màn hình
  như hiện nay.
- **Không** có luồng "giáo viên xin thêm domain → admin duyệt" (pha 2).
- **Không** đụng `script-src` / `style-src` trong CSP.
- **Không** thêm YouTube/Vimeo vào allowlist này — đã có khối video riêng (`VideoEmbed.tsx`); thêm
  vào sẽ tạo hai đường làm cùng một việc.

## 5. Allowlist

**Đặt ở đâu:** `src/configs/embed-allowlist.ts` — code-owned, pure data, **không có API ghi**, đúng
mô hình `src/brands/registry.ts`. Để trong code nghĩa là thêm nguồn = một PR có review, không phải
một dòng DB ai cũng sửa được — đúng tinh thần "allowlist cứng".

Mỗi entry mang: `id`, `label` (tên hiển thị), `hosts` (danh sách host chính xác + quy tắc
subdomain), `pathPattern` (tuỳ chọn — bắt buộc với nguồn chỉ cho nhúng ở một số đường dẫn),
`aspectRatio` mặc định, `sandboxExtra` (ví dụ `allow-forms`), `note` (giấy phép / lưu ý).

| id            | Nguồn               | Dùng cho                  | Lưu ý                                                                      |
| ------------- | ------------------- | ------------------------- | -------------------------------------------------------------------------- |
| `phet`        | `phet.colorado.edu` | Mô phỏng Lý/Hoá/Sinh/Toán | CC-BY; có bản tiếng Việt (hậu tố `_vi`)                                    |
| `geogebra`    | `geogebra.org`      | Toán, hình học động       |                                                                            |
| `desmos`      | `desmos.com`        | Đồ thị, máy tính          | nên chuẩn hoá sang URL có `?embed`                                         |
| `scratch`     | `scratch.mit.edu`   | Tin học, tư duy lập trình | path phải là `/projects/<id>/embed`                                        |
| `google-docs` | `docs.google.com`   | Slides/Docs/Sheets/Forms  | **bắt buộc `pathPattern`** (`/embed`, `?embedded=true`); cần `allow-forms` |
| `padlet`      | `padlet.com`        | Bảng thảo luận nhóm       |                                                                            |
| `wordwall`    | `wordwall.net`      | Trò chơi ôn tập           | rất phổ biến với GV phổ thông VN                                           |
| `quizizz`     | `quizizz.com`       | Ôn tập                    |                                                                            |
| `genially`    | `view.genially.com` | Nội dung tương tác        | **chưa xác minh** — phải thử URL có id thật                                |
| `codepen`     | `codepen.io`        | Tin học / demo web        | **chưa xác minh** — path `/embed/`                                         |

**Hoãn sang pha sau:** `azota.vn` (đề thi / bài kiểm tra VN). Owner muốn có, nhưng chưa xác minh
được bằng URL đề thi thật nên **không đưa vào pha 1** (§9.7). Thêm ngay khi có link mẫu.

**Quy tắc bắt buộc trước khi một entry được merge:** mở URL nhúng thật trong một trang HTML tối
giản, xác nhận nó hiển thị được; ghi URL đã thử vào comment của entry. Không có bước này thì không
thêm — xem bài học ở §3.2.

**URL ngoài allowlist:** không nhúng, không báo lỗi cụt — hiện **thẻ link** (tiêu đề + domain +
nút mở tab mới) kèm dòng "nguồn này chưa được hỗ trợ nhúng". Tức là không tệ hơn hiện trạng.

## 6. Kiến trúc

### 6.1 Node + renderer (bám đúng tiền lệ `VideoNode`)

| Việc                                         | Nơi                                                                                      | Tiền lệ                    |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------- |
| Component chung (editor + player dùng chung) | `src/components/content/ExternalEmbed.tsx`                                               | `content/VideoEmbed.tsx`   |
| Node Tiptap (atom, draggable)                | `src/components/BlockEditor/extensions/EmbedNode.tsx`                                    | `extensions/VideoNode.tsx` |
| Khai vào schema                              | `extensions/index.ts` (cạnh `VideoNode`, dòng 42)                                        | —                          |
| **Khai vào renderer học sinh**               | `render/renderDoc.tsx` — thêm `case "externalEmbed"` cạnh `case "videoEmbed"` (dòng 259) | —                          |
| Nút chèn                                     | `BlockEditor/Toolbar.tsx` (cạnh `insertContent` của video, dòng 301)                     | —                          |

> **Bẫy chết người:** quên `renderDoc` ⇒ giáo viên preview thấy đủ, học sinh thấy trống (§1.2).
> Test bắt buộc phải so **hai đường** (NodeView vs `renderDoc`) tới cùng một kết quả — chuẩn D-213.

Attrs của node: `url`, `sourceId` (id entry allowlist, lưu để render nhãn nguồn mà không phải parse
lại), `title`, `caption`, `aspectRatio`, `height`.

### 6.2 Gate tier — **client-only** (quyết định §9.6)

Feature key mới `external_embed` (boolean, fail-closed `false`; `free: false`, `premium: true`,
`ultra: true`). Theo D-200: registry `src/configs/features.ts` + seed + `features.names` **cả vi và
en**.

**Hai gate độc lập, đừng lẫn:**

| Gate                    | Bản chất                                   | Thực thi ở đâu                      |
| ----------------------- | ------------------------------------------ | ----------------------------------- |
| `external_embed` (tier) | **thương mại** — ai được bán tính năng này | **chỉ client**                      |
| allowlist domain        | **an toàn** — nội dung nào được phép nhúng | **server + renderer**, vô điều kiện |

- **Client:** `useOwnerFeature` từ `OwnerEntitlementContext` — **không** dùng `useFeature` của
  actor. Dùng nhầm ⇒ co-teacher tier khác chủ khoá thấy ổ khoá sai (D-219). Chủ khoá `free` ⇒ nút
  chèn hiện ổ khoá → điều hướng nâng cấp (**không** `disabled`).
- **Server:** `PUT /api/lessons/[id]/content` **không** kiểm `external_embed`. Chỉ kiểm allowlist.

**Vì sao không gate tier ở server.** Xét trước rồi loại: `PUT /api/lessons/[id]/content` nhận
**nguyên cả document** rồi ghi đè R2, nên nhìn payload không phân biệt được node embed nào là cũ,
node nào vừa chèn. Gate tier ngây thơ ở server sẽ làm chủ khoá `free` **mất sạch embed cũ ngay lần
lưu kế tiếp** — phá đúng quyết định §9.1. Phương án cứu là gate-theo-diff (đọc doc cũ từ R2, chỉ
chặn URL embed chưa từng có mặt); owner đã cân nhắc và **chọn bỏ hẳn gate server** cho gọn (§9.6).

**Hệ quả đã chấp nhận, không phải bỏ sót:**

- Quyết định §9.1 trở nên **tự động đúng** — server không strip gì, nội dung cũ không thể vỡ.
- Giáo viên `free` biết gọi API thẳng thì **lách được phí**. Thiệt hại thuần thương mại: nội dung
  chèn được vẫn phải nằm trong allowlist nên **không phát sinh rủi ro an toàn nào**.
- Đây là ngoại lệ có chủ đích với thông lệ "gate authoring resolve ở server trên tier chủ khoá"
  (D-219). D-219 vẫn áp dụng cho vế **client** (`useOwnerFeature`); chỉ vế server được miễn, và chỉ
  cho feature này.

**Kiểm tra allowlist thì luôn áp dụng, không phụ thuộc tier** — URL ngoài allowlist bị server từ
chối kể cả với `ultra`/`admin`, và khi render thì fail-closed thành thẻ link.

### 6.3 Fail-closed lúc đọc

Renderer **luôn** kiểm URL với allowlist tại thời điểm render, không tin `sourceId` đã lưu. Hệ quả:
một nguồn bị gỡ khỏi allowlist (hết hạn giấy phép, site bị lạm dụng) thì mọi bài giảng đang dùng
nó **tự động** hạ xuống thẻ link — không cần migration dữ liệu. Điều này cũng phủ luôn đường
**course backup / restore** và import: node embed mang domain lạ không bao giờ trở thành iframe.

### 6.4 CSP

Thêm header ở `next.config.ts` (`headers()`) hoặc `src/proxy.ts`. Nội dung tối thiểu:

- `frame-src 'self' <các host trong allowlist>` — sinh **từ chính** `embed-allowlist.ts` để hai nơi
  không lệch nhau.
- `frame-ancestors 'self'` — vá lỗ nhúng ngược đang mở (§1.3).

Không khai `script-src` / `style-src` / `default-src` (§3.1).

## 7. UX

- **Click-to-load.** Mặc định hiện tấm bìa (tên nguồn + tiêu đề + nút "Tải mô phỏng"); iframe chỉ
  gắn vào DOM sau khi bấm. Bảo vệ băng thông và tránh nhiều canvas chạy song song (§3.3).
- **Nhãn nguồn luôn hiển thị** — "Nội dung từ `phet.colorado.edu`". Vừa minh bạch, vừa chống
  phishing (§3.1).
- **Nút mở tab mới luôn có mặt**, kể cả khi iframe chạy tốt — đường thoát khi bị chặn/lỗi.
- **Mobile:** nút "Mở toàn màn hình" thay vì bắt học sinh vật lộn với khung hẹp; lớp phủ "chạm để
  tương tác" để iframe không nuốt cử chỉ cuộn (§3.3).
- **Editor:** giáo viên dán URL → nhận diện nguồn ngay, hiện tên nguồn; URL ngoài allowlist hiện
  cảnh báo **ở tầng field** (viền đỏ + helper text), không phải toast — theo chuẩn báo lỗi 3 tầng
  (D-317→D-324, `docs/superpowers/specs/2026-08-03-form-error-handling-design.md`).
- **Giáo viên `free`:** nút chèn hiện ổ khoá → điều hướng nâng cấp, **không** `disabled`.

## 8. Test (D-213 — đủ 4 vai)

- `student` xem bài có embed hợp lệ ⇒ thấy khối nhúng; **so đường `renderDoc` với NodeView của
  editor ra cùng kết quả** (bẫy §6.1).
- `teacher` chủ khoá `premium` ⇒ nút chèn mở; chủ khoá `free` ⇒ nút chèn hiện **ổ khoá** (không
  `disabled`) → điều hướng nâng cấp.
- **`teacher` chủ khoá `free` lưu lại bài đã có embed cũ ⇒ embed cũ còn nguyên** (§6.2 — test bảo
  vệ quyết định §9.1).
- **`PUT content` với node embed hợp lệ từ chủ khoá `free` ⇒ 200, không strip** — chốt đúng quyết
  định §9.6 rằng server **không** gate tier. (Test này khoá hành vi lại, để phiên sau không "sửa
  nhầm" thành 403 vì tưởng là bỏ sót.)
- **co-teacher ACCEPTED** tier `free` trong khoá của chủ `premium` ⇒ nút chèn **mở** (gate client
  theo tier chủ khoá, không phải actor — D-219).
- `admin` ⇒ nút chèn mở, nhưng **vẫn bị allowlist chặn** (allowlist là gate an toàn, không phải
  gate tier).
- URL ngoài allowlist / `http://` / `javascript:` ⇒ server từ chối, renderer hạ xuống thẻ link.
- Node embed đến từ course-restore với domain đã bị gỡ khỏi allowlist ⇒ thẻ link, không iframe.

## 9. Quyết định của owner (2026-08-04)

1. **Chủ khoá xuống hạng ⇒ nội dung embed đã lưu vẫn render bình thường**, chỉ chặn chèn mới trong
   editor. _(Lý do: học sinh đang học giữa chừng không nên bị vỡ bài giảng vì chuyện thanh toán của
   giáo viên.)_ Với §9.6 thì điều này **tự động đúng** — server không strip gì cả.
2. **Allowlist cứng** ở pha 1; mở rộng (giáo viên xin → admin duyệt) để pha sau.
3. **Không** đóng góp tiến độ / điểm số ở pha này. Giáo viên có thể yêu cầu học sinh chụp màn hình
   kết quả; tính chuyện chấm điểm sau.
4. **Không** kiểm `X-Frame-Options` lúc lưu bài ở pha 1 — để pha 2 khi mở allowlist.
5. **Thêm Azota** vào danh sách nguồn — nhưng xem §9.7.
6. **Gate tier chỉ ẩn ở client**, không kiểm ở server. Đã nêu trước hai lựa chọn (gate-theo-diff ở
   server vs client-only) kèm đánh đổi "giáo viên `free` gọi API thẳng thì lách được phí"; owner
   chọn client-only. Chi tiết và hệ quả: §6.2.
7. **Azota tạm hoãn** — chưa xác minh được, để pha sau, không chặn pha 1.

## 10. Rủi ro đã thấy, cố ý không xử lý ở pha này

- **Giáo viên sẽ dùng embed để nhúng Google Form làm bài kiểm tra**, vòng qua toàn bộ hệ thống
  quiz/gradebook đã xây. Không phải lỗi kỹ thuật, nhưng làm loãng giá trị cốt lõi. Owner chốt hướng
  xử lý là **cạnh tranh bằng tính năng** (bổ sung dần năng lực kiểu Google Form vào sản phẩm) chứ
  không chặn. Cần theo dõi bằng số liệu sau khi ra mắt.
- **Lách phí:** chủ khoá `free` gọi thẳng `PUT /api/lessons/[id]/content` vẫn lưu được node embed
  (§6.2, §9.6). Cố ý. Nếu sau này thành vấn đề thật thì phương án đã sẵn: gate-theo-diff ở server.
- **Link rot** — chưa có health-check định kỳ. Pha 2.
- **Mạng trường học chặn domain lạ** — không xử lý được từ phía app; chỉ có thể báo lỗi rõ ràng.
- **Embed không xuất được ra PDF / chứng chỉ / backup** — chấp nhận.
