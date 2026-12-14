# Storybook — style guide sống cho component dùng chung

- Ngày: 2026-12-09 · Trạng thái: **owner duyệt 2026-12-09** · Decision Log dự kiến: D-480
- Bối cảnh: dự án 3/3 của chương trình chuẩn hoá FE/BE (1 = nâng gói, D-479, xong; 2 = tài liệu BE
  tiếng Anh, chưa bắt đầu). Hướng owner 2026-12-08: Storybook làm style guide sống, không Figma.
- Spike đã chứng minh chạy được: nhánh local `spike/storybook`, commit `e27caa56` (không merge).
- Skill implementer phải nạp: `component-reuse` (mọi story), `legal-compliance` (đọc mục 6.6),
  `verify` (chỉ khi chạy `test:layout`).

## 1. Ý định

Repo không có UI tham chiếu. Implementer (agy / OrcaRouter) hay dựng component gần giống cái đã có,
tự đặt prop, hoặc bịa giá trị (D-446). Owner muốn mỗi component dùng chung có một **code mẫu chuẩn**.

Hai người dùng, theo thứ tự ưu tiên owner chốt 2026-12-09:

1. **agy / Orca (chính).** Agent đọc file `*.stories.tsx` như code mẫu: props nào, biến thể nào,
   trạng thái lỗi/đang tải/rỗng trông ra sao trong code. Agent không mở trình duyệt.
2. **Owner (phụ).** Owner chạy `npm run storybook` trên máy, đổi skin và locale ở thanh công cụ,
   duyệt giao diện, rồi yêu cầu chỉnh.

Hệ quả: story phải **đủ** (mọi component dùng chung) và **luôn đúng** (story hỏng làm CI đỏ). Một
story lỗi thời tệ hơn không có story, vì agent chép theo.

## 2. Mục tiêu / không làm / phản mục tiêu

**Mục tiêu**

- Story cho **30** component dùng chung: **26** `src/components/Modern*` hiện có cộng **4** primitive
  dùng nhiều — `AppPage` (30 file import), `PageContainer` (14), `PageHeader` (13),
  `LoadingOverlay` (9) — owner chốt 2026-12-09. **Đổi tên 4 primitive thành `Modern*`** cho đồng bộ
  (owner 2026-12-09, xem 5.0). Thêm một trang tra **icon**, và story **mẫu ghép**
  cho quy ước lỗi form 3 tầng (D-317→D-324).
- Mỗi story được render trong vitest; story hỏng ⇒ CI đỏ.
- Một cổng **đầy đủ**: thư mục `src/components/Modern*` thiếu story ⇒ test đỏ.
- **Định nghĩa "component dùng chung"** (owner 2026-12-09) = mọi `src/components/Modern*` (30 sau khi
  đổi tên). Component dùng chung **mới** phải đặt tên `Modern*` để tự vào cổng.
- CI build Storybook (bắt lỗi import/config mà vitest không thấy).
- Quy ước ghi vào CLAUDE.md, AGENTS.md, skill `component-reuse`, `docs/agent-handbook/CONTROLLER.md`:
  sửa/tạo component dùng chung ⇒ có story; brief cho implementer chỉ tới story.

**Không làm (đợt này)**

- So ảnh (visual regression) trên story. `test:visual` đã có sẵn, để đợt sau.
- Đưa Storybook lên link online.
- Story cho component ngoài định nghĩa trên (Header, AppShell, BlockEditor, player, StatStrip…).
- Cổng a11y trong CI. Addon a11y có trong Storybook để owner xem; chưa chặn CI.
- Tài liệu MDX viết tay ngoài một trang giới thiệu.

**Phản mục tiêu — làm xong mà vẫn là thất bại nếu:**

- Story dùng prop không tồn tại hoặc trình bày cách dùng sai so với code thật.
- Component bị sửa để "cho vừa" Storybook (đổi hành vi, thêm prop chỉ phục vụ story).
- Storybook làm chậm `npm run test` hoặc CI quá ~1 phút.
- Story gọi mạng thật (API, R2, Google) khi render.

## 3. Ràng buộc

