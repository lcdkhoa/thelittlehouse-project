# Quiz type picker — create/change dialog (supersedes inline popover)

**Date:** 2026-07-26  
**Status:** implemented 2026-07-26 (D-262; taxonomy from D-261)  
**Surface:** Teacher quiz builder (`QuizEditor`)  
**Predecessor:** Approach A popover (D-261); lesson type cards in `LessonDialog`

## Owner decisions (2026-07-26)

1. **Create:** “Thêm câu hỏi mới” opens a **ModernDialog** styled like **Thêm bài học** (icon + title + description cards, selected check). Taxonomy = behavior groups (`questionTypeGroups`). Confirm via footer (Hủy / Thêm). Harder to mis-click than one-shot append.
2. **Empty state:** No seed `emptyQuestion()`. Use **`ModernEmptyState`** — “chưa có câu hỏi”, CTA opens the same create dialog. Deleting the last question returns to empty (save blocked until ≥1 when quiz is on — server `questions.min(1)`).
3. **Change type:** Remove inline `QuestionTypePicker` / “Thể loại” field. Header action **next to trash**: icon button, Tooltip “Đổi loại câu hỏi” → same dialog in **change** mode (preselect current type, confirm = apply type patch).
4. **Premium:** Show locked tiles + lock; click → upsell; cannot confirm a locked type.
5. **GROUP children:** Same dialog (`allowedTypes = GROUP_CHILD_TYPES`) for add-child and change-child.
6. **Layout:** Behavior group sections; cards in **3-column** grid (`sm+`); dialog `maxWidth="md"`.
7. **i18n:** `teach.quiz.typeDesc.*` per type (vi+en), plus empty/change/dialog copy.
8. **Video:** No `atSeconds` in the dialog — stays on the question card after create.

## Components

| Piece                    | Role                                                  |
| ------------------------ | ----------------------------------------------------- |
| `questionTypeGroups.ts`  | Keep — taxonomy + `groupsForTypes`                    |
| `QuestionTypeDialog.tsx` | New — create/change dialog                            |
| `QuestionTypePicker.tsx` | **Delete** — replaced by dialog                       |
| `QuizEditor.tsx`         | Empty state, dialog wiring, header change-type button |

## Type-change patch (unchanged semantics)

On confirm change/create: TRUE_FALSE option init / leave-TRUE_FALSE reset; GROUP ensures `emptyGroup()` if needed — same as previous select/`onChange` logic.
