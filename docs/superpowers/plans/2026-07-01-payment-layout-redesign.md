# Payment Layout Redesign & ModernCopyButton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the payment pending (VietQR) page with a clean, grid-aligned, high-readability layout, moving the alert notice to the top, centering the transaction waiting state at the bottom, and packaging the copy-on-hover logic into a reusable `ModernCopyButton` component.

**Architecture:** Create a common MUI-based `ModernCopyButton` component under `src/components/Buttons`. Reorganize the grid structure in `src/app/order/page.tsx` to handle responsive viewports and full-width cell blocks for detail fields, using standard CSS hover logic to reveal copy actions.

**Tech Stack:** Next.js (App Router), React, MUI 9, TypeScript, ESLint.

## Global Constraints

- Preserve all existing comments and docstrings that are unrelated to code changes.
- Ensure type safety and lint safety for all edited files.
- Commit frequently after completing tasks and verification.

---

### Task 1: Add Copy i18n Translation Keys

**Files:**
- Modify: [vi.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/vi.ts)
- Modify: [en.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/en.ts)

**Interfaces:**
- Produces: New translation keys `common.copy` and `common.copied` in Vietnamese and English.

- [ ] **Step 1: Add translations in `src/i18n/messages/vi.ts`**
  Modify `src/i18n/messages/vi.ts` around line 30, adding the keys:
  ```typescript
    copy: "Sao chép",
    copied: "Đã sao chép!",
  ```
  Expected snippet:
  ```typescript
    submit: "Gửi",
    retry: "Thử lại",
    search: "Tìm kiếm",
    copy: "Sao chép",
    copied: "Đã sao chép!",
  ```

- [ ] **Step 2: Add translations in `src/i18n/messages/en.ts`**
  Modify `src/i18n/messages/en.ts` around line 31, adding matching keys:
  ```typescript
    copy: "Copy",
    copied: "Copied!",
  ```
  Expected snippet:
  ```typescript
    submit: "Submit",
    retry: "Try again",
    search: "Search",
    copy: "Copy",
    copied: "Copied!",
    email: "Email",
  ```

- [ ] **Step 3: Run validation check**
  Verify the translation changes compile cleanly and do not trigger ESLint type mismatch errors on the global `Messages` type.
  Run: `npm run lint`

- [ ] **Step 4: Commit translations**
  ```bash
  git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
  git commit -m "intl: add copy and copied translation keys to common catalog"
  ```

---

### Task 2: Build `ModernCopyButton` Component

**Files:**
- Create: [ModernCopyButton.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Buttons/ModernCopyButton.tsx)

**Interfaces:**
- Produces: `<ModernCopyButton value={value} />` React component exported from `src/components/Buttons/ModernCopyButton.tsx`.

- [ ] **Step 1: Create `src/components/Buttons/ModernCopyButton.tsx`**
  Write the full code contents for the component:
  ```tsx
  "use client";

  import { useState } from "react";
  import { IconButton, Tooltip, type SxProps, type Theme } from "@mui/material";
  import ContentCopyIcon from "@mui/icons-material/ContentCopy";
  import CheckIcon from "@mui/icons-material/Check";
  import { useSnackbar } from "@/contexts/SnackbarContext";
  import { useTranslation } from "@/contexts/LocaleContext";

  interface ModernCopyButtonProps {
    value: string;
    tooltipText?: string;
    successMessage?: string;
    className?: string;
    size?: "small" | "medium" | "large";
    sx?: SxProps<Theme>;
  }

  export default function ModernCopyButton({
    value,
    tooltipText,
    successMessage,
    className,
    size = "small",
    sx,
  }: ModernCopyButtonProps) {
    const { t } = useTranslation();
    const snackbar = useSnackbar();
    const [copied, setCopied] = useState(false);

    const handleCopy = async (e: React.MouseEvent) => {
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        snackbar.show(successMessage || t("common.copied"), "success");
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {
        console.error("Failed to copy text: ", err);
        snackbar.show("Failed to copy text", "error");
      }
    };

    return (
      <Tooltip title={copied ? t("common.copied") : (tooltipText || t("common.copy"))} placement="top">
        <IconButton
          onClick={handleCopy}
          className={className}
          size={size}
          sx={{
            color: copied ? "success.main" : "text.secondary",
            "&:hover": {
              color: copied ? "success.dark" : "primary.main",
              backgroundColor: "action.hover",
            },
            transition: "all 0.2s",
            ...sx,
          }}
        >
          {copied ? <CheckIcon fontSize="small" /> : <ContentCopyIcon fontSize="small" />}
        </IconButton>
      </Tooltip>
    );
  }
  ```