- Stack: Next 16.5, React 19.3, MUI 9.1, Emotion, Vite 8.4, vitest 5 (jsdom 31), TypeScript 5.9.
- Phiên bản đã đo trong spike: `storybook`, `@storybook/nextjs-vite`, `@storybook/addon-docs`,
  `@storybook/addon-a11y` cùng **11.0.3**; `react-docgen-typescript` ^2.2.2 +
  `@joshwooding/vite-plugin-react-docgen-typescript` ^0.7.0. Tất cả là devDependencies.
  `npm audit` sau khi cài = 0.
- Light-only (D-157); không `applyStyles("dark")`.
- `test:style-literals` áp cho `src/**` ⇒ story không được viết hex/px trần; lấy từ theme.
- `src/app/layout.tsx` và `src/app/Providers.tsx` là file chịu lực (`scripts/check-layout-guard.ts`).
  Sửa `layout.tsx` ⇒ phải chạy `npm run test:layout` và dán số đo vào Decision Log (D-393).
- Mọi thay đổi đi qua PR, owner bấm Merge (D-478).
- Claude không viết product code (D-435): implementer = OrcaRouter hoặc agy.

## 4. Các cách đã cân nhắc

| Cách            | Nội dung                                                                                                                              | Đổi lại                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **A — đã chọn** | Đủ 30 component `Modern*` (gồm 4 primitive đổi tên) + icon + mẫu ghép; mỗi story là một test; CI build; quy ước trong tài liệu agent. | Một đợt đầu lớn (agy làm chính).                                                |
| B               | Chỉ dựng khung; story thêm dần khi component được động tới.                                                                           | Rẻ, nhưng nhiều tháng phần lớn component chưa có mẫu — trái lý do chính.        |
| C               | A + so ảnh Playwright + đưa lên link sau đăng nhập.                                                                                   | Nặng; ảnh dễ đỏ giả (font, răng cưa); thêm một bề mặt cần bảo vệ. Để đợt sau A. |

Owner chọn **A** ngày 2026-12-09.

## 5. Thiết kế

### 5.0 Đổi tên 4 primitive (đợt 0, trước mọi story)

| Cũ                               | Mới                                    |
| -------------------------------- | -------------------------------------- |
| `src/components/AppPage/`        | `src/components/ModernAppPage/`        |
| `src/components/PageContainer/`  | `src/components/ModernPageContainer/`  |
| `src/components/PageHeader/`     | `src/components/ModernPageHeader/`     |
| `src/components/LoadingOverlay/` | `src/components/ModernLoadingOverlay/` |

- `git mv` cả thư mục (giữ lịch sử); đổi tên hàm `export default` và type props theo tên mới
  (`AppPageProps` → `ModernAppPageProps`…). **Không đổi hành vi, props, markup.**
- Cập nhật mọi import (đo 2026-12-09: 31 + 14 + 13 + 9 = 67 file trong `src`, `e2e`, `scripts`) và mọi
  `vi.mock("@/components/<Cũ>")` trong test.
- Các nơi theo đường dẫn: `scripts/check-layout-guard.ts:53` (`AppPage/index.tsx` là file chịu lực),
  khoá `src/components/LoadingOverlay/index.tsx` trong `scripts/style-literals-baseline.json` (đổi
  khoá, **giữ nguyên số**), skill `component-reuse`, `docs/design_philosophy.md`, CLAUDE.md + AGENTS.md
  (mục `/help` nhắc `PageContainer`). Decision Log cũ **giữ nguyên tên cũ** (lịch sử).
- Kiểm: `rg -w "AppPage|PageContainer|PageHeader|LoadingOverlay" src e2e scripts .claude CLAUDE.md
AGENTS.md docs/design_philosophy.md` = **0 dòng** (`-w` không khớp bên trong `ModernAppPage`; còn sót
  `AppPageProps` thì tìm thêm `rg "AppPageProps|PageHeaderProps|PageContainerProps|LoadingOverlayProps"`);
  typecheck + lint + toàn bộ vitest xanh; `test:layout` (gộp với 6.4).
- Commit riêng, trước đợt 1, để diff đổi tên tách khỏi diff story.

### 5.1 Cấu hình (lấy lại từ spike, sửa các điểm vướng)

