# Tuân thủ pháp lý và chuẩn bảo mật — sổ đăng ký

> **Rà soát:** 2026-11-21 (D-463). **Nguồn chuẩn:** file này. `docs/legal-compliance.html` là bản
> đọc của cùng nội dung; sửa file này thì sửa HTML trong cùng commit.
> **Skill đi kèm:** `legal-compliance` (`.claude/skills/` + `.agents/skills/`) — agent phải nạp
> trước khi đổi bất cứ thứ gì chạm dữ liệu cá nhân, thanh toán, nội dung người dùng hoặc dịch vụ bên
> thứ ba.

> ⚠ **Đây là bản tổng hợp của kỹ thuật, không phải ý kiến pháp lý.** Mỗi văn bản dưới đây có nhãn
> độ tin cậy. Trước khi dựa vào một số điều, một mức phạt hay một thời hạn, owner cần luật sư Việt
> Nam đối chiếu nguyên văn trên [vbpl.moj.gov.vn](https://vbpl.moj.gov.vn) hoặc
> [vanban.chinhphu.vn](https://vanban.chinhphu.vn).
>
> - **[NV]** — đã đọc trích dẫn có số điều từ trang tổng hợp văn bản (vd. LexData), chưa đọc toàn
>   văn trên cổng chính thức.
> - **[TT]** — chỉ thấy qua bài tóm tắt của báo, công ty luật hoặc hãng tư vấn. Số hiệu và ngày
>   hiệu lực đã khớp giữa nhiều nguồn; chi tiết từng điều thì chưa.
> - **[KT]** — kiến thức nền, chưa kiểm lại trong phiên này.

## 1. Trả lời ngắn

- **Repo không tuân thủ, cũng không được chứng nhận theo ISO nào.** Không có ISO 27001, 27701 hay
  SOC 2. Không có ISMS, không có bộ chính sách bảo mật thành văn, không có đánh giá rủi ro định kỳ.
- **Code đã có nhiều biện pháp kỹ thuật** tương ứng với các control của ISO/IEC 27002 và OWASP
  ASVS (xem §5). Đó là nền tốt, nhưng chưa phải "tuân thủ" theo nghĩa có hồ sơ và có kiểm toán.
- **Luật Việt Nam áp dụng ngay hôm nay**, không phải "sau này": Luật Bảo vệ dữ liệu cá nhân
  (hiệu lực 01/01/2026), Luật An ninh mạng 2025 và Luật Thương mại điện tử 2025 (cùng hiệu lực
  01/07/2026). Sản phẩm đang thu email, tên, ngày sinh, IP, bài làm của học sinh (có cả trẻ vị thành
  niên) và nhận tiền — nên đã nằm trong phạm vi các luật này.
- **Khoảng trống lớn nhất** (§6): chưa có hồ sơ chuyển dữ liệu ra nước ngoài, dữ liệu đang nằm ở
  hạ tầng ngoài Việt Nam, Google Analytics chạy không xin đồng ý, chưa có tên pháp nhân trên trang
  điều khoản, chưa có cổng tuổi / đồng ý của cha mẹ, chưa có quy trình báo sự cố 72 giờ.

## 2. Hồ sơ xử lý dữ liệu (đọc từ code ngày 2026-11-21)

### 2.1 Vai trò

- **Bên kiểm soát dữ liệu** (data controller): nền tảng Ngôi Nhà Nhỏ, với dữ liệu tài khoản,
  thanh toán, log.
- **Giáo viên** cũng quyết định mục đích xử lý dữ liệu học sinh trong lớp của họ (mã học sinh,
  điểm, xuất Excel có email). Điều khoản hiện chưa phân vai này. Cần luật sư chọn mô hình: giáo
  viên là bên kiểm soát và nền tảng là bên xử lý, hay đồng kiểm soát.
- **Pháp nhân:** chưa xác định trong repo. Terms chỉ ghi "Ngôi Nhà Nhỏ" và
  `support@ngoinhanho.com.vn` (`src/brands/nha-nho.ts:212`). Mọi miễn trừ cho "doanh nghiệp nhỏ /
  khởi nghiệp / hộ kinh doanh" ở §3.1 phụ thuộc vào câu trả lời này.

### 2.2 Dữ liệu cá nhân đang lưu

| Nhóm              | Ở đâu (`prisma/schema.prisma`)                                       | Ghi chú                                                                                                                                                                                                                                                              |
| ----------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Danh tính         | `User`: name, email, image, phone, dateOfBirth, gender, bio          | `dateOfBirth`, `phone` không bắt buộc                                                                                                                                                                                                                                |
| Đồng ý điều khoản | `User.termsAcceptedAt`, `termsVersion`                               | Đóng dấu trong `user.create.before` (`src/lib/auth-server.ts`)                                                                                                                                                                                                       |
| Phiên & đăng nhập | `Session` (IP, UA, impersonatedBy), `LoginEvent` (IP thô, UA)        | `LoginEvent` xoá sau 30 ngày; `Session` chưa có hạn giữ                                                                                                                                                                                                              |
| Xác thực          | `Account` (hash mật khẩu, token OAuth)                               | Hash theo mặc định Better Auth                                                                                                                                                                                                                                       |
| Email xác minh    | Không lưu thêm trường (`src/lib/email/templates.ts`)                 | Lần gửi lúc đăng ký gửi **thời gian + nhãn trình duyệt/hệ điều hành của người đăng ký** tới chủ hộp thư (có thể là người khác) để chống chiếm tài khoản; không IP, không vị trí; lần gửi lại không có (D-466). Privacy đã khai dữ liệu thiết bị cho mục đích bảo mật |
| Học tập           | tiến độ, `QuizAttempt` (+ `integrity`), `Submission`, ghi chú, `VideoWatch`, `CheckpointFirstAnswer`, `DiscussionMessage.fields` | Proctoring chỉ ghi mốc rời tab và số lần copy/paste, không ảnh/webcam. Xem video chỉ lưu số TỔNG HỢP mỗi học sinh × bài (mốc xem liên tục, lần đầu xem đủ, số lần xem lại) — không log sự kiện (D-467, tối thiểu hoá); câu chèn lưu lần trả lời đầu (đúng/sai)                                                                                                                                                                                                |
| Lớp học           | `ClassMembership`, `ClassInvite` (email), `ClassStudentCode`         | Giáo viên xuất Excel có email học sinh (`src/lib/classroom-excel.ts`); 2 sheet mẫu luận văn "Xem video" và "Thảo luận có ô" (D-467) KHÔNG có email (`src/lib/classroom-excel-research.ts`); script một lần `scripts/export-muc52-once.ts` (D-468) xuất bài tập Mục 5.2 chữ tự do cho giáo viên Bài 6 — chỉ đọc, KHÔNG email, file bắt buộc ngoài repo, không log nội dung                                                                                                                                                                                                |
| Thanh toán        | `Order`: số tiền, mã giao dịch, `rawPayload`                         | VietQR lưu nguyên tin báo ngân hàng — **có số dư tài khoản** (§6 R-12)                                                                                                                                                                                               |
| Nhật ký quản trị  | `AdminAuditLog`                                                      | Giữ email + tên người bị xoá, không hạn                                                                                                                                                                                                                              |
| Log máy chủ       | `access.log`, `error.log` (volume `/var/log/littlehouse`)            | IP che /24, `ipHash` HMAC, email/token bị che (D-462)                                                                                                                                                                                                                |
| Tệp               | R2 (bài nộp, đính kèm, nội dung), Cloudinary (avatar), Bunny (video) | Xoá tài khoản không dọn các tệp này                                                                                                                                                                                                                                  |

### 2.3 Bên xử lý và nơi dữ liệu nằm

| Nhà cung cấp                          | Dùng cho                              | Dữ liệu cá nhân đi qua                                             | Vùng                                                                                        |
| ------------------------------------- | ------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Supabase (Postgres, Realtime)         | CSDL chính                            | Toàn bộ                                                            | Chưa ghi trong repo (đo quyền D-464: token `authenticated` chỉ đọc 2 bảng thông báo có RLS) |
| Oracle Cloud                          | Máy chủ ứng dụng, log                 | Toàn bộ khi xử lý, log                                             | Chưa ghi trong repo                                                                         |
| Cloudflare (Tunnel, CDN, R2, WAF)     | Mạng, lưu tệp                         | IP, tệp, nội dung bài học                                          | R2 `auto` (toàn cầu)                                                                        |
| Cloudflare Workers AI (Whisper)       | Transcript tự động (`src/lib/asr.ts`) | Giọng nói trong audio                                              | Toàn cầu                                                                                    |
| Resend                                | Email giao dịch                       | Email, tên; thời gian + nhãn thiết bị trong email xác minh (D-466) | Chưa ghi trong repo                                                                         |
| Upstash Redis                         | Phiên phụ, giới hạn tần suất          | userId, IP (khoá limiter)                                          | Chưa ghi trong repo                                                                         |
| Cloudinary                            | Ảnh editor, avatar                    | Ảnh đại diện                                                       | Chưa ghi trong repo                                                                         |
| Bunny Stream                          | Video                                 | IP người xem                                                       | Chưa ghi trong repo                                                                         |
| Google (OAuth)                        | Đăng nhập                             | Email, tên                                                         | Ngoài Việt Nam                                                                              |
| VNPay, MoMo, VietQR (`img.vietqr.io`) | Thanh toán                            | Mã đơn, số tiền                                                    | Việt Nam                                                                                    |

Gần như mọi bên trên đặt ngoài Việt Nam ⇒ đây là **chuyển dữ liệu cá nhân ra nước ngoài** theo
Luật 91/2025 Điều 20 (dùng nền tảng ngoài Việt Nam để xử lý dữ liệu thu ở Việt Nam).
**Khi thêm hoặc bỏ một nhà cung cấp, sửa bảng này trong cùng commit.**

## 3. Khung pháp lý Việt Nam

### 3.1 Bảo vệ dữ liệu cá nhân — trọng tâm

**Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15** — thông qua 26/06/2025, hiệu lực **01/01/2026**
[NV]. **Nghị định 356/2025/NĐ-CP** hướng dẫn, hiệu lực 01/01/2026, **thay Nghị định 13/2023/NĐ-CP**
[TT]. **Nghị định 330/2026/NĐ-CP** xử phạt hành chính, ban hành 19/08/2026 [TT].

| Điều (Luật 91/2025) | Nghĩa vụ                                                                                                                                                                                                                                                                                                           | Trong codebase                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Đ.9, Đ.11           | Đồng ý tự nguyện, rõ ràng, theo **từng mục đích**, trước khi thu; **im lặng không phải là đồng ý**; phải lưu được bằng chứng                                                                                                                                                                                       | ✅ Ô tick ở `/signup` (server kiểm `acceptTerms`), tài khoản Google tick ở `/onboarding/role`, magic link không tạo tài khoản, đã gỡ GA4 (D-464) |
| Đ.10                | Rút lại đồng ý, không hồi tố                                                                                                                                                                                                                                                                                       | ❌ Không có luồng rút đồng ý ngoài xoá tài khoản qua admin                                                                                       |
| Đ.4, Đ.13–15        | Quyền được biết, truy cập, sửa, xoá, hạn chế, phản đối, nhận bản sao. NĐ 356 Đ.5 đặt thời hạn trả lời (một tóm tắt nêu 02 ngày làm việc tuỳ loại yêu cầu) [TT]                                                                                                                                                     | 🟡 Sửa hồ sơ có. ❌ Tự xoá tài khoản, ❌ xuất dữ liệu (R-07)                                                                                     |
| Đ.20                | **Chuyển dữ liệu ra nước ngoài:** lập hồ sơ đánh giá tác động, gửi 01 bản cho cơ quan chuyên trách (Bộ Công an) **trong 60 ngày kể từ lần chuyển đầu**. Miễn trừ cho doanh nghiệp nhỏ **không** bao gồm điều này                                                                                                   | ❌ Chưa có hồ sơ (R-01)                                                                                                                          |
| Đ.21, Đ.22          | Hồ sơ đánh giá tác động xử lý (DPIA), nộp trong 60 ngày từ lần xử lý đầu; cập nhật 6 tháng/lần khi có thay đổi                                                                                                                                                                                                     | ❌ Chưa có. Có thể được miễn (xem dưới)                                                                                                          |
| Đ.23                | **Báo vi phạm cho cơ quan chuyên trách chậm nhất 72 giờ kể từ khi phát hiện**, nếu có thể gây tổn hại; bên xử lý báo ngay cho bên kiểm soát                                                                                                                                                                        | ❌ Không có quy trình sự cố (R-06)                                                                                                               |
| Đ.24                | **Trẻ em:** người đại diện thực hiện quyền thay trẻ; công khai thông tin đời tư của trẻ từ đủ 7 tuổi cần đồng ý của **cả trẻ và người đại diện**                                                                                                                                                                   | ❌ Không có cổng tuổi, không có đồng ý của cha mẹ; chỉ có câu chữ ở privacy §8 (R-05)                                                            |
| Đ.27                | Thông tin tài khoản ngân hàng/tài chính: báo cho chủ thể khi lộ/mất                                                                                                                                                                                                                                                | 🟡 Không lưu số thẻ; nhưng `rawPayload` VietQR chứa tin báo số dư (R-12)                                                                         |
| Đ.28                | Quảng cáo dùng dữ liệu cá nhân: cần đồng ý, cho từ chối                                                                                                                                                                                                                                                            | ✅ Không gửi email marketing; thông báo MARKETING là opt-in                                                                                      |
| Đ.31                | Dữ liệu vị trí, sinh trắc (gồm khuôn mặt): thông báo + lựa chọn                                                                                                                                                                                                                                                    | ✅ Không thu (proctoring không dùng camera)                                                                                                      |
| Đ.33                | Chỉ định nhân sự/bộ phận bảo vệ dữ liệu hoặc thuê dịch vụ                                                                                                                                                                                                                                                          | ❌ Chưa có. Có thể được miễn                                                                                                                     |
| Đ.38 kh.2–3         | DN nhỏ & khởi nghiệp **được chọn** không làm Đ.21, Đ.22, Đ.33 kh.2 trong **5 năm từ 01/01/2026**; hộ kinh doanh, DN siêu nhỏ không phải làm. **Không áp dụng** nếu cung cấp dịch vụ xử lý dữ liệu, **xử lý trực tiếp dữ liệu nhạy cảm**, hoặc xử lý dữ liệu số lượng lớn (NĐ 356 Đ.41: từ 100.000 chủ thể) [NV/TT] | ❓ Phụ thuộc pháp nhân (§2.1) và việc dữ liệu học sinh dưới 16 tuổi có bị xếp "nhạy cảm" theo NĐ 356 Đ.4 hay không — **luật sư xác nhận**        |
| Đ.39                | Đồng ý đã thu theo NĐ 13 trước 01/01/2026 vẫn dùng tiếp được                                                                                                                                                                                                                                                       | ✅ Tài khoản cũ có `termsAcceptedAt` từ D-389                                                                                                    |
| Đ.8                 | Mức phạt tối đa: **10 lần khoản thu** từ mua bán dữ liệu; **5% doanh thu năm trước** khi vi phạm chuyển dữ liệu ra nước ngoài; **3 tỷ đồng** với vi phạm khác; cá nhân bằng ½ tổ chức. NĐ 330/2026 phạt cụ thể (vd. coi im lặng là đồng ý: 50–70 triệu) [TT]                                                       | —                                                                                                                                                |

### 3.2 An ninh mạng và lưu trữ dữ liệu tại Việt Nam

- **Luật An ninh mạng số 116/2025/QH15** — thông qua 10/12/2025, hiệu lực **01/07/2026** [TT].
  Thay Luật An ninh mạng 2018 [TT].
- **Nghị định 333/2026/NĐ-CP** hướng dẫn, ban hành 19/08/2026 [TT]. Thay vai trò của
  Nghị định 53/2022/NĐ-CP.

| Nghĩa vụ                                                                                                                                                                                           | Trong codebase                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Doanh nghiệp trong nước** lưu tại Việt Nam thông tin cá nhân của người dùng ở Việt Nam và dữ liệu do người dùng tạo; thời hạn tối thiểu **24 tháng** (cách tính mốc: đối chiếu NĐ 333 Đ.19) [TT] | ❌ CSDL, tệp và log ở hạ tầng ngoài Việt Nam hoặc chưa rõ vùng (R-02)                              |
| **Nhật ký hệ thống** phục vụ điều tra vi phạm an ninh mạng: giữ tối thiểu **12 tháng** [TT]                                                                                                        | ❌ `access.log` xoá bản xoay vòng sau 30 ngày (D-462), `error.log` chỉ xoay theo dung lượng (R-10) |
| Gỡ nội dung vi phạm khi cơ quan có thẩm quyền yêu cầu; phối hợp cung cấp thông tin                                                                                                                 | 🟡 Có thể xoá thảo luận; không có công cụ admin gỡ/ẩn khoá học (R-15)                              |
| Bảo đảm an ninh hệ thống thông tin (phân loại cấp độ hệ thống theo quy định chuyển tiếp từ Luật ATTTM 2015 / NĐ 85/2016) [KT]                                                                      | 🟡 Nhiều biện pháp kỹ thuật (§5); chưa có hồ sơ cấp độ                                             |

### 3.3 Thương mại điện tử, người tiêu dùng, giao dịch điện tử, thuế

| Văn bản                                                                                                                                    | Vì sao áp dụng                                   | Nghĩa vụ chính                                                                                                             | Trong codebase                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Luật Thương mại điện tử 122/2025/QH15** (hiệu lực 01/07/2026) [TT]; NĐ 248/2026/NĐ-CP hướng dẫn [TT]; trước đó NĐ 52/2013 + 85/2021 [KT] | Website bán gói Premium/Ultra trực tuyến         | Thông báo website TMĐT với Bộ Công Thương (online.gov.vn); công khai thông tin người bán, giá, điều kiện giao dịch         | ❌ Chưa thấy thông báo; chưa có tên pháp nhân, địa chỉ, MST (R-08)                         |
| **Luật Bảo vệ quyền lợi người tiêu dùng 19/2023/QH15** (hiệu lực 01/07/2024) + NĐ 55/2024/NĐ-CP [KT]                                       | Bán dịch vụ cho cá nhân                          | Thông tin trung thực về nhà cung cấp; điều kiện giao dịch chung rõ ràng; bảo vệ thông tin người tiêu dùng; xử lý khiếu nại | 🟡 Có `/terms` (hoàn tiền §9 rất hẹp); thiếu thông tin pháp nhân (R-08)                    |
| **Luật Giao dịch điện tử 20/2023/QH15** (hiệu lực 01/07/2024) [KT]                                                                         | Chấp nhận điều khoản, đơn hàng, chứng chỉ online | Thông điệp dữ liệu có giá trị pháp lý khi lưu được, toàn vẹn, truy được                                                    | 🟡 Lưu `termsAcceptedAt` + `termsVersion`; chưa có xin đồng ý lại khi đổi phiên bản (R-09) |
| **Hoá đơn điện tử:** NĐ 123/2020/NĐ-CP, sửa bởi NĐ 70/2025/NĐ-CP [KT — kế toán xác nhận]                                                   | Có doanh thu bán dịch vụ                         | Xuất hoá đơn điện tử cho mỗi lần bán                                                                                       | ❌ Không có hoá đơn; "Mã hóa đơn" trên UI chỉ là mã đơn (R-11)                             |
| **Thanh toán không dùng tiền mặt:** NĐ 52/2024/NĐ-CP [KT]                                                                                  | Nhận tiền qua VietQR, MoMo, VNPay                | Nền tảng là người bán, không làm trung gian thanh toán                                                                     | ✅ Không giữ hộ tiền, không lưu số thẻ                                                     |

### 3.4 Trẻ em, giáo dục, nội dung

| Văn bản                                                                                                                                                       | Vì sao áp dụng                                      | Nghĩa vụ chính                                                                                                     | Trong codebase                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| **Luật Trẻ em 102/2016/QH13** (Đ.33 bí mật đời sống riêng) + NĐ 56/2017/NĐ-CP [KT]                                                                            | Học sinh phổ thông dùng nền tảng                    | Đồng ý của trẻ (từ đủ 7 tuổi) và cha mẹ trước khi cung cấp/công khai thông tin của trẻ                             | ❌ Như R-05                                                      |
| **Dạy thêm, học thêm:** TT 29/2024/TT-BGDĐT (hiệu lực 14/02/2025), sửa bởi **TT 19/2026/TT-BGDĐT** (hiệu lực 15/05/2026); văn bản hợp nhất 04/VBHN-BGDĐT [TT] | Giáo viên thu tiền dạy học sinh qua nền tảng        | Dạy thêm có thu tiền ngoài nhà trường (kể cả trực tuyến) phải đăng ký kinh doanh; giáo viên trường công bị hạn chế | ❌ Terms chưa chuyển trách nhiệm này cho giáo viên (R-14)        |
| TT 09/2021/TT-BGDĐT — dạy học trực tuyến trong trường phổ thông [KT]                                                                                          | Chỉ khi một trường dùng nền tảng làm hệ thống chính | Yêu cầu chức năng và an toàn cho hệ thống dạy học trực tuyến của trường                                            | — Chưa bán cho trường                                            |
| **Luật Sở hữu trí tuệ** (2005, sửa 2009/2019/2022) + NĐ 17/2023/NĐ-CP [KT]                                                                                    | Giáo viên đăng nội dung, học sinh nộp bài           | Doanh nghiệp trung gian gỡ nội dung xâm phạm khi có yêu cầu hợp lệ                                                 | 🟡 Terms §7 cho khiếu nại qua email; không có nút báo cáo (R-15) |
| **NĐ 147/2024/NĐ-CP** — dịch vụ Internet và thông tin trên mạng [KT]                                                                                          | Có thảo luận, nội dung do người dùng tạo            | Nếu bị xếp là mạng xã hội: xác thực tài khoản, gỡ nội dung theo thời hạn. **Luật sư xác định có thuộc diện không** | ❓                                                               |
| **NĐ 91/2020/NĐ-CP** — chống tin nhắn rác, thư điện tử rác [KT]                                                                                               | Nếu gửi email/tin quảng cáo                         | Chỉ gửi khi đã đồng ý; có cách từ chối trong mỗi thư                                                               | ✅ Hiện không gửi email marketing                                |
| **Luật Trí tuệ nhân tạo 134/2025/QH15** (hiệu lực 01/03/2026) [TT]                                                                                            | Transcript tự động bằng Whisper                     | Bên triển khai: phân loại rủi ro, minh bạch với người dùng khi nội dung do AI tạo                                  | 🟡 Chưa kiểm nhãn "tự động" trên UI; rủi ro thấp                 |
| **Luật Dữ liệu 60/2024/QH15** (hiệu lực 01/07/2025) [KT]                                                                                                      | Khung chung về dữ liệu số                           | Chủ yếu với dữ liệu cốt lõi / quan trọng; hiện khó áp dụng cho sản phẩm này                                        | —                                                                |

## 4. Chuẩn và luật quốc tế

| Chuẩn / luật                                  | Khi nào bắt buộc                                                   | Giá trị với dự án                                                          | Trạng thái    |
| --------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------- |
| **GDPR** (EU 2016/679)                        | Khi nhắm tới hoặc theo dõi người dùng ở EU (Điều 3(2))             | Chuẩn tham chiếu thiết kế; Luật 91/2025 có cấu trúc gần GDPR               | Chưa áp dụng  |
| **COPPA** (Mỹ)                                | Dịch vụ hướng tới trẻ dưới 13 tuổi ở Mỹ                            | Tham chiếu cho cổng tuổi và đồng ý cha mẹ                                  | Chưa áp dụng  |
| **UK Age Appropriate Design Code**            | Dịch vụ trẻ em ở Anh có thể dùng                                   | 15 chuẩn thiết kế cho trẻ em: mặc định riêng tư cao, tối thiểu hoá dữ liệu | Tham chiếu    |
| **FERPA** (Mỹ)                                | Hồ sơ học tập của trường nhận tài trợ liên bang Mỹ                 | Chỉ khi bán cho trường Mỹ                                                  | Không         |
| **ISO/IEC 27001:2022** (+ 27002 controls)     | Tự nguyện; khách hàng trường/trung tâm lớn hay yêu cầu             | Khung ISMS; mapping ở §5                                                   | ❌ Không có   |
| **ISO/IEC 27701**                             | Tự nguyện, mở rộng 27001 cho quyền riêng tư                        | Khớp với nghĩa vụ Luật 91/2025                                             | ❌ Không có   |
| **ISO/IEC 27017 / 27018**                     | Tự nguyện, dịch vụ đám mây / dữ liệu cá nhân trên đám mây          | Hợp với mô hình SaaS                                                       | ❌ Không có   |
| **ISO/IEC 29100**                             | Khung thuật ngữ quyền riêng tư                                     | Tham chiếu                                                                 | —             |
| **ISO 21001:2018**                            | Hệ thống quản lý cho tổ chức giáo dục                              | Hợp khi trở thành nền tảng cho trung tâm                                   | —             |
| **SOC 2** (AICPA)                             | Tự nguyện, hay được khách doanh nghiệp/Mỹ hỏi                      | Thay thế 27001 ở thị trường Mỹ                                             | ❌            |
| **OWASP ASVS / Top 10**                       | Tự nguyện                                                          | Đang dùng làm thước đo (spec D-462 trích ASVS V7 cho log)                  | 🟡 Một phần   |
| **WCAG 2.2 AA** (≈ ISO/IEC 40500 cho bản 2.0) | Bắt buộc với khu vực công nhiều nước; EU Accessibility Act từ 2025 | Hợp đồng với trường công sẽ hỏi                                            | 🟡 Một phần   |
| **PCI DSS v4**                                | Khi lưu/xử lý/truyền số thẻ                                        | Không lưu thẻ; cổng VNPay/MoMo tự xử lý                                    | Ngoài phạm vi |

## 5. Codebase đã có gì (đối chiếu control)

| Chủ đề                          | Trạng thái | Bằng chứng                                                                                                                                         | Control tương ứng                              |
| ------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Điều khoản + chính sách bảo mật | 🟡         | `/terms`, `/privacy`, `src/components/Legal/content.ts` (vi + en, hiệu lực 2026-08-15); còn trích NĐ 13/2023 đã hết hiệu lực                       | Luật 91 Đ.9; NĐ 55/2024                        |
| Đồng ý khi đăng ký              | ✅         | `TermsConsent` ở `/signup` và `/onboarding/role`; `hooks.before` + `create.before` trong `src/lib/auth-server.ts` chỉ đóng dấu khi có tick (D-464) | Luật 91 Đ.9, Đ.11                              |
| Xác minh email                  | ✅         | `requireEmailVerification` (`src/lib/auth-server.ts`); link xác minh đòi lại mật khẩu đăng ký (D-466)                                              | ISO 27002 5.16, 5.17                           |
| Không lộ tài khoản tồn tại      | ✅         | Đăng ký trùng không báo (D-239)                                                                                                                    | ASVS V2                                        |
| Thu hồi phiên                   | ✅         | Đổi/đặt lại mật khẩu thu hồi mọi phiên (D-462); `DevicesSection`                                                                                   | ISO 27002 5.18, 8.5                            |
| Giới hạn tần suất               | ✅         | `src/lib/rate-limit.ts` (Upstash, rơi về bộ nhớ); 5/phút đăng nhập                                                                                 | ISO 27002 8.6; ASVS V2                         |
| Phân quyền tập trung            | ✅         | `requirePermission` (`src/lib/auth.ts`), `requireAdminPage` mọi trang admin (D-462)                                                                | ISO 27002 5.15, 8.3                            |
| Header bảo mật                  | 🟡         | `src/lib/security-headers.ts`: HSTS, nosniff, Referrer-Policy; CSP `script-src` mới Report-Only; thiếu Permissions-Policy                          | ISO 27002 8.23, 8.26                           |
| Mã hoá đường truyền             | ✅         | Cloudflare Tunnel + HSTS                                                                                                                           | ISO 27002 8.24                                 |
| Mã hoá lưu trữ                  | ❓         | Phụ thuộc mặc định của Supabase/R2; chưa ghi lại                                                                                                   | ISO 27002 8.24                                 |
| Log truy cập có che PII         | ✅         | `src/lib/observability/access-log.ts`, `redact.ts`, `request-meta.ts` (IP /24, HMAC, che email/token)                                              | ISO 27002 8.15; ASVS V7; Luật 91 tối thiểu hoá |
| Nhật ký quản trị                | ✅         | `AdminAuditLog`; bắt đầu/dừng mạo danh ghi ở server (`src/lib/impersonation-audit.ts`, D-466); đích của dòng dừng là suy ra (`targetInferred`)     | ISO 27002 8.15                                 |
| Thời hạn lưu                    | 🟡         | Có: access log 30 ngày, `LoginEvent` 30 ngày, thùng rác media 7 ngày. Thiếu: `Order`, `Session`, `AdminAuditLog`, tài khoản không hoạt động        | Luật 91 (lưu trữ có thời hạn); ISO 27002 5.33  |
| Sao lưu CSDL / khôi phục        | ❌         | Không có `pg_dump`/PITR trong `deploy/`; "backup khoá học" là xuất nội dung, không phải DR                                                         | ISO 27002 8.13, 5.30                           |
| Quét phụ thuộc                  | ✅         | `npm audit --omit=dev --audit-level=high` ở `ci.yml` + `.github/dependabot.yml` (D-466); không chặn deploy                                         | ISO 27002 8.8                                  |
| Container không chạy root       | ✅         | `docs/auth.md` §9                                                                                                                                  | ISO 27002 8.9                                  |
| Bí mật                          | ✅         | `.env.sample` chỉ placeholder; `.env.local` bị gitignore                                                                                           | ISO 27002 5.17                                 |
| Tiếp cận                        | 🟡         | `lang`, cổng `test:input-labels` (D-384, CI chưa gọi), quy tắc tương phản AA; chưa có axe                                                          | WCAG 2.2                                       |
| Proctoring tối thiểu            | ✅         | Không dùng camera/màn hình; không đọc nội dung dán (`src/lib/quiz-proctor.ts`)                                                                     | Luật 91 tối thiểu hoá; Đ.31                    |
| Quyền chủ thể dữ liệu           | 🟡         | Sửa hồ sơ, xem/thu hồi thiết bị; thiếu tự xoá, xuất dữ liệu, rút đồng ý                                                                            | Luật 91 Đ.4, Đ.10, Đ.13–15                     |
| Quản lý sự cố                   | ❌         | Không có runbook, không có người chịu trách nhiệm, không có mẫu thông báo                                                                          | Luật 91 Đ.23; ISO 27002 5.24–5.28              |
| Sổ đăng ký nhà cung cấp         | 🟡         | Bảng §2.3 (mới, D-463); chưa có DPA ký với từng bên                                                                                                | ISO 27002 5.19–5.22                            |

## 6. Khoảng trống — danh sách việc

Mã `R-xx` ổn định; skill `legal-compliance` và Decision Log tham chiếu theo mã. Khi đóng một mục,
đổi trạng thái thành `ĐÃ ĐÓNG (D-xxx)`, đừng xoá dòng.

**P0 — rủi ro pháp lý hiện hành**

| Mã   | Khoảng trống                                                                                                                                              | Căn cứ                                     | Hướng xử lý                                                                                                         | Ai                           |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| R-01 | Chưa có hồ sơ đánh giá tác động chuyển dữ liệu ra nước ngoài, dù dùng Supabase, Cloudflare, Resend, Google… Không được miễn cho DN nhỏ                    | Luật 91 Đ.20; Đ.8 (phạt đến 5% doanh thu)  | Lập hồ sơ theo mẫu NĐ 356, nộp cơ quan chuyên trách Bộ Công an; dùng §2.3 làm đầu vào                               | Owner + luật sư              |
| R-02 | Dữ liệu người dùng Việt Nam không nằm ở Việt Nam                                                                                                          | Luật ANM 116/2025; NĐ 333/2026             | Luật sư xác nhận phạm vi và mốc thời hạn; nếu bắt buộc: lên kế hoạch CSDL + lưu trữ tại VN (thay đổi kiến trúc lớn) | Owner + luật sư              |
| R-03 | Google Analytics 4 tải vô điều kiện (`src/app/layout.tsx`, `src/components/Analytic/`), gửi cả sự kiện học tập; privacy §5 lại nói "chỉ cookie cần thiết" | Luật 91 Đ.9 (đồng ý theo mục đích); NĐ 330 | Hoặc banner đồng ý trước khi tải GA, hoặc bỏ GA; sửa privacy cho khớp thực tế                                       | **ĐÃ ĐÓNG (D-464)** — gỡ GA4 |
| R-04 | Magic link ở `/login` tạo được tài khoản mới mà không hiện điều khoản, nhưng hook vẫn đóng dấu `termsAcceptedAt` ⇒ bằng chứng đồng ý không đúng sự thật   | Luật 91 Đ.9 kh.3; Luật GDĐT 2023           | `magicLink({ disableSignUp: true })` hoặc hiện điều khoản + chỉ đóng dấu khi có đồng ý thật                         | **ĐÃ ĐÓNG (D-464)**          |
| R-05 | Không có cổng tuổi và đồng ý của cha mẹ cho học sinh vị thành niên                                                                                        | Luật 91 Đ.24; Luật Trẻ em Đ.33             | Hỏi năm sinh khi đăng ký; dưới ngưỡng ⇒ luồng xác nhận của cha mẹ; mặc định riêng tư cao                            | Owner chốt ngưỡng + Dev      |
| R-06 | Không có quy trình báo sự cố 72 giờ                                                                                                                       | Luật 91 Đ.23                               | Runbook: phát hiện → đánh giá → báo Bộ Công an ≤72 giờ → biên bản; người trực; mẫu thông báo                        | Owner                        |
| R-08 | Không có tên pháp nhân, địa chỉ, mã số thuế trên terms/privacy/footer/`/order`; chưa thông báo website TMĐT                                               | Luật TMĐT 2025; Luật BVQLNTD 2023          | Owner cung cấp thông tin pháp nhân; thêm vào `src/brands/nha-nho.ts` + trang pháp lý; thông báo online.gov.vn       | Owner                        |

**P1 — nên làm trong 1–2 đợt tới**

| Mã   | Khoảng trống                                                                                                                                                                                                                    | Căn cứ                                    | Hướng xử lý                                                                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-07 | Không tự xoá tài khoản, không xuất dữ liệu; xoá qua admin không dọn R2/Cloudinary/Bunny                                                                                                                                         | Luật 91 Đ.13–15; terms §14 hứa xoá        | Trang `/account` xoá + xuất JSON; job dọn tệp theo `userId`                                                                                                                |
| R-09 | Đổi `termsVersion` không bắt người dùng đồng ý lại                                                                                                                                                                              | Luật 91 Đ.9; Luật GDĐT 2023               | So `termsVersion` với bản hiện hành khi đăng nhập ⇒ hộp thoại đồng ý lại                                                                                                   |
| R-10 | Log hệ thống giữ 30 ngày, có thể phải ≥12 tháng; xung đột với tối thiểu hoá                                                                                                                                                     | NĐ 333/2026 (12 tháng) [TT]               | Luật sư xác nhận; nếu đúng: giữ log đã che PII 12 tháng ở kho rẻ                                                                                                           |
| R-11 | Không xuất hoá đơn điện tử                                                                                                                                                                                                      | NĐ 123/2020 sửa bởi NĐ 70/2025            | Tích hợp nhà cung cấp hoá đơn điện tử; kế toán xác nhận                                                                                                                    |
| R-12 | `Order.rawPayload.bankNotification` lưu nguyên tin báo ngân hàng có **số dư tài khoản**; `Order` không có hạn giữ                                                                                                               | Luật 91 (tối thiểu hoá); Đ.27             | Chỉ lưu số tiền + mã đơn + thời điểm; đặt hạn giữ theo luật kế toán/thuế. **Owner 2026-11-21: không làm ở đợt 5, chỉ ghi log.**                                            |
| R-13 | Mốc bắt đầu mạo danh ghi bằng POST từ client                                                                                                                                                                                    | ISO 27002 8.15                            | Ghi `AdminAuditLog` ở server khi gọi `impersonateUser`. **ĐÃ ĐÓNG (D-466):** hook server ghi bắt đầu + dừng                                                                |
| R-14 | Terms chưa nói giáo viên tự chịu trách nhiệm đăng ký kinh doanh dạy thêm và quy định với giáo viên công lập                                                                                                                     | TT 29/2024 sửa bởi TT 19/2026             | Thêm điều khoản cho giáo viên; luật sư duyệt                                                                                                                               |
| R-15 | Không có nút báo cáo nội dung, không có công cụ admin ẩn/gỡ khoá học                                                                                                                                                            | NĐ 17/2023; Luật ANM 2025                 | API báo cáo + hàng đợi admin + ẩn khoá học                                                                                                                                 |
| R-16 | Không có sao lưu CSDL / kế hoạch khôi phục                                                                                                                                                                                      | ISO 27002 8.13; Luật 91 (bảo đảm an toàn) | Xác nhận PITR của Supabase; diễn tập khôi phục; ghi RPO/RTO                                                                                                                |
| R-17 | Chưa có DPA (thoả thuận xử lý dữ liệu) với từng nhà cung cấp ở §2.3                                                                                                                                                             | Luật 91 (bên xử lý); ISO 27002 5.20       | Thu DPA chuẩn của từng nhà cung cấp, lưu đường dẫn ở §2.3                                                                                                                  |
| R-24 | Chủ hộp thư giành lại tài khoản bị người khác đăng ký trước (qua “Quên mật khẩu” hoặc magic link) vẫn thừa hưởng `termsAcceptedAt`/`termsVersion`, tên và vai trò do người kia chọn ⇒ bằng chứng đồng ý không phải của chủ thật | Luật 91 Đ.9 [TT]                          | Khi một trong hai đường đó xác minh tài khoản: xoá dấu đồng ý + `roleChosenAt`, đưa qua cổng vai trò + điều khoản. Phát hiện ở review D-466; owner để sau đợt 6 — issue #5 |

**P2 — nâng chuẩn**

| Mã   | Việc                                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-18 | Enforce CSP `script-src` (sau khi tắt Cloudflare Email Obfuscation); thêm `Permissions-Policy`; HSTS `includeSubDomains`                          |
| R-19 | `npm audit` + Dependabot trong CI. **ĐÃ ĐÓNG (D-466)**                                                                                            |
| R-20 | Kiểm thử tiếp cận bằng axe; gọi `test:input-labels` trong CI; tuyên bố tiếp cận                                                                   |
| R-21 | Bộ chính sách tối thiểu kiểu ISMS: kiểm soát truy cập, sao lưu, sự cố, nhà cung cấp, lưu trữ — làm nền cho 27001/27701 nếu sau này cần chứng nhận |
| R-22 | Nhãn "transcript tự động" trên UI cho nội dung Whisper sinh ra (Luật AI 2025)                                                                     |
| R-23 | DPIA + người phụ trách bảo vệ dữ liệu — bắt buộc ngay nếu không được miễn theo Đ.38                                                               |

## 7. Câu hỏi cho luật sư

1. Pháp nhân vận hành là loại nào (hộ kinh doanh, DN siêu nhỏ, DN nhỏ)? Có được miễn Đ.21/22/33
   theo Luật 91 Đ.38 không?
2. Dữ liệu học sinh dưới 16 tuổi có thuộc "dữ liệu cá nhân nhạy cảm" theo NĐ 356 Đ.4 không? Nếu có,
   miễn trừ ở câu 1 mất hiệu lực.
3. Mô hình vai trò: nền tảng là bên kiểm soát hay bên xử lý với dữ liệu trong lớp của giáo viên?
4. Nghĩa vụ lưu trữ tại Việt Nam (NĐ 333/2026 Đ.19) áp dụng từ khi nào với doanh nghiệp này — mặc
   định hay khi có yêu cầu của Bộ Công an?
5. Nhật ký hệ thống 12 tháng: áp dụng cho log truy cập ứng dụng hay chỉ log của doanh nghiệp viễn
   thông/Internet?
6. Phần thảo luận trong khoá học có làm nền tảng bị xếp là mạng xã hội theo NĐ 147/2024 không?
7. Ngưỡng tuổi và cách xác minh đồng ý của cha mẹ chấp nhận được (email cha mẹ? xác nhận qua giáo
   viên?).

## 8. Nguồn

- Luật 91/2025/QH15 — [vanban.chinhphu.vn](https://vanban.chinhphu.vn/?pageid=27160&docid=214590&classid=1&typegroupid=3), tóm tắt có số điều: [LexData](https://lexdata.vn/van-ban-phap-luat/luat-bao-ve-du-lieu-ca-nhan-2025/), [Bộ Công an — hiệu lực 01/01/2026](https://bocongan.gov.vn/chinh-sach-phap-luat/bai-viet/luat-bao-ve-du-lieu-ca-nhan-chinh-thuc-co-hieu-luc-thi-hanh-tu-ngay-01-01-2026-1767186124)
- NĐ 356/2025/NĐ-CP — [Thư viện Pháp luật](https://thuvienphapluat.vn/van-ban/Quyen-dan-su/Nghi-dinh-356-2025-ND-CP-huong-dan-Luat-Bao-ve-du-lieu-ca-nhan-687428.aspx), [EY](https://www.ey.com/vi_vn/technical/tax/tax-and-law-updates/nghi-dinh-so-356-2025-nd-cp-quy-dinh-chi-tiet-mot-so-dieu-va-bien-phap-thi-hanh-luat-bao-ve-du-lieu-ca-nhan), [so sánh với NĐ 13](https://luatvietan.vn/diem-moi-cua-nghi-dinh-356-2025-so-voi-nghi-dinh-13-2023-ve-huong-dan-bao-ve-du-lieu-ca-nhan.html)
- NĐ 330/2026/NĐ-CP — [PwC](https://www.pwc.com/vn/vn/publications/news-brief/260915-decree-330-pdpl-violations.html), [VOV](https://vov.vn/chinh-tri/tu-1982026-tu-y-thu-thap-xu-ly-du-lieu-ca-nhan-bi-phat-toi-70-trieu-dong-post1326424.vov), [LSVN](https://lsvn.vn/phat-den-70-trieu-dong-voi-cac-vi-pham-ve-xu-ly-du-lieu-ca-nhan-a178276.html)
- Miễn trừ DPIA — [Youth & Partners](https://yplawfirm.vn/phap-ly/khi-nao-khong-phai-danh-gia-tac-dong-xu-ly-du-lieu-ca-nhan), [Báo Phú Thọ](https://baophutho.vn/ai-phai-lap-ho-so-danh-gia-tac-dong-dpia-theo-nghi-dinh-356-2025-nd-cp-250101.htm)
- Luật An ninh mạng 116/2025/QH15 — [Thư viện Pháp luật](https://thuvienphapluat.vn/van-ban/cong-nghe-thong-tin/Luat-An-ninh-mang-2025-so-116-2025-QH15-666020.aspx), [Allen & Gledhill](https://www.allenandgledhill.com/mm/publication/articles/32083/s-new-cybersecurity-law-to-come-into-effect-1-july-2026), [EY](https://www.ey.com/vi_vn/technical/tax/tax-and-law-updates/luat-an-ninh-mang-2025-cua-viet-nam-cac-diem-chinh-va-yeu-cau-tuan-thu)
- NĐ 333/2026/NĐ-CP — [LuatVietnam](https://luatvietnam.vn/linh-vuc-khac/nghi-dinh-333-2026-nd-cp-quy-dinh-viec-luu-tru-du-lieu-tai-viet-nam-ra-sao-883-114886-article.html), [doanh nghiệp trong nước](https://luatvietnam.vn/linh-vuc-khac/doanh-nghiep-trong-nuoc-phai-luu-tru-nhung-du-lieu-nao-tai-viet-nam-theo-quy-dinh-ve-an-ninh-mang-883-114885-article.html), [HMP Law](https://hmplaw.vn/vi/nghi-dinh-huong-dan-luat-an-ninh-mang-2025-da-duoc-ban-hanh-va-co-hieu-luc-doanh-nghiep-can-luu-y-nhung-gi), [CDLAF](https://cdlaf.vn/luu-tru-du-lieu-tai-viet-nam-va-dat-chi-nhanh-van-phong-dai-dien-theo-luat-an-ninh-mang-2025-quy-dinh-va-nhung-luu-y-doanh-nghiep-can-biet/)
- Luật TMĐT 122/2025/QH15 — [Thư viện Pháp luật](https://thuvienphapluat.vn/van-ban/Thuong-mai/Luat-Thuong-mai-dien-tu-2025-so-122-2025-QH15-662035.aspx), [LuatVietnam](https://luatvietnam.vn/tin-van-ban-moi/da-co-luat-thuong-mai-dien-tu-2025-so-122-2025-qh15-186-106402-article.html)
- Luật Trí tuệ nhân tạo 134/2025/QH15 — [Thư viện Pháp luật](https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Luat-Tri-tue-nhan-tao-2025-so-134-2025-QH15-679013.aspx), [Cần Thơ PBGDPL](https://pbgdpl.cantho.gov.vn/mot-so-diem-moi-cua-luat-tri-tue-nhan-tao)
- TT 29/2024/TT-BGDĐT và TT 19/2026/TT-BGDĐT — [LuatVietnam](https://luatvietnam.vn/tin-van-ban-moi/da-co-thong-tu-29-2024-tt-bgddt-quy-dinh-ve-day-them-hoc-them-tu-14-02-2025-186-100582-article.html), [Cần Thơ PBGDPL — sửa đổi từ 15/5/2026](https://pbgdpl.cantho.gov.vn/sua-doi-bo-sung-quy-dinh-ve-day-them-hoc-them-ngoai-nha-truong-ke-tu-ngay-1552026), [VBHN 04/2026](https://luatvietnam.vn/giao-duc/van-ban-hop-nhat-04-vbhn-bgddt-2026-quy-dinh-ve-day-them-hoc-them-433095-d5.html)

## 9. Lịch sử rà soát

| Ngày       | Quyết định | Thay đổi                                                           |
| ---------- | ---------- | ------------------------------------------------------------------ |
| 2026-11-21 | D-463      | Bản đầu: khung pháp lý, hồ sơ xử lý, mapping control, R-01 → R-23  |
| 2026-11-22 | D-464      | Đóng R-03, R-04; R-12 owner chốt không làm; đo quyền Supabase (H7) |
| 2026-11-22 | D-466      | Đóng R-13, R-19; ghi luồng thiết bị trong email xác minh; mở R-24  |
| 2026-11-23 | D-467      | Thêm dữ liệu xem video tổng hợp + câu chèn + ô thảo luận (§2.2); mở rộng R-05 (học sinh phổ thông); owner chốt không sửa privacy, không nhắc đồng ý nghiên cứu ở hộp thoại xuất |
| 2026-11-23 | D-468      | "Đặt lại tiến độ" xoá thêm `VideoWatch` + `CheckpointFirstAnswer` (chỉ Postgres, R-07 không mở rộng); script xuất Mục 5.2 một lần (§2.2) |

Rà lại khi: có luật/nghị định mới trong §3; thêm nhà cung cấp; bán cho trường hoặc ra nước ngoài;
mỗi 6 tháng (trùng chu kỳ cập nhật hồ sơ theo Luật 91 Đ.22).
