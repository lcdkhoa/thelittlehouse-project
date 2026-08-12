# Role Switching (Học sinh ↔ Giáo viên) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide a safe, friction-aware role switching mechanism between Student (`student`) and Teacher (`teacher`) with 2-step verification and a 10-second countdown for teachers owning courses/classes.

**Architecture:**
A lightweight `/api/account/role-stats` API checks user's course and class counts. A reusable `RoleSwitchModal` component manages the confirmation dialog, handling 1-step confirm for students and 2-step countdown confirm for teachers. This modal is integrated into both `HeaderAuth` and `/account` `ProfileSection`.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, TypeScript, Prisma 7, Better Auth, Vitest, React Testing Library.

## Global Constraints

- Re-use existing components (`ModernDialog`, `ModernButton`, `ModernAlert`, `ModernChip`). Do not invent new modal primitives.
- Follow AGENTS.md rule: Admin role (`user.role === "admin"`) must NEVER be self-assigned or demoted via self-service. Hide role switching triggers for admins.
- Ensure test coverage on new code is >= 70%.

---

### Task 1: API Endpoint `/api/account/role-stats`

**Files:**

- Create: `src/app/api/account/role-stats/route.ts`
- Create: `src/app/api/account/role-stats/route.test.ts`

**Interfaces:**

- Produces: `GET /api/account/role-stats` returning `{ success: true, data: { createdCoursesCount: number, classesCount: number } }`

- [ ] **Step 1: Write failing test for `/api/account/role-stats`**

```typescript
// src/app/api/account/role-stats/route.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";
import * as authLib from "@/lib/auth";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/auth");
vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: { count: vi.fn() },
    class: { count: vi.fn() },
  },
}));

describe("GET /api/account/role-stats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when not authenticated", async () => {
    vi.mocked(authLib.requireAuth).mockRejectedValue(
      new authLib.AuthError(401, "Authentication required"),
    );
    const req = new NextRequest("http://localhost/api/account/role-stats");
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("returns course and class counts for authenticated user", async () => {
    vi.mocked(authLib.requireAuth).mockResolvedValue({
      id: "user-123",
      email: "teacher@test.com",
      role: "teacher",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    });
    vi.mocked(prisma.course.count).mockResolvedValue(2);
    vi.mocked(prisma.class.count).mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/account/role-stats");
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: {
        createdCoursesCount: 2,
        classesCount: 1,
      },
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/api/account/role-stats/route.test.ts`
Expected: FAIL (route module not found)

- [ ] **Step 3: Write implementation for `/api/account/role-stats`**

```typescript
// src/app/api/account/role-stats/route.ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);

    const [createdCoursesCount, classesCount] = await Promise.all([
      prisma.course.count({ where: { ownerId: user.id } }),
      prisma.class.count({ where: { ownerId: user.id } }),
    ]);

    return jsonOk({
      createdCoursesCount,
      classesCount,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/account/role-stats");
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/api/account/role-stats/route.test.ts`
Expected: PASS

- [ ] **Step 5: Commit Task 1**

```bash
git add src/app/api/account/role-stats/route.ts src/app/api/account/role-stats/route.test.ts
git commit -m "feat(auth): add /api/account/role-stats endpoint"
```

---

### Task 2: Reusable `RoleSwitchModal` Component

**Files:**

- Create: `src/components/Auth/RoleSwitchModal.tsx`
- Create: `src/components/Auth/RoleSwitchModal.test.tsx`

**Interfaces:**

- Consumes: `ModernDialog`, `ModernButton`, `ModernAlert`, `useAuth`, `useSnackbar`, `useTranslation`
- Produces: `<RoleSwitchModal open={boolean} onClose={() => void} targetRole={"teacher" | "student"} />`

- [ ] **Step 1: Write failing test for `RoleSwitchModal`**