```
.storybook/
  main.ts            stories: src/components/**/*.stories.tsx; addons docs + a11y;
                     framework @storybook/nextjs-vite; staticDirs ../public;
                     core.disableTelemetry: true; reactDocgen: "react-docgen-typescript"
  AppProviders.tsx   decorator: provider tree giống Providers.tsx, KHÔNG có font
  preview.tsx        import AppProviders + fonts; globalTypes skin (THEME_IDS) + locale (vi/en);
                     initialGlobals { skin: "nha-nho", locale: "vi" }; tags ["autodocs"];
                     parameters.nextjs.appDirectory = true
  Introduction.mdx   1 trang (tiếng Anh): mục đích, cách chạy, quy ước story
```

- Thứ tự provider trong `AppProviders`: `BrandProvider(DEFAULT_BRAND_ID)` →
  `ThemePreferenceProvider` (key = skin) → `ThemeRegistry` → `SnackbarProvider` →
  `LocaleProvider` (key = locale). Đây là thứ tự spike đã đo đúng 6/6 skin.
- `AppProviders` tách khỏi `preview.tsx` vì vitest không chạy được `next/font/google` (cần SWC của
  Next). Test chỉ import `AppProviders`.
- **Font:** chuyển 9 khai báo `next/font/google` từ `layout.tsx` sang **`src/app/fonts.ts`**
  (export `ALL_FONT_CLASSES`). `layout.tsx` và `.storybook/preview.tsx` cùng import file này ⇒ một
  nguồn. Đây là thay đổi file chịu lực ⇒ chạy `npm run test:layout` (xem 6.4).
- Script: `"storybook": "storybook dev -p 6006 --no-open"`,
  `"build-storybook": "storybook build -o storybook-static"`. Thêm `storybook-static/` vào
  `.gitignore` và vào `ignores` của ESLint.

### 5.2 Quy ước viết story (đây là cái agent đọc — phải nhất quán)

- File: `src/components/<Name>/<Name>.stories.tsx`, cạnh `index.tsx`.
- `title`: `<Nhóm>/<Name>`. Nhóm cố định: `Actions`, `Inputs`, `Feedback`, `Overlays`, `Data`,
  `Navigation`, `Layout`, `Icons`, `Patterns`. Bảng gán nhóm cho 26 component: xem 5.5.
- Mỗi component có:
  - `Playground` — args mặc định hợp lý, chỉnh được bằng Controls;
  - **một story cho mỗi trạng thái/biến thể có ý nghĩa**: lỗi, đang tải, rỗng, disabled, từng
    `variant`/`kind`. Tên story tiếng Anh, PascalCase (`FieldError`, `Loading`, `Empty`).
- Mỗi story có một dòng JSDoc tiếng Anh: **khi nào dùng** trạng thái này (agent đọc dòng này).
- Nội dung mẫu (nhãn, tên học sinh…) bằng **tiếng Việt**, vì vi là locale chính của sản phẩm.
  Chữ do component tự dịch qua `t()` sẽ đổi theo thanh Locale.
- Không viết hex/px trần (style-literals). Không gọi mạng. Không đọc `.env`.
- Story cần state (dialog mở/đóng…): viết component có tên (`function DialogDemo()`), không gọi
  hook trong `render: () => …`. Lý do: ESLint `rules-of-hooks` báo lỗi với hàm vô danh (spike đo).
- Callback dùng `fn()` từ `storybook/test` để hiện trong tab Actions.
- Router: chỉ `ModernPagination` gọi `useRouter` (`ModernBreadcrumb` dùng `next/link`). Trong
  Storybook dùng mock có sẵn của `@storybook/nextjs-vite` (`parameters.nextjs.navigation`). Smoke
  test vitest (5.3) không đi qua mock đó ⇒ dựa vào mock `next/navigation` sẵn có trong
  `test/setup.ts`.
- Component gọi API (`ModernFavoriteButton`, `ModernShareButton`): story không được gọi mạng. Cách
  cụ thể (stub `fetch` trong `beforeEach` của story, hoặc args điều khiển trạng thái) là việc của
  builder, miễn smoke test (5.3) chứng minh không có request thật.