- [ ] **Step 2: Verify component lint and compile**
  Run: `npx eslint src/components/Buttons/ModernCopyButton.tsx`
  Expected: Successful clean lint output.

- [ ] **Step 3: Commit the component**
  ```bash
  git add src/components/Buttons/ModernCopyButton.tsx
  git commit -m "feat: implement reusable ModernCopyButton component"
  ```

---

### Task 3: Restructure order/page.tsx Pending Payment Layout

**Files:**
- Modify: [page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/order/page.tsx)

**Interfaces:**
- Consumes: `<ModernCopyButton />` from `@/components/Buttons/ModernCopyButton`.
- Modifies: Restructures the layout under `isPending &&` to align elements: Alert at top, horizontal split for QR + details card (using full-width input-style blocks with copy on hover), status waiting centered at the bottom.

- [ ] **Step 1: Restructure the layout under `isPending`**
  Modify lines 203–294 of `src/app/order/page.tsx`. Import `ModernCopyButton` at the top of the file:
  `import ModernCopyButton from "@/components/Buttons/ModernCopyButton";`
  
  And replace the layout block under `isPending &&` with the structured Grid and Row styling cells:
  ```tsx
          {isPending && (
            <Stack spacing={4} sx={{ width: "100%" }}>
              {/* 1. Alert is placed at the very top */}
              <ModernAlert severity="info" sx={{ width: "100%", m: 0 }}>
                {t("payment.order.infoAlert")}
              </ModernAlert>

              {/* 2. Horizontal layout: QR Card on left, Details on right */}
              <Stack
                direction={{ xs: "column", md: "row" }}
                spacing={{ xs: 4, md: 6 }}
                sx={{ width: "100%", alignItems: { xs: "center", md: "stretch" }, justifyContent: "center" }}
              >
                {/* QR Image Box */}
                <Box
                  sx={{
                    p: 3,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 3,
                    backgroundColor: "#fff",
                    boxShadow: "0 10px 30px rgba(0,0,0,0.03)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 328,
                    height: 350,
                    flexShrink: 0,
                  }}
                >
                  <Box
                    component="img"
                    src={`https://img.vietqr.io/image/vcb-1033229653-qr_only.png?amount=${order.amount}&addInfo=${order.orderCode}`}
                    alt="VietQR Payment Code"
                    sx={{ width: 280, height: 280, objectFit: "contain" }}
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>
                    VietQR / Napas247
                  </Typography>
                </Box>

                {/* Transfer Details Panel */}
                <Stack spacing={2} sx={{ flex: 1, width: "100%", justifyContent: "space-between" }}>
                  {/* Row 1: Ngân hàng */}
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      py: 1.5,
                      px: 2.5,
                      borderRadius: 2,
                      backgroundColor: "grey.50",
                      border: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Stack spacing={0.5}>
                      <Typography color="text.secondary" variant="caption" sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        {t("payment.order.bank")}
                      </Typography>
                      <Typography sx={{ fontWeight: 700, fontSize: "1rem" }}>
                        Vietcombank (VCB)
                      </Typography>
                    </Stack>
                  </Box>

                  {/* Row 2: Số tài khoản */}
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      py: 1.5,
                      px: 2.5,
                      borderRadius: 2,
                      backgroundColor: "grey.50",
                      border: "1px solid",
                      borderColor: "divider",
                      "&:hover .copy-btn": {
                        opacity: 1,
                        visibility: "visible",
                      },
                    }}
                  >
                    <Stack spacing={0.5}>
                      <Typography color="text.secondary" variant="caption" sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        {t("payment.order.accountNumber")}
                      </Typography>
                      <Typography sx={{ fontWeight: 700, fontFamily: "var(--font-mono)", fontSize: "1rem" }}>
                        1033229653
                      </Typography>
                    </Stack>
                    <ModernCopyButton
                      value="1033229653"
                      className="copy-btn"
                      sx={{
                        opacity: 0,
                        visibility: "hidden",
                        transition: "opacity 0.2s, visibility 0.2s",
                        ml: 1,
                      }}
                    />
                  </Box>

                  {/* Row 3: Số tiền chuyển */}
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      py: 1.5,
                      px: 2.5,
                      borderRadius: 2,
                      backgroundColor: "grey.50",
                      border: "1px solid",
                      borderColor: "divider",
                      "&:hover .copy-btn": {
                        opacity: 1,
                        visibility: "visible",
                      },
                    }}
                  >
                    <Stack spacing={0.5}>
                      <Typography color="text.secondary" variant="caption" sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        {t("payment.order.amount")}
                      </Typography>
                      <Typography sx={{ fontWeight: 800, color: "primary.main", fontSize: "1.1rem" }}>
                        {order.amount.toLocaleString(bcp47)} ₫
                      </Typography>
                    </Stack>
                    <ModernCopyButton
                      value={order.amount.toString()}
                      className="copy-btn"
                      sx={{
                        opacity: 0,
                        visibility: "hidden",
                        transition: "opacity 0.2s, visibility 0.2s",
                        ml: 1,
                      }}
                    />
                  </Box>

                  {/* Row 4: Nội dung ghi chú */}
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      py: 1.5,
                      px: 2.5,
                      borderRadius: 2,
                      backgroundColor: "grey.50",
                      border: "1px solid",
                      borderColor: "divider",
                      "&:hover .copy-btn": {
                        opacity: 1,
                        visibility: "visible",
                      },
                    }}
                  >
                    <Stack spacing={0.5} sx={{ minWidth: 0, flex: 1 }}>
                      <Typography color="text.secondary" variant="caption" sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        {t("payment.order.note")}
                      </Typography>
                      <Box sx={{ display: "inline-flex", alignSelf: "flex-start", mt: 0.5 }}>
                        <Typography
                          sx={{
                            fontWeight: 800,
                            fontFamily: "var(--font-mono)",
                            backgroundColor: "grey.200",
                            px: 1.5,
                            py: 0.5,
                            borderRadius: "6px",
                            fontSize: "0.95rem",
                          }}
                        >
                          {order.orderCode}
                        </Typography>
                      </Box>
                    </Stack>
                    <ModernCopyButton
                      value={order.orderCode}
                      className="copy-btn"
                      sx={{
                        opacity: 0,
                        visibility: "hidden",
                        transition: "opacity 0.2s, visibility 0.2s",
                        ml: 1,
                      }}
                    />
                  </Box>
                </Stack>
              </Stack>

              <Divider />

              {/* 3. Waiting transaction spinner at the very bottom center */}
              <Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "center", py: 1 }}>
                <CircularProgress size={20} thickness={5} />
                <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                  {t("payment.order.waiting")}
                </Typography>
              </Stack>
            </Stack>
          )}
  ```

- [ ] **Step 2: Verify linting of `src/app/order/page.tsx`**
  Run: `npx eslint src/app/order/page.tsx`
  Expected: Successful clean lint output.

- [ ] **Step 3: Run typescript verification**
  Run: `npm run build`
  Expected: Success without TS errors.

- [ ] **Step 4: Commit changes**
  ```bash
  git add src/app/order/page.tsx
  git commit -m "refactor: restructure payment pending layout and integrate copy-on-hover button"
  ```
