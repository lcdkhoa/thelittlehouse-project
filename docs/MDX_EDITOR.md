# MDX Editor — Technical Documentation

> **Version:** 1.1.0
> **Last Updated:** 2026-06-22
> **Author:** lcdkhoa (with Claude Code)
> **Scope:** Kiến trúc, state management và performance của MDX Editor cho module **Learning**. Ghi lại (a) công việc đã thực hiện — UI revamp + 2 vòng tối ưu render, và (b) kiến trúc External Store (Phase 3) **đã triển khai** để chống tràn bộ nhớ và đạt input latency ổn định trên document lớn.

> **Cập nhật 2026-06-22:**
>
> - Editor giờ chỉ phục vụ module **Learning** (Blogs/Tools đã gỡ; prop `type` vẫn giữ union `"learning" | "blogs"` để mở rộng về sau).
> - Theme đồng bộ với **Lumen Design System** (xem `docs/design_philosophy.md`): accent indigo `#4F46E5` trùng `palette.primary`, surface theo neutral ramp Lumen.
> - **Phase 3 (External Store) đã triển khai.** §3 mô tả trạng thái _trước_ Phase 3 để đối chiếu; §6 mô tả kiến trúc _hiện hành_.

---

## Table of Contents

1. [Overview & Scope](#1-overview--scope)
2. [Kiến trúc hiện tại](#2-kiến-trúc-hiện-tại)
   - [Component map](#21-component-map)
   - [File structure](#22-file-structure)
   - [Design tokens & theme](#23-design-tokens--theme)
3. [Data flow & State management (hiện tại)](#3-data-flow--state-management-hiện-tại)
4. [Performance work log](#4-performance-work-log)
   - [4.1 UI/UX revamp (Ink & Mist sync)](#41-uiux-revamp-ink--mist-sync)
   - [4.2 Round 1 — CodeMirror reconfiguration fix](#42-round-1--codemirror-reconfiguration-fix)
   - [4.3 Round 2 — Render isolation](#43-round-2--render-isolation)
   - [4.4 Triệu chứng & kết quả](#44-triệu-chứng--kết-quả)
5. [Known limitations & memory considerations](#5-known-limitations--memory-considerations)
6. [External Store Architecture (Phase 3)](#6-external-store-architecture-phase-3)
   - [6.1 Goals & non-goals](#61-goals--non-goals)
   - [6.2 Target architecture](#62-target-architecture)
   - [6.3 Module mới](#63-module-mới)
   - [6.4 Thay đổi component](#64-thay-đổi-component)
   - [6.5 Edit-mode load & chống echo](#65-edit-mode-load--chống-echo)
   - [6.6 Memory management](#66-memory-management)
   - [6.7 SSR / Next.js considerations](#67-ssr--nextjs-considerations)
   - [6.8 Migration steps](#68-migration-steps)
   - [6.9 Risks & mitigations](#69-risks--mitigations)
   - [6.10 Testing & verification](#610-testing--verification)
7. [Appendix](#7-appendix)

---

## 1. Overview & Scope

MDX Editor là shell soạn thảo MDX của module **Learning** (vốn thiết kế dùng chung Learning/Blogs; sau khi gỡ Blogs thì chỉ còn Learning sử dụng). Nó cung cấp:

- **Frontmatter form** (metadata): title, slug, excerpt, date, author, tags, category, coverImage, readTime, featured.
- **Toolbar** định dạng: bold/italic/code, heading, list, alignment, callout, quote, divider, chèn ảnh/video.
- **Editor canvas**: CodeMirror 6 với markdown highlighting (theme tuỳ biến, đồng bộ Lumen).
- **Live preview**: serialize MDX qua `/api/mdx/preview` rồi render bằng `next-mdx-remote`.
- **Export**: build frontmatter + upload `.mdx` lên R2, sync metadata vào DB.

Tài liệu này tập trung vào **kiến trúc và performance** của editor, không đi sâu vào backend R2/DB (xem các API route tương ứng).

Engine: **`@uiw/react-codemirror`** (wrapper React của CodeMirror 6). Đây là editor engine production-grade — các vấn đề lag đã gặp **không** đến từ engine mà đến từ cách React tích hợp với nó (chi tiết ở §4).

---

## 2. Kiến trúc hiện tại

### 2.1 Component map

```
MDXEditor (shell, sở hữu state: content, metadata, viewMode, modal flags)
│
├── EditorHeader ............... brand · stats pills · ViewModeToggle · metadata btn · saveSlot
│   ├── ViewModeToggle ......... segmented control: editor / split / preview   [memo]
│   └── (saveSlot) EditorSave  nút Create/Save + Snackbar                      [memo]
│
├── EditorToolbar .............. clustered formatting toolbar (~14 tooltip + menu) [memo]
│
├── EditorCanvas ............... CodeMirror 6 surface, forwardRef(insertText)      [memo]
│
├── EditorPreview .............. debounce 500ms → /api/mdx/preview → MDXRemote
│
├── MetadataDrawer ............. right slide-over
│   └── EditorMetadata ......... frontmatter form (grouped sections)
│
├── EditorImageInsert .......... modal upload/URL ảnh (dùng lại cho cover picker)
└── EditorVideoInsert .......... modal nhúng video
```

`[memo]` = component được bọc `React.memo` ở Round 2 (xem §4.3).

### 2.2 File structure

```
src/components/MdxEditor/
├── MDXEditor.tsx            # Shell + orchestration (bọc ContentStoreProvider)
├── contentStoreContext.tsx  # Provider + useContentStore       (Phase 3)
├── EditorHeader.tsx         # Top bar (brand · stats · viewmode · metadata · save)
├── ViewModeToggle.tsx       # Segmented control: editor / split / preview
├── EditorToolbar.tsx        # Clustered formatting toolbar
├── EditorCanvas.tsx         # CodeMirror wrapper (uncontrolled — Phase 3)
├── EditorPreview.tsx        # Live MDX preview (debounced, skip-if-unchanged)
├── EditorStats.tsx          # Word/char count leaf — subscribe store (Phase 3)
├── EditorMetadata.tsx       # Frontmatter form
├── MetadataDrawer.tsx       # Right slide-over wrapper
├── EditorSave.tsx           # Save/publish (đọc store.get() khi click)
├── EditorImageInsert.tsx    # Modal upload/URL ảnh (dùng lại cho cover picker)
├── EditorVideoInsert.tsx    # Modal nhúng video
├── stores/
│   └── contentStore.ts      # External store factory           (Phase 3)
├── hooks/
│   └── useContent.ts        # useContentSnapshot / useDebouncedContent (Phase 3)
├── utils/
│   ├── editorTokens.ts      # Design tokens — accent + surface (đồng bộ Lumen)
│   ├── codemirrorTheme.ts   # CM theme builder (Lumen-aligned)
│   └── readingTime.ts       # Ước tính thời gian đọc
└── components/
    ├── MDXAlignments.tsx
    └── ArticleVideoPlayer.tsx

src/app/learning/
├── editor/page.tsx          # Route /learning/editor
├── create/page.tsx          # Route /learning/create
└── components/LearningMdxEditor.tsx   # truyền type="learning" vào MDXEditor
```

### 2.3 Design tokens & theme

- **`utils/editorTokens.ts`** — single source of truth cho accent (indigo `#4F46E5` / dark `#A5B4FC`, trùng `palette.primary` + `ActionButton` + `ModernDialog`) và surface (đồng bộ **neutral ramp Lumen**: light `#F7F8FC` / `#EEF0F8` / `#E2E5F1`; dark `#0F1020` / `#21243C` / `#2C3052`). Selector `edt(theme)` trả về token bag theo `palette.mode`. Hệ thiết kế tổng thể: `docs/design_philosophy.md`.
- **`utils/codemirrorTheme.ts`** — theme CodeMirror tuỳ biến (`inkMistEditorTheme(mode)` — giữ tên hàm cũ; màu đã căn lại theo surface Lumen) thay thế `oneDark`, dựng bằng `EditorView.theme` + `HighlightStyle` (chỉ dùng primitive `@codemirror/*` + `@lezer/highlight`, không thêm dependency). Cả hai theme light/dark được **memo ở module scope** (`lightExt`, `darkExt`) nên identity ổn định — yếu tố then chốt cho §4.2.

---

## 3. Data flow & State management (hiện tại)

> ⚠️ **Lưu ý:** phần này mô tả trạng thái **trước Phase 3** (content nằm trong state của `MDXEditor` + `contentRef`). Kiến trúc **hiện hành** đã chuyển sang External Store — xem §6. Giữ lại đây để đối chiếu lịch sử tối ưu.

```
                    ┌──────────────────────────────────────────┐
   keystroke  ───►  │ CodeMirror onChange                       │
                    └──────────────────────────────────────────┘
                                     │
                                     ▼
                    handleContentChange(value)
                       ├─ contentRef.current = value   (sync, no render)
                       └─ setContent(value)            (React state)
                                     │
                    ┌────────────────┴─────────────────┐
                    ▼                                   ▼
            content (urgent)                 deferredContent = useDeferredValue(content)
                    │                                   │
                    ▼                          ┌─────────┴──────────┐
            EditorCanvas value=content         ▼                    ▼
            (memo; CM doc == value → no echo)  word/char count      EditorPreview
                                               (useMemo)            (debounce 500ms → API)

   Save click  ───► EditorSave.getContent()  ── đọc contentRef.current (không subscribe)
```

**Đặc điểm hiện tại (sau Round 2):**

- `content` nằm trong state của `MDXEditor` → **mỗi keystroke vẫn re-render `MDXEditor`** (và `EditorHeader` shell), nhưng các nhánh nặng (`EditorToolbar`, `EditorSave`, `ViewModeToggle`, `EditorCanvas`) đều bail nhờ `memo` + props ổn định.
- `contentRef` giữ bản sao đồng bộ để Save đọc mà không cần subscribe content.
- `useDeferredValue` đẩy preview + count xuống ưu tiên thấp.

Đây là trạng thái "đủ mượt cho document thường". Phần còn lại (`MDXEditor` tự re-render + bản sao chuỗi) là mục tiêu của Phase 3.

---

## 4. Performance work log

### 4.1 UI/UX revamp (Ink & Mist sync)

**Phase 1** (đã hoàn thành). Mục tiêu: layout premium + đồng bộ theme.

- Tách `EditorHeader` + `ViewModeToggle` (segmented control editor/split/preview thay cho 2 toggle rời).
- Chuyển metadata vào `MetadataDrawer` (right slide-over) → trả lại toàn bộ chiều cao cho vùng viết.
- Gom toolbar thành các cluster có nền pill; heading → dropdown menu.
- **Sửa 3 điểm lệch theme:** (1) background hardcode → token Ink & Mist; (2) `oneDark` chói → `inkMistEditorTheme` sáng/tối; (3) rgba indigo rải rác → gom về `editorTokens.ts`.

### 4.2 Round 1 — CodeMirror reconfiguration fix

**Triệu chứng:** gõ một hồi text mới hiện, con trỏ khựng nặng.

**Root cause:** trong `EditorCanvas`, prop `extensions` và `basicSetup` được tạo mới **mỗi render**:

```tsx
// TRƯỚC (lỗi)
extensions={[
  markdown(),                 // dựng lại parser mỗi render
  EditorView.lineWrapping,
  inkMistEditorTheme(mode),
  EditorView.theme({ ... }),  // extension MỚI mỗi render
]}                            // array literal: identity mới mỗi render
basicSetup={{ ... }}          // object MỚI mỗi render
```

`@uiw/react-codemirror` theo dõi **reference** của `extensions`/`basicSetup`. Identity mới → **reconfigure toàn bộ `EditorView`** (parse lại, dựng lại theme & decorations). Vì keystroke → `setContent` → re-render → extensions mới → reconfigure, nên editor bị dựng lại trên **mỗi ký tự**.

**Fix:**

```tsx
// SAU (đúng)
const BASIC_SETUP: BasicSetupOptions = { /* module scope, identity cố định */ };

const extensions = useMemo<Extension[]>(
  () => [ markdown(), EditorView.lineWrapping, inkMistEditorTheme(mode), EditorView.theme({...}) ],
  [mode, minHeight]   // chỉ đổi khi theme/layout đổi
);
```

→ CodeMirror chỉ reconfigure khi `mode`/`minHeight` đổi, **không** trên keystroke. Đây là fix giải quyết phần lớn độ giật.

### 4.3 Round 2 — Render isolation

**Triệu chứng:** còn "khựng nhẹ" — do bộ đếm từ/ký tự + toolbar + nút Save vẫn re-render theo mỗi keystroke.

**Fix (memo hoá + ổn định props):**

| Thành phần       | Thay đổi                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `EditorToolbar`  | `memo`; handler `onInsertImage`/`onInsertVideo` → `useCallback` ở parent → bail khi gõ                             |
| `EditorSave`     | đọc content qua `getContent: () => string` (ref-getter ổn định) thay vì prop `content` đổi mỗi phím; `memo` → bail |
| `ViewModeToggle` | `memo` (props `value`/`onChange` ổn định khi gõ) → bail                                                            |
| `EditorCanvas`   | `memo`                                                                                                             |
| word/char count  | `useMemo` trên `deferredContent`                                                                                   |
| `MDXEditor`      | thêm `contentRef`; `useCallback` cho `getContent`, `openImageModal`, `openVideoModal`, `toggleMetadata`            |

**Kết quả:** mỗi keystroke chỉ còn re-render `MDXEditor` + header shell nhỏ; toàn bộ nhánh nặng bail.

### 4.4 Triệu chứng & kết quả

| Giai đoạn             | Hành vi khi gõ                    | Reconfigure CM           | Re-render nhánh nặng                   |
| --------------------- | --------------------------------- | ------------------------ | -------------------------------------- |
| Trước Round 1         | Khựng nặng, text trễ              | **Mỗi keystroke**        | Mỗi keystroke                          |
| Sau Round 1           | Mượt, còn gợn nhẹ                 | Không (chỉ khi đổi mode) | Mỗi keystroke                          |
| Sau Round 2           | Mượt, gợn rất nhẹ trên doc lớn    | Không                    | Bail (toolbar/save/viewmode)           |
| Sau Phase 3 (đề xuất) | Mượt tuyệt đối, ổn định theo size | Không                    | **`MDXEditor` không re-render khi gõ** |

---

## 5. Known limitations & memory considerations

Những điểm còn lại sau Round 2 — là động lực cho Phase 3:

1. **`MDXEditor` re-render mỗi keystroke.** Dù children bail, bản thân shell vẫn render → tạo element tree mới mỗi phím → **GC churn**. Trên document lớn (vài nghìn dòng) hoặc máy yếu, churn này gây gợn nhẹ và tăng áp lực bộ nhớ tạm thời.

2. **Trùng bản sao chuỗi document.** `content` (state) + `deferredContent` (bản deferred, có thể là chuỗi khác trong lúc gõ) + doc nội bộ của CodeMirror = tối đa 3 bản sao chuỗi lớn cùng tồn tại. Với doc 1MB, đây là vài MB không cần thiết.

3. **Preview serialization.** Mỗi lần idle 500ms, toàn bộ MDX được gửi lên API serialize lại. Với doc lớn, đây là tải CPU/network đáng kể; cần debounce + abort (đã có) và lý tưởng là **skip nếu nội dung không đổi**.

4. **CodeMirror history.** CM6 lưu lịch sử undo bằng **ChangeSet (delta)** — hiệu quả, không phải full-copy mỗi bước. Tuy nhiên phiên chỉnh sửa rất dài (hàng nghìn thao tác) vẫn tích luỹ. Cần cân nhắc chiến lược dọn history (optional).

5. **Inline base64 images.** Nếu user dán ảnh base64 trực tiếp vào MDX, chuỗi doc phình rất nhanh → tràn bộ nhớ + chậm serialize. Khuyến nghị **luôn dùng luồng upload R2 hiện có** (`EditorImageInsert`) thay vì nhúng data URI.

6. **Listeners/timers.** Keydown listener (Ctrl+P), preview debounce timer + AbortController — đã cleanup đúng. Phase 3 thêm store listeners → phải đảm bảo unsubscribe.

---

## 6. External Store Architecture (Phase 3)

> ✅ **Đã triển khai** (xem change log §7.4). Đây là **kiến trúc hiện hành** của editor: `contentStore.ts` + `useSyncExternalStore`, `EditorCanvas` uncontrolled (luôn mounted, ẩn bằng CSS khi đổi view), `EditorStats` là leaf duy nhất re-render khi gõ, preview debounced + skip-if-unchanged, `EditorSave` đọc store khi click. `MDXEditor` **không** re-render khi gõ. Phần dưới giữ nguyên thiết kế gốc; khác biệt thực tế so với đề xuất ban đầu ghi ở cuối §7.4.

### 6.1 Goals & non-goals

**Goals**

- `MDXEditor` **không re-render khi gõ phím** → loại bỏ GC churn, input latency ổn định bất kể kích thước doc.
- **Một nguồn sự thật duy nhất** cho text (CodeMirror doc), loại bỏ bản sao trùng trong React state.
- Các consumer (stats, preview) **subscribe có chọn lọc** và chỉ component cần thiết mới re-render.
- Giữ nguyên API ngoài (`MDXEditor` props) và hành vi save/load.

**Non-goals**

- Không đổi engine (giữ `@uiw/react-codemirror`).
- Không đổi UI/layout (Phase 1 giữ nguyên).
- Không đổi format frontmatter hay luồng R2/DB.

### 6.2 Target architecture

Áp dụng pattern chuẩn của các editor production (Lexical, TipTap, Monaco): **editor sở hữu document; React không giữ text trong state điều khiển render.** Consumer đọc qua external store với selective subscription (`useSyncExternalStore` — React 18/19).

```
                         ┌─────────────────────────────┐
   keystroke  ─────────► │ CodeMirror (uncontrolled)   │  ◄── nguồn sự thật duy nhất
                         │  onChange → store.set(v)    │
                         └──────────────┬──────────────┘
                                        │  (KHÔNG gọi setState ở MDXEditor)
                                        ▼
                         ┌─────────────────────────────┐
                         │   ContentStore (closure)    │
                         │   value + Set<listener>     │
                         │   get / set / subscribe     │
                         └──────────────┬──────────────┘
              ┌─────────────────────────┼───────────────────────────┐
              ▼                         ▼                            ▼
   useContentSnapshot         useDebouncedContent           store.get() (no sub)
   (re-render leaf nhỏ)       (debounce 400ms)              tại thời điểm Save
              │                         │                            │
              ▼                         ▼                            ▼
        EditorStats               EditorPreview                EditorSave
   (word/char, trong header)   (serialize MDX khi idle)      (Create/Save)

   MDXEditor  ─── chỉ render lúc mount + khi đổi viewMode / mở drawer / load bài.
                  KHÔNG render khi gõ.
```

### 6.3 Module mới

**`src/components/MdxEditor/stores/contentStore.ts`** — factory tạo store độc lập cho mỗi editor instance (tránh chia sẻ state giữa nhiều editor trên cùng trang):

```ts
export interface ContentStore {
  get: () => string;
  set: (next: string) => void;
  subscribe: (cb: () => void) => () => void;
}

export function createContentStore(initial: string): ContentStore {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (next === value) return; // bỏ qua no-op → không notify thừa
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb); // unsubscribe → tránh leak
    },
  };
}
```

**`src/components/MdxEditor/contentStoreContext.tsx`** — cung cấp store qua React Context:

```tsx
const Ctx = createContext<ContentStore | null>(null);

export function ContentStoreProvider({ store, children }: {...}) {
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useContentStore(): ContentStore {
  const s = useContext(Ctx);
  if (!s) throw new Error("useContentStore must be used within ContentStoreProvider");
  return s;
}
```

**`src/components/MdxEditor/hooks/useContent.ts`** — hooks subscribe:

```ts
// Re-render leaf mỗi khi content đổi (dùng cho stats — leaf rất nhẹ).
export function useContentSnapshot(store: ContentStore): string {
  return useSyncExternalStore(store.subscribe, store.get, store.get /* getServerSnapshot */);
}

// Bản debounce (dùng cho preview — tách khỏi hot path).
export function useDebouncedContent(store: ContentStore, delay = 400): string {
  const [v, setV] = useState(store.get);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onChange = () => {
      clearTimeout(t);
      t = setTimeout(() => setV(store.get()), delay);
    };
    const unsub = store.subscribe(onChange);
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, [store, delay]);
  return v;
}
```

> **Lưu ý:** `useSyncExternalStore` re-render subscriber **mỗi lần snapshot đổi** → không thể debounce bên trong nó. Vì vậy preview dùng hook `useEffect + debounce` riêng (`useDebouncedContent`), không dùng `useSyncExternalStore`.

### 6.4 Thay đổi component

**`EditorCanvas` → uncontrolled.**

- Prop mới: `externalValue` (chỉ đổi khi load bài, **không** đổi khi gõ) + `onChange`.
- `onChange` gọi `store.set(value)` (truyền từ `MDXEditor`, ổn định).
- `value={externalValue}`: do `externalValue` không đổi khi gõ, effect đồng bộ value↔doc của `@uiw` **không chạy** trên keystroke → không revert/echo. Effect chỉ chạy khi load bài (externalValue đổi) → CM reset doc đúng ý.

```tsx
<CodeMirror
  value={externalValue} // đổi chỉ khi load (mount / fetch)
  onChange={onChange} // = store.set, ổn định
  extensions={extensions} // memo (Round 1)
  basicSetup={BASIC_SETUP}
/>
```

**`EditorStats` (component mới, đặt trong header).**

- `const content = useContentSnapshot(store)` → tự subscribe.
- Tính word/char bằng `useMemo`. Là **leaf duy nhất** re-render mỗi keystroke; chi phí ~vài chục phép toán + cập nhật text node. Có thể bọc `useDeferredValue` nội bộ nếu muốn.

**`EditorPreview`.**

- Nhận `content` qua `useDebouncedContent(store)` thay vì prop.
- Thêm guard: bỏ qua serialize nếu chuỗi không đổi so với lần trước (`lastSerializedRef`).

**`EditorSave`.**

- Bỏ `getContent` prop drilling; đọc `useContentStore().get()` tại thời điểm click. Không subscribe → không bao giờ re-render khi gõ.

**`MDXEditor`.**

- Tạo store: `const store = useMemo(() => createContentStore(initialContent), [])`.
- Bọc cây bằng `<ContentStoreProvider store={store}>`.
- Bỏ `content`/`deferredContent`/`contentRef` state liên quan keystroke. Giữ `externalValue` state **chỉ** đổi khi mount + fetch.
- Edit-mode fetch: `store.set(loaded); setExternalValue(loaded);`.
- `metadata`, `viewMode`, `metadataOpen`, modal flags vẫn là state bình thường (không liên quan keystroke).

### 6.5 Edit-mode load & chống echo

Quy tắc vàng: **`externalValue` chỉ đổi khi có nguồn ngoài**, không bao giờ đổi do gõ.

```
mount        → externalValue = initialContent ; store = createContentStore(initialContent)
fetch xong   → store.set(data.content) ; setExternalValue(data.content)   // CM reset doc 1 lần
gõ phím      → store.set(v)  (externalValue GIỮ NGUYÊN → CM không reset → không echo)
```

Cần test kỹ behavior `value` của `@uiw/react-codemirror` theo version đang dùng (`latest`): xác nhận effect đồng bộ chỉ phụ thuộc `[value]` (đổi identity). Nếu version đổi hành vi, fallback là **fully uncontrolled** — chỉ set `initialState`/`value` lúc mount và dùng imperative `view.dispatch({changes})` để replace doc khi load (qua `EditorCanvasHandle.setDoc`).

### 6.6 Memory management

| Vấn đề                                          | Giải pháp Phase 3                                                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trùng bản sao chuỗi (state + deferred + CM doc) | Bỏ `content`/`deferredContent` state. Còn lại: CM doc (sự thật) + `store.value` (1 ref) + `externalValue` (snapshot lúc load, không tăng khi gõ) + 1 bản debounce cho preview. Không nhân bản mỗi keystroke. |
| GC churn do re-render                           | `MDXEditor` không render khi gõ → gần như **0 allocation** trên hot path.                                                                                                                                    |
| Serialize preview lặp                           | Debounce 400ms + abort (đã có) + **skip nếu nội dung trùng** (`lastSerializedRef`).                                                                                                                          |
| CM undo history phình ở phiên dài               | (Optional) clear history sau khi Save thành công, hoặc giới hạn qua cấu hình `history`. CM6 lưu delta nên thường không phải leak; chỉ xử lý nếu profiler cho thấy tăng tuyến tính.                           |
| Inline base64 image                             | Khuyến nghị (docs + có thể cảnh báo runtime) dùng luồng upload R2; chặn/ cảnh báo khi phát hiện data URI lớn trong paste.                                                                                    |
| Listener leak                                   | Mọi `subscribe`/`addEventListener`/`setTimeout` đều trả cleanup trong `useEffect`. Store `subscribe` trả `unsubscribe`.                                                                                      |

### 6.7 SSR / Next.js considerations

- `MDXEditor` là client component (`"use client"`), nhưng Next vẫn render lần đầu trên server. `useSyncExternalStore` cần **`getServerSnapshot`** — truyền `store.get` (trả `initial`) để tránh hydration mismatch.
- Store tạo trong `useMemo([])` đảm bảo **một instance/lần mount**, không tạo lại giữa các render.
- Không truy cập `window`/`document` trong store.

### 6.8 Migration steps

Thực hiện **tăng dần, mỗi bước build + test được**, có thể revert độc lập:

1. **Thêm store + hooks + context** (`contentStore.ts`, `contentStoreContext.tsx`, `useContent.ts`). Chưa nối vào cây. Build pass.
2. **Bọc `ContentStoreProvider`** trong `MDXEditor`, tạo store bằng `useMemo`. Vẫn giữ state cũ song song (chưa đổi hành vi).
3. **Chuyển `EditorPreview`** sang `useDebouncedContent` + skip-if-unchanged. Test preview vẫn cập nhật.
4. **Tách `EditorStats`** dùng `useContentSnapshot`, đặt vào header. Bỏ count khỏi props header.
5. **Chuyển `EditorSave`** sang `useContentStore().get()`. Bỏ `getContent` prop.
6. **`EditorCanvas` uncontrolled**: `onChange = store.set`; `externalValue` chỉ đổi khi load. Test gõ không echo, không revert.
7. **Gỡ `content`/`deferredContent`/`contentRef`** khỏi `MDXEditor`. Chỉ còn `externalValue` đổi khi mount/fetch.
8. **Verify**: §6.10. Đo lại bằng React Profiler + Performance memory.

Mỗi bước chạy `npx tsc --noEmit` + `npx eslint src/components/MdxEditor/` + smoke test `/learning/editor`.

### 6.9 Risks & mitigations

| Risk                                           | Mức độ     | Mitigation                                                                                                                               |
| ---------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `@uiw` controlled-value echo/revert khi gõ     | Trung bình | Pattern `externalValue` chỉ đổi khi load (§6.5); fallback fully-uncontrolled + imperative `setDoc`. Test trên version `latest` đang pin. |
| Hydration mismatch (SSR)                       | Thấp       | `getServerSnapshot = store.get`.                                                                                                         |
| Stats leaf re-render mỗi keystroke vẫn gây gợn | Thấp       | Leaf cực nhẹ; nếu cần, `useDeferredValue` nội bộ hoặc throttle count mỗi N ký tự.                                                        |
| Hai editor cùng trang chia sẻ store            | Thấp       | Store tạo per-instance qua `useMemo([])` + Context (không phải module singleton).                                                        |
| Regression ở save/load                         | Trung bình | Migration theo bước, giữ state cũ song song tới bước 7; test create + edit mode.                                                         |

### 6.10 Testing & verification

**Functional**

- Create mode: gõ → Save → record DB + `.mdx` lên R2 đúng nội dung mới nhất.
- Edit mode (`?id=`): load đúng content+metadata; sửa → Save; reload thấy thay đổi.
- Toolbar `insertText` (bold/heading/callout/image/video) chèn đúng vị trí con trỏ.
- Ctrl+P toggle preview; drawer mở/đóng; đổi viewMode.

**Performance (React DevTools Profiler)**

- Gõ liên tục: xác nhận **chỉ `EditorStats` (và CM) commit**, `MDXEditor`/`EditorHeader`/`EditorToolbar`/`EditorSave` **không** commit.
- Input latency: dùng "Highlight updates" — vùng highlight chỉ là stats, không phải cả màn hình.

**Memory (Chrome DevTools → Memory)**

- Heap snapshot trước/sau khi gõ 5–10 phút liên tục trên doc lớn → heap không tăng tuyến tính (sau khi GC).
- Performance monitor: theo dõi "JS heap size" khi gõ — không leo dốc.
- Kiểm tra listener count không tăng theo số lần mở/đóng drawer/modal (cleanup đúng).

**Tiêu chí chấp nhận:** input latency p95 < 16ms (1 frame @60fps) khi gõ trên doc ~5.000 dòng; JS heap ổn định sau GC qua phiên 10 phút.

---

## 7. Appendix

### 7.1 File inventory (sau Phase 3 — dự kiến)

| File                      | Trạng thái | Vai trò                                     |
| ------------------------- | ---------- | ------------------------------------------- |
| `contentStore.ts`         | NEW        | Factory external store                      |
| `contentStoreContext.tsx` | NEW        | Provider + `useContentStore`                |
| `useContent.ts`           | NEW        | `useContentSnapshot`, `useDebouncedContent` |
| `EditorStats.tsx`         | NEW        | Word/char count leaf (subscribe)            |
| `EditorCanvas.tsx`        | SỬA        | Uncontrolled + `externalValue`              |
| `EditorPreview.tsx`       | SỬA        | `useDebouncedContent` + skip-if-unchanged   |
| `EditorSave.tsx`          | SỬA        | `useContentStore().get()`                   |
| `MDXEditor.tsx`           | SỬA        | Provider + bỏ content state                 |
| `EditorHeader.tsx`        | SỬA        | Nhận `EditorStats` thay cho count props     |

### 7.2 Glossary

- **Reconfigure (CodeMirror):** dựng lại cấu hình `EditorView` từ extensions — tốn kém, phải tránh trên hot path.
- **Hot path:** đường code chạy trên mỗi keystroke; phải tối thiểu allocation + render.
- **Bail (React.memo):** component bỏ qua re-render vì props không đổi (shallow equal).
- **External store:** state nằm ngoài cây React, component đăng ký nhận thay đổi qua `useSyncExternalStore`.
- **Echo (controlled editor):** vòng lặp value→doc→onChange→value gây revert/nhảy con trỏ.

### 7.3 References

- React `useSyncExternalStore` — https://react.dev/reference/react/useSyncExternalStore
- React `useDeferredValue` — https://react.dev/reference/react/useDeferredValue
- CodeMirror 6 — https://codemirror.net/docs/
- `@uiw/react-codemirror` — https://uiwjs.github.io/react-codemirror/

### 7.4 Change log

| Ngày       | Phase | Nội dung                                                                                                                                                                                                                                                                                                            |
| ---------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-06-21 | 1     | UI revamp + Ink & Mist theme sync (header, drawer, toolbar, tokens, CM theme)                                                                                                                                                                                                                                       |
| 2026-06-21 | 2a    | Round 1 — memo extensions/basicSetup (fix reconfigure mỗi keystroke)                                                                                                                                                                                                                                                |
| 2026-06-21 | 2b    | Round 2 — render isolation (memo toolbar/export/viewmode, getContent ref, useDeferredValue)                                                                                                                                                                                                                         |
| 2026-06-21 | 3     | **Đã triển khai** External Store Architecture — `contentStore` + `useSyncExternalStore`, CodeMirror uncontrolled (luôn mounted, ẩn CSS khi đổi view), `EditorStats` leaf, preview debounced + skip-if-unchanged, `EditorSave` đọc store. MDXEditor không còn re-render khi gõ.                                      |
| 2026-06-22 | —     | Đồng bộ doc với codebase: editor **chỉ còn Learning** (Blogs/Tools đã gỡ); theme chuyển từ Ink & Mist → **Lumen** (`docs/design_philosophy.md`); cập nhật file structure (thêm `contentStore`/`contentStoreContext`/`useContent`/`EditorStats`; component save là `EditorSave.tsx`); §6 đánh dấu **đã triển khai**. |

> **Khác biệt so với đề xuất §6.4:** EditorCanvas được giữ **luôn mounted** (ẩn bằng `display:none` khi ở chế độ preview-only) thay vì unmount theo `showEditor`. Lý do: nếu unmount rồi remount, canvas sẽ khởi tạo lại từ `externalValue` (giá trị lúc load, đã cũ) và **mất nội dung đang gõ** + undo history + scroll. Giữ mounted vừa đúng vừa bảo toàn trạng thái editor khi chuyển view.