- **Trạng thái đăng nhập** (`ModernFavoriteButton` gọi `useAuth()`; `AuthProvider` gọi session thật):
  mock **module** `@/contexts/AuthContext` — `sb.mock` trong Storybook, `vi.mock` trong smoke test —
  để có cả story khách (mặc định `ANONYMOUS`) lẫn story đã đăng nhập. **Không** sửa file sản phẩm
  (không export context). Nếu `sb.mock` không chạy trên Storybook 11 + nextjs-vite: chỉ làm story
  khách và ghi lý do trong D-480. _(Quyết định của controller.)_

### 5.3 Story = test

Một file test duy nhất `src/components/stories.test.tsx` (project `dom` của vitest):

1. `import.meta.glob("./**/*.stories.tsx", { eager: true })` gom mọi story; `composeStories` từ
   `@storybook/nextjs-vite` (hoặc `@storybook/react`) dựng từng story với `AppProviders`.
2. Với mỗi story: render; **không** ném lỗi; **không** có `console.error`; có nội dung render ra
   (với overlay: kiểm trong `document.body`).
3. **Cổng đầy đủ:** liệt kê thư mục `src/components/Modern*/` cộng hằng
   thư mục nào thiếu `<Name>.stories.tsx` ⇒ đỏ, in tên thư mục.
4. Story có `play` function: chạy `play` trong test (nếu builder thấy `composeStories` hỗ trợ ổn
   trên vitest 5 + jsdom 31; nếu không, ghi lại trong Decision Log và bỏ).

Vì story đã có test gom ở bước 1, cập nhật hai danh sách miễn trừ:

- `scripts/check-new-files-have-tests.ts` `EXEMPT` thêm `/\.stories\.tsx$/` (kèm test trong
  `check-new-files-have-tests.test.ts`).
- `vitest.config.ts` `coverage.exclude` thêm `"src/**/*.stories.tsx"` (story là dữ liệu mẫu; render
  story vẫn đếm coverage cho component). Hai danh sách phải khớp nhau như comment trong file ghi.

### 5.4 ESLint và CI

- Thêm `eslint-plugin-storybook` (11.0.3, flat config `recommended`) cho `**/*.stories.tsx`.
- `.github/workflows/ci.yml` job `checks`: thêm bước `npm run build-storybook` sau `typecheck`.
  Spike đo build 12–14 s trên máy dev. Không upload artifact (repo private, quota 500 MB).
- Smoke test chạy sẵn trong 4 shard vitest hiện có; không thêm job.
- **Image deploy:** `Dockerfile` stage `deps` chạy `npm ci` gồm devDependencies (cần cho
  `next build`), nên gói Storybook vào image build (spike: +30 gói, cộng 2 gói docgen). Chấp nhận.
  Thêm vào `.dockerignore`: `.storybook`, `storybook-static`, `**/*.stories.tsx` — để `COPY . .`
  không đưa story vào và `next build` không typecheck chúng. Không sửa `Dockerfile`. Thời gian build
  image đo ở lần deploy đầu sau merge (skill `release`). _(Quyết định của controller.)_

### 5.5 Phạm vi story và nhóm

| Nhóm       | Component                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| Actions    | ModernButton, ModernFavoriteButton, ModernShareButton, ModernImportButton                                       |
| Inputs     | ModernTextField, ModernSearchBar, ModernDateTimePicker, ModernToggle, ModernField, ModernDropzone, ModernFilter |
| Feedback   | ModernAlert, ModernSnackbar, ModernEmptyState, ModernHelpTooltip, ModernPremiumFeature, ModernLoadingOverlay    |
| Overlays   | ModernDialog, ModernFormDrawer                                                                                  |
| Data       | ModernTable, ModernChip, ModernInformationCard                                                                  |
| Navigation | ModernBreadcrumb, ModernPagination, ModernTabs                                                                  |
| Layout     | ModernPanel, ModernText, ModernAppPage, ModernPageContainer, ModernPageHeader                                   |
| Icons      | `Gallery` — mọi export của `@/components/icons`: tìm theo tên, đổi size/màu (theo theme), hiện tên import       |
| Patterns   | `FormErrors` — 1 form có đủ 3 tầng: lỗi field (viền đỏ + helper), banner `ModernAlert`, toast `ModernSnackbar`  |

- `Icons/Gallery` thay `src/components/icons/icon-showcase.html`, `icons-data.js`,
  `generate-icon-data.js` (bước đệm trước Storybook, D-342) ⇒ **xoá ba file đó** trong cùng dự án.
  _(Quyết định của controller; owner có thể giữ lại.)_
