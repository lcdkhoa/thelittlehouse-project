# Avatar Premium Badges Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a clear but subtle visual badge (`PREM` or `ULTRA`) on the top-right corner of the user's avatar in the header to indicate their active subscription tier.

**Architecture:** We will import `Box` from `@mui/material`, define badge content mapping based on the current user's `planKey` retrieved via `useEntitlements()`, and style a custom outlined pill inside the `badgeContent` prop of MUI's `<Badge>` component.

**Tech Stack:** React, Next.js, Material UI (MUI)

## Global Constraints

- Naming & copy: "PREM" for premium planKey, "ULTRA" for ultra planKey.
- Aesthetic: Outlined pill with very small text (`8px`, `fontweight 700`) and matching thin border and light translucent background.

---

### Task 1: Update HeaderAuth Component

**Files:**

- Modify: [HeaderAuth.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Header/components/HeaderAuth.tsx)

**Interfaces:**

- Consumes: `planKey` from `useEntitlements()`

- [ ] **Step 1: Modify `src/components/Header/components/HeaderAuth.tsx` to add `Box` to Material UI imports**

Replace:

```typescript
import {
  Avatar,
  Badge,
  Button,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
```

With:

```typescript
import {
  Avatar,
  Badge,
  Box,
  Button,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
```

- [ ] **Step 2: Add badge content logic inside `HeaderAuth` component**

Locate around line 64:

```typescript
const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
const ring = TIER_RING[planKey];
```

Add the following configuration lines:

```typescript
const planText = planKey === "premium" ? "PREM" : planKey === "ultra" ? "ULTRA" : null;
const badgeColor = planKey === "premium" ? "#E3B341" : "#39C0E0";
const badgeBg = planKey === "premium" ? "rgba(227, 179, 65, 0.08)" : "rgba(57, 192, 224, 0.08)";
```

- [ ] **Step 3: Render custom pill in the `<Badge>` wrapper**

Replace the current `<Badge>` wrapper:

```tsx
          <Badge overlap="circular" anchorOrigin={{ vertical: "top", horizontal: "right" }}>
```

With:

```tsx
          <Badge
            overlap="circular"
            anchorOrigin={{ vertical: "top", horizontal: "right" }}
            badgeContent={
              planText ? (
                <Box
                  component="span"
                  sx={{
                    fontSize: "8px",
                    fontWeight: 700,
                    lineHeight: 1,
                    color: badgeColor,
                    border: `1px solid ${badgeColor}`,
                    bgcolor: badgeBg,
                    borderRadius: "3px",
                    px: 0.5,
                    py: 0.2,
                    letterSpacing: "0.03em",
                    whiteSpace: "nowrap",
                    transform: "translate(2px, -2px)",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                  }}
                >
                  {planText}
                </Box>
              ) : null
            }
          >
```

- [ ] **Step 4: Verify the project builds and runs correctly**

Run the following command to check typescript & eslint correctness:
Command: `npm run lint`
Expected: Passes without errors.

- [ ] **Step 5: Commit changes to git**

Command:

```bash
git add src/components/Header/components/HeaderAuth.tsx
git commit -m "feat: add premium/ultra badges above avatar in header"
```
