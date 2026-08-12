# Guest Mode & Share Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a teacher share a course via a Google-Drive-style link so anyone with the link can learn as an anonymous **guest** — real content, real scoring, but nothing persisted to the DB.

**Architecture:** Guest Mode is an anonymous variant of the existing **preview mode** (D-227): both render the player and grade quizzes _without persisting_. A nullable `Course.shareToken` gates guest access (independent of `visibility`). Read/grade API routes gain a "guest-via-token" branch that mirrors the preview no-persist path; guest completion/scoring lives in `localStorage`. Assignment, Discussion, Notes and Certificates stay locked behind login (conversion hook).

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Prisma 7 (Postgres/Supabase, `littlehouse` schema), Better Auth, Vitest + React Testing Library (mocked Prisma for backend).

## Global Constraints

- **i18n:** every user-facing string uses i18n keys in **both** `src/i18n/messages/vi.ts` and `en.ts`, identical shape. Never hardcode text in components.
- **Commits:** author every commit as `lcdkhoa <lcdkhoa@hotmail.com>`; **do NOT** add any `Co-Authored-By:` trailer.
- **Tables** live in the `littlehouse` Postgres schema (`@@schema("littlehouse")`, `@@map(...)`).
- **Migrations** are hand-authored under `prisma/migrations/<timestamp>_<name>/migration.sql` (schema-qualified SQL, `_init` style) and applied with `npm run db:migrate:deploy`; run `npm run db:generate` after editing the schema.
- **Never alter the authenticated persist path.** Every guest branch is _additive_; a logged-in student/teacher/co-teacher/admin must behave exactly as before (guard against D-227/D-182 regressions).
- **Never hand-roll answer comparison.** Reuse `gradeQuestion` / `answerMatches` — guests grade through the same code and the same answer-key strippers as real students (answer keys never reach the client).
- **Testing (D-213):** cover every role/mode branch (guest vs authenticated student vs owner-preview vs co-teacher vs admin) and assert observable behavior, not mock calls. Backend tests mock Prisma via `test/prisma-mock` (`prismaMock`, `resetPrismaMock`); localStorage/component tests use RTL + jsdom. Keep coverage ratchet ≥ current floor; every new file in `src/lib`/`src/app/api`/`src/hooks` and every logic-bearing component gets a `.test.ts(x)`.
- **Node runtime routes:** DB routes set `export const runtime = "nodejs"; export const dynamic = "force-dynamic";`.

---

## File Structure

**New files**

- `src/lib/share-access.ts` (+ `.test.ts`) — token generation + guest resolution/verification (`server-only`).
- `src/app/api/courses/[id]/share/route.ts` (+ `.test.ts`) — POST (enable/rotate) / DELETE (disable).
- `src/hooks/useGuestSession.ts` (+ `.test.ts`) — localStorage guest name + completion + quiz scores, per course.
- `src/app/courses/components/GuestEntryDialog.tsx` (+ `.test.tsx`) — "Bạn là ai?" identity dialog.
- `src/app/teach/components/ShareCourseDialog.tsx` (+ `.test.tsx`) — teacher share dialog.

**Modified files**

- `prisma/schema.prisma` — add `Course.shareToken String? @unique`.
- `prisma/migrations/20260723000000_course_share_token/migration.sql` — new migration.
- `src/configs/admin-audit-actions.ts` — register `course.share.*` actions.
- `src/proxy.ts` — allow `/courses/[slug]/learn?share=` for anonymous visitors.
- `src/utils/get-course-player.ts` — accept a `guest` option (token grants view; skip DB).
- `src/app/courses/[slug]/learn/page.tsx` — resolve guest, thread `isGuest`/`shareToken` down.
- `src/app/api/lessons/[id]/quiz/start/route.ts` — guest branch (mirror preview).
- `src/app/api/lessons/[id]/quiz/submit/route.ts` — guest branch (mirror preview0).
- `src/app/api/lessons/[id]/content/route.ts` — token grants guest view.
- `src/app/courses/components/QuizRunner.tsx` — pass `shareToken`; guest skips `router.refresh()` + localStorage answer restore.
- `src/app/courses/components/LessonPane.tsx` — `isGuest`/`shareToken` props; guest banner; lock ASSIGNMENT/DISCUSSION; localStorage completion.
- `src/app/courses/components/LessonActions.tsx` — guest completion → localStorage.
- `src/app/teach/components/CourseEditor.tsx` — "Chia sẻ khóa học…" button + dialog.
- `src/i18n/messages/en.ts` + `vi.ts` — new keys (added within the tasks that use them).

---

## Task 1: Add `Course.shareToken` (schema + migration)

**Files:**

- Modify: `prisma/schema.prisma` (Course model, ~`:442-495`)
- Create: `prisma/migrations/20260723000000_course_share_token/migration.sql`

**Interfaces:**

- Produces: `Course.shareToken: string | null` (unique). `null` = share off; a value = "anyone with link" (Guest Mode on).

- [ ] **Step 1: Add the column to the schema**

In `prisma/schema.prisma`, inside `model Course`, add after the `visibility` line:

```prisma
  visibility    Visibility           @default(DRAFT)
  shareToken    String?              @unique // null = share link off; value = "anyone with link" guest access (independent of visibility)
```

- [ ] **Step 2: Hand-author the migration**

Create `prisma/migrations/20260723000000_course_share_token/migration.sql`:

```sql
-- Add nullable shareToken for Guest Mode share links (independent of visibility).
ALTER TABLE "littlehouse"."courses" ADD COLUMN "shareToken" TEXT;
CREATE UNIQUE INDEX "courses_shareToken_key" ON "littlehouse"."courses"("shareToken");
```

- [ ] **Step 3: Regenerate the client + apply**

Run: `npm run db:generate`
Then: `npm run db:migrate:deploy`
Expected: client regenerates with `shareToken` on `Course`; migration applies with no data loss.

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit` (note: stale `.next/dev/types` can mask semantic checks — a full `npm run build` is the reliable gate before pushing).
Expected: no new type errors.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260723000000_course_share_token
git commit -m "feat(guest-mode): add Course.shareToken column + migration"
```

---

## Task 2: `share-access.ts` — token generation + guest resolution

**Files:**

- Create: `src/lib/share-access.ts`
- Test: `src/lib/share-access.test.ts`

**Interfaces:**

- Consumes: `prisma` (`@/lib/prisma`).
- Produces:
  - `generateShareToken(): string` — 18-char hex.
  - `type ShareGuest = { kind: "guest"; courseId: string; slug: string }`.
  - `resolveShareGuest(slug: string, token: string | undefined | null): Promise<ShareGuest | null>` — slug+token must match a course.
  - `verifyShareToken(courseId: string, token: string | undefined | null): Promise<boolean>` — token matches that course.

- [ ] **Step 1: Write the failing test**

`src/lib/share-access.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { generateShareToken, resolveShareGuest, verifyShareToken } from "./share-access";

beforeEach(() => resetPrismaMock());

describe("generateShareToken", () => {
  it("returns an 18-char hex string, unique across calls", () => {
    const a = generateShareToken();
    const b = generateShareToken();
    expect(a).toMatch(/^[0-9a-f]{18}$/);
    expect(a).not.toBe(b);
  });
});

describe("resolveShareGuest", () => {
  it("returns null when token is missing", async () => {
    expect(await resolveShareGuest("slug", undefined)).toBeNull();
    expect(await resolveShareGuest("slug", "")).toBeNull();
  });

  it("returns a guest when slug + token match a course", async () => {
    prismaMock.course.findFirst.mockResolvedValue({ id: "c1", slug: "s1" } as never);
    const g = await resolveShareGuest("s1", "tok");
    expect(g).toEqual({ kind: "guest", courseId: "c1", slug: "s1" });
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith({
      where: { slug: "s1", shareToken: "tok" },
      select: { id: true, slug: true },
    });
  });

  it("returns null when no course matches the token", async () => {
    prismaMock.course.findFirst.mockResolvedValue(null as never);
    expect(await resolveShareGuest("s1", "bad")).toBeNull();
  });
});

describe("verifyShareToken", () => {
  it("is false when token missing", async () => {
    expect(await verifyShareToken("c1", null)).toBe(false);
  });

  it("is true only when the token matches that course", async () => {
    prismaMock.course.findFirst.mockResolvedValue({ id: "c1" } as never);
    expect(await verifyShareToken("c1", "tok")).toBe(true);
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith({
      where: { id: "c1", shareToken: "tok" },
      select: { id: true },
    });
  });

  it("is false when no row matches", async () => {
    prismaMock.course.findFirst.mockResolvedValue(null as never);
    expect(await verifyShareToken("c1", "tok")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/share-access.test.ts`
Expected: FAIL — cannot find module `./share-access`.

- [ ] **Step 3: Write the implementation**

`src/lib/share-access.ts`:

```ts
import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type ShareGuest = { kind: "guest"; courseId: string; slug: string };

/** Opaque, unguessable share-link token (9 bytes → 18 hex chars). */
export function generateShareToken(): string {
  return randomBytes(9).toString("hex");
}

/**
 * Resolve an anonymous guest from a share link: the (slug, token) pair must
 * match a course whose `shareToken` equals `token`. Returns null otherwise —
 * a wrong/rotated/empty token yields no access. Used by the player loader.
 */
export async function resolveShareGuest(
  slug: string,
  token: string | undefined | null,
): Promise<ShareGuest | null> {
  if (!token) return null;
  const course = await prisma.course.findFirst({
    where: { slug, shareToken: token },
    select: { id: true, slug: true },
  });
  return course ? { kind: "guest", courseId: course.id, slug: course.slug } : null;
}

/**
 * Whether `token` is the active share token for `courseId`. Used by API routes
 * that only know the lesson's courseId (via getLessonGate) to admit a guest.
 */
export async function verifyShareToken(
  courseId: string,
  token: string | undefined | null,
): Promise<boolean> {
  if (!token) return false;
  const course = await prisma.course.findFirst({
    where: { id: courseId, shareToken: token },
    select: { id: true },
  });
  return course != null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/share-access.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```bash
git add src/lib/share-access.ts src/lib/share-access.test.ts
git commit -m "feat(guest-mode): share-access lib (token gen + guest resolution)"
```

---

## Task 3: Share API route (`POST`/`DELETE /api/courses/[id]/share`)

**Files:**

- Create: `src/app/api/courses/[id]/share/route.ts`
- Test: `src/app/api/courses/[id]/share/route.test.ts`
- Modify: `src/configs/admin-audit-actions.ts` (register `course.share.enable|disable|rotate`)

**Interfaces:**

- Consumes: `requirePermission` (`@/lib/auth`), `getCourseOwner` (`@/lib/course-access`), `generateShareToken` (`@/lib/share-access`), `logAdminAction` (`@/lib/admin-audit`), `handleApiError`/`jsonOk`/`jsonError` (`@/lib/api-helpers`).
- Produces: `POST` → `{ token: string, url: string }`; `DELETE` → `{ disabled: true }`. Owner/co-teacher only (owner-only power via `requireOwner: true`), no tier gate.

- [ ] **Step 1: Register audit actions**

In `src/configs/admin-audit-actions.ts`, add to the `ADMIN_AUDIT_ACTIONS` list (keep `course` resource which already exists): `"course.share.enable"`, `"course.share.disable"`, `"course.share.rotate"`.

- [ ] **Step 2: Write the failing test**

`src/app/api/courses/[id]/share/route.test.ts`:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requirePermission: vi.fn() };
});
vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ generateShareToken: () => "tok123456789012345" }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { DELETE, POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";

const mockedPerm = vi.mocked(requirePermission);
const mockedOwner = vi.mocked(getCourseOwner);

function makeReq(body?: unknown): NextRequest {
  const url = "http://localhost/api/courses/c1/share";
  return {
    headers: new Headers(),
    method: "POST",
    url,
    nextUrl: new URL(url),
    json: async () => body ?? {},
  } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  mockedPerm.mockReset();
  mockedOwner.mockReset();
  mockedPerm.mockResolvedValue({ user: { id: "u1", email: "o@x.com" } } as never);
  mockedOwner.mockResolvedValue({ courseId: "c1", ownerId: "u1", ownerTier: "free" } as never);
});

describe("POST /api/courses/[id]/share", () => {
  it("enables the link, generating a token", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ shareToken: null } as never);
    prismaMock.course.update.mockResolvedValue({
      slug: "s1",
      shareToken: "tok123456789012345",
    } as never);
    const res = await POST(makeReq(), params);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.token).toBe("tok123456789012345");
    expect(json.data.url).toContain("/courses/s1/learn?share=tok123456789012345");
    expect(prismaMock.course.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "c1" }, data: { shareToken: "tok123456789012345" } }),
    );
  });

  it("keeps the existing token when already enabled and not rotating", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ shareToken: "existing", slug: "s1" } as never);
    const res = await POST(makeReq(), params);
    const json = await res.json();
    expect(json.data.token).toBe("existing");
    expect(prismaMock.course.update).not.toHaveBeenCalled();
  });

  it("rotates to a new token when { rotate: true }", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ shareToken: "existing", slug: "s1" } as never);
    prismaMock.course.update.mockResolvedValue({
      slug: "s1",
      shareToken: "tok123456789012345",
    } as never);
    const res = await POST(makeReq({ rotate: true }), params);
    const json = await res.json();
    expect(json.data.token).toBe("tok123456789012345");
    expect(prismaMock.course.update).toHaveBeenCalled();
  });

  it("404s when the course does not exist", async () => {
    mockedOwner.mockResolvedValue(null as never);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("propagates 403 from requirePermission (non-owner)", async () => {
    mockedPerm.mockRejectedValue(new AuthError(403, "forbidden"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/courses/[id]/share", () => {
  it("disables the link (token → null)", async () => {
    prismaMock.course.update.mockResolvedValue({ shareToken: null } as never);
    const res = await DELETE(makeReq(), params);
    const json = await res.json();
    expect(json.data.disabled).toBe(true);
    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { shareToken: null },
    });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run "src/app/api/courses/[id]/share/route.test.ts"`
Expected: FAIL — cannot find `./route`.

- [ ] **Step 4: Write the route**

`src/app/api/courses/[id]/share/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { logAdminAction } from "@/lib/admin-audit";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { generateShareToken } from "@/lib/share-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function shareUrl(slug: string, token: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  return `${base}/courses/${slug}/learn?share=${token}`;
}

// POST — enable the share link (idempotent) or rotate it. Body: { rotate?: boolean }.
// Owner-only power (co-teachers included via requireOwner team logic), not tier-gated.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");
    const ctx = await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });

    const body = (await req.json().catch(() => ({}))) as { rotate?: boolean };
    const course = await prisma.course.findUnique({
      where: { id },
      select: { shareToken: true, slug: true },
    });
    if (!course) return jsonError(404, "Course not found");

    let token = course.shareToken;
    const rotating = Boolean(body.rotate) || !token;
    if (rotating) {
      token = generateShareToken();
      const updated = await prisma.course.update({
        where: { id },
        data: { shareToken: token },
        select: { slug: true, shareToken: true },
      });
      token = updated.shareToken!;
      await logAdminAction({
        actor: ctx.user!,
        action: course.shareToken ? "course.share.rotate" : "course.share.enable",
        resource: "course",
        targetId: id,
        targetLabel: updated.slug,
      });
    }
    return jsonOk({ token, url: shareUrl(course.slug, token!) });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/share");
  }
}

// DELETE — disable the share link (token → null). Never tier-gated so a
// downgraded owner can always turn it off.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");
    const ctx = await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });
    await prisma.course.update({ where: { id }, data: { shareToken: null } });
    await logAdminAction({
      actor: ctx.user!,
      action: "course.share.disable",
      resource: "course",
      targetId: id,
    });
    return jsonOk({ disabled: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/share");
  }
}
```

Add the missing import at the top: `import { prisma } from "@/lib/prisma";`.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run "src/app/api/courses/[id]/share/route.test.ts"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add "src/app/api/courses/[id]/share" src/configs/admin-audit-actions.ts
git commit -m "feat(guest-mode): share enable/disable/rotate API route"
```

---

## Task 4: Middleware — allow `/learn?share=` for anonymous visitors

**Files:**

- Modify: `src/proxy.ts` (`isPublicPath` ~`:26-38`, gate ~`:81-87`)
- Test: `src/proxy.test.ts` (add cases; create if absent)

**Interfaces:**

- Consumes: nothing new.
- Produces: anonymous requests to `/courses/[slug]/learn?share=<x>` are NOT redirected to login. Token validity is still checked in the loader (Task 6), not here.

- [ ] **Step 1: Write the failing test**

Add to `src/proxy.test.ts` (mirror existing cases; if the file doesn't exist, create it modeled on other middleware tests — mock `better-auth/cookies`'s `getSessionCookie` to return `null`):

```ts
it("lets an anonymous /learn?share= request through (guest link)", () => {
  const req = makeReq("/courses/my-course/learn", "?share=tok123");
  const res = proxy(req);
  // No redirect to /login
  expect(res.headers.get("location")).toBeNull();
});

it("still redirects anonymous /learn with no share token", () => {
  const req = makeReq("/courses/my-course/learn", "");
  const res = proxy(req);
  expect(res.headers.get("location")).toContain("/login");
});
```

(Where `makeReq(path, search)` builds a `NextRequest`-like object with `nextUrl = new URL("http://localhost"+path+search)` and `getSessionCookie` mocked to `null`.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/proxy.test.ts`
Expected: FAIL — anonymous `/learn?share=` currently redirects to `/login`.

- [ ] **Step 3: Implement the exception**

In `src/proxy.ts`, replace the optimistic auth gate block (~`:81-87`) with a share-aware version:

```ts
// A shared course link lets an anonymous guest into the player. The token is
// only VALIDATED in the loader — middleware just widens the gate for the route.
const sharedLearn = /^\/courses\/[^/]+\/learn$/.test(pathname) && nextUrl.searchParams.has("share");

if (!isPublicPath(pathname) && !sharedLearn && !getSessionCookie(request)) {
  const url = nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(url);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/proxy.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/proxy.ts src/proxy.test.ts
git commit -m "feat(guest-mode): allow anonymous /learn?share= through middleware"
```

---

## Task 5: `getCoursePlayerData` — accept a guest option

