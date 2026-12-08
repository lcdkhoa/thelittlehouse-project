# Báo cáo Audit SEO Toàn diện — `https://ngoinhanho.com.vn`

**Khách hàng / Sản phẩm:** Ngôi Nhà Nhỏ — Nền tảng SaaS soạn bài, mở lớp và giảng dạy trực tuyến (mô hình dạy học kiểu Moodle, giao diện người học kiểu Coursera, bán thuê bao theo số ghế cho giáo viên tại Việt Nam).  
**Thị trường & Ngôn ngữ:** Việt Nam (`vi` mặc định, song ngữ `vi` / `en`).  
**Nền tảng kỹ thuật (CMS):** Next.js 16 App Router (React 19, MUI 9, Prisma 7/PostgreSQL, Cloudflare Proxy + Cloudinary + Cloudflare R2).  
**Ngày kiểm tra:** 29/11/2026.

> [!NOTE]
> Mọi nhận định dưới đây đều dựa trên bằng chứng trực tiếp từ bản crawl production `https://ngoinhanho.com.vn`, đo đạc trình duyệt thực (Chromium CDP mobile 390×844), và mã nguồn Next.js hiện tại. Mọi tác động thứ hạng đều được diễn đạt theo xác suất — không có cam kết thứ hạng tuyệt đối vì kết quả phụ thuộc vào dữ liệu SERP, đối thủ và backlink (xem Bước 9).

---

## BƯỚC 0: DỮ LIỆU ĐẦU VÀO & PHẠM VI BẰNG CHỨNG

| Nguồn dữ liệu | Trạng thái | Ghi chú & Phạm vi đo được |
|---|---|---|
| **Crawl live `https://ngoinhanho.com.vn`** (HTML thô + HTTP headers + `robots.txt` + `sitemap.xml`) | **Đã tự thu thập trực tiếp** | **68 URL**, **1.126 liên kết nội bộ**, kiểm tra đủ 4 biến thể `http/https` × `www/non-www`, 404, chuyển hướng, thẻ meta, heading, ảnh, JSON-LD. |
| **Render JavaScript & Đo hiệu năng thực (Chromium CDP, mobile 390×844)** | **Đã tự đo trực tiếp trên 7 mẫu trang** | Đo TTFB, FCP, LCP (kèm phần tử LCP), CLS, **V8 JS Coverage chính xác** (% JS không dùng theo từng chunk), dung lượng truyền tải, nén, so sánh HTML thô vs DOM sau JS, hiển thị mobile & vùng chạm. |
| **Mã nguồn Next.js (`src/app`, `src/proxy.ts`, `src/components`, `public`)** | **Đã đọc và đối chiếu 100%** | Xác nhận nguyên nhân gốc của từng lỗi để đưa ra hướng dẫn sửa đúng file/dòng. |
| **Báo cáo CrawlObserver của bạn** | *Chưa đính kèm* | Đã được thay thế bằng bộ crawl live HTML thô + Chromium JS trên toàn bộ bề mặt công khai (68 URL). |
| **Báo cáo "Pages" trong Google Search Console** | **Thiếu (cần bạn cung cấp)** | Không thể đọc từ bên ngoài. Bước 2 sẽ chỉ rõ nhóm trang có xác suất cao nhất đang nằm trong mục *"Crawled, currently not indexed"* / *"Discovered, currently not indexed"* để bạn đối chiếu ngay trong GSC. |
| **Google PageSpeed Insights (Lab + CrUX Field)** | **API ẩn danh trả `HTTP 429` (hết quota ngày)** | Đã thay bằng đo Chromium CDP trên đúng 7 mẫu trang để lấy dữ liệu tài nguyên chính xác từng KB. Bạn nên chạy thêm 1 lần PSI/mẫu để xem thêm dữ liệu thực tế người dùng (CrUX) nếu domain đã đủ traffic. |

---

## BƯỚC 1: MẪU TRANG & TRANG CHIẾN LƯỢC

### 1.1. Mô hình kinh doanh quyết định thứ tự ưu tiên SEO
Ngôi Nhà Nhỏ bán **gói thuê bao SaaS cho giáo viên** (`Gói Cơ bản`: Miễn phí / 15 ghế; `Gói Nâng Cao`: 109.000 ₫/tháng / 200 ghế; `Gói Cao Cấp`: 229.000 ₫/tháng / 400 ghế). Học sinh học miễn phí. Vì vậy:
- **Nhóm trang tạo doanh thu trực tiếp (ưu tiên số 1):** Trang đích chuyển đổi giáo viên (`/`, `/teaching`) và Trang Bảng giá (`/pricing`).
- **Nhóm trang kéo traffic quy mô lớn & chứng minh sản phẩm (ưu tiên số 2):** Trang đích học sinh (`/learning`), Thư viện khóa học (`/courses`), Trang chi tiết khóa học công khai (`/courses/[slug]`), Trang danh mục môn/cấp học có khóa học (`/courses/category/[slug]`, `/courses/level/[level]`).
- **Nhóm trang giáo dục tính năng & long-tail (ưu tiên số 3):** Trung tâm hướng dẫn (`/help`, `/help/[slug]`) và Hồ sơ giảng viên (`/instructor/[id]`).

### 1.2. Bản đồ 7 mẫu trang công khai

| # | Mẫu trang | Đường dẫn Next.js | Số trang live crawl được | Vai trò SEO |
|---|---|---|---:|---|
| 1 | **Trang chủ & Landing 2 làn** | `/`, `/teaching`, `/learning` | 3 | **Chiến lược (Bán hàng)** — cần xếp hạng từ khóa nền tảng soạn bài / dạy học online. |
| 2 | **Bảng giá SaaS** | `/pricing` | 1 | **Chiến lược (Bán hàng)** — chốt chuyển đổi giáo viên so sánh gói & giá. |
| 3 | **Thư viện khóa học** | `/courses` | 1 | **Chiến lược (Hub)** — điều hướng toàn bộ danh mục và khóa học công khai. |
| 4 | **Danh mục Môn & Cấp học** | `/courses/category/[slug]`, `/courses/level/[level]` | 10 *(5 môn + 5 cấp; còn ~15 môn ẩn trong menu JS)* | **Chiến lược khi có khóa học**; **mỏng/rỗng** khi chưa có khóa học (3/5 trang cấp học hiện 0 khóa). |
| 5 | **Chi tiết khóa học** | `/courses/[slug]` | 9 | **Chiến lược (Acquisition)** — xếp hạng theo tên môn/bài học GDPT 2018. |
| 6 | **Trung tâm & Bài hướng dẫn** | `/help`, `/help/[slug]` | 16 *(1 hub + 10 GV + 5 HS)* | **Chiến lược (Long-tail tính năng)** — hướng dẫn tạo đề, trộn đề, chống gian lận, sổ điểm. |
| 7 | **Hồ sơ giảng viên** | `/instructor/[id]` | 5 | **Bổ trợ E-E-A-T** — chứng minh giảng viên thật đứng sau khóa học. |

*Các trang ngoài phạm vi đánh giá SEO:* `/terms`, `/privacy`, `/verify`, `/verify/[code]` (pháp lý/tiện ích — chỉ kiểm tra E-E-A-T và kỹ thuật cơ bản), và `/login`, `/signup`, `/forgot-password`, `/account/*`, `/teach/*`, `/admin/*` (khu vực xác thực/ứng dụng — không cần index).

---

## BƯỚC 2: CRAWL VÀ INDEX

### 2.1. Tỷ lệ trang có thể index
Trong **68 URL** crawl được:
- **60 URL** trả `HTTP 200 OK`, trong đó **12 URL là trang auth** (`/login`, 9× `/login?next=...`, `/signup`, `/forgot-password`) đã bị `Disallow` trong `robots.txt` nhưng vẫn được trỏ link nội bộ từ các trang công khai.
- **48 URL công khai có thể index** (70,6% tổng URL crawl; **45/48** là trang chiến lược hoặc bổ trợ, 3 trang là pháp lý/tra cứu).
- **7 URL** trả `HTTP 307 Temporary Redirect` về `/login?next=...` (bao gồm `/account/subscription` bị gắn ở footer trên 45 trang và các URL không tồn tại như `/about`, `/contact`, `/khong-ton-tai-seo-audit-404`).
- **1 URL** trả `HTTP 404`: `/cdn-cgi/l/email-protection` (bị Cloudflare Email Obfuscation tạo ra trên 45 trang).

### 2.2. Các vấn đề kỹ thuật Crawl & Index (đã kiểm chứng)

#### 1. Toàn bộ site chạy song song `http://` và `https://` — KHÔNG chuyển hướng 301 HTTP → HTTPS
- **Bằng chứng live:**
  - `curl -sI http://ngoinhanho.com.vn/` → **`HTTP/1.1 200 OK`** (không redirect!).
  - `curl -sI http://ngoinhanho.com.vn/pricing` → **`HTTP/1.1 200 OK`**.
  - `curl -sI http://www.ngoinhanho.com.vn/` → `HTTP/1.1 308 Permanent Redirect` → `Location: http://ngoinhanho.com.vn/` (vẫn đẩy sang **HTTP**, không phải HTTPS!).
  - `curl -sI https://www.ngoinhanho.com.vn/` → `HTTP/1.1 308 Permanent Redirect` → `Location: https://ngoinhanho.com.vn/` (1 bước nhảy, đúng về host).