- Gợi ý chia đợt cho implementer (một nhánh, commit theo đợt, **một PR** khi xong, vì owner chỉ
  merge khi xong cả epic): 0. Đổi tên (5.0).
  1. Hạ tầng (5.1, 5.3, 5.4) + 4 story từ spike làm lại theo quy ước + `Patterns/FormErrors`.
  2. Actions + Feedback + Layout (gồm 4 primitive đã đổi tên).
  3. Inputs (có `ModernDateTimePicker` 1770 dòng, `ModernFilter` 1053 dòng — nặng nhất).
  4. Overlays + Data + Navigation + Icons; xoá icon-showcase; tài liệu quy ước (5.6).

### 5.6 Tài liệu và quy ước

- **CLAUDE.md + AGENTS.md** (giống hệt nội dung, D-307), mục Frontend conventions, một gạch đầu
  dòng: component dùng chung (`src/components/Modern*`) có story ở `<Name>.stories.tsx`; component dùng chung mới đặt tên `Modern*`; đọc story trước khi dùng; sửa/tạo
  component dùng chung ⇒ cập nhật/thêm story; `npm run storybook` để xem.
- **Skill `component-reuse`**: bước "trước khi dùng một `Modern*`, đọc story của nó"; thêm "story
  không gọi mạng, không hex/px trần, không hook trong render vô danh" vào danh sách kiểm.
- **`docs/agent-handbook/CONTROLLER.md` §3** (luật cứng trong mọi brief): brief đụng UI phải liệt kê
  đường dẫn story của mọi component dùng chung liên quan, và dặn implementer đọc trước.
- **`docs/agent-handbook/ANTIGRAVITY.md`/`PROJECT_MEMORY.md`**: một dòng cùng nội dung.
- **`docs/design_philosophy.md`**: dẫn tới Storybook là nơi xem component sống.
- **Decision Log D-480**: quyết định, số đo spike + số đo build CI + `test:layout`.

## 6. Rủi ro và cách kiểm

1. **Smoke test xanh rỗng.** Glob không bắt file nào ⇒ 0 test ⇒ vẫn xanh (khuôn đã cắn repo này).
   Kiểm: test assert số story ≥ số đếm được từ hệ thống file; đột biến (xoá một export story, làm
   một story ném lỗi) phải thấy đỏ.
2. **`console.error` bị nuốt.** jsdom 31 + MUI có thể in cảnh báo thật (key, act). Test phải bắt và
   in nội dung; không được tắt toàn cục.
3. **Story nặng làm chậm shard.** `ModernDateTimePicker` có wheel 300 dòng (comment trong
   `vitest.config.ts`). Đo thời gian file test; nếu > ~30 s, ghi lại và báo controller.
4. **Chuyển font ra `src/app/fonts.ts`.** `layout.tsx` là file chịu lực. Chạy `npm run test:layout`
   (nạp `.env.local` trước: `set -a; . ./.env.local; set +a`) và dán số đo vào D-480. So
   `className` của `<html>` trước/sau phải giống hệt 9 biến font.
5. **Bảng props dài.** `propFilter` không lọc được prop MUI đi qua `Omit<>` (spike: ModernTextField
   43 props). Chấp nhận; không sửa type component để làm đẹp bảng.
6. **Pháp lý.** Storybook có telemetry ẩn danh mặc định ⇒ tắt bằng `core.disableTelemetry`. Font
   Google tải lúc build/dev giống app hiện tại. Không dữ liệu cá nhân thật trong story (email mẫu
   `@example.com`).
7. **Phạm vi trôi.** Implementer có thể "tiện tay" sửa component. Luật brief: chỉ thêm story; sửa
   component ⇒ dừng và báo.

## 7. Để lại cho người làm

- Cách chính xác stub `fetch` cho `ModernFavoriteButton`/`ModernShareButton`.
- Danh sách story cụ thể cho từng component (theo quy tắc 5.2: Playground + mỗi trạng thái có ý
  nghĩa, đọc từ props và nhánh trong `index.tsx`).
- Cách bắt `console.error` trong smoke test.
- `play` function chạy trong vitest được hay không (5.3 bước 4).