**Files:**

- Modify: `src/utils/get-course-player.ts` (`:86-89` signature; `:126-138` gate)
- Test: `src/utils/get-course-player.test.ts` (add guest cases)

**Interfaces:**

- Consumes: `ShareGuest` (`@/lib/share-access`).
- Produces: `getCoursePlayerData(slug, user, opts?: { guest?: ShareGuest | null })`. When `guest` is supplied and matches the resolved course, the visibility gate is bypassed (token grants view), `enrolled = false`, `resumeLessonId = null`, all lesson `status = "NOT_STARTED"`, `isOwnerOrAdmin = false`. Module locks (schedule/password) still apply.

- [ ] **Step 1: Write the failing test**

Add to `src/utils/get-course-player.test.ts` (mock prisma; a PRIVATE course + a guest whose `courseId` matches the found course):

```ts
it("admits a guest via matching token on a PRIVATE course (no DB progress)", async () => {
  prismaMock.course.findUnique.mockResolvedValue({
    id: "c1",
    slug: "s1",
    title: "T",
    excerpt: "",
    description: null,
    coverImage: null,
    tags: [],
    visibility: "PRIVATE",
    ownerId: "owner",
    accentKey: null,
    invites: [],
    enrollments: [],
    teachers: [],
    modules: [/* one module, one READING lesson — mirror existing fixtures */],
  } as never);

  const data = await getCoursePlayerData("s1", null, {
    guest: { kind: "guest", courseId: "c1", slug: "s1" },
  });
  expect(data).not.toBeNull();
  expect(data!.enrolled).toBe(false);
  expect(data!.isOwnerOrAdmin).toBe(false);
  expect(data!.resumeLessonId).toBeNull();
  expect(data!.progress.completed).toBe(0);
  // No LessonProgress / ModuleUnlock queries for a guest:
  expect(prismaMock.lessonProgress.findMany).not.toHaveBeenCalled();
});

it("rejects a guest whose token courseId does not match the course", async () => {
  prismaMock.course.findUnique.mockResolvedValue({
    id: "c1",
    visibility: "PRIVATE",
    ownerId: "owner",
    invites: [],
    enrollments: [],
    teachers: [],
    modules: [],
  } as never);
  const data = await getCoursePlayerData("s1", null, {
    guest: { kind: "guest", courseId: "OTHER", slug: "s1" },
  });
  expect(data).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/get-course-player.test.ts`
Expected: FAIL — the guest is rejected by the visibility gate (returns null) / signature rejects the 3rd arg.

- [ ] **Step 3: Implement the guest option**

In `src/utils/get-course-player.ts`:

1. Import the type:

```ts
import type { ShareGuest } from "@/lib/share-access";
```

2. Change the signature (`:86-89`):

```ts
export async function getCoursePlayerData(
  slug: string,
  user: AuthUser | null,
  opts: { guest?: ShareGuest | null } = {},
): Promise<CoursePlayerData | null> {
```

3. After the course is fetched, compute a guest flag and fold it into the gate. Replace the gate block (`:126-138`) with:

```ts
const isOwnerOrAdmin =
  !!user && (user.role === "admin" || user.id === course.ownerId || course.teachers.length > 0);

// A guest is admitted iff their share token resolved to THIS course (Task 2).
const isGuest = !user && !!opts.guest && opts.guest.courseId === course.id;

const enrollment = course.enrollments[0] ?? null;
const enrolled = enrollment != null;
const resumeLessonId = isGuest ? null : (enrollment?.lastLessonId ?? null);

if (
  !isOwnerOrAdmin &&
  !isGuest &&
  !canViewCourse(course, user, { invited: course.invites.length > 0, enrolled })
) {
  return null;
}
```

4. The existing progress/unlocks block is already `if (user)`-gated (`:144-157`), so a guest naturally skips `lessonProgress`/`moduleUnlock` queries — no change needed there. Confirm `enrolled`/`resumeLessonId` above replace the old lines so they aren't declared twice.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/get-course-player.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/get-course-player.ts src/utils/get-course-player.test.ts
git commit -m "feat(guest-mode): getCoursePlayerData admits token guests, skips DB progress"
```

---

## Task 6: Player loader — resolve guest + thread flags down

**Files:**

- Modify: `src/app/courses/[slug]/learn/page.tsx`

**Interfaces:**

- Consumes: `resolveShareGuest` (`@/lib/share-access`), `getCoursePlayerData` opts (Task 5).
- Produces: passes `isGuest: boolean` and `shareToken: string | null` into `LessonPane` (Task 12) and `PlayerShell`/`PlayerProgressBar`/`PlayerRail` continue to receive `preview`-style flags. A logged-in user ignores `?share` entirely.

- [ ] **Step 1: Resolve the guest in the loader**

In `src/app/courses/[slug]/learn/page.tsx`:

1. Add to `searchParams` type (`:26-30`): `share?: string | string[];`.
2. After `const sp = await searchParams;`, add:

```ts
const shareToken = typeof sp.share === "string" ? sp.share : undefined;
```

3. Replace the user/data resolution (`:48-50`) with:

```ts
const user = await getCurrentUser();
// Logged-in users ignore the share token and learn normally (persisted).
const guest = !user && shareToken ? await resolveShareGuest(slug, shareToken) : null;
const data = await getCoursePlayerData(slug, user, { guest });
if (!data) notFound();

const isGuest = !user && !!guest;
```

4. Import at top:

```ts
import { resolveShareGuest } from "@/lib/share-access";
```

- [ ] **Step 2: Keep the share token sticky across in-player navigation**

Guests navigate by `?lesson=…`; the token must ride along like `previewSuffix` does. Update the prev/next href construction (`:77-83`) to append the token for guests:

```ts
const guestSuffix = isGuest && shareToken ? `&share=${shareToken}` : "";
const navSuffix = `${previewSuffix}${guestSuffix}`;
const prevHref =
  index > 0 ? `/courses/${slug}/learn?lesson=${flat[index - 1].lesson.id}${navSuffix}` : null;
const nextHref =
  index >= 0 && index < flat.length - 1
    ? `/courses/${slug}/learn?lesson=${flat[index + 1].lesson.id}${navSuffix}`
    : null;
```

Also pass `shareToken` into `PlayerRail` so its lesson links carry it — add prop `guestShareToken={isGuest ? shareToken : undefined}` (Task 12 note: rail appends `&share=` when present). For this task, just pass the prop; the rail change is in Task 12.

- [ ] **Step 3: Pass guest flags to `LessonPane`**

In the `pane={ … <LessonPane … /> }` block (`:143-159`), add props:

```tsx
isGuest={isGuest}
shareToken={isGuest ? (shareToken ?? null) : null}
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: fails only where `LessonPane`/`PlayerRail` don't yet accept the new props — those are added in Task 12. (This task compiles once Task 12 lands; commit together if needed, or add the props as optional first. To keep this task independently green, make the new `LessonPane`/`PlayerRail` props **optional** in Task 12 and land Task 12 before running a full build.)

- [ ] **Step 5: Commit**

```bash
git add "src/app/courses/[slug]/learn/page.tsx"
git commit -m "feat(guest-mode): loader resolves share guest and threads flags down"
```

---

## Task 7: Quiz `start` route — guest branch

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/start/route.ts`
- Test: `src/app/api/lessons/[id]/quiz/start/route.test.ts` (add guest cases)

**Interfaces:**

- Consumes: `getAuthContext` (`@/lib/auth`), `verifyShareToken` (`@/lib/share-access`).
- Produces: an anonymous request with a valid `?share=` token draws the served set and returns `{ attemptId: null, startedAt, timeLimitSeconds, passingScore, questions, proctor }` — **no** `QuizAttempt` created, **no** enrollment/cap check. Anonymous with no valid token → 401. Behavior for authenticated users is unchanged.

- [ ] **Step 1: Write the failing test**

Add to the existing `route.test.ts` (extend its mocks with `getAuthContext` and `verifyShareToken`):

```ts
// add to the vi.mock("@/lib/auth", …) return: getAuthContext: vi.fn()
// add: vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn() }));

it("guest with a valid share token draws questions without creating an attempt", async () => {
  vi.mocked(getAuthContext).mockResolvedValue({ user: null } as never);
  vi.mocked(verifyShareToken).mockResolvedValue(true);
  mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false }); // token grants view instead
  prismaMock.quiz.findUnique.mockResolvedValue(examQuiz as never);

  const res = await POST(makeReq(undefined, "?share=tok"), params);
  const json = await res.json();
  expect(json.success).toBe(true);
  expect(json.data.attemptId).toBeNull();
  expect(json.data.questions).toHaveLength(examQuiz.questions.length);
  expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
  expect(mockedAssertLearner).not.toHaveBeenCalled();
});

it("anonymous with no valid token is unauthorized", async () => {
  vi.mocked(getAuthContext).mockResolvedValue({ user: null } as never);
  vi.mocked(verifyShareToken).mockResolvedValue(false);
  const res = await POST(makeReq(undefined, ""), params);
  expect(res.status).toBe(401);
});
```

(Keep the existing authenticated tests; switch their `requireAuth` mock so the handler's new `getAuthContext` returns a user — see Step 3.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/start/route.test.ts"`
Expected: FAIL (guest path 401/undefined).

