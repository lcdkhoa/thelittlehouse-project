# Block Editor (Tiptap) — authoring & rendering guide

The block editor is the WYSIWYG used by teachers to author **Reading** lesson bodies. It is built on
**Tiptap v3** (headless ProseMirror) styled with MUI/Nhà Nhỏ tokens. The document is stored as
**ProseMirror JSON in R2** and rendered in the player by the standalone `renderDoc` (JSON → React).
Keep the editor schema and `renderDoc` in sync — every node type the editor can produce must have a
matching case in the renderer, or the player will silently drop it.

> Source of truth for decisions: `docs/learning-platform-redesign.md` (Decision Log, esp. **D-03/D-08**).

## Map of files

| Concern                        | File                                                                |
| ------------------------------ | ------------------------------------------------------------------- |
| Editor shell (load/save)       | `src/components/BlockEditor/BlockEditor.tsx`                        |
| Toolbar (insert/format)        | `src/components/BlockEditor/Toolbar.tsx`                            |
| Schema (which nodes exist)     | `src/components/BlockEditor/extensions/index.ts`                    |
| Custom node: callout           | `src/components/BlockEditor/extensions/CalloutNode.tsx`             |
| Custom node: image             | `src/components/BlockEditor/extensions/ImageNode.tsx`               |
| Custom node: video             | `src/components/BlockEditor/extensions/VideoNode.tsx`               |
| Player renderer (JSON → React) | `src/components/BlockEditor/render/renderDoc.tsx`                   |
| Shared display components      | `src/components/content/` (`ContentImage`, `VideoEmbed`, `Callout`) |
| Media dialogs                  | `src/components/Media/` (`ImagePickerDialog`, `VideoUrlDialog`)     |

The editor and player **share the display components** in `src/components/content/`: the image NodeView
renders `ContentImage`, and so does `renderDoc`. This is why a transform applied in the editor looks
identical in the player.

## Persistence

- `BlockEditor` loads `GET /api/lessons/[id]/content` on mount and saves with `PUT … { content: editor.getJSON() }`.
- The button is enabled only when `dirty` (there are unsaved changes).
- Storage split: Postgres holds lesson metadata; the JSON body lives in R2; images are on Cloudinary
  (uploaded via `POST /api/media/upload-image`, RBAC-guarded to teacher/admin).

## Toolbar

Text: undo/redo · H1–H3 · bold/italic/strike/inline-code · bullet/numbered list · quote · code block ·
align left/center/right. Blocks: callout · image · video · table · horizontal rule. Inserts route
through `editor.chain().focus().insertContent(...)`.

## Images — insert & the floating image menu

**Insert:** toolbar image button → `ImagePickerDialog` (Upload→Cloudinary or paste a URL, plus
alt/caption) → inserts a `contentImage` node.

**Edit:** click an image to select it. A **floating toolbar** appears above the image with image-only
actions:

| Control           | Effect                                                                                                                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Align left/right  | **Float** the image to that side so following paragraphs wrap text into the freed space (Word-style), via `align`.                                                                                                                                      |
| Align center      | Block-centered at `width`% (no wrap) — the default.                                                                                                                                                                                                     |
| Rotate left/right | Rotate in 90° steps (`rotation` = 0/90/180/270). Layout adapts for 90°/270°.                                                                                                                                                                            |
| Flip horizontal   | Mirror left↔right (`flipH`).                                                                                                                                                                                                                            |
| Flip vertical     | Mirror top↔bottom (`flipV`).                                                                                                                                                                                                                            |
| Resize            | Opens an inline width slider (20–100% of the column). Height is automatic, so the **aspect ratio is always preserved**. The toolbar sits above the image and is **pinned** (position:fixed) while resizing so dragging the slider doesn't move the bar. |
| Replace           | Reopens `ImagePickerDialog` to pick/upload a new image; swaps `src` and keeps the existing alt/caption unless new text is entered.                                                                                                                      |
| Delete            | Removes the image node.                                                                                                                                                                                                                                 |

**Text wrap / positioning.** Resize alone shrinks the image but the slot stays
block-centered (empty gaps on both sides). To let text fill the side — like
Microsoft Word — set **align left/right**: the image floats and the surrounding
paragraphs wrap around it. The image frame (float + width %) is applied by the
**caller** (`imageFrameSx` in `src/components/content/imageFrame.ts`): the editor
puts it on the `NodeViewWrapper` (`as="figure"`) so the node is a true sibling of
the paragraphs in the ProseMirror flow (required for wrap inside the editor), and
the player puts it on a wrapper `Box` in `renderDoc`. `ContentImage` itself only
fills 100% of that frame. Free "drag anywhere" positioning (Word's _in front of
text_) is intentionally not supported — this is a document-flow editor; reorder a
block image by dragging its drag handle.

These map to attributes persisted on the node and re-applied by `renderDoc`, so the player matches the
editor exactly.

### `contentImage` node attributes

```ts
{
  src: string; // image URL (Cloudinary or external)
  alt: string; // accessibility / SEO description
  caption: string; // optional caption under the image
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean; // mirror horizontally
  flipV: boolean; // mirror vertically
  width: number; // percentage of the content column (20–100), height auto
  align: "left" | "center" | "right"; // left/right float → text wraps; center = block
}
```

`ContentImage` applies `rotation`/`flipH`/`flipV` as a CSS transform and `width` as a percentage.
For 90°/270° rotation the bounding box swaps, so `ContentImage` measures the slot width + the image's
natural aspect ratio (via `ResizeObserver` + `onLoad`) and sets the container height so the rotated
image fits the column instead of overflowing or overlapping the caption.

## Adding a new node type (checklist)

1. Create the Tiptap `Node` under `extensions/` (use `ReactNodeViewRenderer` for a rich NodeView).
2. Register it in `extensions/index.ts` (`buildExtensions`).
3. Add a matching `case` in `renderDoc.tsx` so the player renders it.
4. If it has user-facing labels, add i18n keys to **both** `src/i18n/messages/vi.ts` (canonical) and
   `src/i18n/messages/en.ts`.
5. Keep `npm run lint` + `npm run build` green.

## Conventions

- Don't hardcode colors/sizes — use `theme.palette.*` / `sx` and Nhà Nhỏ tokens (`docs/design_philosophy.md`).
- MUI 9: pass style via `sx` (no system props), `Popover`/`Drawer` use `slotProps`, use `Outlined` icons.
- Toolbar buttons call `onMouseDown` → `preventDefault()` to keep the editor selection while clicking.