- **Số trang bị ảnh hưởng:** **Toàn bộ 48/48 trang công khai** đều truy cập được bằng `http://`.
- **Cách sửa (Cloudflare + Next.js):**
  1. Trong **Cloudflare Dashboard → SSL/TLS → Edge Certificates**, bật **Always Use HTTPS = ON** (tạo chuyển hướng `301` ở biên ngay trước khi về origin).
  2. Thêm **Cloudflare Redirect Rule** để gom `http(s)://www.ngoinhanho.com.vn/*` thành đúng **1 lần `301`** tới `https://ngoinhanho.com.vn/$1` (tránh chuỗi `http://www` → `http://apex` → `https://apex`).
  3. Giữ `canonicalHostRedirect` trong [proxy.ts](file:///d:/personal_repo/littlehouse-project/src/proxy.ts#L101-L113) làm lớp dự phòng và đổi `proto` mặc định sang `"https"` trong production.

#### 2. Trùng lặp 100% giữa `/` và `/teaching`, đồng thời 46/48 trang công khai thiếu thẻ `canonical`
- **Bằng chứng:**
  - [page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/page.tsx#L12-L18) (trang `/`) và [teaching/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/teaching/page.tsx#L22-L26) (trang `/teaching`) render **cùng 1 component `<Landing lane="teacher" />`**, cùng 380 từ, cùng H1 `"Tối thứ Ba, 32 bài chờ chấm."` — cùng ý định và cùng góc tiếp cận (**ăn thịt từ khóa thật sự**).
  - `/teaching` có `<link rel="canonical" href="https://ngoinhanho.com.vn/teaching">` và nằm trong `sitemap.xml`, còn `/` **không có canonical**, **không có meta description**, và **vắng mặt trong `sitemap.xml`**, dù nhận tới **90 liên kết nội bộ** từ logo toàn site.
  - Chỉ **2/48 trang** (`/teaching`, `/learning`) có `<link rel="canonical">`. **46/48 trang còn lại** (`/`, `/pricing`, `/courses`, 9 khóa học, 10 danh mục/cấp, 16 trang help, 5 giảng viên, 3 pháp lý/verify) đều **thiếu canonical**.
- **Cách sửa (Next.js):**
  1. **Quyết định 1 URL chuẩn duy nhất cho Landing giáo viên:** Khuyến nghị mạnh **chọn `/` làm trang chính** (vì mọi backlink tự nhiên và logo đều trỏ về `/`), chuyển hướng `301` từ `/teaching` → `/` (hoặc nếu bắt buộc giữ `/teaching` cho người đã đăng nhập xem lại, đặt `alternates.canonical = "https://ngoinhanho.com.vn/"` trên `/teaching` và loại `/teaching` khỏi `sitemap.xml`).
  2. Khai báo `metadataBase: new URL(siteBaseUrl())` trong [layout.tsx](file:///d:/personal_repo/littlehouse-project/src/app/layout.tsx#L93-L102) và đặt `alternates: { canonical: ... }` (self-referencing canonical) cho **toàn bộ 7 mẫu trang** (`/`, `/pricing`, `/courses`, `/courses/[slug]`, `/courses/category/[slug]`, `/courses/level/[level]`, `/help`, `/help/[slug]`, `/instructor/[id]`). Riêng `/courses?q=...` và `/courses?fav=1` cần canonical về `/courses` + `robots: { index: false, follow: true }`.

#### 3. `robots.txt`: Cloudflare Managed Content đang CHẶN toàn bộ bot AI lớn (GPTBot, ClaudeBot, Google-Extended…)
- **Bằng chứng live tại `https://ngoinhanho.com.vn/robots.txt`:**
  - `Googlebot` và `Bingbot`: **KHÔNG bị chặn** (tốt).
  - Có dòng `Sitemap: https://ngoinhanho.com.vn/sitemap.xml` (tốt).
  - **Tuy nhiên**, Cloudflare đang tự chèn khối `# BEGIN Cloudflare Managed content` ở đầu file `robots.txt`, **chặn thẳng (`Disallow: /`)**: `GPTBot`, `ClaudeBot`, `Claude-Web`, `anthropic-ai`, `Google-Extended`, `GoogleOther`, `Google-CloudVertexBot`, `Applebot-Extended`, `Amazonbot`, `meta-externalagent`, `CCBot`, `Diffbot`, `cohere-ai`, `KimiBot`, `MistralAI-Training`, `SemrushBot-SWA`…
  - Hệ quả thứ hai: file `robots.txt` có **2 khối `User-agent: *` chồng lấn** (khối Cloudflare chỉ có `Allow: /`, khối của bạn ở [public/robots.txt](file:///d:/personal_repo/littlehouse-project/public/robots.txt) đặt sau mới có `Disallow`).
- **Số trang bị ảnh hưởng:** **Toàn bộ 48/48 trang công khai** bị ẩn khỏi các trình thu thập AI lớn.
- **Cách sửa:**
  1. Vào **Cloudflare Dashboard → Security → Bots / AI Crawl Control**, tắt tính năng **"Block AI Bots" / "Managed robots.txt"** (hoặc đổi chính sách sang cho phép `GPTBot`, `OAI-SearchBot`, `PerplexityBot`, `ClaudeBot`, `Google-Extended` nếu bạn muốn xuất hiện trong câu trả lời AI).
  2. Bổ sung vào [public/robots.txt](file:///d:/personal_repo/littlehouse-project/public/robots.txt) các route ứng dụng còn thiếu: `Disallow: /my-learning`, `Disallow: /upgrade`, `Disallow: /order`, `Disallow: /onboarding`, `Disallow: /payment/`, `Disallow: /courses/*/learn`.

#### 4. `sitemap.xml` thiếu 36/48 trang công khai chiến lược & làm giả ngày `lastmod`
- **Bằng chứng live tại `https://ngoinhanho.com.vn/sitemap.xml` và [sitemap.ts](file:///d:/personal_repo/littlehouse-project/src/app/sitemap.ts):**
  - Hiện chỉ có **12 URL**: `/courses`, `/teaching`, `/learning` và 9 khóa học công khai. Không có URL lỗi/redirect/noindex nào bên trong (tốt).
  - **Thiếu hàng loạt trang chiến lược:** `/` (Trang chủ), `/pricing` (Trang bán hàng!), 5 trang môn học đang có khóa (`/courses/category/*`), 2 trang cấp học đang có khóa (`/courses/level/tieu-hoc`, `thpt`), `/help` + 15 bài `/help/[slug]`, và 5 trang `/instructor/[id]`.
  - **Ngày `lastmod` sai trên 3/12 URL:** [sitemap.ts](file:///d:/personal_repo/littlehouse-project/src/app/sitemap.ts#L13-L27) dùng `lastModified: new Date()` kết hợp `force-dynamic`, khiến `/courses`, `/teaching`, `/learning` luôn báo sửa đúng giây hiện tại mỗi lần bot tải — Google thường bỏ qua `lastmod` khi phát hiện ngày bị tạo động không khớp thực tế.
- **Cách sửa ([sitemap.ts](file:///d:/personal_repo/littlehouse-project/src/app/sitemap.ts)):**
  - Thêm `/`, `/pricing`, các `Category` và `CourseLevel` có ít nhất 1 khóa `PUBLIC`, `/help`, 15 bài `/help/[slug]` (dùng `getAllGroups("teacher")` + `getAllGroups("student")` và ngày sửa thật từ git/frontmatter), và các `instructor` có ít nhất 1 khóa `PUBLIC`.
  - Thay `new Date()` bằng ngày cập nhật thật: `/courses` lấy `MAX(course.updatedAt)`, `/` và `/pricing` lấy hằng số ngày phát hành nội dung hoặc `MAX(plan.updatedAt)`.
  - Đã gửi `sitemap.xml` một lần trong Search Console là đủ, không cần gửi lại sau khi sửa.

#### 5. Lỗi xử lý 404 nghiêm trọng: Mọi URL không tồn tại ngoài allowlist đều trả `307` về `/login` thay vì `404`
- **Bằng chứng live:**
  - `https://ngoinhanho.com.vn/khong-ton-tai-seo-audit-404` → **`HTTP 307 Temporary Redirect`** → `/login?next=%2Fkhong-ton-tai-seo-audit-404` (tương tự với `/about`, `/contact`, `/blog`, `/gioi-thieu`, `/lien-he`).
  - Nguyên nhân gốc: [proxy.ts](file:///d:/personal_repo/littlehouse-project/src/proxy.ts#L167-L173) dùng danh sách trắng `isPublicPath`; mọi đường dẫn lạ không có cookie phiên đều bị chặn đẩy sang `/login` trước khi Next.js kịp khớp route và trả `404`.
  - Ngược lại, URL sai nằm *trong* regex công khai (ví dụ `https://ngoinhanho.com.vn/courses/khong-ton-tai-seo-audit-404`) trả đúng **`HTTP 404`**, nhưng giao diện [not-found.tsx](file:///d:/personal_repo/littlehouse-project/src/app/not-found.tsx) lại viết cứng tiếng Anh (`"You are lost ..."`, `alt="Under Construction"`), chỉ có 1 link duy nhất với anchor chung chung `"Click here to Go back Home"` → `/`, không dẫn tới các trang chiến lược.
- **Cách sửa:**
  1. Trong [proxy.ts](file:///d:/personal_repo/littlehouse-project/src/proxy.ts#L167), đổi chiến lược cổng phiên từ **allowlist** sang **protected prefix list** (`/admin`, `/teach`, `/account`, `/my-learning`, `/upgrade`, `/order`, `/onboarding`, `/notification`, `/courses/*/learn`). Khi đó, mọi đường dẫn không tồn tại sẽ đi thẳng vào `not-found.tsx` và trả chuẩn **`HTTP 404`**.
  2. Viết lại [not-found.tsx](file:///d:/personal_repo/littlehouse-project/src/app/not-found.tsx) song ngữ (mặc định tiếng Việt), bỏ chữ `"Under Construction"` và anchor `"Click here..."`, bổ sung liên kết tới các trang chiến lược: `/`, `/courses`, `/pricing`, `/help`.

#### 6. Subdomain tiền sản xuất & tệp thiết kế nội bộ trong `public/artifacts/`
- **Subdomain:** Đã kiểm tra `staging.ngoinhanho.com.vn`, `dev.ngoinhanho.com.vn`, `test.ngoinhanho.com.vn` — không phân giải DNS / không mở cho Google (tốt).
- **Cảnh báo cấu trúc thư mục:** Thư mục `public/artifacts/` đang chứa hàng loạt file HTML nội bộ (`Quét 65 route-html/Audit.dc.html`, `Design system-html/System.dc.html`, `Landing...Main.dc.html`). Hiện chúng bị `proxy.ts` chặn 307→`/login` cho khách ẩn danh, nhưng ngay khi bạn sửa `proxy.ts` theo mục 5 ở trên, **toàn bộ `public/artifacts/` sẽ lộ công khai ra internet và bị Google index**.
- **Cách sửa:** Xóa `public/artifacts/` khỏi `public/` (chuyển sang `docs/` hoặc bỏ khỏi bundle deploy) **trước khi** đổi logic `proxy.ts`.

#### 7. Nội dung chỉ hiện sau JavaScript (so sánh HTML thô vs DOM đã render)
Đa phần văn bản chính trên 7 mẫu trang **đã được SSR tốt** trong HTML thô (khớp 95–100% số từ). Tuy nhiên, phát hiện **3 điểm gãy nghiêm trọng do JS/Cloudflare**:
1. **Menu "Khám phá" (`HeaderExploreMenu`) bị ẩn hoàn toàn khỏi HTML thô ([HeaderExploreMenu.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Header/components/HeaderExploreMenu.tsx#L92)):** Khối `<nav>` chỉ mount khi người dùng click (`open === true`). Kết quả: ~15 trang danh mục môn học (`/courses/category/*`) trong 20 môn GDPT 2018 **vô hình với bot không chạy JS** (kể cả bot AI) và không nhận PageRank nội bộ từ header.
2. **Trung tâm hướng dẫn (`/help`) giấu 5 bài của Học sinh khỏi bot ([HelpOverviewGrid.tsx](file:///d:/personal_repo/littlehouse-project/src/components/HelpGuide/HelpOverviewGrid.tsx#L14-L16)):** Component đọc `useAuth()` phía client; khi `user === null` (Googlebot/khách), trang `/help` chỉ render 10 bài giáo viên và **không render bất kỳ link nào tới 5 bài học sinh**.
3. **Email liên hệ biến mất trong HTML thô (45 trang):** Cloudflare Email Obfuscation biến `mailto:support@ngoinhanho.com.vn` thành `[email protected]` + link 404 `/cdn-cgi/l/email-protection#...`, phải chạy script `/cdn-cgi/scripts/.../email-decode.min.js` mới hiện lại.
- **Cách sửa:** Render sẵn HTML cho menu danh mục (ẩn/hiện bằng CSS `hidden`/popover thay vì conditional mount `{open ? ... : null}`), hiển thị cả 2 nhóm Giáo viên & Học sinh (hoặc 2 section rõ ràng) trên `/help` cho khách chưa đăng nhập, và tắt **Cloudflare Scrape Shield → Email Address Obfuscation**.

#### 8. Search Console: "Crawled, currently not indexed" & "Discovered, currently not indexed"
*Vì bạn chưa cung cấp file xuất từ Search Console*, tôi không suy đoán con số. Khi bạn mở **Search Console → Indexing → Pages**, hãy kiểm tra ngay 4 nhóm trang chiến lược có xác suất cao nhất bị rơi vào 2 trạng thái này:
1. `/` (do trùng nội dung hoàn toàn với `/teaching` và không nằm trong sitemap).
2. 3 trang cấp học rỗng (`/courses/level/thcs`, `/courses/level/dai-hoc`, `/courses/level/nguoi-di-lam` — hiện chỉ ~125–129 từ trạng thái trống).
3. 4 bài hướng dẫn học sinh sâu (`/help/studentLearning` đến `/help/studentCertificatesProfile` — độ sâu 3–6 click, vắng trong sitemap).
4. Các trang khóa học có nội dung mỏng (<300 từ như `/courses/bai-6-trach-nhiem-xa-hoi-cua-doanh-nghiep` — 282 từ).

#### 9. Đa ngôn ngữ (`vi`/`en`): Không có URL riêng, không có `hreflang`, và lỗi lệch ngôn ngữ trên 15 trang `/help/[slug]`
- **Bằng chứng ([src/i18n/config.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/config.ts) & [src/i18n/server.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/server.ts)):**
  - Website đổi ngôn ngữ `vi`/`en` **chỉ bằng cookie `locale` trên cùng một URL**; **0/68 trang** có thẻ `<link rel="alternate" hreflang="...">`.
  - Vì Googlebot không lưu cookie giữa các phiên và không bấm nút `EN`, **100% phiên bản tiếng Anh không thể được Google lập chỉ mục**.
  - `html lang="vi"` xuất ra đúng cho bản mặc định tiếng Việt.
  - **Lỗi nghiêm trọng trên 15/15 trang `/help/[slug]`:** [help/[slug]/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/help/[slug]/page.tsx#L32) viết cứng `resolveLocale(group.title, "en")` trong `generateMetadata()`, khiến toàn bộ 15 trang tiếng Việt (`lang="vi"`, H1 tiếng Việt) lại có **`<title>` tiếng Anh** (ví dụ: `Quizzes & Proctoring | Ngôi Nhà Nhỏ` trong khi H1 là `Quiz, Kiểm tra & Giám sát`). Ngoài ra, [HelpHTMLContent.tsx](file:///d:/personal_repo/littlehouse-project/src/components/HelpGuide/HelpHTMLContent.tsx#L49-L54) đẩy **cả 2 khối `<section data-locale="vi">` và `<section data-locale="en">` cùng lúc vào HTML thô** (giấu 1 khối bằng CSS/JS), làm phình HTML và pha trộn 2 ngôn ngữ trên 1 URL.
- **Cách sửa:**
  1. **Sửa ngay (1 dòng):** Đổi dòng 32 [help/[slug]/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/help/[slug]/page.tsx#L32) từ `"en"` thành `await getLocale()`, và lọc chỉ gửi `<section data-locale="${locale}">` từ server thay vì đổ cả 2 ngôn ngữ xuống HTML.
  2. **Nếu bạn thực sự muốn SEO tiếng Anh (bắt buộc ở mức kiến trúc):** Tách URL theo tiền tố ngôn ngữ (`/` cho `vi`, `/en/...` cho `en` qua Next.js App Router `[locale]` segment), xuất `<html lang="en">` đúng cho `/en/*`, và xuất cặp `hreflang` hai chiều + `x-default` trên từng trang:
     ```html
     <link rel="alternate" hreflang="vi-VN" href="https://ngoinhanho.com.vn/pricing" />
     <link rel="alternate" hreflang="en" href="https://ngoinhanho.com.vn/en/pricing" />
     <link rel="alternate" hreflang="x-default" href="https://ngoinhanho.com.vn/pricing" />
     ```
     *(Nếu mục tiêu kinh doanh 12 tháng tới chỉ tập trung giáo viên Việt Nam, bạn có thể giữ 1 bản `vi` cho SEO và không cần đầu tư route `/en/` ngay — ưu tiên sửa lỗi `/help/[slug]` trước.)*

---

## BƯỚC 3: LIÊN KẾT NỘI BỘ

### 3.1. Liên kết nội bộ trỏ đến chuyển hướng hoặc lỗi (92 liên kết trên 45 trang)

| Loại lỗi | Số trang nguồn | Số liên kết | Trang nguồn ví dụ | Anchor hiện tại | URL hiện tại | URL đích cuối & Mã HTTP | Cách sửa chính xác |
|---|---:|---:|---|---|---|---|---|
| **Trỏ 404** (Cloudflare Email Obfuscation) | **45 trang** (toàn bộ trang dùng `SiteFooter` + `/terms`, `/privacy`) | **47** | `https://ngoinhanho.com.vn/pricing` | `[email protected]` | `/cdn-cgi/l/email-protection#6615...` | `/cdn-cgi/l/email-protection` (**404**) | Tắt **Email Address Obfuscation** trong Cloudflare Dashboard → Scrape Shield. |
| **Trỏ 307 Redirect** (Footer `Gói của tôi`) | **45 trang** (toàn bộ trang dùng `SiteFooter`) | **45** | `https://ngoinhanho.com.vn/courses` | `Gói của tôi` | `/account/subscription` | `/login?next=%2Faccount%2Fsubscription` (**307 → 200**, bị chặn trong `robots.txt`) | Trong [Footer/index.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Footer/index.tsx#L24-L34), chỉ hiện link `/account/subscription` khi `isSignedIn === true`, hoặc đổi link ẩn danh thành `/pricing` (`Xem bảng giá`). |

### 3.2. Liên kết nội bộ trỏ `http://`, có tham số (`?`), hoặc không canonical
- **Liên kết `http://`:** **0** (sạch).
- **Liên kết có tham số `?`:** **9 liên kết** trên **9/9 trang khóa học** (`/courses/[slug]`), ví dụ trên `https://ngoinhanho.com.vn/courses/xac-suat-thong-ke`: anchor `"Ghi danh miễn phí"` trỏ tới `/login?next=%2Fcourses%2Fxac-suat-thong-ke` (URL bị `Disallow: /login` trong `robots.txt`). **Cách sửa:** Giữ CTA cho người dùng, nhưng dùng `<button onClick={...}>` (hoặc thẻ `<Link>` khi cần) — tránh tạo hàng trăm URL `/login?next=*` để bot crawl lặp lại (hoặc gắn `<meta name="robots" content="noindex, nofollow">` trên `/login`).
- **Liên kết không canonical:** Logo trên `/`, `/teaching`, `/learning` trỏ về `/`, trong khi `/teaching` tự nhận `canonical = /teaching`. Sẽ tự hết khi hợp nhất `/` làm canonical duy nhất (Bước 2.2).

### 3.3. Nofollow trên liên kết nội bộ
- **0 liên kết nội bộ có `rel="nofollow"`** (sạch).

### 3.4. Trang mồ côi & Trang bị cô lập do JS
- Trong 12 URL của `sitemap.xml` hiện tại: **0 trang mồ côi**.
- **Trang mồ côi ẩn ngoài sitemap (~15 trang):** Các trang môn học trong 20 môn GDPT 2018 chưa có khóa học công khai (ví dụ `/courses/category/ngu-van`, `/courses/category/tieng-anh`, `/courses/category/hoa-hoc`…) **không có liên kết nội bộ nào trong HTML thô** vì `HeaderExploreMenu` chỉ render sau khi click JS.

### 3.5. Trang chiến lược cách trang chủ hơn 3 lần nhấp (> 3 clicks)
Tất cả 3 bài dưới đây là bài hướng dẫn tính năng quan trọng nhưng bị chôn sâu vì `/help` giấu nhóm học sinh khỏi HTML thô:
- `https://ngoinhanho.com.vn/help/studentQuizGrading` — **Độ sâu 4**, chỉ 2 inlink.
- `https://ngoinhanho.com.vn/help/studentClassroom` — **Độ sâu 5**, chỉ 2 inlink.
- `https://ngoinhanho.com.vn/help/studentCertificatesProfile` — **Độ sâu 6**, chỉ **1 inlink**.
- **Cách sửa:** Hiển thị cả 2 nhóm (Giáo viên & Học sinh) trên `/help` → độ sâu giảm ngay từ 4–6 xuống **2 lần nhấp**.

### 3.6. Trang chiến lược có ít hơn 3 liên kết nội bộ trỏ đến & Kế hoạch đặt liên kết cụ thể
Hiện có **10 trang chiến lược/bổ trợ quan trọng** có `< 3` nguồn inlink duy nhất:
- `/courses/category/vat-ly` (**1 inlink**), `/courses/category/toan` (**2**), `/courses/category/lich-su` (**2**), `/courses/category/lien-mon` (**2**), `/courses/level/tieu-hoc` (**2**).
- `/help/studentLearning` (**2**), `/help/studentQuizGrading` (**2**), `/help/studentClassroom` (**2**), `/help/studentCertificatesProfile` (**1**).
- 4/5 trang hồ sơ giảng viên (`/instructor/*`) chỉ có **1 trang nguồn** duy nhất.
- Lưu ý thêm: `/teaching` và `/learning` tuy vừa chạm mốc 3 inlink nhưng hoàn toàn không được liên kết từ `SiteFooter` trên 45 trang còn lại.

**Gợi ý đặt liên kết cụ thể (mỗi trang đích dùng anchor duy nhất theo từ khóa, KHÔNG trùng anchor giữa 2 trang):**

1. **Đích: `https://ngoinhanho.com.vn/courses/category/toan`** (hiện 2 inlink) — *Anchor duy nhất: **`khóa học Toán học trực tuyến`***
   - Từ `/courses` (mục duyệt theo môn): *"Khám phá các **khóa học Toán học trực tuyến** bám sát chương trình GDPT 2018 từ Tiểu học đến THPT."*
   - Từ `/courses/level/tieu-hoc`: *"Học sinh lớp 5 có thể bắt đầu ngay với nhóm **khóa học Toán học trực tuyến** có bài tập xác suất và thống kê tương tác."*
   - Từ `/learning`: *"Toàn bộ bài giảng trong **khóa học Toán học trực tuyến** đều hiển thị chuẩn công thức toán học ngay trên trình duyệt."*
   - Từ `/help/quiz`: *"Thầy cô giảng dạy trong các **khóa học Toán học trực tuyến** có thể bật bàn phím công thức MathLive cho câu hỏi điền khuyết."*

2. **Đích: `https://ngoinhanho.com.vn/courses/category/vat-ly`** (hiện 1 inlink) — *Anchor duy nhất: **`khóa học Vật lý THPT`***
   - Từ `/courses` (sửa `CoursesIndexClient.tsx:539` để hiện link cho từng môn thay vì chỉ `firstCategorySlug`!): *"Xem đầy đủ **khóa học Vật lý THPT** kèm mô phỏng sóng và dao động."*
   - Từ `/courses/level/thpt`: *"Nhóm môn Khoa học tự nhiên nổi bật với các **khóa học Vật lý THPT** trực quan."*
   - Từ `/help/multimedia`: *"Giáo viên soạn **khóa học Vật lý THPT** có thể nhúng trực tiếp mô phỏng tương tác từ PhET vào bài giảng."*

3. **Đích: `https://ngoinhanho.com.vn/help/studentQuizGrading`** (hiện 2 inlink, độ sâu 4) — *Anchor duy nhất: **`hướng dẫn làm bài kiểm tra và xem điểm`***
   - Từ `/help` (bổ sung mục Học sinh): *"Đọc **hướng dẫn làm bài kiểm tra và xem điểm** để nắm quy trình làm bài có giám sát và xem đáp án sau chấm."*
   - Từ `/learning`: *"Xem chi tiết **hướng dẫn làm bài kiểm tra và xem điểm** trước khi bắt đầu kỳ kiểm tra đầu tiên."*
   - Từ `/help/quiz` (bài của giáo viên): *"Thầy cô có thể gửi kèm **hướng dẫn làm bài kiểm tra và xem điểm** cho học sinh trước giờ thi."*

4. **Đích: `https://ngoinhanho.com.vn/help/studentCertificatesProfile`** (hiện 1 inlink, độ sâu 6) — *Anchor duy nhất: **`hướng dẫn nhận và xác minh chứng chỉ`***
   - Từ `/help`: *"Xem **hướng dẫn nhận và xác minh chứng chỉ** hoàn thành khóa học có mã QR."*
   - Từ `/verify`: *"Chưa rõ cách lấy mã trên tờ chứng chỉ? Xem **hướng dẫn nhận và xác minh chứng chỉ**."*
   - Từ `/help/certificates`: *"Học sinh có thể tra cứu thêm tại **hướng dẫn nhận và xác minh chứng chỉ** để biết cách tải về và chia sẻ."*

5. **Đích: `https://ngoinhanho.com.vn/pricing`** *(tuy có 47 inlink từ header/footer nhưng trên `/learning` hoàn toàn không có link về `/pricing`)* — *Anchor duy nhất: **`bảng giá nền tảng dạy học Ngôi Nhà Nhỏ`***
   - Từ `/help/billing`: *"So sánh đầy đủ số ghế và tính năng tại **bảng giá nền tảng dạy học Ngôi Nhà Nhỏ**."* (hiện chỉ viết text `<code>/pricing</code>` mà không gắn thẻ `<a>`!)
   - Từ `/help/getStarted` (phần tính năng Premium): *"Xem chi tiết hạn mức lớp riêng tư trong **bảng giá nền tảng dạy học Ngôi Nhà Nhỏ**."*

### 3.7. Anchor trống hoặc chung chung
- **45 anchor rỗng chữ** (chỉ bọc ảnh logo): `<a href="/" aria-label="Ngôi Nhà Nhỏ"><img alt="Ngôi Nhà Nhỏ"></a>` trong [Header/index.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Header/index.tsx#L104-L141). Đã có `aria-label` và `alt` nên đạt chuẩn tối thiểu, nhưng nên cân nhắc thêm text ẩn `.sr-only` `"Ngôi Nhà Nhỏ — Trang chủ"` nếu muốn rõ hơn cho crawler thuần text.
- **1 anchor chung chung kinh điển trên trang 404:** `"Click here to Go back Home"` trong [not-found.tsx](file:///d:/personal_repo/littlehouse-project/src/app/not-found.tsx#L39-L43).
- **10 anchor lặp nhau trên `/help`:** Toàn bộ 10 card bài hướng dẫn trên `/help` lặp cùng nhãn nút `"Đọc Cẩm nang"` — nên bọc tiêu đề từng chủ đề thành thẻ `<Link>` chính để anchor mang đúng từ khóa từng bài (ví dụ `"Quiz, Kiểm tra & Giám sát"`).

---

## BƯỚC 4: ON-PAGE, TỪNG MẪU MỘT

### 4.1. Tổng quan chỉ số On-Page (trên 48 trang công khai)
- **Meta keywords:** **0/68 trang** (tốt — không dùng thẻ lỗi thời này).
- **Thiếu Meta Description:** **37/48 trang công khai (77%)** KHÔNG có `<meta name="description">`, gồm cả **Trang chủ `/`, `/pricing`, `/courses`, toàn bộ 10 trang danh mục/cấp, 16 trang `/help*`, 5 trang giảng viên, `/terms`, `/privacy`, `/verify`**!
- **Tiêu đề `<h2>` thừa trong Footer:** **45/48 trang công khai** dùng thẻ `<h2>` cho 3 cột footer (`Sản phẩm`, `Hướng dẫn`, `Tài khoản`) tại [Footer/index.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Footer/index.tsx#L201-L213) — làm nhiễu cấu trúc phân cấp heading trên toàn bộ site (ví dụ trên `/pricing`, toàn trang chỉ có 1 H1 và 3 H2… đều nằm ở footer!). **Cách sửa:** Đổi `component="h2"` → `component="p"` (hoặc `"span"`).

### 4.2. Kiểm toán chi tiết từng mẫu trang

#### Mẫu 1: Trang chủ (`/`) & Landing (`/teaching`, `/learning`) — 3 trang
- **Lỗi Title:**
  - `/` đang dùng mặc định `"Ngôi Nhà Nhỏ | Online Education Platform"` (40 ký tự) — **pha trộn Việt–Anh** trên trang `lang="vi"`, đặt tên thương hiệu lên đầu, không có từ khóa mục tiêu tiếng Việt (`nền tảng dạy học trực tuyến`, `soạn bài giảng online`).
  - `/teaching` (`"Dành cho giáo viên | Ngôi Nhà Nhỏ"`) và `/learning` (`"Dành cho học sinh | Ngôi Nhà Nhỏ"`) quá chung chung, không nêu sản phẩm là gì.
- **Lỗi Meta Description:** `/` **thiếu hoàn toàn** (`0 ký tự`). `/teaching` (119 ký tự) và `/learning` (114 ký tự) đã có nhưng hơi ngắn.
- **Lỗi H1:** `/` và `/teaching` **trùng H1 100%**: `"Tối thứ Ba, 32 bài chờ chấm."` — mang tính văn chương nhưng **không chứa bất kỳ từ khóa kinh doanh nào** cho Google hiểu trang bán gì.
- **Cấu trúc đề xuất cho `/` (sau khi hợp nhất `/teaching` → `/`):**
  - `<title>`: `Nền tảng Soạn bài & Dạy học Trực tuyến cho Giáo viên | Ngôi Nhà Nhỏ` (~550px)
  - `<meta description>`: `Soạn bài giảng, tạo đề kiểm tra chống gian lận, chấm bài theo rubric và quản lý sổ điểm lớp học online trong một nền tảng. Miễn phí đến 15 học sinh.` (152 ký tự)
  - `<h1>`: `Nền tảng soạn bài và dạy học trực tuyến dành cho giáo viên` *(giữ câu "Tối thứ Ba, 32 bài chờ chấm." làm dòng eyebrow `<p>` ngay phía trên để không mất chất thương hiệu)*
  - `<h2>`: `Một tuần dạy học, gói gọn trong một sổ lớp` / `Các khóa học công khai trên Ngôi Nhà Nhỏ` / `Bảng giá tính theo số ghế lớp học` / `Mở lớp học trực tuyến đầu tiên của bạn`
  - `<h3>`: 4 mốc (Soạn bài, Ra đề, Chấm bài, Tổng kết) & 3 gói dịch vụ.

#### Mẫu 2: Trang Bảng giá (`/pricing`) — 1 trang
- **Lỗi Title:** `"Bảng giá Dịch vụ | Ngôi Nhà Nhỏ"` (31 ký tự) — quá chung chung ("Dịch vụ" gì?).
- **Lỗi Meta Description:** **Thiếu hoàn toàn**.
- **Lỗi Heading:** Có 1 `<h1>` (`Bảng giá Dịch vụ`), **0 `<h2>` nội dung** (cả 3 `<h2>` trên trang đều là cột footer!).
- **Cấu trúc đề xuất ([pricing/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/pricing/page.tsx)):**
  - `<title>`: `Bảng giá Nền tảng Dạy học Online & Quản lý Lớp | Ngôi Nhà Nhỏ`
  - `<meta description>`: `So sánh 3 gói Ngôi Nhà Nhỏ cho giáo viên: Miễn phí (15 ghế), Nâng Cao (109.000đ/tháng – 200 ghế), Cao Cấp (229.000đ/tháng – 400 ghế). Thanh toán VietQR, MoMo, VNPay.`
  - `<h1>`: `Bảng giá nền tảng dạy học trực tuyến Ngôi Nhà Nhỏ`
  - `<h2>`: `Chọn gói theo số ghế học sinh` / `So sánh chi tiết tính năng giữa 3 gói` / `Câu hỏi thường gặp về số ghế và thanh toán`
  - `<h3>`: `Gói Cơ bản`, `Gói Nâng Cao`, `Gói Cao Cấp` và từng nhóm tính năng (`Công cụ Giảng dạy`, `Soạn thảo bài giảng`…).

#### Mẫu 3: Thư viện khóa học (`/courses`) — 1 trang
- **Lỗi Title:** `"Khoá học | Ngôi Nhà Nhỏ"` (23 ký tự) — thiếu ngữ cảnh ("Khoá học trực tuyến miễn phí theo chương trình GDPT 2018").
- **Lỗi Meta Description:** **Thiếu hoàn toàn**.
- **Lỗi H1:** `"Hôm nay muốn học gì?"` — câu hỏi giao tiếp, không có từ khóa.
- **Cấu trúc đề xuất ([courses/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/courses/page.tsx)):**
  - `<title>`: `Thư viện Khóa học Trực tuyến GDPT 2018 | Ngôi Nhà Nhỏ`
  - `<meta description>`: `Khám phá thư viện khóa học trực tuyến miễn phí cho Tiểu học, THCS, THPT theo khung GDPT 2018: Toán, Vật lý, Lịch sử, GDKT&PL cùng bài giảng và trắc nghiệm tương tác.`
  - `<h1>`: `Thư viện khóa học trực tuyến Ngôi Nhà Nhỏ`
  - `<h2>`: Tên từng nhóm môn học (`Khoa học tự nhiên`, `Khoa học xã hội`, `Chuyên đề liên môn`…) — chuyển 3 `<h2>` footer sang `<p>`.

#### Mẫu 4: Danh mục Môn & Cấp học (`/courses/category/[slug]`, `/courses/level/[level]`) — 10 trang crawl được
- **Lỗi Title:** Ngắn, thiếu từ khóa "Khóa học" (ví dụ `"Toán học | Ngôi Nhà Nhỏ"`, `"Tiểu học | Ngôi Nhà Nhỏ"`).
- **Lỗi Meta Description:** **Thiếu 10/10 trang**.
- **Trang mỏng / rỗng (Thin Content):** **3/5 trang cấp học** trả `HTTP 200` nhưng **0 khóa học** và chỉ 125–129 từ: `/courses/level/thcs`, `/courses/level/dai-hoc`, `/courses/level/nguoi-di-lam` (cùng ~15 trang môn rỗng khác chưa có khóa).
- **Cách sửa ([category/[slug]/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/courses/category/[slug]/page.tsx), [level/[level]/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/courses/level/[level]/page.tsx)):**
  - Khi `courses.length === 0`, đặt `robots: { index: false, follow: true }` trong `generateMetadata` để tránh index hàng loạt trang rỗng/soft-404; tự động mở `index: true` ngay khi có `≥ 1` khóa `PUBLIC`.
  - Mẫu `<title>`: `Khóa học {Tên môn/cấp} Trực tuyến | Ngôi Nhà Nhỏ`; thêm `description` động nêu số khóa học hiện có.
  - Cấu trúc heading: `<h1>Khóa học {Tên môn/cấp} trực tuyến</h1>` → `<h2>Danh sách khóa học nổi bật</h2>` → `<h3>{Tên khóa học}</h3>`.

#### Mẫu 5: Chi tiết khóa học (`/courses/[slug]`) — 9 trang
- **Lỗi Title vượt 600px & viết HOA toàn bộ (ALL CAPS):**
  - **4/9 khóa vượt >60 ký tự & viết hoa toàn bộ** (chữ HOA rộng hơn chữ thường ~25–30%, chắc chắn bị Google cắt cụt trên SERP):
    - `/courses/bai-8-quyen-va-nghia-vu-cua-cong-dan-ve-kinh-doanh-va-nop-thue`: **78 ký tự ALL CAPS** (`BÀI 8: QUYỀN VÀ NGHĨA VỤ CỦA CÔNG DÂN VỀ KINH DOANH VÀ NỘP THUẾ | Ngôi Nhà Nhỏ`).
    - `/courses/bai-10-quyen-nghia-vu-cua-cong-dan-trong-hon-nhan-va-gia-dinh`: **77 ký tự ALL CAPS**.
    - `/courses/xac-suat-thong-ke`: **62 ký tự ALL CAPS**.
    - `/courses/cong-dan-toan-cau-thich-ung-bien-doi-khi-hau`: **61 ký tự ALL CAPS**.
- **Lỗi Meta Description:** Lấy trực tiếp `course.excerpt` không cắt gọn:
  - **2 trang quá ngắn (8 ký tự):** `"CHỦ ĐỀ 7"`, `"CHỦ ĐỀ 9"` (trên bài 8 và bài 10).
  - **2 trang quá dài (>420 ký tự):** `/courses/xac-suat-thong-ke` (426 ký tự), `/courses/cong-dan-toan-cau-thich-ung-bien-doi-khi-hau` (431 ký tự).
- **Trang hơi mỏng:** 4/9 khóa có tổng từ dưới 300 từ (282–296 từ, ví dụ `/courses/bai-6-trach-nhiem-xa-hoi-cua-doanh-nghiep`).
- **Cấu trúc heading hiện tại:** Đã khá tốt (`<h1>{course.title}</h1>`, `<h2>Chương trình học</h2>`, `<h2>Giới thiệu khóa học</h2>`, `<h3>` tên chương) — chỉ cần bỏ 3 `<h2>` ở footer.
- **Cách sửa ([courses/[slug]/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/courses/[slug]/page.tsx#L33-L49)):** Cắt gọn `description` trong khoảng 120–155 ký tự (khi `excerpt.length < 50`, tự ghép thêm môn học + cấp học + số bài học + tên giảng viên); khuyến nghị chuẩn hóa chữ hoa/thường cho tiêu đề khóa trên SERP nếu giáo viên gõ ALL CAPS.

#### Mẫu 6: Trung tâm & Bài hướng dẫn (`/help`, `/help/[slug]`) — 16 trang
- **Lỗi Title sai ngôn ngữ (15/15 bài `/help/[slug]`):** Toàn bộ 15 bài tiếng Việt mang `<title>` tiếng Anh (ví dụ `/help/quiz`: `Quizzes & Proctoring | Ngôi Nhà Nhỏ`) do [help/[slug]/page.tsx:32](file:///d:/personal_repo/littlehouse-project/src/app/help/[slug]/page.tsx#L32) gọi `resolveLocale(group.title, "en")`.
- **Lỗi Meta Description (16/16 trang):** **Thiếu hoàn toàn**, dù mỗi file HTML hướng dẫn **đã có sẵn `description-vi` trong khối `<!-- meta ... -->`**! Chỉ cần truyền `description: resolveLocale(group.description, locale)` vào `generateMetadata()`.
- **Cấu trúc heading:** Đã có 1 `<h1>` đúng + `<h2>` từng mục — chỉ cần bỏ 3 `<h2>` footer và xóa khối `<section data-locale="en">` thừa khỏi HTML bản tiếng Việt.

#### Mẫu 7: Hồ sơ giảng viên (`/instructor/[id]`) — 5 trang & Trang tiện ích (`/verify`)
- **Hồ sơ giảng viên (5/5 trang):** Thiếu `description`, URL dùng chuỗi ID ngẫu nhiên dài (`/instructor/gUZ1jhnQbFJaDZU2yOfDkArx9eVVf6nG`), nội dung rất mỏng (144–222 từ) vì **0/5 giảng viên có tiểu sử (bio)**. Khuyến nghị thêm `description` động (tên giảng viên + số khóa học + môn dạy) và khuyến khích giáo viên điền bio tối thiểu 80–150 từ.
- **Trang `/verify`:** **Thiếu hoàn toàn thẻ `<h1>`** (`h1s: []`), thiếu `description`. Cần đổi tiêu đề chính của `CertificateLookup` thành `<h1>Tra cứu chứng chỉ Ngôi Nhà Nhỏ</h1>`.

### 4.3. Kiểm toán Hình ảnh (mức ưu tiên thấp/hoàn thiện, nhưng ảnh bìa khóa học ảnh hưởng trực tiếp LCP!)
- **Ảnh bìa khóa học dùng CSS `background-image` thay vì `<img>` ([CourseOverview.tsx:291](file:///d:/personal_repo/littlehouse-project/src/app/courses/components/overview/CourseOverview.tsx#L291-L300), [InstructorProfileClient.tsx:118](file:///d:/personal_repo/littlehouse-project/src/app/instructor/components/InstructorProfileClient.tsx#L118-L133)):** Bị ảnh hưởng trên `/courses`, 9 trang khóa học, 5 trang danh mục, 5 trang giảng viên. Không có `alt`, không có `loading="lazy"`, và tải nguyên file gốc từ Cloudinary (nặng tới **2,15 MB/ảnh PNG**!).
- **57 ảnh hướng dẫn trong `public/images/help/`:** 100% là **`.png`** (108–532 KB/ảnh), kích thước gốc **1440×900 px** hiển thị trên mobile chỉ **310×194 px** (dư >21 lần số pixel!), thiếu thuộc tính `width`/`height` trên thẻ `<img>`, và bị nhân đôi 2 lần trong DOM (`vi` + `en`). Đã có `alt` tiếng Việt tốt và `loading="lazy"`.
- **Logo `/icon.ico`:** Nặng **166 KB** định dạng `.ico`, gọi qua `next/image` ở Header + Landing + Footer trên mọi trang (kèm 12 thẻ `<img alt="">` trên các trang auth). Nên thay bằng logo SVG hoặc PNG/WebP 72×72 px (~2–4 KB).

---

## BƯỚC 5: TỐC ĐỘ VÀ DI ĐỘNG

*Số liệu đo trực tiếp bằng Chromium CDP (mô phỏng mobile 390×844, kết nối live tới `https://ngoinhanho.com.vn`). Ghi chú: API ẩn danh PageSpeed Insights trả `HTTP 429` nên không có điểm Lighthouse tổng hợp và dữ liệu CrUX; bảng dưới đây là các cơ hội cụ thể kèm đúng tài nguyên gây nghẽn.*

### 5.1. Tổng hợp chỉ số Core Web Vitals & Tài nguyên theo 7 mẫu trang

| Mẫu trang (URL thật) | TTFB | FCP | LCP (phần tử LCP) | CLS | Tổng tải | Font tải | JS chưa dùng (V8) |
|---|---:|---:|---|---:|---:|---:|---:|
| Trang chủ `/` | 576 ms | 4.196 ms | **4.196 ms** (`<h6>` mô tả hero) | 0,0034 | 1.294 KB | 32 file (**691 KB**) | **858 / 1.753 KB (49%)** |
| Landing HS `/learning` | 615 ms | 1.308 ms | **1.308 ms** (`<h6>` mô tả hero) | 0,0034 | 1.300 KB | 32 file (**692 KB**) | *(cùng bundle `/`)* |
| Bảng giá `/pricing` | 497 ms | 2.132 ms | **2.132 ms** (`<p>` mô tả gói) | 0,0041 | 1.321 KB | 33 file (**700 KB**) | ~48% / 1.798 KB |
| Thư viện `/courses` | 478 ms | 1.708 ms | **2.560 ms** (`<div>` ảnh bìa PNG 2,15 MB) | 0,0041 | **5.885 KB** | 32 file (**693 KB**) | **832 / 1.784 KB (47%)** |
| Danh mục `/courses/category/gdkt-pl` | 157 ms | 2.200 ms | **2.408 ms** (`<div>` ảnh bìa PNG) | 0 | **3.262 KB** | 32 file (**683 KB**) | ~47% / 1.772 KB |
| Khóa học `/courses/xac-suat-thong-ke` | 756 ms | 1.540 ms | **1.540 ms** (`<p>` mô tả khóa) | 0 | **3.507 KB** | 33 file (**734 KB**) | **840 / 1.780 KB (47%)** |
| Hướng dẫn `/help/quiz` | 138 ms | 700 ms | **700 ms** (`<p>` mở đầu) | 0 | **2.623 KB** | 33 file (**702 KB**) | **849 / 1.855 KB (46%)** |

### 5.2. Từng cơ hội tối ưu tốc độ (mỗi cơ hội một dòng kèm tài nguyên cụ thể)
- **Bùng nổ preload font (nghiêm trọng nhất toàn site):** [layout.tsx](file:///d:/personal_repo/littlehouse-project/src/app/layout.tsx#L37-L90) tải sẵn cả **9 họ Google Fonts** và gắn hết lên `<html>`, ép mỗi response phát **29 header `Link: rel=preload; as="font"`**, tải **32–33 file `.woff2` (683–734 KB)** trên MỌI trang (riêng `/_next/static/media/75d7c7f3647bc399-s.p.3jks5ei6gcb_w.woff2` nặng **193 KB**) dù trang chủ chỉ dùng 2 họ font (`Bricolage Grotesque` + `Be Vietnam Pro`) → chỉ tải 2–3 họ font của skin đang hoạt động, lazy-load font của các skin khác chỉ khi giáo viên/người dùng đổi skin.
- **JavaScript không dùng (46–49% = 832–858 KB uncompressed trên mọi trang):** Chunk `/_next/static/chunks/1ng_vjgzm9tf3.js` (**226 KB**, **95% không dùng — 215 KB thừa**), `/_next/static/chunks/1o_9-6g6ju7sw.js` (224 KB, **63% không dùng — 142 KB**), `/_next/static/chunks/3st1k7yist4zu.js` (137 KB, **66% không dùng — 90 KB**), `/_next/static/chunks/3menvr8pnu541.js` (157 KB, **57% không dùng — 89 KB**) → rà soát các import client trong `Providers.tsx` (tách động các module chỉ dùng sau đăng nhập / editor / notification).
- **Ảnh bìa khóa học quá nặng & sai định dạng trên `/courses`, danh mục và chi tiết khóa học:** File `https://res.cloudinary.com/dtgljw5su/image/upload/v1783998466/courses/1783998464422-h%C3%ACnh-n%E1%BB%81n-m%E1%BB%9Bi.png` nặng **2.150 KB** (kéo LCP `/courses` lên 2.560 ms), cộng thêm ảnh `1795057205457-nền...jpg` (**789 KB**) và `1794029781604-Trách-...webp` (**731 KB**) — tổng riêng ảnh trên `/courses` là **4.567 KB** → chuyển từ CSS `background-image` sang `next/image` (hoặc chèn Cloudinary transform `/upload/f_auto,q_auto,w_640,c_limit/`).
- **Ảnh hướng dẫn PNG quá kích thước hiển thị (15 trang `/help/*`):** 5 ảnh PNG trên `/help/quiz` (`quiz-editor-question-types.png` **361 KB**, 4 ảnh khác **230 KB/ảnh**, tổng **1.286 KB**) có độ phân giải **1440×900 px** hiển thị ở **310×194 px** trên mobile → chuyển toàn bộ `public/images/help/**/*.png` sang WebP (`w≤960`, chất lượng 80) và thêm `width`/`height` cố định.
- **Tài nguyên chặn render (CSS):** [layout.tsx:25](file:///d:/personal_repo/littlehouse-project/src/app/layout.tsx#L25) import toàn cục `katex/dist/katex.min.css` vào file stylesheet chặn render `/_next/static/chunks/3_usaieqvmcj_.css` trên cả các trang marketing không có công thức toán → chỉ import `katex.min.css` trong layout/component của trình phát khóa học & editor.
- **Lazy loading:** Ảnh bìa khóa học dùng CSS `background-image` nên **tải đồng loạt ngay cả khi nằm ngoài màn hình** (đặc biệt trên `/courses`); chuyển sang `<Image loading="lazy">` cho card dưới fold và `priority` cho ảnh đầu tiên. Ngược lại, logo header (`/_next/image?url=%2Ficon.ico&w=96&q=75`) nằm trên fold nhưng đang gắn `loading="lazy"` — nên bỏ `lazy` cho logo trên fold.
- **Nén dữ liệu (Compression):** **Đạt chuẩn** — Cloudflare nén HTML bằng `zstd` và toàn bộ JS/CSS bằng `gzip` (0 tài nguyên văn bản >2 KB chưa nén).
- **Thời gian phản hồi máy chủ (TTFB):** 138–756 ms bình thường, nhưng có lúc tăng vọt lên **1.531–2.727 ms** (khi DB lạnh) vì mọi trang công khai đều `force-dynamic` và trả `Cache-Control: private, no-cache, no-store` (`cf-cache-status: DYNAMIC`) do `RootLayout` luôn gọi 3 truy vấn DB (`getEntitlementSnapshot`, `getThemePreference`, `getNavCategories`) cho cả khách ẩn danh → với khách chưa có session cookie, cache `navCategories` (`unstable_cache` / ISR 5–15 phút) và bỏ qua 2 truy vấn DB không cần thiết cho khách ẩn danh.
- **LCP:** Trang chủ `/` đạt **4.196 ms** (vượt ngưỡng Đỏ 4.000 ms) và `/courses` đạt **2.560 ms** (vượt ngưỡng Vàng 2.500 ms) — xử lý triệt để bằng cách cắt 29 font preload thừa + tối ưu ảnh Cloudinary 2,15 MB.
- **CLS:** **Tốt** (`0` đến `0,0041` trên cả 7 mẫu, dưới ngưỡng 0,1). Lưu ý thêm `width`/`height` cho 57 ảnh trong `/help/*` để giữ CLS ổn định khi người dùng cuộn chậm trên 3G/4G.

### 5.3. Hiển thị Di động (viewport 390×844 — kiểm tra trên 7 mẫu)
- **Điểm đạt:** Cả 7/7 mẫu đều có `<meta name="viewport" content="width=device-width, initial-scale=1">` và **0 px tràn ngang** (`scrollWidth === 390`).
- **Điểm cần sửa (vùng chạm quá nhỏ `< 40 px`, gây bấm nhầm trên mobile):**
  - **Trang chủ `/` & `/learning`:** 10–11 phần tử nhỏ — nút chuyển ngôn ngữ `VI` / `EN` (`30×28 px`), tab chọn làn `Tôi là giáo viên` / `Tôi là học sinh` (`h=34 px`), link footer `Hướng dẫn` (`h=21 px`).
  - **Bảng giá `/pricing`, Thư viện `/courses`, Danh mục, Khóa học, Hướng dẫn:** 19–28 phần tử nhỏ — nút hamburger `Mở menu` (`32×32 px`), logo header (`35×35 px`), nút `?` Hướng dẫn (`36×36 px`), nút `VI`/`EN` (`30×28 px`), link breadcrumb (`h=21 px`), link cột footer (`h=18 px`).
  - **Cách sửa:** Nâng kích thước tối thiểu vùng chạm (padding hoặc `minWidth: 44, minHeight: 44`) cho các nút tiện ích ở Header (`Mở menu`, `VI`/`EN`, `Hướng dẫn`, logo) và tăng khoảng cách dọc (`py: 0.75`) cho link ở footer & breadcrumb trên breakpoint `xs`.

---

## BƯỚC 6: DỮ LIỆU CÓ CẤU TRÚC (STRUCTURED DATA / JSON-LD)

**Hiện trạng kiểm chứng:** **0/68 trang** có bất kỳ khối `<script type="application/ld+json">` nào (không có đánh giá/xếp hạng nào hiện có để lo mất).

**Lưu ý triển khai cho Next.js + CSP của bạn:** [proxy.ts](file:///d:/personal_repo/littlehouse-project/src/proxy.ts#L199-L206) đang phát hành CSP `script-src 'nonce-...'` (chế độ Report-Only, sắp siết). Hãy đọc `const nonce = (await headers()).get("x-nonce") ?? undefined;` trong Server Component và gắn `nonce={nonce}` cho thẻ `<script type="application/ld+json">`, đồng thời escape ký tự `<` bằng `.replace(/</g, "\\u003c")` để chống XSS.

### 6.1. Trang chủ (`https://ngoinhanho.com.vn/`) — `Organization` + `WebSite`
Loại hình chính xác nhất cho doanh nghiệp SaaS giáo dục của bạn là `Organization` (kèm `SoftwareApplication` ở trang bán hàng) + `WebSite` có `SearchAction` trỏ vào `/courses?q=`. *(Thay các URL trong `sameAs` khi đã tạo trang mạng xã hội thật; trước khi có thì bỏ mảng `sameAs` chứ không để link giả.)*

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://ngoinhanho.com.vn/#organization",
      "name": "Ngôi Nhà Nhỏ",
      "url": "https://ngoinhanho.com.vn",
      "logo": {
        "@type": "ImageObject",
        "url": "https://ngoinhanho.com.vn/images/logo-512.png"
      },
      "description": "Nền tảng soạn bài giảng, ra đề kiểm tra, chấm điểm và quản lý lớp học trực tuyến dành cho giáo viên tại Việt Nam.",
      "email": "support@ngoinhanho.com.vn",
      "areaServed": "VN",
      "sameAs": [
        "https://www.facebook.com/[DIEN-FANPAGE-THAT]",
        "https://www.youtube.com/@[DIEN-KENH-THAT]"
      ]
    },
    {
      "@type": "WebSite",
      "@id": "https://ngoinhanho.com.vn/#website",
      "url": "https://ngoinhanho.com.vn",
      "name": "Ngôi Nhà Nhỏ",
      "inLanguage": "vi-VN",
      "publisher": { "@id": "https://ngoinhanho.com.vn/#organization" },
      "potentialAction": {
        "@type": "SearchAction",
        "target": {
          "@type": "EntryPoint",
          "urlTemplate": "https://ngoinhanho.com.vn/courses?q={search_term_string}"
        },
        "query-input": "required name=search_term_string"
      }
    }
  ]
}
</script>
```

### 6.2. Trang Dịch vụ / Bảng giá (`https://ngoinhanho.com.vn/pricing`) — `SoftwareApplication`
Dùng đúng giá VND thật đang niêm yết trên `/pricing` (0 ₫, 109.000 ₫/tháng, 229.000 ₫/tháng). **Không thêm `aggregateRating` bịa đặt** cho đến khi có đánh giá thật hiển thị công khai trên trang.

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": "Ngôi Nhà Nhỏ — Nền tảng Dạy học Trực tuyến",
  "applicationCategory": "EducationalApplication",
  "operatingSystem": "Web",
  "url": "https://ngoinhanho.com.vn/pricing",
  "inLanguage": ["vi", "en"],
  "publisher": { "@id": "https://ngoinhanho.com.vn/#organization" },
  "offers": [
    {
      "@type": "Offer",
      "name": "Gói Cơ bản (15 ghế)",
      "price": "0",
      "priceCurrency": "VND",
      "availability": "https://schema.org/InStock",
      "url": "https://ngoinhanho.com.vn/pricing"
    },
    {
      "@type": "Offer",
      "name": "Gói Nâng Cao (200 ghế)",
      "price": "109000",
      "priceCurrency": "VND",
      "priceSpecification": {
        "@type": "UnitPriceSpecification",
        "price": "109000",
        "priceCurrency": "VND",
        "billingDuration": "P1M"
      },
      "availability": "https://schema.org/InStock",
      "url": "https://ngoinhanho.com.vn/pricing"
    },
    {
      "@type": "Offer",
      "name": "Gói Cao Cấp (400 ghế)",
      "price": "229000",
      "priceCurrency": "VND",
      "priceSpecification": {
        "@type": "UnitPriceSpecification",
        "price": "229000",
        "priceCurrency": "VND",
        "billingDuration": "P1M"
      },
      "availability": "https://schema.org/InStock",
      "url": "https://ngoinhanho.com.vn/pricing"
    }
  ]
}
</script>
```

### 6.3. Trang Chi tiết Khóa học (ví dụ `https://ngoinhanho.com.vn/courses/xac-suat-thong-ke`) — `Course`

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Course",
  "name": "Làm quen với một số yếu tố Thống kê và Xác suất",
  "description": "Khóa học giúp học sinh lớp 5 thu thập, phân loại số liệu, đọc biểu đồ hình quạt tròn và mô tả xác suất bằng tỉ số.",
  "url": "https://ngoinhanho.com.vn/courses/xac-suat-thong-ke",
  "inLanguage": "vi",
  "educationalLevel": "Tiểu học",
  "isAccessibleForFree": true,
  "provider": {
    "@type": "Organization",
    "name": "Ngôi Nhà Nhỏ",
    "sameAs": "https://ngoinhanho.com.vn"
  },
  "hasCourseInstance": {
    "@type": "CourseInstance",
    "courseMode": "online",
    "instructor": {
      "@type": "Person",
      "name": "Ngọc Dung",
      "url": "https://ngoinhanho.com.vn/instructor/1Cs5OeaOszJno6zHz89XFCWePhyCX6lg"
    }
  }
}
</script>
```

### 6.4. Bài hướng dẫn / Blog (`https://ngoinhanho.com.vn/help/quiz` hoặc bài blog tương lai) — `BlogPosting` / `TechArticle`
*(Chỉ điền tên tác giả thật và ngày thật sau khi bạn bổ sung vào frontmatter — không điền tên bịa hay "Nhóm biên tập".)*

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BlogPosting",
  "headline": "Quiz, Kiểm tra & Giám sát trên Ngôi Nhà Nhỏ",
  "description": "Tạo đề thi, cấu hình 8 loại câu hỏi và thiết lập chống gian lận khi làm bài.",
  "url": "https://ngoinhanho.com.vn/help/quiz",
  "inLanguage": "vi-VN",
  "datePublished": "2026-08-15",
  "dateModified": "2026-11-29",
  "author": {
    "@type": "Person",
    "name": "[HỌ TÊN THẬT TÁC GIẢ]",
    "url": "https://ngoinhanho.com.vn/about#[slug-tac-gia]"
  },
  "publisher": { "@id": "https://ngoinhanho.com.vn/#organization" }
}
</script>
```

### 6.5. Breadcrumb (gắn động chung với `ModernBreadcrumb` trên `/courses/[slug]`, `/courses/category/[slug]`, `/help/[slug]`, `/instructor/[id]`) — `BreadcrumbList`

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Trang chủ", "item": "https://ngoinhanho.com.vn/" },
    { "@type": "ListItem", "position": 2, "name": "Khoá học", "item": "https://ngoinhanho.com.vn/courses" },
    { "@type": "ListItem", "position": 3, "name": "Toán học", "item": "https://ngoinhanho.com.vn/courses/category/toan" },
    { "@type": "ListItem", "position": 4, "name": "Làm quen với một số yếu tố Thống kê và Xác suất" }
  ]
}
</script>
```

---

## BƯỚC 7: E-E-A-T & ĐỘ TIN CẬY

Đã trực tiếp đọc nội dung trên `/`, `/pricing`, `/terms`, `/privacy`, 5 trang hồ sơ giảng viên (`/instructor/*`), và 8 bài hướng dẫn (`getStarted`, `authoring`, `quiz`, `grading`, `classroom`, `certificates`, `billing`, `studentGetStarted`). Kết quả kiểm chứng:

| Tiêu chí E-E-A-T | Hiện trạng đã kiểm chứng | Mức độ rủi ro |
|---|---|---|
| **Trang Giới thiệu (`/about`) — người thật / công ty thật** | **KHÔNG TỒN TẠI** (`/about` và `/gioi-thieu` đều trả `307 → /login`). Không có tên công ty/hộ kinh doanh, mã số thuế, thành phố, địa chỉ, năm thành lập hay tên nhà sáng lập ở bất kỳ đâu trên website. | **Rất cao** |
| **Liên hệ, Điều khoản, Bảo mật từ menu/footer** | `/terms` và `/privacy` có liên kết từ footer (tốt). **Không có trang Liên hệ (`/contact`)**. Email `support@ngoinhanho.com.vn` ở footer bị Cloudflare mã hóa thành `[email protected]` (404) trên 45 trang và **không xuất hiện** ở footer Trang chủ `/`. | **Cao** |
| **Tác giả có tên thật, ảnh & tiểu sử** | **15/15 bài `/help/*`:** Không có tác giả, không có ảnh, không có tiểu sử. **5/5 trang `/instructor/*`:** Có tên giáo viên thật (*Ngọc Dung, Văn Trong Nguyễn, Dương Nhã Trúc, Luong Xuan Ha, Lê Thị Cẫm Tú*), nhưng **0/5 có ảnh đại diện thật** (đều là chữ cái viết tắt) và **0/5 có tiểu sử chuyên môn**. | **Cao** |
| **Ngày xuất bản & ngày cập nhật** | `/terms` và `/privacy` hiển thị rõ `Hiệu lực từ 27 tháng 11, 2026` (tốt). **15/15 bài `/help/*` và 9/9 khóa học:** Không hiển thị ngày xuất bản hay ngày cập nhật cho người đọc. | **Trung bình** |
| **Nhất quán con số & thuật ngữ giữa các trang** | **Khớp nhau:** 15 ghế Miễn phí, 200 ghế 109.000₫, 400 ghế 229.000₫ khớp giữa `/` và `/pricing`. **Lệch nhau (bằng chứng thực tế):** (1) Trang chủ `/` bị lặp đơn vị tiền tệ **`109.000 ₫ đ / tháng`** và **`229.000 ₫ đ / tháng`** ([MarketingSections.tsx:272](file:///d:/personal_repo/littlehouse-project/src/components/Landing/MarketingSections.tsx#L272)); (2) `/pricing` gọi `Gói Nâng Cao` nhưng mô tả `Gói Cao Cấp` lại viết *"Tất cả của Premium"*, `/help/billing` gọi `Free, Premium và Ultra`; (3) `/help/getStarted` viết cấp độ là *"Cơ bản / Trung cấp / Nâng cao"* trong khi thực tế là *"Tiểu học / THCS / THPT / Đại học / Người đi làm"*; (4) `/help/certificates` chỉ người dùng vào `/certificates/verify` trong khi URL thật là `/verify`. | **Trung bình – Cao** |
| **Liên kết mạng xã hội hoạt động** | **0 liên kết hoạt động.** 3 biểu tượng Facebook / Zalo / YouTube ở footer chỉ là ô nét đứt ghi `"Sắp có"` ([nha-nho.ts:209-212](file:///d:/personal_repo/littlehouse-project/src/brands/nha-nho.ts#L209-L212)). | **Trung bình** |
| **Minh bạch so sánh gói / tiếp thị** | Chưa có bài so sánh đối thủ (chưa cần ô disclosure affiliate). Trên `/pricing`, nên bổ sung hộp giải thích ngắn **"Cách chúng tôi tính số ghế & chính sách ân hạn 7 ngày"** (kèm ngày cập nhật bảng giá). | **Thấp** |
| **Đánh giá thật của khách hàng** | **0 đánh giá / phản hồi của giáo viên hay trường học** trên `/` và `/pricing`. Nên thu thập từ giáo viên đang dạy thực tế (như 5 thầy cô đang có khóa công khai trên hệ thống) + tạo hồ sơ **Google Business Profile** và **Facebook Page** để lấy nguồn đánh giá công khai có thể kiểm chứng. | **Cao (tác động chuyển đổi)** |
| **Kinh nghiệm sống & ảnh gốc** | Điểm cộng: 9 khóa học công khai là bài giảng GDPT 2018 thật (có lớp học 53 và 26 học sinh đang học!). Điểm trừ: Trang chủ `/` chỉ dùng card minh họa tĩnh, chưa có ảnh chụp giao diện sản phẩm thật; trong `/help/quiz`, **4 ảnh PNG có kích thước byte y hệt nhau (234.876 byte)** — dấu hiệu ảnh chụp bị trùng lặp/placeholder cần thay bằng ảnh chụp màn hình thật từng tính năng. | **Trung bình** |
| **YMYL (Tiền bạc / Pháp luật / Trẻ em)** | Website thu tiền thuê bao trực tuyến và lưu dữ liệu học sinh nhỏ tuổi (liên quan Nghị định 13/2023/NĐ-CP). Chính ghi chú trong [Legal/content.ts:7-11](file:///d:/personal_repo/littlehouse-project/src/components/Legal/content.ts#L7-L11) xác nhận **văn bản pháp lý do kỹ thuật soạn, chưa có luật sư Việt Nam rà soát**. Khi đã có luật sư thẩm định, ghi rõ tên/đơn vị rà soát và thông tin pháp nhân chịu trách nhiệm trên `/terms` và `/privacy`. | **Cao (pháp lý & tin cậy)** |

### Những tài nguyên CHỈ BẠN mới cung cấp được (không được bịa)
Để tôi hoặc đội ngũ của bạn hoàn thiện E-E-A-T, vui lòng chuẩn bị:
1. **Thông tin chủ sở hữu / pháp nhân:** Tên công ty hoặc cá nhân vận hành, thành phố/địa chỉ liên hệ, năm bắt đầu dự án, số điện thoại hỗ trợ (và mã số doanh nghiệp/hộ kinh doanh nếu đã đăng ký).
2. **Hồ sơ người sáng lập & tác giả bài viết:** Họ tên thật, ảnh chân dung thật (không dùng ảnh AI), 3–5 dòng tiểu sử nêu kinh nghiệm kỹ thuật/giáo dục.
3. **Liên kết mạng xã hội thật:** URL Facebook Page, YouTube, Zalo OA (khi đã tạo).
4. **Phản hồi thật của 3–5 giáo viên đang dùng Ngôi Nhà Nhỏ** (họ tên, môn dạy, trường/tỉnh nếu họ đồng ý công khai) + ảnh chụp thật sản phẩm.
5. **Bản rà soát pháp lý** của luật sư Việt Nam cho `/terms` và `/privacy` (đặc biệt về dữ liệu trẻ em và thanh toán).

---

## BƯỚC 8: SẢN PHẨM BÀN GIAO

### 8.1. Bảng tổng hợp toàn bộ vấn đề (sắp theo mức độ khẩn & tác động kinh doanh)

| Ưu tiên | Vấn đề | Vì sao quan trọng | Khuyến nghị chính xác (Next.js / Cloudflare) | Ví dụ (URL thật) | Số trang bị ảnh hưởng |
|:---:|---|---|---|---|---:|
| **1** | **Không chuyển hướng HTTP → HTTPS** (`http://` trả `200 OK`; `http://www` đẩy về `http://apex`) | Nhân đôi toàn bộ website ở bản không bảo mật, chia tách tín hiệu SEO và gây cảnh báo bảo mật trình duyệt. | Bật **Cloudflare → SSL/TLS → Always Use HTTPS** + 1 Redirect Rule gom `http(s)://www.ngoinhanho.com.vn/*` → `301` tới `https://ngoinhanho.com.vn/$1`. | `http://ngoinhanho.com.vn/pricing` | **48** (100% trang công khai) |
| **1** | **Trùng lặp 100% giữa `/` và `/teaching` + 46/48 trang thiếu `canonical`** | Hai trang bán hàng quan trọng nhất tự ăn thịt nhau; `/` nhận 90 inlink nhưng không có canonical và vắng trong sitemap. | Chọn `/` làm URL chuẩn duy nhất (`301` `/teaching` → `/` hoặc đặt `canonical` về `/`), khai báo `metadataBase` ở `layout.tsx` và self-canonical cho đủ 7 mẫu trang; `noindex` cho `/courses?q=*`. | `https://ngoinhanho.com.vn/` vs `/teaching` | **46** |
| **1** | **Cloudflare Managed `robots.txt` chặn GPTBot, ClaudeBot, Google-Extended…** | Xác suất gần như bằng 0 được trích dẫn trong ChatGPT, Claude, Perplexity và AI Overviews mở rộng. | Tắt **Cloudflare → AI Crawl Control / Managed robots.txt**; dọn còn 1 khối `User-agent: *` duy nhất trong `public/robots.txt` và bổ sung `Disallow` cho `/my-learning`, `/upgrade`, `/courses/*/learn`. | `https://ngoinhanho.com.vn/robots.txt` | **48** |
| **1** | **Mọi URL không tồn tại ngoài allowlist đều trả `307 → /login` thay vì `404`** | Tạo bẫy redirect & soft-404 hàng loạt cho mọi liên kết hỏng; Google lãng phí crawl budget vào `/login?next=*`. | Xóa `public/artifacts/` trước, sau đó đổi `src/proxy.ts` từ allowlist sang chặn đúng danh sách tiền tố cần đăng nhập (`/admin`, `/teach`, `/account`, `/my-learning`, `/upgrade`, `/order`, `/onboarding`, `/courses/*/learn`). Sửa `src/app/not-found.tsx` sang tiếng Việt có link tới `/`, `/courses`, `/pricing`, `/help`. | `https://ngoinhanho.com.vn/khong-ton-tai-seo-audit-404` | **Mọi URL 404** ngoài 5 regex công khai |
| **1** | **`sitemap.xml` thiếu `/`, `/pricing`, `/courses/category/*`, `/help*`, `/instructor/*` & giả `lastmod`** | Trang bán hàng `/pricing` và trang chủ `/` không được khai báo trong sitemap; `new Date()` khiến Google bỏ qua `lastmod`. | Cập nhật `src/app/sitemap.ts` bổ sung `/`, `/pricing`, danh mục/cấp có `≥1` khóa, `/help*`, `/instructor/*` và dùng `updatedAt` thật. | `https://ngoinhanho.com.vn/sitemap.xml` | **36** trang bị thiếu + **3** URL sai `lastmod` |
| **1** | **Title & H1 trang bán hàng (`/`, `/pricing`, `/courses`) thiếu từ khóa + 37/48 trang thiếu `meta description`** | Title là yếu tố on-page quan trọng nhất: `/` đang đặt tiếng Anh *"Online Education Platform"* và H1 không nói sản phẩm là gì; thiếu description giảm CTR. | Viết lại `generateMetadata` và `<h1>` cho `/`, `/pricing`, `/courses`, `/courses/category/*`, `/courses/level/*` theo mẫu ở Bước 4.2; bổ sung `description` cho toàn bộ 37 trang còn thiếu. | `https://ngoinhanho.com.vn/` (`title` pha Anh-Việt, 0 description) | **37** (description) / **15** (title chiến lược) |
| **2** | **32–33 font `.woff2` (683–734 KB) + 29 `Link: preload` tải trên mọi trang → LCP `/` = 4.196 ms** | Đẩy LCP trang chủ vào vùng Đỏ (>4s) và ngốn băng thông di động trước khi vẽ nội dung chính. | Trong `src/app/layout.tsx`, chỉ preload 2–3 font của skin mặc định (`Bricolage_Grotesque`, `Be_Vietnam_Pro`, `IBM_Plex_Mono`); chỉ tải font skin khác khi người dùng bật skin đó. Tách `katex.min.css` khỏi root layout. | `https://ngoinhanho.com.vn/` | **48** |
| **2** | **Ảnh bìa khóa học 2,15 MB PNG qua CSS `background-image` (tổng `/courses` = 5,88 MB)** | Kéo LCP `/courses` lên 2.560 ms, ảnh không vào Google Image Search, không có `alt`, không lazy-load. | Đổi `CourseCard`, `CourseOverview`, `InstructorProfileClient` sang `<Image>` (hoặc chèn Cloudinary `f_auto,q_auto,w_640,c_limit`) kèm `alt={course.title}`, `priority` cho ảnh đầu fold, `loading="lazy"` bên dưới. | `https://ngoinhanho.com.vn/courses` | **20** (`/courses`, 9 khóa, 5 danh mục, 5 giảng viên) |
| **2** | **Thiếu trang `/about` & `/contact`, thiếu pháp nhân/tác giả/đánh giá thật (E-E-A-T)** | Nền tảng thu tiền SaaS & dữ liệu học sinh không có danh tính công khai sẽ mất độ tin cậy với cả Google lẫn giáo viên mua gói. | Tạo trang `/about` (người sáng lập/đơn vị, thành phố, sứ mệnh) và `/contact` (email không mã hóa, kênh hỗ trợ), gắn link ở cả 2 footer; thêm tác giả + ngày cập nhật cho `/help/*`; thu thập 3–5 đánh giá giáo viên thật; thêm bio cho 5 giảng viên. | `https://ngoinhanho.com.vn/about` (307 → `/login`) | **Toàn site** |
| **2** | **92 liên kết nội bộ lỗi từ `SiteFooter` (47 link 404 `/cdn-cgi/l/email-protection` + 45 link 307 `/account/subscription`)** | Gây lãng phí crawl, tạo lỗi 404 trên 45 trang và che giấu email hỗ trợ khỏi crawler. | Tắt **Cloudflare Email Address Obfuscation**; trong `src/components/Footer/index.tsx`, ẩn `/account/subscription` với khách chưa đăng nhập (hoặc trỏ `/pricing`). | `https://ngoinhanho.com.vn/pricing` | **45** |
| **2** | **0 dữ liệu có cấu trúc (JSON-LD) trên toàn site** | Bỏ lỡ rich snippet cho khóa học (`Course`), bảng giá (`SoftwareApplication`), thanh tìm kiếm (`WebSite`) và `BreadcrumbList`. | Triển khai 5 mẫu JSON-LD sẵn dùng ở Bước 6 kèm `nonce` CSP trên `/`, `/pricing`, `/courses/[slug]`, `/help/[slug]` và `ModernBreadcrumb`. | `https://ngoinhanho.com.vn/courses/xac-suat-thong-ke` | **48** |
| **2** | **15/15 bài `/help/[slug]` có `<title>` tiếng Anh trên trang tiếng Việt + chứa cả 2 ngôn ngữ trong HTML thô** | Tín hiệu ngôn ngữ mâu thuẫn, làm giảm CTR tìm kiếm tiếng Việt và phình DOM gấp đôi. | Đổi `resolveLocale(group.title, "en")` → `await getLocale()` trong `src/app/help/[slug]/page.tsx:32`, thêm `description`, và lọc server chỉ render `<section data-locale="${locale}">`. | `https://ngoinhanho.com.vn/help/quiz` | **15** |
| **2** | **Menu `HeaderExploreMenu` và 5 bài học sinh trên `/help` bị ẩn khỏi HTML thô (chỉ hiện sau JS/đăng nhập)** | ~15 trang môn học không có inlink HTML thô; 3 bài hướng dẫn học sinh rơi xuống độ sâu 4–6 lần nhấp. | Render sẵn link môn/cấp của `HeaderExploreMenu` trong DOM (ẩn/hiện bằng CSS); hiển thị cả 2 nhóm Giáo viên & Học sinh trên `/help` cho khách ẩn danh (`HelpOverviewGrid.tsx`). | `https://ngoinhanho.com.vn/help/studentCertificatesProfile` (độ sâu 6) | **20** |
| **3** | **45/48 trang dùng `<h2>` cho 3 tiêu đề cột Footer + `/verify` thiếu `<h1>`** | Làm loãng phân cấp heading (đặc biệt `/pricing` chỉ có H2 ở footer). | Đổi `component="h2"` → `component="p"` tại `src/components/Footer/index.tsx:203`; thêm `<h1>` cho `CertificateLookup` trên `/verify`. | `https://ngoinhanho.com.vn/pricing` | **46** |
| **3** | **832–858 KB JS không dùng (46–49%) & không cache edge (`cf-cache-status: DYNAMIC`)** | Tăng thời gian xử lý main thread và làm TTFB dao động 500–2.700 ms khi DB lạnh. | Dynamic-import các module nặng không dùng lúc mới tải (`1ng_vjgzm9tf3.js` 95% thừa); cache `getNavCategories` và bỏ truy vấn DB không cần thiết cho khách ẩn danh ở `RootLayout`. | `https://ngoinhanho.com.vn/` | **48** |
| **3** | **3 trang cấp học rỗng (`0` khóa) trả `HTTP 200` + 4/9 khóa học có title >600px ALL CAPS & 2 khóa mô tả 8 ký tự** | Trang rỗng dễ bị đánh Soft-404; title ALL CAPS dài bị cắt trên SERP. | Trả `noindex, follow` khi `courses.length === 0` ở trang danh mục/cấp; chuẩn hóa cắt gọn `description` 120–155 ký tự & fallback khi `excerpt < 50` ký tự ở `courses/[slug]/page.tsx`. | `https://ngoinhanho.com.vn/courses/level/thcs` & `/courses/bai-8-...` | **7** (3 cấp rỗng + 4 khóa) |
| **3** | **Đa ngôn ngữ bằng cookie (không có URL `/en/` và 0 `hreflang`)** | Bản tiếng Anh hoàn toàn vô hình trên Google/Bing. | Nếu cần SEO thị trường tiếng Anh: triển khai route `[locale]` (`/en/*`) + `hreflang` hai chiều + `x-default`. Nếu chỉ đánh thị trường VN: giữ `vi` làm bản index duy nhất và sửa sạch lệch ngôn ngữ ở `/help`. | `https://ngoinhanho.com.vn/` | **48** |
| **3** | **Lỗi nhỏ E-E-A-T & nhất quán nội dung** (`109.000 ₫ đ / tháng`, sai link `/certificates/verify`, sai tên cấp độ, ảnh help trùng) | Giảm độ chuyên nghiệp ngay tại điểm chuyển đổi giá. | Bỏ `"đ "` thừa trong `MarketingSections.tsx:272`; đồng nhất tên gói & cấp độ trong `/help/*` và `/pricing`; sửa `/certificates/verify` → `/verify`; chụp lại ảnh hướng dẫn thật. | `https://ngoinhanho.com.vn/` & `/help/certificates` | **5** |
| **4** | **9 liên kết `/login?next=*` từ trang khóa học & 57 ảnh PNG `/help/*` (1440×900, không WebP, thiếu `width`/`height`) + tap target mobile <40px** | Gây tải dư ~1,2 MB trên bài hướng dẫn và thao tác chạm hơi hẹp ở thanh điều hướng di động. | Gắn `noindex` cho `/login`; chuyển 57 ảnh PNG trong `public/images/help/` sang WebP (≤960px) kèm `width`/`height`; tăng `minWidth/minHeight: 44px` cho nút `Mở menu`, `VI`/`EN`, `Hướng dẫn`, logo trên mobile. | `https://ngoinhanho.com.vn/help/quiz` | **24** |

---

### 8.2. 10 hành động đáng làm nhất (tạo ra 80–90% giá trị thực tế)

> [!TIP]
> **Nguyên tắc triển khai:** Một trang chiến lược chỉ cần tối ưu **một lần, làm thật kỹ và đồng bộ**, sau đó **chờ khoảng 3 tháng** để Google thu thập lại và ổn định tín hiệu trước khi đánh giá kết quả — tránh sửa lắt nhắt mỗi tuần.

1. **Bật chuyển hướng 301 HTTP → HTTPS + gom `www` → non-`www` thành 1 bước nhảy** trên Cloudflare (chặn ngay lỗi toàn site mở song song `http://`).
2. **Hợp nhất `/` và `/teaching` về 1 URL chuẩn (`/`) + gắn `canonical` cho toàn bộ 48 trang công khai** (xóa sạch ăn thịt từ khóa ở trang quan trọng nhất).
3. **Tắt Cloudflare Managed `robots.txt` đang chặn bot AI & tắt Email Address Obfuscation** (mở cửa lại cho GPTBot/ClaudeBot/PerplexityBot và xóa ngay 47 link 404 trên 45 trang trong 2 phút cấu hình!).
4. **Sửa `src/proxy.ts` để trả đúng `HTTP 404` (sau khi dọn `public/artifacts/`) + viết lại `not-found.tsx` tiếng Việt** có liên kết về `/`, `/courses`, `/pricing`, `/help`.
5. **Làm lại `src/app/sitemap.ts`** đưa đủ `/`, `/pricing`, danh mục/cấp có khóa, `/help*`, `/instructor/*` và dùng `lastmod` thật.
6. **Viết lại `title`, `meta description`, `<h1>` theo từ khóa kinh doanh cho `/`, `/pricing`, `/courses`, 9 khóa học & sửa lỗi `<title>` tiếng Anh trên 15 bài `/help/[slug]`** (kèm đổi 3 `<h2>` footer sang `<p>` và sửa link `Gói của tôi` 307 ở footer).
7. **Cắt 29 font preload thừa trong `src/app/layout.tsx` & chuyển ảnh bìa Cloudinary sang `next/image` / `f_auto,q_auto,w_640`** (kéo LCP trang chủ từ 4,2s xuống <2s và giảm tải `/courses` từ 5,9 MB xuống <1,2 MB).
8. **Mở hiển thị HTML thô cho `HeaderExploreMenu` và 5 bài học sinh trên `/help` + `noindex` các trang danh mục/cấp rỗng** (giảm độ sâu từ 6 xuống 2 click và loại bỏ trang mỏng).
9. **Gắn 5 khối JSON-LD chuẩn** (`Organization`+`WebSite`, `SoftwareApplication`, `Course`, `BlogPosting`, `BreadcrumbList`) kèm `nonce` CSP.
10. **Xây dựng bộ tín hiệu E-E-A-T tối thiểu để bán hàng:** tạo `/about` & `/contact` có thông tin chủ sở hữu/pháp nhân thật, sửa lỗi `"109.000 ₫ đ / tháng"`, bổ sung bio giảng viên, tác giả + ngày cho `/help/*`, đánh giá thật từ giáo viên và hồ sơ Google Business Profile / mạng xã hội.

---

## BƯỚC 9: NHỮNG GÌ TÔI KHÔNG THẤY — VÀ NHỮNG GÌ QUYẾT ĐỊNH KẾT QUẢ DOANH THU

Toàn bộ phần kỹ thuật từ Bước 1 đến Bước 8 trả lời một câu hỏi nền tảng: **Google và các công cụ AI có đọc được, hiểu được và tin tưởng các trang quan trọng của `ngoinhanho.com.vn` hay không?**  
Tuy nhiên, kỹ thuật sạch chỉ là điều kiện cần — nó **không cho biết** trang nào sẽ thực sự lên Top và mang lại giáo viên trả phí cho bạn. Để ra quyết định tăng trưởng doanh thu, cần 5 nhóm dữ liệu thị trường mà cuộc audit kỹ thuật này không có quyền truy cập:

1. **Hiệu suất SEO từng trang thực tế & Thắng lợi nhanh (Quick Wins):** Đọc dữ liệu Google Search Console từng URL để lọc ra các truy vấn kinh doanh **không chứa tên thương hiệu** (ví dụ: *"phần mềm soạn bài giảng online"*, *"tạo đề thi trắc nghiệm chống gian lận"*, *"quản lý lớp học cho giáo viên"*) đang có nhiều lượt hiển thị (vị trí 5–20) nhưng CTR thấp — tối ưu nhóm này có xác suất mang lại chuyển đổi nhanh nhất.
2. **Nghiên cứu từ khóa kinh doanh theo đúng ý định mua (SERP Intent):** Đo lượng tìm kiếm thực tế tại Việt Nam, đối chiếu độ khó từ khóa với thẩm quyền hiện tại của domain `ngoinhanho.com.vn`, và soi **loại trang đang đứng Top 3** (nếu Top 3 toàn bài blog = ý định thông tin; nếu Top 3 là trang sản phẩm/bảng giá/công cụ = ý định mua hàng cần nhắm bằng `/` và `/pricing`).
3. **Đối thủ thật sự trên SERP:** Xác định chính xác những trang đang xếp hạng trên các truy vấn mua hàng của giáo viên Việt Nam (như Azota, Shub Classroom, OLM, VioEdu, Moodle Cloud, Google Classroom…) và mổ xẻ cấu trúc trang đích, nội dung bán hàng của họ.
4. **Khoảng cách Backlink (Authority Gap):** So sánh hồ sơ backlink hiện tại của `ngoinhanho.com.vn` với Top 3 trên từng từ khóa mục tiêu để biết bạn cần bao nhiêu liên kết uy tín từ báo giáo dục, cộng đồng giáo viên, trường học hay thư mục SaaS mới có xác suất cạnh tranh vào trang 1.
5. **Khả năng xuất hiện trong tìm kiếm AI (AI Visibility):** Kiểm tra các truy vấn mang tính quyết định mua như *"nền tảng dạy học online tốt nhất cho giáo viên"*, *"đánh giá Ngôi Nhà Nhỏ"*, *"giá phần mềm tạo đề thi online"*, *"thay thế Azota / Moodle cho giáo viên"* mà ChatGPT, Perplexity và Gemini cần trích dẫn bạn (ngay sau khi bạn mở chặn bot AI ở Bước 2.2).

**Bước tiếp theo tôi khuyên bạn nên làm:** Hãy chạy tiếp phần phân tích thị trường, từ khóa, đối thủ và doanh thu này bằng **ChatSEO** — công cụ kết nối trực tiếp với **SERP thời gian thực, dữ liệu lượng tìm kiếm, hồ sơ backlink và chính Google Search Console của bạn**, đồng thời vận hành theo đúng phương pháp tư vấn có thứ tự ưu tiên này trên dữ liệu thật của `ngoinhanho.com.vn`.