- [ ] **Step 3: Implement the guest branch**

In `src/app/api/lessons/[id]/quiz/start/route.ts`, replace the auth/gate/preview preamble (`:28-42`) with:

```ts
const { id } = await params;
const ctx = await getAuthContext(req);
const user = ctx.user;
const gate = await getLessonGate(id, user);
if (!gate) return jsonError(404, "Lesson not found");

// Guest via share token (Task 2): token must match the lesson's course. A guest
// walks the exact student exam draw but persists NOTHING (like preview, D-227).
const shareToken = req.nextUrl.searchParams.get("share");
const guest = !user && (await verifyShareToken(gate.courseId, shareToken));
if (!user && !guest) return jsonError(401, "Authentication required");
if (!guest && !gate.canView) return jsonError(404, "Lesson not found");
if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

const preview = req.nextUrl.searchParams.get("preview") === "1" && gate.isOwnerOrAdmin;
// Ephemeral = grade/draw without persisting: owner preview OR anonymous guest.
const ephemeral = preview || guest;
if (!ephemeral) assertLearner(user!);
```

Then replace the persistence guard (`:60-95`, the `if (!preview) { … }` block) so it runs only for a real attempt:

```ts
let attemptId: string | null = null;
let startedAt: Date | null = new Date();
if (!ephemeral) {
  const enrolled = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId: user!.id, courseId: gate.courseId } },
    select: { id: true },
  });
  if (!enrolled) throw new AuthError(403, "Enroll in this course to take the quiz");
  const attemptCap = quiz.maxAttempts;
  const attempt = await prisma.$transaction(
    async (tx) => {
      const used = await tx.quizAttempt.count({ where: { userId: user!.id, lessonId: id } });
      if (attemptCap != null && used >= attemptCap)
        throw new RateLimitError("Quiz attempt limit reached");
      return tx.quizAttempt.create({
        data: {
          userId: user!.id,
          lessonId: id,
          score: null,
          passed: null,
          servedQuestions: served as unknown as Prisma.InputJsonValue,
          startedAt: new Date(),
        },
        select: { id: true, startedAt: true },
      });
    },
    { isolationLevel: "Serializable" },
  );
  attemptId = attempt.id;
  startedAt = attempt.startedAt;
}
```

Update imports: add `getAuthContext` to the `@/lib/auth` import, add `import { verifyShareToken } from "@/lib/share-access";`. Remove the now-unused top-level `requireAuth` if nothing else uses it (keep `AuthError`, `assertLearner`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/start/route.test.ts"`
Expected: PASS (guest + authenticated + anonymous-401).

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/lessons/[id]/quiz/start"
git commit -m "feat(guest-mode): quiz start guest branch (draw without persisting)"
```

---

## Task 8: Quiz `submit` route — guest branch

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/submit/route.ts`
- Test: `src/app/api/lessons/[id]/quiz/submit/route.test.ts` (add guest cases)

**Interfaces:**

- Consumes: `getAuthContext`, `verifyShareToken`.
- Produces: an anonymous request with a valid `?share=` token grades the (optionally `servedQuestionIds`-restricted) set and returns `{ score, passed, passingScore, earned, totalPoints, results, durationSeconds }` with **no** `QuizAttempt`/`LessonProgress`/`Enrollment` writes and no cert issuance. **Parity:** identical grading to a real attempt on the same served set.

- [ ] **Step 1: Write the failing test**

Add to `route.test.ts` (extend mocks with `getAuthContext`, `verifyShareToken`):

```ts
it("guest grades a submission identically but persists nothing", async () => {
  vi.mocked(getAuthContext).mockResolvedValue({ user: null } as never);
  vi.mocked(verifyShareToken).mockResolvedValue(true);
  mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false });
  prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz as never); // reuse existing fixture

  const res = await POST(makeReq({ answers: correctAnswers }, "?share=tok"), params);
  const json = await res.json();
  expect(json.success).toBe(true);
  expect(json.data.passed).toBe(true);
  expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
  expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
});

it("guest exam grades only the echoed servedQuestionIds", async () => {
  vi.mocked(getAuthContext).mockResolvedValue({ user: null } as never);
  vi.mocked(verifyShareToken).mockResolvedValue(true);
  mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false });
  prismaMock.quiz.findUnique.mockResolvedValue(examQuiz as never);
  const res = await POST(
    makeReq({ answers: {/*…*/}, servedQuestionIds: ["que1"] }, "?share=tok"),
    params,
  );
  expect((await res.json()).success).toBe(true);
  expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/submit/route.test.ts"`
Expected: FAIL.

- [ ] **Step 3: Implement the guest branch**

In `src/app/api/lessons/[id]/quiz/submit/route.ts`:

1. Replace the auth/gate preamble (`:27-32`) with the same `getAuthContext` + `verifyShareToken` guard as Task 7 (compute `guest`, 401 if neither user nor guest, 404 if `!guest && !gate.canView`, 403 on lock unless owner).

2. Change the preview flag (`:50`) to fold in guest:

```ts
const preview0 = (req.nextUrl.searchParams.get("preview") === "1" && gate.isOwnerOrAdmin) || guest;
```

This makes the existing exam served-ids branch (`:62-71`) and the no-persist return (`:102-114`) apply to guests automatically — a guest hits the `else if (exam && preview0 && servedQuestionIds…)` grading path and returns before `assertLearner(user)`.

3. Guard the `assertLearner(user)` after the no-persist return (`:114`) — it already only runs when `!preview0`, and for a guest `user` is null, so it must be unreachable for guests. Confirm the early `return jsonOk({...})` at `:102-114` fires for `preview0` (now including guest) before any `user`-dependent code. No further change if so.

Update imports as in Task 7.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/submit/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Parity test (D-213)**

Add a test asserting a guest and an authenticated learner submitting the **same answers** to the **same quiz** get the **same** `score`/`passed`/`results`, differing only in persistence (guest: no `quizAttempt.create`; learner: one write). Place it in the same file.

- [ ] **Step 6: Commit**

```bash
git add "src/app/api/lessons/[id]/quiz/submit"
git commit -m "feat(guest-mode): quiz submit guest branch (grade without persisting) + parity test"
```

---

## Task 9: Content route — token grants guest view

**Files:**

- Modify: `src/app/api/lessons/[id]/content/route.ts`
- Test: `src/app/api/lessons/[id]/content/route.test.ts` (add guest case)

**Interfaces:**

- Consumes: `verifyShareToken`.
- Produces: an anonymous request with a valid `?share=` token can read a READING/ASSIGNMENT/DISCUSSION body on a non-PUBLIC course (module not locked). Without a token, behavior is unchanged (PUBLIC-only anonymous view).

- [ ] **Step 1: Write the failing test**

```ts
it("serves body to a guest with a valid token on a PRIVATE course", async () => {
  vi.mocked(getAuthContext).mockResolvedValue({ user: null } as never);
  vi.mocked(getLessonGate).mockResolvedValue({
    courseId: "c1",
    canView: false,
    lock: { locked: false },
  } as never);
  vi.mocked(verifyShareToken).mockResolvedValue(true);
  vi.mocked(readLessonContent).mockResolvedValue({ type: "doc", content: [] } as never);
  const res = await GET(makeReq("?share=tok"), params);
  expect((await res.json()).success).toBe(true);
});

it("404s a guest whose token does not match", async () => {
  vi.mocked(getAuthContext).mockResolvedValue({ user: null } as never);
  vi.mocked(getLessonGate).mockResolvedValue({
    courseId: "c1",
    canView: false,
    lock: { locked: false },
  } as never);
  vi.mocked(verifyShareToken).mockResolvedValue(false);
  const res = await GET(makeReq(""), params);
  expect(res.status).toBe(404);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run "src/app/api/lessons/[id]/content/route.test.ts"`
Expected: FAIL.

- [ ] **Step 3: Implement**

In `src/app/api/lessons/[id]/content/route.ts`, after `getLessonGate` (`:16-19`), replace the `canView` check:

```ts
const ctx = await getAuthContext(req);
const gate = await getLessonGate(id, ctx.user);
if (!gate) return jsonError(404, "Lesson not found");
const shareToken = req.nextUrl.searchParams.get("share");
const guest = !ctx.user && (await verifyShareToken(gate.courseId, shareToken));
if (!gate.canView && !guest) return jsonError(404, "Lesson not found");
if (gate.lock.locked) return jsonError(403, "This module is locked");
```

Add `import { verifyShareToken } from "@/lib/share-access";`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run "src/app/api/lessons/[id]/content/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/lessons/[id]/content"
git commit -m "feat(guest-mode): content route serves body to token guests"
```

---

## Task 10: `useGuestSession` hook (localStorage)

**Files:**

- Create: `src/hooks/useGuestSession.ts`
- Test: `src/hooks/useGuestSession.test.ts`

**Interfaces:**

- Produces:

```ts
type GuestQuizScore = { score: number; total: number };
function useGuestSession(courseId: string): {
  name: string | null;
  setName: (name: string) => void;
  completedLessonIds: string[];
  isCompleted: (lessonId: string) => boolean;
  markCompleted: (lessonId: string) => void;
  quizScores: Record<string, GuestQuizScore>;
  setQuizScore: (lessonId: string, score: GuestQuizScore) => void;
};
```

localStorage keys: `guest-name:<courseId>`, `guest-progress:<courseId>` (`{ completedLessonIds, quizScores }`).

- [ ] **Step 1: Write the failing test**

`src/hooks/useGuestSession.test.ts` (model on `useFavorites.test.ts`):

```ts
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useGuestSession } from "./useGuestSession";

