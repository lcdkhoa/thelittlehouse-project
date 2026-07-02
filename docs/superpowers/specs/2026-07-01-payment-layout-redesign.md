# Payment Layout Redesign & ModernCopyButton Component Design Spec

## Overview

This specification details the redesign of the order payment pending screen (VietQR) on the Little House platform, improving readability, styling, and general user experience. It also introduces a reusable, clean button component `ModernCopyButton` which displays copy actions on hover and shows feedback states on interaction.

## Architectural Changes

### 1. Reusable Copy Component: [ModernCopyButton](file:///d:/personal_repo/littlehouse-project/src/components/Buttons/ModernCopyButton.tsx)

A new reusable button component will be created to handle text copying. It will wrap MUI's `Tooltip` and `IconButton` and integrate with the global `useSnackbar` system.

- **Props**:
  - `value: string`: The raw text to be copied to the clipboard.
  - `tooltipText?: string`: Custom hover tooltip text (defaults to translation key `common.copy`).
  - `successMessage?: string`: Custom snackbar success message (defaults to translation key `common.copied`).
  - `className?: string`: Class name for parent-level styling target (e.g. opacity transitions).
  - `size?: "small" | "medium" | "large"`: Icon button size.
- **Behavior**:
  - Momentarily swaps the copy icon with a green checkmark icon (`CheckIcon`) for 2 seconds after a successful click.
  - Triggers the application-wide success toast via the `useSnackbar` hook.
  - Prevents event propagation (`stopPropagation`) to avoid triggering parent element handlers.

### 2. Restructured Payment Page: [order/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/order/page.tsx)

Reorganize the payment container inside the pending status (`isPending`) branch:

- **Notice/Alert**: The warning/info alert regarding matching amounts and notes is moved to the absolute top of the container card, stretching full-width.
- **QR Code Card**: On the left side, the QR box is rendered inside a large, rounded card with modern soft shadow styling. It keeps a large size (280x280px) and adds a clean caption "VietQR / Napas247" below the image.
- **Detail Cell Blocks**: On the right side, bank transfer details are presented as stackable block rows:
  - Each detail is wrapped in a full-width box with 1px border and light gray background.
  - Features the uppercase, small label at the top and the bold, large value at the bottom to prevent layout squeezing or text wrapping (especially for the transfer note).
  - Features `ModernCopyButton` inside each copyable detail block. The copy button is styled with `opacity: 0, visibility: "hidden"` by default and transitions to fully visible on block hover (`&:hover .copy-btn`).
- **Footer Verification**: The "Waiting for confirmation..." progress indicator and text are placed at the absolute bottom, centered, under a neat `Divider`.

### 3. Internationalization Additions

Add copy-related keys to:

- `src/i18n/messages/vi.ts` (canonical catalog)
- `src/i18n/messages/en.ts` (mirrored catalog)

Keys:

- `common.copy`: `"Sao chép"` / `"Copy"`
- `common.copied`: `"Đã sao chép!"` / `"Copied!"`

## User Review Required

None. The design is aligned with the requested features.

## Verification Plan

### Automated Checks

- Run `npm run lint` to ensure no lint errors.
- Run `npm run build` to ensure successful compilation.

### Manual Verification

- Deploy and verify page layout visually.
- Hover over the fields (Account Number, Transfer Amount, Transfer Note) and verify that the copy buttons appear.
- Click each copy button and verify the icon changes to a checkmark, the global snackbar toast displays "Đã sao chép!", and the clipboard contains the correct raw value.