```typescript
// src/components/Auth/RoleSwitchModal.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import RoleSwitchModal from "./RoleSwitchModal";

const mockRefetchSession = vi.fn().mockResolvedValue(undefined);
const mockSuccess = vi.fn();
const mockError = vi.fn();

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1", role: "student" },
    refetchSession: mockRefetchSession,
  }),
}));

vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({
    success: mockSuccess,
    error: mockError,
  }),
}));

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, any>) => {
      if (params) return `${key} ${JSON.stringify(params)}`;
      return key;
    },
  }),
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

describe("RoleSwitchModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it("renders 1-step confirm when switching student -> teacher", async () => {
    render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="teacher" />);
    expect(screen.getByText("account.roleSwitch.titleTeacher")).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/Auth/RoleSwitchModal.test.tsx`
Expected: FAIL (component not found)

- [ ] **Step 3: Write implementation for `RoleSwitchModal`**

```typescript
// src/components/Auth/RoleSwitchModal.tsx
"use client";

import { useState, useEffect } from "react";
import { Box, Typography } from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import ModernButton from "@/components/Buttons/ModernButton";
import ModernAlert from "@/components/ModernAlert";
import { GraduationCapIcon, BookOpenIcon, AlertIcon } from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useRouter } from "nextjs-toploader/app";

interface RoleSwitchModalProps {
  open: boolean;
  onClose: () => void;
  targetRole: "teacher" | "student";
}

export default function RoleSwitchModal({ open, onClose, targetRole }: RoleSwitchModalProps) {
  const { t } = useTranslation();
  const { refetchSession } = useAuth();
  const snackbar = useSnackbar();
  const router = useRouter();

  const [step, setStep] = useState<1 | 2>(1);
  const [loadingStats, setLoadingStats] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stats, setStats] = useState<{ createdCoursesCount: number; classesCount: number }>({
    createdCoursesCount: 0,
    classesCount: 0,
  });
  const [countdown, setCountdown] = useState(10);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setCountdown(10);
      return;
    }

    if (targetRole === "student") {
      setLoadingStats(true);
      fetch("/api/account/role-stats")
        .then((res) => res.json())
        .then((json) => {
          if (json.success && json.data) {
            setStats(json.data);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingStats(false));
    }
  }, [open, targetRole]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    if (open && step === 2 && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [open, step, countdown]);

  const hasData = stats.createdCoursesCount > 0 || stats.classesCount > 0;

  const handleConfirmRoleChange = async () => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/account/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: targetRole }),
      });
      const json = await res.json();
      if (json.success) {
        await refetchSession();
        snackbar.success(
          targetRole === "teacher"
            ? t("account.roleSwitch.successTeacher")
            : t("account.roleSwitch.successStudent")
        );
        onClose();
        router.push(targetRole === "teacher" ? "/teach" : "/courses");
        router.refresh();
      } else {
        snackbar.error(json.error || t("errors.system"));
      }
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setSubmitting(false);
    }
  };

  const isTeacherToStudentHasData = targetRole === "student" && hasData;

  const title =
    targetRole === "teacher"
      ? t("account.roleSwitch.titleTeacher")
      : step === 1
      ? t("account.roleSwitch.titleStudentStep1")
      : t("account.roleSwitch.titleStudentStep2");

  const icon = targetRole === "teacher" ? <GraduationCapIcon size={22} /> : <BookOpenIcon size={22} />;

  return (
    <ModernDialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={title}
      icon={icon}
      showClose={!submitting}
      maxWidth="xs"
    >
      <Box sx={{ py: 1 }}>
        {targetRole === "teacher" ? (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, lineHeight: 1.6 }}>
              {t("account.roleSwitch.descTeacher")}
            </Typography>
            <Box sx={{ display: "flex", gap: 1.5, justifyContent: "flex-end", mt: 2 }}>
              <ModernButton buttonVariant="secondary" onClick={onClose} disabled={submitting}>
                {t("common.cancel")}
              </ModernButton>
              <ModernButton
                buttonVariant="primary"
                onClick={handleConfirmRoleChange}
                loading={submitting}
              >
                {t("account.roleSwitch.confirmTeacher")}
              </ModernButton>
            </Box>
          </>
        ) : (
          <>
            {step === 1 ? (
              <>
                {isTeacherToStudentHasData ? (
                  <ModernAlert severity="warning" icon={<AlertIcon size={20} />} sx={{ mb: 2 }}>
                    {t("account.roleSwitch.warningHasData", {
                      courses: stats.createdCoursesCount,
                      classes: stats.classesCount,
                    })}
                  </ModernAlert>
                ) : (
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, lineHeight: 1.6 }}>
                    {t("account.roleSwitch.descStudentNoData")}
                  </Typography>
                )}
                <Box sx={{ display: "flex", gap: 1.5, justifyContent: "flex-end", mt: 2 }}>
                  <ModernButton buttonVariant="secondary" onClick={onClose} disabled={submitting}>
                    {t("common.cancel")}
                  </ModernButton>
                  {isTeacherToStudentHasData ? (
                    <ModernButton
                      buttonVariant="warning"
                      onClick={() => setStep(2)}
                      loading={loadingStats}
                    >
                      {t("account.roleSwitch.nextStep")}
                    </ModernButton>
                  ) : (
                    <ModernButton
                      buttonVariant="primary"
                      onClick={handleConfirmRoleChange}
                      loading={submitting}
                    >
                      {t("account.roleSwitch.confirmStudent")}
                    </ModernButton>
                  )}
                </Box>
              </>
            ) : (
              <>
                <ModernAlert severity="error" icon={<AlertIcon size={20} />} sx={{ mb: 2 }}>
                  {t("account.roleSwitch.countdownWarning")}
                </ModernAlert>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, lineHeight: 1.6 }}>
                  {t("account.roleSwitch.countdownDesc")}
                </Typography>
                <Box sx={{ display: "flex", gap: 1.5, justifyContent: "flex-end", mt: 2 }}>
                  <ModernButton
                    buttonVariant="secondary"
                    onClick={() => setStep(1)}
                    disabled={submitting}
                  >
                    {t("common.back")}
                  </ModernButton>
                  <ModernButton
                    buttonVariant="danger"
                    onClick={handleConfirmRoleChange}
                    loading={submitting}
                    disabled={countdown > 0}
                  >
                    {countdown > 0
                      ? t("account.roleSwitch.countdownBtn", { seconds: countdown })
                      : t("account.roleSwitch.confirmStudentFinal")}
                  </ModernButton>
                </Box>
              </>
            )}
          </>
        )}
      </Box>
    </ModernDialog>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/Auth/RoleSwitchModal.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit Task 2**

```bash
git add src/components/Auth/RoleSwitchModal.tsx src/components/Auth/RoleSwitchModal.test.tsx
git commit -m "feat(auth): create reusable RoleSwitchModal component"
```

---

### Task 3: Integrate `RoleSwitchModal` in `HeaderAuth` & `ProfileSection`

**Files:**

- Modify: `src/components/Header/components/HeaderAuth.tsx`
- Modify: `src/components/Auth/ProfileSection.tsx`
- Test: `src/components/Header/components/HeaderAuth.test.tsx`
- Test: `src/components/Auth/ProfileSection.test.tsx`

- [ ] **Step 1: Add MenuItem in `HeaderAuth` and button in `ProfileSection`**

In `HeaderAuth.tsx`:
Add state `[roleSwitchOpen, setRoleSwitchOpen] = useState(false)` and add MenuItem for role change if `user.role !== "admin"`.

In `ProfileSection.tsx`:
Add state `[roleSwitchOpen, setRoleSwitchOpen] = useState(false)` and add "Thay đổi vai trò" button beside role chip if `user.role !== "admin"`.

- [ ] **Step 2: Run tests for HeaderAuth and ProfileSection**

Run: `npx vitest run src/components/Header/components/HeaderAuth.test.tsx src/components/Auth/ProfileSection.test.tsx`
Expected: PASS

- [ ] **Step 3: Commit Task 3**

```bash
git add src/components/Header/components/HeaderAuth.tsx src/components/Auth/ProfileSection.tsx
git commit -m "feat(auth): integrate RoleSwitchModal in HeaderAuth and ProfileSection"
```

---

## Verification & Final Check

- Run `npm run test` to verify all Vitest unit tests pass.
- Verify test coverage on new files is >= 70%.