beforeEach(() => localStorage.clear());

describe("useGuestSession", () => {
  it("starts empty", () => {
    const { result } = renderHook(() => useGuestSession("c1"));
    expect(result.current.name).toBeNull();
    expect(result.current.completedLessonIds).toEqual([]);
    expect(result.current.isCompleted("l1")).toBe(false);
  });

  it("persists the guest name per course", () => {
    const { result } = renderHook(() => useGuestSession("c1"));
    act(() => result.current.setName("Minh Anh"));
    expect(result.current.name).toBe("Minh Anh");
    expect(localStorage.getItem("guest-name:c1")).toBe("Minh Anh");
    // isolated per course
    const other = renderHook(() => useGuestSession("c2"));
    expect(other.result.current.name).toBeNull();
  });

  it("marks lessons complete idempotently and persists", () => {
    const { result } = renderHook(() => useGuestSession("c1"));
    act(() => result.current.markCompleted("l1"));
    act(() => result.current.markCompleted("l1"));
    expect(result.current.completedLessonIds).toEqual(["l1"]);
    expect(result.current.isCompleted("l1")).toBe(true);
    const stored = JSON.parse(localStorage.getItem("guest-progress:c1")!);
    expect(stored.completedLessonIds).toEqual(["l1"]);
  });

  it("stores quiz scores and marks that lesson complete", () => {
    const { result } = renderHook(() => useGuestSession("c1"));
    act(() => result.current.setQuizScore("q1", { score: 8, total: 10 }));
    expect(result.current.quizScores.q1).toEqual({ score: 8, total: 10 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/hooks/useGuestSession.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

`src/hooks/useGuestSession.ts`:

```ts
"use client";
import { useCallback, useEffect, useState } from "react";

export type GuestQuizScore = { score: number; total: number };
type Progress = { completedLessonIds: string[]; quizScores: Record<string, GuestQuizScore> };

const nameKey = (courseId: string) => `guest-name:${courseId}`;
const progressKey = (courseId: string) => `guest-progress:${courseId}`;

function readProgress(courseId: string): Progress {
  try {
    const raw = localStorage.getItem(progressKey(courseId));
    if (!raw) return { completedLessonIds: [], quizScores: {} };
    const p = JSON.parse(raw) as Partial<Progress>;
    return { completedLessonIds: p.completedLessonIds ?? [], quizScores: p.quizScores ?? {} };
  } catch {
    return { completedLessonIds: [], quizScores: {} };
  }
}

export function useGuestSession(courseId: string) {
  const [name, setNameState] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress>({ completedLessonIds: [], quizScores: {} });

  useEffect(() => {
    setNameState(localStorage.getItem(nameKey(courseId)));
    setProgress(readProgress(courseId));
  }, [courseId]);

  const persist = useCallback(
    (next: Progress) => {
      setProgress(next);
      try {
        localStorage.setItem(progressKey(courseId), JSON.stringify(next));
      } catch {
        /* storage full / disabled — guest state is best-effort */
      }
    },
    [courseId],
  );

  const setName = useCallback(
    (n: string) => {
      setNameState(n);
      try {
        localStorage.setItem(nameKey(courseId), n);
      } catch {
        /* ignore */
      }
    },
    [courseId],
  );

  const markCompleted = useCallback(
    (lessonId: string) =>
      setProgress((prev) => {
        if (prev.completedLessonIds.includes(lessonId)) return prev;
        const next = { ...prev, completedLessonIds: [...prev.completedLessonIds, lessonId] };
        try {
          localStorage.setItem(progressKey(courseId), JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      }),
    [courseId],
  );

  const setQuizScore = useCallback(
    (lessonId: string, score: GuestQuizScore) =>
      setProgress((prev) => {
        const next: Progress = {
          completedLessonIds: prev.completedLessonIds.includes(lessonId)
            ? prev.completedLessonIds
            : [...prev.completedLessonIds, lessonId],
          quizScores: { ...prev.quizScores, [lessonId]: score },
        };
        try {
          localStorage.setItem(progressKey(courseId), JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      }),
    [courseId],
  );

  const isCompleted = useCallback(
    (lessonId: string) => progress.completedLessonIds.includes(lessonId),
    [progress.completedLessonIds],
  );

  return {
    name,
    setName,
    completedLessonIds: progress.completedLessonIds,
    isCompleted,
    markCompleted,
    quizScores: progress.quizScores,
    setQuizScore,
  };
}
```

(Note: `persist` is retained for symmetry but the mutators inline their writes to avoid stale-closure races; remove `persist` if lint flags it as unused.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/hooks/useGuestSession.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useGuestSession.ts src/hooks/useGuestSession.test.ts
git commit -m "feat(guest-mode): useGuestSession localStorage hook (name + progress + scores)"
```

---

## Task 11: `GuestEntryDialog` + i18n

**Files:**

- Create: `src/app/courses/components/GuestEntryDialog.tsx`
- Test: `src/app/courses/components/GuestEntryDialog.test.tsx`
- Modify: `src/i18n/messages/en.ts` + `vi.ts` (add a top-level `guest` section)

**Interfaces:**

- Consumes: `ModernDialog` (`@/components/ModernDialog`), `useTranslation` (`@/contexts/LocaleContext`).
- Produces:

```ts
function GuestEntryDialog(props: {
  open: boolean;
  courseTitle: string;
  loginHref: string; // /login?next=<current>
  onGuest: (name: string) => void; // caller stores via useGuestSession.setName
}): JSX.Element;
```

Two views: choice (login vs guest) → name form → `onGuest(name)`.

- [ ] **Step 1: Add i18n keys**

In `en.ts` add a top-level section:

```ts
guest: {
  banner: { title: "Guest Mode — your progress and scores won't be saved.", hint: "Sign in anytime to keep your results and earn a certificate.", you: "Guest" },
  entry: {
    heading: "How would you like to learn?",
    invited: "You've been invited to this course via a share link.",
    haveAccount: "I have an account",
    haveAccountHint: "Sign in to save progress & earn a certificate.",
    asGuest: "Continue as guest",
    asGuestHint: "No account needed · progress isn't saved.",
    or: "or",
    nameHeading: "What's your name?",
    nameHint: "Just so we can greet you.",
    nameLabel: "Your name",
    namePlaceholder: "e.g. Alex",
    start: "Start learning",
    back: "Back",
  },
  locked: {
    heading: "Sign in to continue",
    assignment: "Assignments are graded and saved by your teacher, so they're for signed-in learners. Create a free account to submit work, join discussions, and start saving your progress.",
    discussion: "Discussions are tied to your account, so they're for signed-in learners. Create a free account to join in and start saving your progress.",
    signup: "Create a free account",
    login: "I already have an account",
  },
},
```

Mirror the exact same keys in `vi.ts` with Vietnamese copy (Guest Mode banner: `"Guest Mode — tiến độ & điểm sẽ không được lưu."`, hint `"Đăng nhập bất cứ lúc nào để giữ lại kết quả và nhận chứng chỉ."`, etc. — reuse the approved artifact wording).

- [ ] **Step 2: Write the failing test**

`GuestEntryDialog.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GuestEntryDialog from "./GuestEntryDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en", setLocale: () => {} }),
}));

describe("GuestEntryDialog", () => {
  it("shows the choice view then the name form, and emits the name", () => {
    const onGuest = vi.fn();
    render(<GuestEntryDialog open courseTitle="C" loginHref="/login?next=/x" onGuest={onGuest} />);
    // choice view
    expect(screen.getByText("guest.entry.asGuest")).toBeInTheDocument();
    fireEvent.click(screen.getByText("guest.entry.asGuest"));
    // name form
    const input = screen.getByLabelText("guest.entry.nameLabel");
    fireEvent.change(input, { target: { value: "Minh Anh" } });
    fireEvent.click(screen.getByText("guest.entry.start"));
    expect(onGuest).toHaveBeenCalledWith("Minh Anh");
  });

  it("links to login with the provided href", () => {
    render(<GuestEntryDialog open courseTitle="C" loginHref="/login?next=/x" onGuest={vi.fn()} />);
    expect(screen.getByText("guest.entry.haveAccount").closest("a")).toHaveAttribute(
      "href",
      "/login?next=/x",
    );
  });

  it("does not start with an empty name", () => {
    const onGuest = vi.fn();
    render(<GuestEntryDialog open courseTitle="C" loginHref="/l" onGuest={onGuest} />);
    fireEvent.click(screen.getByText("guest.entry.asGuest"));
    fireEvent.click(screen.getByText("guest.entry.start"));
    expect(onGuest).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/app/courses/components/GuestEntryDialog.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement**

`src/app/courses/components/GuestEntryDialog.tsx`:

```tsx
"use client";
import { useState } from "react";
import { Box, Button, Link as MuiLink, Stack, TextField, Typography } from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

export default function GuestEntryDialog({
  open,
  courseTitle,
  loginHref,
  onGuest,
}: {
  open: boolean;
  courseTitle: string;
  loginHref: string;
  onGuest: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<"choice" | "name">("choice");
  const [name, setName] = useState("");

  return (
    <ModernDialog open={open} onClose={() => {}} title={t("guest.entry.heading")}>
      {step === "choice" ? (
        <Stack spacing={1.5}>
          <Typography variant="body2" color="text.secondary">
            {t("guest.entry.invited")}
          </Typography>
          <MuiLink href={loginHref} underline="none">
            <Box sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 2 }}>
              <Typography fontWeight={700}>{t("guest.entry.haveAccount")}</Typography>
              <Typography variant="caption" color="text.secondary">
                {t("guest.entry.haveAccountHint")}
              </Typography>
            </Box>
          </MuiLink>
          <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center" }}>
            {t("guest.entry.or")}
          </Typography>
          <Box
            role="button"
            tabIndex={0}
            onClick={() => setStep("name")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setStep("name");
            }}
            sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 2, cursor: "pointer" }}
          >
            <Typography fontWeight={700}>{t("guest.entry.asGuest")}</Typography>
            <Typography variant="caption" color="text.secondary">
              {t("guest.entry.asGuestHint")}
            </Typography>
          </Box>
        </Stack>
      ) : (
        <Stack spacing={1.5}>
          <Typography variant="body2" color="text.secondary">
            {t("guest.entry.nameHint")}
          </Typography>
          <TextField
            label={t("guest.entry.nameLabel")}
            placeholder={t("guest.entry.namePlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            fullWidth
          />
          <Button variant="contained" disabled={!name.trim()} onClick={() => onGuest(name.trim())}>
            {t("guest.entry.start")}
          </Button>
          <Button variant="text" size="small" onClick={() => setStep("choice")}>
            {t("guest.entry.back")}
          </Button>
        </Stack>
      )}
    </ModernDialog>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/app/courses/components/GuestEntryDialog.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/courses/components/GuestEntryDialog.tsx src/app/courses/components/GuestEntryDialog.test.tsx src/i18n/messages/en.ts src/i18n/messages/vi.ts
git commit -m "feat(guest-mode): GuestEntryDialog + guest i18n keys"
```

---

## Task 12: `LessonPane` / `LessonActions` / `PlayerRail` — guest runtime wiring

**Files:**

- Modify: `src/app/courses/components/LessonPane.tsx`
- Modify: `src/app/courses/components/LessonActions.tsx`
- Modify: `src/app/courses/components/PlayerRail.tsx`
- Test: `src/app/courses/components/LessonPane.test.tsx` (add guest cases)

**Interfaces:**

- Consumes: `useGuestSession` (Task 10), `GuestEntryDialog` (Task 11), guest i18n (Task 11).
- Produces: `LessonPane` accepts optional `isGuest?: boolean` and `shareToken?: string | null`. When guest: renders the `GuestEntryDialog` until a name exists, shows the guest banner, locks ASSIGNMENT/DISCUSSION with a `guest.locked.*` panel, hides notes, and routes completion to `useGuestSession`. `PlayerRail` accepts optional `guestShareToken?: string` and appends `&share=` to lesson links.

- [ ] **Step 1: Write the failing test**

Add guest cases to `LessonPane.test.tsx`:

```tsx
it("guest sees the guest banner and a locked panel on ASSIGNMENT", () => {
  // seed a name so the entry dialog is closed
  localStorage.setItem("guest-name:c1", "Minh Anh");
  render(
    <LessonPane
      courseId="c1"
      lesson={{ id: "l1", type: "ASSIGNMENT", title: "A" } as never}
      module={{ id: "m1", lock: { locked: false } } as never}
      content={null}
      enrolled={false}
      isAuthenticated={false}
      isTeacher={false}
      currentUserId={null}
      canModerate={false}
      preview={false}
      prevHref={null}
      nextHref={null}
      isGuest
      shareToken="tok"
    />,
  );
  expect(screen.getByText(/guest\.banner\.title|Guest Mode/)).toBeInTheDocument();
  expect(screen.getByText("guest.locked.heading")).toBeInTheDocument();
  expect(screen.queryByText(/AssignmentSubmit/)).not.toBeInTheDocument();
});

it("guest with no stored name sees the entry dialog", () => {
  localStorage.clear();
  render(<LessonPane {/* …READING lesson, isGuest… */} />);
  expect(screen.getByText("guest.entry.heading")).toBeInTheDocument();
});
```

(Use the existing test's harness/mocks for `LessonPane`; mock `AssignmentSubmit`/`DiscussionThread`/`QuizRunner`/`VideoLessonPlayer` as the current suite does.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/courses/components/LessonPane.test.tsx`
Expected: FAIL — props not accepted / banner+lock not rendered.

- [ ] **Step 3: Implement `LessonPane`**

1. Extend the prop interface (`:44-75`) with:

```ts
  isGuest?: boolean;
  shareToken?: string | null;
```

2. Near the top of the component body, wire the guest session + entry dialog:

```tsx
const guestSession = useGuestSession(courseId);
const showEntryDialog = Boolean(isGuest) && !guestSession.name;
const loginHref =
  typeof window !== "undefined"
    ? `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
    : "/login";
```

3. Render the banner + dialog at the top of the returned JSX (above the lesson body):

```tsx
{
  isGuest ? (
    <>
      <GuestEntryDialog
        open={showEntryDialog}
        courseTitle=""
        loginHref={loginHref}
        onGuest={(n) => guestSession.setName(n)}
      />
      <Box sx={{/* banner styles — reuse existing preview-banner sx */}}>
        <Typography variant="body2" fontWeight={700}>
          {t("guest.banner.title")}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {t("guest.banner.hint")}
        </Typography>
        {guestSession.name ? <Chip size="small" label={`👋 ${guestSession.name}`} /> : null}
      </Box>
    </>
  ) : null;
}
```

4. In `LessonBody`, lock ASSIGNMENT/DISCUSSION for guests — before the existing ASSIGNMENT (`:799-811`) and DISCUSSION (`:779-798`) branches, add:

```tsx
if (isGuest && (lesson.type === "ASSIGNMENT" || lesson.type === "DISCUSSION")) {
  return (
    <Box sx={{/* locked-panel styles */}}>
      <Typography variant="h6">{t("guest.locked.heading")}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t(lesson.type === "ASSIGNMENT" ? "guest.locked.assignment" : "guest.locked.discussion")}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
        <Button variant="contained" href={loginHref.replace("/login", "/signup")}>
          {t("guest.locked.signup")}
        </Button>
        <Button variant="outlined" href={loginHref}>
          {t("guest.locked.login")}
        </Button>
      </Stack>
    </Box>
  );
}
```

5. Notes already off for guests via `isAuthenticated` (`:106`) — a guest is `isAuthenticated={false}`, so `notesEnabled` is already false. No change.
6. Pass `isGuest`/`shareToken`/guest handlers into `QuizRunner` (Task 13) and `LessonActions` (below).
7. Import `useGuestSession`, `GuestEntryDialog`, and MUI `Chip` if not present.

- [ ] **Step 4: Implement `LessonActions` guest completion**

In `src/app/courses/components/LessonActions.tsx`, extend props with `isGuest?: boolean` and `onGuestComplete?: () => void`. In `markComplete` (`:80-110`), add a guest short-circuit **before** the `preview` check:

```ts
if (isGuest) {
  onGuestComplete?.(); // parent calls guestSession.markCompleted(lessonId)
  setPreviewCompleted(true);
  return;
}
```

For an unauthenticated **non-guest** viewer keep the existing "sign in to track" link (`:62-68`); a guest instead gets the working local mark-complete. In `LessonPane`, pass `isGuest={isGuest}` and `onGuestComplete={() => guestSession.markCompleted(lesson.id)}` where `<LessonActions>` is rendered (`:485-498`).

- [ ] **Step 5: Implement `PlayerRail` share suffix**

In `src/app/courses/components/PlayerRail.tsx`, add optional prop `guestShareToken?: string`. Where `previewSuffix` is computed (`:63`), extend the lesson link suffix:

```ts
const shareSuffix = guestShareToken ? `&share=${guestShareToken}` : "";
// lesson href: `/courses/${courseSlug}/learn?lesson=${lesson.id}${previewSuffix}${shareSuffix}`
```

Apply `${shareSuffix}` at the lesson link (`:324`). Also drive completed-status ticks from guest localStorage: since a guest's `PlayerModule.lessons[].status` is uniformly `NOT_STARTED`, accept an optional `completedLessonIds?: string[]` prop and treat a lesson as done when `status === "COMPLETED" || completedLessonIds?.includes(lesson.id)`. `LessonPane`/loader pass `guestSession.completedLessonIds` down through the shell. (If threading through `PlayerShell` is heavy, a pragmatic MVP is to skip live rail ticks for guests and only reflect completion after navigation — note this as acceptable; the banner already sets expectations.)

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run src/app/courses/components/LessonPane.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/courses/components/LessonPane.tsx src/app/courses/components/LessonActions.tsx src/app/courses/components/PlayerRail.tsx src/app/courses/components/LessonPane.test.tsx
git commit -m "feat(guest-mode): LessonPane guest banner + locked panels + local completion"
```

---

## Task 13: `QuizRunner` / `VideoLessonPlayer` — guest token + no refresh

**Files:**

- Modify: `src/app/courses/components/QuizRunner.tsx`
- Modify: `src/app/courses/components/VideoLessonPlayer.tsx`
- Test: `src/app/courses/components/QuizRunner.test.tsx` (add guest case)

**Interfaces:**

- Consumes: guest flags from `LessonPane`.
- Produces: `QuizRunner` accepts `isGuest?: boolean` and `shareToken?: string | null`; when guest it (a) appends `&share=<token>` to start/submit fetch URLs, (b) treats grading as ephemeral like `preview` (skips `router.refresh()` and skips the `isAuthenticated`-gated localStorage answer restore), and (c) calls an `onGuestScore?(lessonId, {score,total})` callback so `LessonPane` stores the score. `VideoLessonPlayer` appends `&share=` to its `/quiz/submit` finalize call when guest.

- [ ] **Step 1: Write the failing test**

Add to `QuizRunner.test.tsx`:

```tsx
it("guest submit posts with the share token and does not refresh", async () => {
  const fetchMock = vi
    .spyOn(global, "fetch")
    .mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, data: { score: 80, passed: true, results: [] } }),
        { status: 200 },
      ),
    );
  render(
    <QuizRunner
      lessonId="l1"
      isAuthenticated={false}
      preview={false}
      isGuest
      shareToken="tok" /* … */
    />,
  );
  // …drive to submit (mirror existing submit test helper)…
  const submitUrl = fetchMock.mock.calls
    .map((c) => String(c[0]))
    .find((u) => u.includes("/quiz/submit"));
  expect(submitUrl).toContain("share=tok");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/courses/components/QuizRunner.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `QuizRunner`**

1. Add props `isGuest?: boolean` and `shareToken?: string | null` (`:70-94`).
2. Define a shared query suffix builder near the top of the component:

```ts
const ephemeral = preview || Boolean(isGuest);
const shareQS = isGuest && shareToken ? `&share=${shareToken}` : "";
const previewQS = preview ? "?preview=1" : "";
// start URL:
const startUrl = `/api/lessons/${lessonId}/quiz/start${previewQS || (isGuest ? "?" : "")}${previewQS ? shareQS : isGuest ? `share=${shareToken}` : ""}`;
```

To avoid brittle string-building, prefer a helper:

```ts
function withQuery(base: string) {
  const params = new URLSearchParams();
  if (preview) params.set("preview", "1");
  if (isGuest && shareToken) params.set("share", shareToken);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
```

Use `withQuery(\`/api/lessons/${lessonId}/quiz/start\`)` (`:441`) and `withQuery(\`/api/lessons/${lessonId}/quiz/submit\`)` (`:339`).
3. In `submit` (`:352-354`), change `if (!preview) router.refresh();`→`if (!ephemeral) router.refresh();`.
4. On a successful guest submit, call `onGuestScore?.(lessonId, { score: json.data.score, total: 100 })`(score is a percentage; store as-is). Add the optional prop and thread it from`LessonPane` (`onGuestScore={(id, s) => guestSession.setQuizScore(id, s)}`).
5. The localStorage answer-restore is already gated on `isAuthenticated` (`:471-484`) — a guest is `isAuthenticated={false}`, so it's already skipped. No change.

- [ ] **Step 4: Implement `VideoLessonPlayer`**

Add `isGuest?: boolean` / `shareToken?: string | null` props. In `finalize` (`:430-475`) build the submit URL with the same `withQuery` logic (append `&share=` for guests) and change `if (!preview) router.refresh()` → `if (!(preview || isGuest)) router.refresh()`. The mid-video `quiz/check` call is already `isAuthenticated`-gated (`:882-921`) so guests keep the client pass-through — no server call, no change.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/app/courses/components/QuizRunner.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/courses/components/QuizRunner.tsx src/app/courses/components/VideoLessonPlayer.tsx src/app/courses/components/QuizRunner.test.tsx
git commit -m "feat(guest-mode): QuizRunner/Video guest token + ephemeral no-refresh"
```

---

## Task 14: Teacher `ShareCourseDialog` + button in `CourseEditor`

**Files:**

- Create: `src/app/teach/components/ShareCourseDialog.tsx`
- Test: `src/app/teach/components/ShareCourseDialog.test.tsx`
- Modify: `src/app/teach/components/CourseEditor.tsx` (add button in the `sectionVisibility` DrawerSection)
- Modify: `src/i18n/messages/en.ts` + `vi.ts` (add `teach.share` section)

**Interfaces:**

- Consumes: `ModernDialog`, `useTranslation`, the module-scoped `api()` helper pattern, invites API (`/api/courses/[id]/invites`), share API (`/api/courses/[id]/share`, Task 3).
- Produces:

```ts
function ShareCourseDialog(props: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  courseTitle: string;
  initialShareToken: string | null;
}): JSX.Element;
```

Sections: invite-by-email (reuse invites API), General access (Restricted ↔ Anyone with link toggling `POST`/`DELETE /share`), copy link.

- [ ] **Step 1: Add `teach.share` i18n keys** (both `en.ts` + `vi.ts`):

```ts
share: {
  button: "Share course…",
  title: "Share \"{title}\"",
  subtitle: "Invite people, or turn on a link anyone can learn from as a guest.",
  invitePlaceholder: "Add an email to invite (role: Student)",
  invite: "Invite",
  generalAccess: "General access",
  restricted: "Restricted",
  restrictedNote: "Only people invited above can open it.",
  anyone: "Anyone with the link",
  anyoneNote: "Anyone with the link learns as a guest (progress isn't saved).",
  copy: "Copy link",
  copied: "Copied",
  rotate: "Reset link",
  rotateConfirm: "Reset the link? The old link will stop working.",
  done: "Done",
},
```

Add under `teach` in both files (Vietnamese copy mirrors the approved artifact: button `"Chia sẻ khóa học…"`, anyone `"Bất kỳ ai có link"`, anyoneNote `"Ai có link sẽ vào học với tư cách khách (tiến độ không lưu)."`, etc.). `{title}` uses the existing `t(key, { title })` param interpolation.

- [ ] **Step 2: Write the failing test**

`ShareCourseDialog.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ShareCourseDialog from "./ShareCourseDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en", setLocale: () => {} }),
}));

beforeEach(() => {
  vi.spyOn(global, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.endsWith("/invites") && (!init || init.method === "GET"))
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    if (u.endsWith("/share") && init?.method === "POST")
      return new Response(
        JSON.stringify({
          success: true,
          data: { token: "tok", url: "http://x/courses/s/learn?share=tok" },
        }),
        { status: 200 },
      );
    if (u.endsWith("/share") && init?.method === "DELETE")
      return new Response(JSON.stringify({ success: true, data: { disabled: true } }), {
        status: 200,
      });
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
  });
});

describe("ShareCourseDialog", () => {
  it("enabling 'anyone with link' calls POST /share and reveals the link", async () => {
    render(
      <ShareCourseDialog
        open
        onClose={() => {}}
        courseId="c1"
        courseTitle="C"
        initialShareToken={null}
      />,
    );
    fireEvent.click(screen.getByText("teach.share.restricted")); // open the access selector
    fireEvent.click(screen.getByText("teach.share.anyone"));
    await waitFor(() => expect(screen.getByText("teach.share.copy")).toBeInTheDocument());
    const posted = (global.fetch as unknown as vi.Mock).mock.calls.some(
      ([u, i]) => String(u).endsWith("/api/courses/c1/share") && i?.method === "POST",
    );
    expect(posted).toBe(true);
  });

  it("switching back to restricted calls DELETE /share", async () => {
    render(
      <ShareCourseDialog
        open
        onClose={() => {}}
        courseId="c1"
        courseTitle="C"
        initialShareToken="tok"
      />,
    );
    fireEvent.click(screen.getByText("teach.share.anyone")); // open selector
    fireEvent.click(screen.getByText("teach.share.restricted"));
    await waitFor(() => {
      const deleted = (global.fetch as unknown as vi.Mock).mock.calls.some(
        ([u, i]) => String(u).endsWith("/api/courses/c1/share") && i?.method === "DELETE",
      );
      expect(deleted).toBe(true);
    });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/app/teach/components/ShareCourseDialog.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement `ShareCourseDialog`**

`src/app/teach/components/ShareCourseDialog.tsx` — a `ModernDialog` containing: (1) an email input + Invite button that GET/POSTs `/api/courses/${courseId}/invites` and lists results; (2) a "General access" toggle between `restricted` and `anyone` — selecting `anyone` `POST`s `/share` (stores returned `token`+`url`), selecting `restricted` `DELETE`s `/share`; (3) when a token exists, a read-only link box + Copy button (`navigator.clipboard.writeText`) + a Reset-link action (`POST { rotate: true }` after a confirm). Use the module `api()` helper pattern from `CourseEditor` (fetch → `json.data`). Full component:

```tsx
"use client";
import { useEffect, useState } from "react";
import { Box, Button, Stack, TextField, Typography } from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

async function api(path: string, method: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(json.error ?? "");
  return json.data;
}

export default function ShareCourseDialog({
  open,
  onClose,
  courseId,
  courseTitle,
  initialShareToken,
}: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  courseTitle: string;
  initialShareToken: string | null;
}) {
  const { t } = useTranslation();
  const [invites, setInvites] = useState<{ id: string; email: string }[]>([]);
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(initialShareToken);
  const [url, setUrl] = useState<string>("");
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const anyone = token != null;

  useEffect(() => {
    if (!open) return;
    api(`/api/courses/${courseId}/invites`, "GET")
      .then(setInvites)
      .catch(() => setInvites([]));
  }, [open, courseId]);

  const addInvite = async () => {
    const value = email.trim().toLowerCase();
    if (!value) return;
    const inv = await api(`/api/courses/${courseId}/invites`, "POST", { email: value });
    setInvites((prev) => [inv, ...prev]);
    setEmail("");
  };

  const enable = async () => {
    const data = await api(`/api/courses/${courseId}/share`, "POST");
    setToken(data.token);
    setUrl(data.url);
    setSelectorOpen(false);
  };
  const disable = async () => {
    await api(`/api/courses/${courseId}/share`, "DELETE");
    setToken(null);
    setUrl("");
    setSelectorOpen(false);
  };
  const rotate = async () => {
    if (!window.confirm(t("teach.share.rotateConfirm"))) return;
    const data = await api(`/api/courses/${courseId}/share`, "POST", { rotate: true });
    setToken(data.token);
    setUrl(data.url);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        url || (typeof window !== "undefined" ? window.location.origin : ""),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      title={t("teach.share.title", { title: courseTitle })}
      maxWidth="sm"
      footer={
        <Button variant="contained" onClick={onClose}>
          {t("teach.share.done")}
        </Button>
      }
    >
      <Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">
          {t("teach.share.subtitle")}
        </Typography>

        <Stack direction="row" spacing={1}>
          <TextField
            fullWidth
            size="small"
            placeholder={t("teach.share.invitePlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addInvite();
              }
            }}
          />
          <Button variant="contained" onClick={addInvite}>
            {t("teach.share.invite")}
          </Button>
        </Stack>
        {invites.map((i) => (
          <Typography key={i.id} variant="caption" color="text.secondary">
            {i.email}
          </Typography>
        ))}

        <Box sx={{ borderTop: 1, borderColor: "divider", pt: 2 }}>
          <Typography variant="overline" color="text.secondary">
            {t("teach.share.generalAccess")}
          </Typography>
          {!selectorOpen ? (
            <Button variant="text" onClick={() => setSelectorOpen(true)}>
              {anyone ? t("teach.share.anyone") : t("teach.share.restricted")}
            </Button>
          ) : (
            <Stack spacing={1} sx={{ mt: 1 }}>
              <Button variant={anyone ? "outlined" : "contained"} onClick={disable}>
                {t("teach.share.restricted")}
              </Button>
              <Button variant={anyone ? "contained" : "outlined"} onClick={enable}>
                {t("teach.share.anyone")}
              </Button>
            </Stack>
          )}
          <Typography variant="caption" color="text.secondary" display="block">
            {anyone ? t("teach.share.anyoneNote") : t("teach.share.restrictedNote")}
          </Typography>

          {anyone ? (
            <Stack spacing={1} sx={{ mt: 1.5 }}>
              <Box
                sx={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 12,
                  p: 1,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                  wordBreak: "break-all",
                }}
              >
                {url}
              </Box>
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" size="small" onClick={copy}>
                  {copied ? t("teach.share.copied") : t("teach.share.copy")}
                </Button>
                <Button variant="text" size="small" color="warning" onClick={rotate}>
                  {t("teach.share.rotate")}
                </Button>
              </Stack>
            </Stack>
          ) : null}
        </Box>
      </Stack>
    </ModernDialog>
  );
}
```

(When `initialShareToken` is set but `url` is empty on first open, derive the display URL from `window.location.origin + /courses/${slug}/learn?share=${token}` — pass the course `slug` in as a prop if the editor has it, or fetch it lazily; simplest is to add a `courseSlug` prop and build the URL client-side. Add `courseSlug: string` to the props and set `url` initial value from it in a `useEffect` when `token` exists.)

- [ ] **Step 5: Add the button in `CourseEditor`**

In `src/app/teach/components/CourseEditor.tsx`, inside the `sectionVisibility` `DrawerSection` (after `InvitesManager`, ~`:1054`), add an owner-gated button + dialog state:

```tsx
{
  isOwner ? (
    <Box sx={{ mt: 2 }}>
      <Button variant="outlined" onClick={() => setShareOpen(true)}>
        {t("teach.share.button")}
      </Button>
      <ShareCourseDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        courseId={course.id}
        courseSlug={course.slug}
        courseTitle={course.title}
        initialShareToken={course.shareToken ?? null}
      />
    </Box>
  ) : null;
}
```

Add `const [shareOpen, setShareOpen] = useState(false);` with the other drawer state, import `ShareCourseDialog`, and ensure `course.shareToken` is included in the course payload the editor receives (add `shareToken: true` to the relevant server `select` that feeds `CourseEditor`, e.g. the teach course page loader / `COURSE_*_SELECT`).

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/app/teach/components/ShareCourseDialog.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/teach/components/ShareCourseDialog.tsx src/app/teach/components/ShareCourseDialog.test.tsx src/app/teach/components/CourseEditor.tsx src/i18n/messages/en.ts src/i18n/messages/vi.ts
git commit -m "feat(guest-mode): teacher ShareCourseDialog + share button in CourseEditor"
```

---

## Task 15: Full build, lint, coverage, and Decision Log

**Files:**

- Modify: `docs/changelogs.html` (append a `D-###` entry)
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\MEMORY.md` (index line)

- [ ] **Step 1: Full build (catches stale-types semantic errors)**

Run: `npm run build`
Expected: green. If types fail on stale routes, delete `.next` and rebuild.

- [ ] **Step 2: Lint (changed files) + full test suite + coverage ratchet**

Run: `npm run lint` then `npx vitest run` then `npm run test:coverage:ratchet`
Expected: lint clean on touched files; all tests pass; coverage ≥ baseline (add tests if a new file dipped the ratchet).

- [ ] **Step 3: Manual smoke (real app)**

Run: `npm run dev`, then as owner enable the share link in a course's settings, copy it, open in a private window (anonymous), pick "Continue as guest", enter a name, complete a reading + a quiz (see the score, confirm no DB write via Prisma Studio), and confirm ASSIGNMENT/DISCUSSION show the locked panel. Rotate the link and confirm the old link 404s the player (loader rejects the stale token).

- [ ] **Step 4: Decision Log**

Append one `D-###` object to the `DECISIONS[]` tail in `docs/changelogs.html` (Edit the `];` tail; don't read the whole file): summarize Guest Mode + share link — `Course.shareToken` (independent of visibility), guest = anonymous no-persist variant of preview (D-227), free for all teachers, locks Assignment/Discussion/Notes/Cert as a conversion hook, localStorage progress.

- [ ] **Step 5: MEMORY.md**

Add an index line pointing to a new memory file for the Guest Mode epic (branch, what shipped, what's pending — e.g. migration applied to prod?).

- [ ] **Step 6: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs(guest-mode): Decision Log entry for share link + guest mode"
```

---

## Self-Review

**Spec coverage:**

- Data model (`shareToken`) → Task 1. ✓
- Guest resolution/token → Task 2. ✓
- Share API (enable/disable/rotate, owner-only, audit, no tier gate) → Task 3. ✓
- Middleware `/learn?share=` → Task 4. ✓
- Loader + `getCoursePlayerData` guest → Tasks 5–6. ✓
- Quiz start/submit no-persist + parity → Tasks 7–8. ✓
- Content route token guest → Task 9. ✓
- localStorage progress/name → Task 10. ✓
- Guest identity dialog → Task 11. ✓
- Guest banner, locked Assignment/Discussion, local completion, notes hidden → Task 12. ✓
- QuizRunner/Video guest token + no-refresh → Task 13. ✓
- Teacher share dialog + button → Task 14. ✓
- i18n vi+en → Tasks 11 & 14 (learner + teacher strings). ✓
- Build/lint/coverage/Decision Log/MEMORY → Task 15. ✓

**Gaps noted & resolved inline:**

- `PlayerRail` live guest ticks require threading `completedLessonIds` through `PlayerShell`; Task 12 Step 5 offers a pragmatic MVP (reflect completion after navigation) if the threading is heavy — acceptable since the guest banner sets expectations.
- The `content` route guest branch (Task 9) was implicit in the spec's §5.4 table; it is a real requirement because a shared PRIVATE course's bodies must be readable — captured as its own task.

**Type consistency:** `ShareGuest` shape (`{ kind, courseId, slug }`) is defined in Task 2 and consumed identically in Tasks 5–6. `verifyShareToken(courseId, token)` / `resolveShareGuest(slug, token)` signatures are used consistently across Tasks 6–9. `useGuestSession` return shape defined in Task 10 is consumed in Tasks 12–13 (`setName`, `markCompleted`, `setQuizScore`, `completedLessonIds`, `name`). Share API response `{ token, url }` from Task 3 is consumed in Task 14.
