# Strict Learner Simulation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:executing-plans` (Inline Execution).
> This repo forbids `superpowers:subagent-driven-development` — see CLAUDE.md "LUÔN thi hành plan
> bằng Inline Execution". Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a **Strict learner simulation** toggle inside the existing teacher preview so a course
author experiences every restriction a student meets — schedule/password module locks, video
anti-seek, audio play budget, quiz attempt cap, a fillable assignment, and session progress — while
persisting absolutely nothing.

**Architecture:** One URL flag `simulate=1`, honored only where `preview` is already honored. On the
server it is applied at **exactly one place** — the `isOwnerOrAdmin` argument of `computeModuleLock`
— plus two staff short-circuits that must fall through to the learner path. On the client the
existing guest ephemeral-session frame (`GuestSessionContext` + `useGuestSession`) is generalized to
serve both guest mode and simulation, so no third code path is created.

**Tech Stack:** Next.js 16 App Router (RSC + route handlers), React 19, MUI 9 + Emotion, Prisma 7 /
PostgreSQL, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-07-strict-learner-simulation-design.md` — read it first.

## Global Constraints

- **Zero persistence in simulation.** No write to `LessonProgress`, `QuizAttempt`, `QuizAudioPlay`,
  `ModuleUnlock`, `Submission`, `Enrollment`, `Note`, `Certificate`, and no R2 upload.
- **`simulate` never widens access.** It only removes the gating bypass. It must never appear in a
  visibility/ownership expression.
- **`simulate` is inert unless `preview` is already true** — i.e. only for course owner / ACCEPTED
  co-teacher / admin. Student and guest behaviour is unchanged with or without the parameter.
- **Guest mode must remain byte-for-byte unchanged.** Keep the `guest-progress:` /`guest-name:`
  localStorage key namespace exactly as it is.
- **Every user-visible string ships in `vi` AND `en`** (`src/i18n/messages/{vi,en}.ts`), same key
  path in both files (D-200).
- **Tests assert observable behaviour, across all four roles** — student / teacher-owner /
  ACCEPTED co-teacher / admin — not mock calls (D-213). ~70% branch coverage on new code (D-234);
  never lower `coverage-baseline.json` or the `vitest.config.ts` floors.
- **Shared components only**: switches use `ModernToggle` (D-285) — never MUI `Switch`. Colors and
  sizes come from `theme.palette.*` / `theme.typography.*`; no hardcoded values; no dark-mode
  selectors (D-157).
- **Commits** are authored `lcdkhoa <lcdkhoa@hotmail.com>` with **no** `Co-Authored-By` trailer.
  Use `git commit -F <file>` for multi-line messages (a PowerShell here-string mangles the subject
  under Bash).
- Run `npx prettier --write` on **only the files you changed** — never `npm run format`.

## File Structure

**Created**

| File                                                   | Responsibility                                                                                                                     |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/sim-unlock.ts`                                | Session-cookie store for simulated password unlocks: cookie name, parse, serialize, read helper. Server-only.                      |
| `src/lib/sim-unlock.test.ts`                           | Unit tests for the above.                                                                                                          |
| `src/hooks/useSimulationSession.ts`                    | Ephemeral learner session (progress, quiz attempts, audio plays) for both guest and simulate modes. Replaces `useGuestSession.ts`. |
| `src/hooks/useSimulationSession.test.ts`               | Unit tests (moved from `useGuestSession.test.ts`).                                                                                 |
| `src/contexts/SimulationSessionContext.tsx`            | Player-wide provider + `useSimulationSessionContext()`. Replaces `GuestSessionContext.tsx`.                                        |
| `src/contexts/SimulationSessionContext.test.tsx`       | Provider tests (moved).                                                                                                            |
| `src/app/courses/components/SimulationToggle.tsx`      | The banner toggle + tooltip + restart action.                                                                                      |
| `src/app/courses/components/SimulationToggle.test.tsx` | Toggle tests.                                                                                                                      |

**Modified**

| File                                                                          | Change                                                                                      |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/utils/get-course-player.ts`                                              | `opts.simulate`; feed cookie unlocks; apply `isOwnerOrAdmin && !simulate` to the lock only. |
| `src/lib/course-access.ts`                                                    | `getLessonGate(lessonId, user, opts)` gains `simulate`, same one-place application.         |
| `src/app/courses/[slug]/learn/page.tsx`                                       | Parse `simulate`, thread it to the loader and children, keep it sticky in nav links.        |
| `src/app/api/modules/[id]/unlock/route.ts`                                    | `?simulate=1` branch: staff-authorized, verifies password, sets cookie, writes no row.      |
| `src/app/api/lessons/[id]/content/route.ts`                                   | Pass `simulate` into `getLessonGate`.                                                       |
| `src/app/api/lessons/[id]/quiz/route.ts`                                      | Pass `simulate`; fix the lock guard and the staff answer-key early return.                  |
| `src/app/api/lessons/[id]/quiz/start/route.ts`                                | Pass `simulate`; fix lock guard; serve `audioMaxPlays` when simulating.                     |
| `src/app/api/lessons/[id]/quiz/submit/route.ts`                               | Pass `simulate` so a locked module cannot be graded.                                        |
| `src/app/courses/components/GuestAwareRail.tsx` · `GuestAwareProgressBar.tsx` | Read the generalized session; compute completion from the session (replace, not overlay).   |
| `src/app/courses/components/PlayerShell.tsx`                                  | Provider rename + `mode` prop.                                                              |
| `src/app/courses/components/LessonPane.tsx`                                   | Render `SimulationToggle`; thread `simulate` down; keep notes disabled.                     |
| `src/app/courses/components/PlayerRail.tsx`                                   | Keep `&simulate=1` in lesson links.                                                         |
| `src/app/courses/components/LessonActions.tsx`                                | Completion goes to the session in simulate.                                                 |
| `src/app/courses/components/VideoLessonPlayer.tsx`                            | Anti-seek on when simulating; audio plays counted in session.                               |
| `src/app/courses/components/QuizRunner.tsx`                                   | Attempt cap from the session; audio plays from the session.                                 |
| `src/app/courses/components/AssignmentSubmit.tsx`                             | Fillable in simulate; local "try submit"; local file attach (no upload).                    |
| `src/i18n/messages/vi.ts` · `en.ts`                                           | New `courses.player.simulate.*` keys.                                                       |
| `docs/changelogs.html`                                                        | Append `D-349`.                                                                             |

---

### Task 1: Server flag — apply `simulate` to module gating only

**Files:**

- Modify: `src/utils/get-course-player.ts:134-138` (signature), `:244-252` (lock)
- Modify: `src/lib/course-access.ts:261-334` (`getLessonGate`)
- Test: `src/utils/get-course-player.test.ts`, `src/lib/course-access.test.ts`

**Interfaces:**

- Produces: `getCoursePlayerData(slug, user, opts?: { guest?: ShareGuest | null; simulate?: boolean })`
- Produces: `getLessonGate(lessonId, user, opts?: { simulate?: boolean })`
- Consumes: nothing.

- [ ] **Step 1: Write the failing tests**

In `src/lib/course-access.test.ts` (follow the existing mocking style in that file for
`prisma.lesson.findUnique`):

```ts
it("keeps a scheduled module locked for the OWNER when simulating", async () => {
  const future = new Date(Date.now() + 60 * 60 * 1000);
  mockLesson({ ownerId: "owner1", availableFrom: future, visibility: "PUBLIC" });
  const gate = await getLessonGate("l1", owner, { simulate: true });
  expect(gate!.lock.locked).toBe(true);
  expect(gate!.lock.reasons).toContain("schedule_before");
});

it("leaves the owner unlocked when NOT simulating (unchanged behaviour)", async () => {
  const future = new Date(Date.now() + 60 * 60 * 1000);
  mockLesson({ ownerId: "owner1", availableFrom: future, visibility: "PUBLIC" });
  const gate = await getLessonGate("l1", owner);
  expect(gate!.lock.locked).toBe(false);
});

it("still reports isOwnerOrAdmin and canView while simulating — simulate never removes access", async () => {
  mockLesson({ ownerId: "owner1", visibility: "DRAFT" });
  const gate = await getLessonGate("l1", owner, { simulate: true });
  expect(gate!.isOwnerOrAdmin).toBe(true);
  expect(gate!.canView).toBe(true);
});

it("locks an ACCEPTED co-teacher too when simulating", async () => {
  const future = new Date(Date.now() + 60 * 60 * 1000);
  mockLesson({ ownerId: "other", coTeacherId: "co1", availableFrom: future, visibility: "PUBLIC" });
  const gate = await getLessonGate("l1", coTeacher, { simulate: true });
  expect(gate!.lock.locked).toBe(true);
});

it("changes nothing for a student (already locked, still locked)", async () => {
  const future = new Date(Date.now() + 60 * 60 * 1000);
  mockLesson({ ownerId: "owner1", availableFrom: future, visibility: "PUBLIC" });
  const plain = await getLessonGate("l1", student);
  const simulated = await getLessonGate("l1", student, { simulate: true });
  expect(simulated!.lock.locked).toBe(plain!.lock.locked);
  expect(simulated!.canView).toBe(plain!.canView);
});
```

In `src/utils/get-course-player.test.ts`:

```ts
it("returns the DRAFT course to its owner while simulating — the §5.2 trap", async () => {
  mockCourse({ visibility: "DRAFT", ownerId: "owner1", modules: [scheduledModule()] });
  const data = await getCoursePlayerData("slug", owner, { simulate: true });
  expect(data).not.toBeNull();
  expect(data!.isOwnerOrAdmin).toBe(true);
  expect(data!.modules[0].lock.locked).toBe(true);
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/lib/course-access.test.ts src/utils/get-course-player.test.ts`
Expected: FAIL — `getLessonGate` takes 2 arguments, and locks currently report `false` for an owner.

- [ ] **Step 3: Implement**

`src/lib/course-access.ts` — signature and the single application point:

```ts
export async function getLessonGate(
  lessonId: string,
  user: CourseViewer | null,
  opts: { simulate?: boolean } = {},
): Promise<{ /* unchanged shape */ } | null> {
```

then, leaving every `canView` / `isOwnerOrAdmin` expression untouched:

```ts
const lock = computeModuleLock({
  passwordHash: mod.passwordHash,
  availableFrom: mod.availableFrom,
  availableUntil: mod.availableUntil,
  isUnlocked: mod.unlocks.length > 0,
  // The ONLY place `simulate` is allowed to appear. Feeding it into any
  // visibility check would 404 an owner out of their own DRAFT course.
  isOwnerOrAdmin: isOwnerOrAdmin && !opts.simulate,
});
```

`src/utils/get-course-player.ts` — same two edits:

```ts
export async function getCoursePlayerData(
  slug: string,
  user: AuthUser | null,
  opts: { guest?: ShareGuest | null; simulate?: boolean } = {},
): Promise<CoursePlayerData | null> {
```

```ts
const lock = computeModuleLock({
  passwordHash: m.passwordHash,
  availableFrom: m.availableFrom,
  availableUntil: m.availableUntil,
  isUnlocked: unlockedModuleIds.has(m.id),
  isOwnerOrAdmin: isOwnerOrAdmin && !opts.simulate,
  now,
});
```

- [ ] **Step 4: Run the tests and confirm green**

Run: `npx vitest run src/lib/course-access.test.ts src/utils/get-course-player.test.ts`
Expected: PASS, and every pre-existing test in both files still passes.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/course-access.ts src/utils/get-course-player.ts src/lib/course-access.test.ts src/utils/get-course-player.test.ts
git add src/lib/course-access.ts src/utils/get-course-player.ts src/lib/course-access.test.ts src/utils/get-course-player.test.ts
git commit -m "feat(player): apply strict simulation to module gating only (D-349)"
```

---

### Task 2: Simulated-unlock cookie store

**Files:**

- Create: `src/lib/sim-unlock.ts`, `src/lib/sim-unlock.test.ts`
- Modify: `src/utils/get-course-player.ts`, `src/lib/course-access.ts` (feed the ids into `isUnlocked`)

**Interfaces:**

- Consumes: Task 1's `opts.simulate`.
- Produces:
  - `simUnlockCookieName(courseId: string): string`
  - `parseSimUnlock(raw: string | undefined | null): string[]`
  - `serializeSimUnlock(ids: string[]): string`
  - `readSimUnlockedModuleIds(courseId: string): Promise<Set<string>>` (reads `cookies()`)
  - `SIM_UNLOCK_MAX = 50`

- [ ] **Step 1: Write the failing test** — `src/lib/sim-unlock.test.ts`

```ts
import { describe, expect, it } from "vitest";
import {
  parseSimUnlock,
  serializeSimUnlock,
  simUnlockCookieName,
  SIM_UNLOCK_MAX,
} from "./sim-unlock";

describe("sim-unlock", () => {
  it("scopes the cookie name per course", () => {
    expect(simUnlockCookieName("c1")).toBe("lh-sim-unlock-c1");
  });

  it("parses an empty / missing value to an empty list", () => {
    expect(parseSimUnlock(undefined)).toEqual([]);
    expect(parseSimUnlock("")).toEqual([]);
    expect(parseSimUnlock("  ")).toEqual([]);
  });

  it("parses and trims a comma-separated list", () => {
    expect(parseSimUnlock("m1, m2 ,m3")).toEqual(["m1", "m2", "m3"]);
  });

  it("dedupes while serializing, keeping first-seen order", () => {
    expect(serializeSimUnlock(["m1", "m2", "m1"])).toBe("m1,m2");
  });

  it("caps the list, dropping the OLDEST ids so the newest unlock always survives", () => {
    const ids = Array.from({ length: SIM_UNLOCK_MAX + 5 }, (_, i) => `m${i}`);
    const out = parseSimUnlock(serializeSimUnlock(ids));
    expect(out).toHaveLength(SIM_UNLOCK_MAX);
    expect(out.at(-1)).toBe(`m${SIM_UNLOCK_MAX + 4}`);
    expect(out).not.toContain("m0");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/sim-unlock.test.ts`
Expected: FAIL — module `./sim-unlock` not found.

- [ ] **Step 3: Implement** — `src/lib/sim-unlock.ts`

```ts
import "server-only";
import { cookies } from "next/headers";

/**
 * Simulated password unlocks (D-349). In strict learner simulation a teacher
 * types the module password like a student, but we must not write a
 * `ModuleUnlock` row — the mode persists nothing. The unlocked module ids live
 * in a per-course SESSION cookie instead (no maxAge ⇒ dies with the browser),
 * which the player loader reads back on the next server render.
 *
 * Not signed on purpose: a forged cookie only lets someone who ALREADY bypasses
 * module locks in normal preview (owner / ACCEPTED co-teacher / admin — see
 * course-access.ts `isOwnerOrAdmin`) skip a password. No privilege is gained.
 */
export const SIM_UNLOCK_MAX = 50;

export function simUnlockCookieName(courseId: string): string {
  return `lh-sim-unlock-${courseId}`;
}

export function parseSimUnlock(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Dedupes (first-seen order) and caps, dropping the OLDEST so a fresh unlock never falls off. */
export function serializeSimUnlock(ids: string[]): string {
  return [...new Set(ids)].slice(-SIM_UNLOCK_MAX).join(",");
}

export async function readSimUnlockedModuleIds(courseId: string): Promise<Set<string>> {
  const raw = (await cookies()).get(simUnlockCookieName(courseId))?.value;
  return new Set(parseSimUnlock(raw));
}
```

- [ ] **Step 4: Run it and confirm green**

Run: `npx vitest run src/lib/sim-unlock.test.ts`
Expected: PASS.

- [ ] **Step 5: Feed the ids into both gates**

`src/utils/get-course-player.ts`, right after the existing `unlockedModuleIds` block (`:213-230`):

```ts
// Simulated unlocks live in a session cookie, never in ModuleUnlock (D-349).
if (opts.simulate) {
  for (const id of await readSimUnlockedModuleIds(course.id)) unlockedModuleIds.add(id);
}
```

`src/lib/course-access.ts` in `getLessonGate`, replacing the `isUnlocked` argument:

```ts
  const simUnlocked = opts.simulate
    ? await readSimUnlockedModuleIds(mod.courseId)
    : new Set<string>();
  const lock = computeModuleLock({
    ...
    isUnlocked: mod.unlocks.length > 0 || simUnlocked.has(lesson.module.id),
    isOwnerOrAdmin: isOwnerOrAdmin && !opts.simulate,
  });
```

> `lesson.module.id` is not in the current `select`. Add `id: true` to the `module` select in
> `getLessonGate`'s `prisma.lesson.findUnique` — without it this line is `undefined` and the unlock
> silently never applies.

- [ ] **Step 6: Add the wiring tests**

In `src/lib/course-access.test.ts` — mock `next/headers`:

```ts
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (n: string) => (n === "lh-sim-unlock-c1" ? { value: "m1" } : undefined),
  })),
}));

it("treats a module listed in the sim-unlock cookie as unlocked while simulating", async () => {
  mockLesson({
    ownerId: "owner1",
    moduleId: "m1",
    courseId: "c1",
    passwordHash: "hash",
    visibility: "PUBLIC",
  });
  const gate = await getLessonGate("l1", owner, { simulate: true });
  expect(gate!.lock.locked).toBe(false);
});

it("ignores the cookie when NOT simulating (no accidental unlock leakage)", async () => {
  mockLesson({
    ownerId: "owner1",
    moduleId: "m1",
    courseId: "c1",
    passwordHash: "hash",
    visibility: "PUBLIC",
  });
  const gate = await getLessonGate("l1", student, {});
  expect(gate!.lock.locked).toBe(true);
});
```

- [ ] **Step 7: Run and commit**

```bash
npx vitest run src/lib/sim-unlock.test.ts src/lib/course-access.test.ts src/utils/get-course-player.test.ts
npx prettier --write src/lib/sim-unlock.ts src/lib/sim-unlock.test.ts src/lib/course-access.ts src/utils/get-course-player.ts src/lib/course-access.test.ts
git add src/lib/sim-unlock.ts src/lib/sim-unlock.test.ts src/lib/course-access.ts src/utils/get-course-player.ts src/lib/course-access.test.ts
git commit -m "feat(player): session-cookie store for simulated module unlocks (D-349)"
```

---

### Task 3: `POST /api/modules/[id]/unlock?simulate=1`

**Files:**

- Modify: `src/app/api/modules/[id]/unlock/route.ts`
- Test: `src/app/api/modules/[id]/unlock/route.test.ts`

**Interfaces:**

- Consumes: `simUnlockCookieName`, `parseSimUnlock`, `serializeSimUnlock` (Task 2).
- Produces: the cookie the Task-2 reader consumes.

- [ ] **Step 1: Write the failing tests**

```ts
it("owner + simulate=1 + correct password → cookie set, NO ModuleUnlock row", async () => {
  mockModule({ passwordHash: goodHash, courseId: "c1" });
  mockAccess({ isOwnerOrAdmin: true, canViewContent: true });
  const res = await POST(
    reqWith({ url: "http://x/api/modules/m1/unlock?simulate=1", body: { password: "letmein" } }),
    params("m1"),
  );
  expect(res.status).toBe(200);
  expect(prisma.moduleUnlock.upsert).not.toHaveBeenCalled();
  expect(cookieStore.set).toHaveBeenCalledWith(
    "lh-sim-unlock-c1",
    "m1",
    expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
  );
  expect(cookieStore.set.mock.calls[0][2]).not.toHaveProperty("maxAge");
});

it("appends to an existing cookie instead of replacing it", async () => {
  cookieStore.get.mockReturnValue({ value: "m9" });
  /* …same setup… */
  expect(cookieStore.set).toHaveBeenCalledWith("lh-sim-unlock-c1", "m9,m1", expect.anything());
});

it("wrong password → 403 and no cookie, even for the owner", async () => {
  /* expect(res.status).toBe(403); expect(cookieStore.set).not.toHaveBeenCalled(); */
});

it("ACCEPTED co-teacher may unlock in simulation", async () => {
  /* isOwnerOrAdmin true via teachers[] → 200 */
});

it("admin may unlock in simulation", async () => {
  /* → 200 */
});

it("STUDENT with simulate=1 takes the normal path: writes ModuleUnlock, sets no cookie", async () => {
  mockAccess({ isOwnerOrAdmin: false, canViewContent: true });
  const res = await POST(
    reqWith({ url: "http://x/api/modules/m1/unlock?simulate=1", body: { password: "letmein" } }),
    params("m1"),
  );
  expect(res.status).toBe(200);
  expect(prisma.moduleUnlock.upsert).toHaveBeenCalled();
  expect(cookieStore.set).not.toHaveBeenCalled();
});

it("teacher WITHOUT simulate=1 is still rejected by assertLearner (D-150 intact)", async () => {
  const res = await POST(
    reqWith({ url: "http://x/api/modules/m1/unlock", body: { password: "letmein" } }),
    params("m1"),
  );
  expect(res.status).toBe(403);
});

it("a non-team teacher cannot use the simulate branch", async () => {
  mockAccess({ isOwnerOrAdmin: false, canViewContent: true }); // teacher, but not staff here
  const res = await POST(
    reqWith({ url: "http://x/api/modules/m1/unlock?simulate=1", body: { password: "letmein" } }),
    params("m1"),
  );
  expect(res.status).toBe(403); // falls through to assertLearner
});

it("keeps the rate limit on the simulate branch", async () => {
  vi.mocked(enforceRateLimit).mockRejectedValueOnce(new RateLimitError("slow down"));
  const res = await POST(
    reqWith({ url: "http://x/api/modules/m1/unlock?simulate=1", body: { password: "letmein" } }),
    params("m1"),
  );
  expect(res.status).toBe(429);
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run "src/app/api/modules/[id]/unlock/route.test.ts"`
Expected: FAIL — the teacher branch currently 403s and no cookie is ever set.

- [ ] **Step 3: Implement**

Reorder so access is resolved **before** the learner guard, then branch:

```ts
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: moduleId } = await params;
    const user = await requireAuth(req);

    // Rate limit first — the brake must apply to both paths.
    await enforceRateLimit(`${user.id}:${moduleId}`, {
      name: "module-unlock",
      limit: 10,
      windowSec: 300,
    });

    const mod = await prisma.module.findUnique({
      where: { id: moduleId },
      select: { passwordHash: true, courseId: true },
    });
    if (!mod) return jsonError(404, "Module not found");

    const access = await getCourseViewAccess(mod.courseId, user);
    if (!access?.canViewContent) return jsonError(404, "Module not found");

    // Strict learner simulation (D-349): staff type the password like a student
    // so they can verify it, but we record NOTHING. `assertLearner` is skipped
    // only here, and only for someone who already bypasses locks in preview.
    const simulate = req.nextUrl.searchParams.get("simulate") === "1" && access.isOwnerOrAdmin;
    if (!simulate) assertLearner(user);

    if (mod.passwordHash == null) return jsonError(400, "Module is not password protected");
    const { password } = moduleUnlockSchema.parse(await req.json());
    if (!verifyModulePassword(password, mod.passwordHash)) {
      return jsonError(403, "Incorrect password");
    }

    if (simulate) {
      const jar = await cookies();
      const name = simUnlockCookieName(mod.courseId);
      const next = serializeSimUnlock([...parseSimUnlock(jar.get(name)?.value), moduleId]);
      // No maxAge ⇒ a session cookie: the simulation dies with the browser.
      jar.set(name, next, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      });
      return jsonOk({ unlocked: true, simulated: true });
    }

    await prisma.moduleUnlock.upsert({
      where: { moduleId_userId: { moduleId, userId: user.id } },
      update: {},
      create: { moduleId, userId: user.id },
    });
    return jsonOk({ unlocked: true });
  } catch (error) {
    return handleApiError(error, "POST /api/modules/[id]/unlock");
  }
}
```

> Behaviour change to note in the commit: the rate limit now runs before the module lookup for
> **all** callers (previously identical in effect — it was already the first thing after auth).

- [ ] **Step 4: Run and confirm green**

Run: `npx vitest run "src/app/api/modules/[id]/unlock/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/modules/[id]/unlock/route.ts" "src/app/api/modules/[id]/unlock/route.test.ts"
git add "src/app/api/modules/[id]/unlock/route.ts" "src/app/api/modules/[id]/unlock/route.test.ts"
git commit -m "feat(api): ephemeral password unlock for strict simulation (D-349)"
```

---

### Task 4: Route guards + the answer-key early return

**Files:**

- Modify: `src/app/api/lessons/[id]/content/route.ts:23`
- Modify: `src/app/api/lessons/[id]/quiz/route.ts:49,52,135`
- Modify: `src/app/api/lessons/[id]/quiz/start/route.ts:43,53`
- Modify: `src/app/api/lessons/[id]/quiz/submit/route.ts` (its `getLessonGate` call + lock guard)
- Test: the four co-located `route.test.ts` files

**Interfaces:**

- Consumes: `getLessonGate(id, user, { simulate })` (Task 1).
- Produces: nothing new.

Each route reads the flag the same way — **trusted only when the caller is staff**:

```ts
const simulate = req.nextUrl.searchParams.get("simulate") === "1";
const gate = await getLessonGate(id, user, { simulate });
// …and where a staff bypass exists:
const staffBypass = gate.isOwnerOrAdmin && !simulate;
```

- [ ] **Step 1: Write the failing tests**

`quiz/route.test.ts` — the most important test in this plan:

```ts
it("strips the answer key for a simulating OWNER (no isCorrect, no explanation)", async () => {
  mockGate({ isOwnerOrAdmin: true, canView: true, locked: false });
  mockQuiz({
    questions: [{ id: "q1", explanation: "because", options: [{ id: "o1", isCorrect: true }] }],
  });
  const res = await GET(reqWith({ url: "http://x/api/lessons/l1/quiz?simulate=1" }), params("l1"));
  const body = await res.json();
  expect(body.data.questions[0].options[0]).not.toHaveProperty("isCorrect");
  expect(body.data.questions[0].explanation).toBeNull();
});

it("still serves the full record to the owner WITHOUT simulate (unchanged)", async () => {
  /* …same setup, no ?simulate=1… */
  expect(body.data.questions[0].options[0].isCorrect).toBe(true);
});

it("refuses a locked module's quiz to a simulating owner", async () => {
  mockGate({ isOwnerOrAdmin: true, canView: true, locked: true });
  const res = await GET(reqWith({ url: "http://x/api/lessons/l1/quiz?simulate=1" }), params("l1"));
  expect(res.status).toBe(403);
});

it("co-teacher simulating also gets the stripped payload", async () => {
  /* … */
});
it("admin simulating also gets the stripped payload", async () => {
  /* … */
});
it("a student is unaffected by ?simulate=1", async () => {
  /* compare payload with and without the param */
});
```

`content/route.test.ts`:

```ts
it("withholds a locked module's body from a simulating owner", async () => {
  mockGate({ isOwnerOrAdmin: true, canView: true, lockedWhenSimulating: true });
  const res = await GET(
    reqWith({ url: "http://x/api/lessons/l1/content?simulate=1" }),
    params("l1"),
  );
  expect(res.status).toBe(403);
});
```

`quiz/start/route.test.ts`:

```ts
it("creates no QuizAttempt for a simulating owner", async () => {
  const res = await POST(
    reqWith({ url: "http://x/api/lessons/l1/quiz/start?preview=1&simulate=1" }),
    params("l1"),
  );
  expect(res.status).toBe(200);
  expect(prisma.quizAttempt.create).not.toHaveBeenCalled();
  expect((await res.json()).data.attemptId).toBeNull();
});

it("serves audioMaxPlays with audioPlaysUsed:0 when simulating", async () => {
  mockQuiz({
    questions: [{ id: "q1", mediaKind: "AUDIO", mediaUrl: "a.mp3", data: { audioMaxPlays: 2 } }],
  });
  const res = await POST(
    reqWith({ url: "http://x/api/lessons/l1/quiz/start?preview=1&simulate=1" }),
    params("l1"),
  );
  const q = (await res.json()).data.questions[0];
  expect(q.audioMaxPlays).toBe(2);
  expect(q.audioPlaysUsed).toBe(0);
  expect(prisma.quizAudioPlay.findMany).not.toHaveBeenCalled();
});

it("refuses to start on a locked module when simulating", async () => {
  mockGate({ isOwnerOrAdmin: true, canView: true, lockedWhenSimulating: true });
  const res = await POST(
    reqWith({ url: "http://x/api/lessons/l1/quiz/start?preview=1&simulate=1" }),
    params("l1"),
  );
  expect(res.status).toBe(403);
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/route.test.ts" "src/app/api/lessons/[id]/content/route.test.ts" "src/app/api/lessons/[id]/quiz/start/route.test.ts"`
Expected: FAIL — the owner currently receives `isCorrect` and locked modules are served.

- [ ] **Step 3: Implement**

`content/route.ts` — pass the flag; the guard at `:30` (`if (gate.lock.locked)`) needs **no** edit,
because `computeModuleLock` already returns the right answer:

```ts
const simulate = req.nextUrl.searchParams.get("simulate") === "1";
const gate = await getLessonGate(id, ctx.user, { simulate });
```

`quiz/route.ts`:

```ts
const simulate = req.nextUrl.searchParams.get("simulate") === "1";
const gate = await getLessonGate(id, ctx.user, { simulate });
if (!gate) return jsonError(404, "Lesson not found");
const staffBypass = gate.isOwnerOrAdmin && !simulate;
if (gate.lock.locked && !staffBypass) return jsonError(403, "This module is locked");
...
// A simulating author must walk the LEARNER path below — otherwise the
// "student view" hands them the answer key (D-213 all over again).
if (staffBypass) return jsonOk(responseData);
```

The learner path attaches the audio budget only when `ctx.user` exists (`:173`), which a simulating
owner satisfies; leave it as is.

`quiz/start/route.ts`: same two lines, plus the audio budget:

```ts
const simulate = req.nextUrl.searchParams.get("simulate") === "1";
const gate = await getLessonGate(id, user, { simulate });
...
if (gate.lock.locked && !(gate.isOwnerOrAdmin && !simulate)) return jsonError(403, "This module is locked");
```

and where `playsByQuestion` is built (`:124`), keep persistence out but serve the cap:

```ts
// A simulation gets the BUDGET (so the author feels the limit) but no rows:
// plays are counted client-side in the simulation session (D-349).
const playRows = ephemeral ? [] : await prisma.quizAudioPlay.findMany({/* unchanged */});
```

then at the per-question mapping (`:149`), replace `!ephemeral` with `(!ephemeral || simulate)`:

```ts
...(q.mediaKind === "AUDIO" && (!ephemeral || simulate)
  ? {
      audioMaxPlays: resolveAudioMaxPlays(q.data),
      audioPlaysUsed: playsByQuestion.get(q.id) ?? 0,
    }
  : {}),
```

`quiz/submit/route.ts`: read `simulate` the same way, pass it to `getLessonGate`, and apply the same
`!(gate.isOwnerOrAdmin && !simulate)` shape to its lock guard. The existing `preview0` early return
(which persists nothing) already covers grading — do not touch it.

- [ ] **Step 4: Run and confirm green**

Run: `npx vitest run "src/app/api/lessons/[id]"`
Expected: PASS, including every pre-existing test in those files.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/content/route.ts" "src/app/api/lessons/[id]/quiz/route.ts" "src/app/api/lessons/[id]/quiz/start/route.ts" "src/app/api/lessons/[id]/quiz/submit/route.ts"
git add "src/app/api/lessons/[id]"
git commit -m "feat(api): honour strict simulation in content/quiz routes, strip answer key (D-349)"
```

---

### Task 5: Generalize the guest session into a simulation session

**Files:**

- Create: `src/hooks/useSimulationSession.ts` (from `src/hooks/useGuestSession.ts`), `src/hooks/useSimulationSession.test.ts`
- Create: `src/contexts/SimulationSessionContext.tsx` (from `src/contexts/GuestSessionContext.tsx`), `src/contexts/SimulationSessionContext.test.tsx`
- Delete: `src/hooks/useGuestSession.ts`, `src/hooks/useGuestSession.test.ts`, `src/contexts/GuestSessionContext.tsx`, `src/contexts/GuestSessionContext.test.tsx`
- Modify: `GuestAwareRail.tsx`, `GuestAwareProgressBar.tsx`, `PlayerShell.tsx`, `LessonPane.tsx` (+ their tests)

**Interfaces:**

- Produces:
  - `useSimulationSession(courseId: string, mode: SimulationMode)` where
    `type SimulationMode = "guest" | "simulate"`, returning the current guest shape **plus**
    `quizAttemptsUsed: Record<string, number>`, `noteQuizAttempt(lessonId: string): void`,
    `audioPlaysUsed: Record<string, number>`, `notePlay(questionId: string): void`,
    `reset(): void`.
  - `SimulationSessionProvider({ courseId, mode, children })` where `mode: SimulationMode | null`.
  - `useSimulationSessionContext(): (ReturnType<typeof useSimulationSession> & { mode: SimulationMode | null }) | null`
- Consumes: nothing.

- [ ] **Step 1: Write the failing test** — `src/hooks/useSimulationSession.test.ts`

Copy every existing case from `useGuestSession.test.ts` (they must keep passing verbatim for
`mode: "guest"`), then add:

```ts
it("keeps the guest localStorage namespace untouched", () => {
  const { result } = renderHook(() => useSimulationSession("c1", "guest"));
  act(() => result.current.markCompleted("l1"));
  expect(localStorage.getItem("guest-progress:c1")).toContain("l1");
  expect(localStorage.getItem("sim-progress:c1")).toBeNull();
});

it("uses a separate namespace in simulate mode so the two never collide", () => {
  const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
  act(() => result.current.markCompleted("l1"));
  expect(localStorage.getItem("sim-progress:c1")).toContain("l1");
  expect(localStorage.getItem("guest-progress:c1")).toBeNull();
});

it("counts quiz attempts per lesson", () => {
  const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
  act(() => result.current.noteQuizAttempt("l1"));
  act(() => result.current.noteQuizAttempt("l1"));
  act(() => result.current.noteQuizAttempt("l2"));
  expect(result.current.quizAttemptsUsed).toEqual({ l1: 2, l2: 1 });
});

it("counts audio plays per question", () => {
  const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
  act(() => result.current.notePlay("q1"));
  expect(result.current.audioPlaysUsed.q1).toBe(1);
});

it("reset() clears progress, attempts and plays", () => {
  const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
  act(() => {
    result.current.markCompleted("l1");
    result.current.noteQuizAttempt("l1");
    result.current.notePlay("q1");
  });
  act(() => result.current.reset());
  expect(result.current.completedLessonIds).toEqual([]);
  expect(result.current.quizAttemptsUsed).toEqual({});
  expect(result.current.audioPlaysUsed).toEqual({});
  expect(localStorage.getItem("sim-progress:c1")).toBeNull();
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `npx vitest run src/hooks/useSimulationSession.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the hook**

Start from the existing `useGuestSession.ts` body (keep `readProgress`/`writeProgress`/`hydrated`
exactly as they are) and change three things: key prefix by mode, extra counters, `reset`.

```ts
export type SimulationMode = "guest" | "simulate";

type Progress = {
  completedLessonIds: string[];
  quizScores: Record<string, GuestQuizScore>;
  quizAttemptsUsed: Record<string, number>;
  audioPlaysUsed: Record<string, number>;
};

// Guest keys are FROZEN: an existing guest must keep their progress (D-233/237).
const prefix = (mode: SimulationMode) => (mode === "guest" ? "guest" : "sim");
const nameKey = (courseId: string, mode: SimulationMode) => `${prefix(mode)}-name:${courseId}`;
const progressKey = (courseId: string, mode: SimulationMode) =>
  `${prefix(mode)}-progress:${courseId}`;
```

`emptyProgress()` gains `quizAttemptsUsed: {}` and `audioPlaysUsed: {}`, and `readProgress` defaults
them with `?? {}` so an old stored blob still parses. Add:

```ts
const noteQuizAttempt = useCallback(
  (lessonId: string) =>
    setProgress((prev) => {
      const next = {
        ...prev,
        quizAttemptsUsed: {
          ...prev.quizAttemptsUsed,
          [lessonId]: (prev.quizAttemptsUsed[lessonId] ?? 0) + 1,
        },
      };
      writeProgress(courseId, mode, next);
      return next;
    }),
  [courseId, mode],
);

const notePlay = useCallback(
  (questionId: string) =>
    setProgress((prev) => {
      const next = {
        ...prev,
        audioPlaysUsed: {
          ...prev.audioPlaysUsed,
          [questionId]: (prev.audioPlaysUsed[questionId] ?? 0) + 1,
        },
      };
      writeProgress(courseId, mode, next);
      return next;
    }),
  [courseId, mode],
);

const reset = useCallback(() => {
  setProgress(emptyProgress());
  try {
    localStorage.removeItem(progressKey(courseId, mode));
  } catch {
    /* storage disabled — best effort, same as writeProgress */
  }
}, [courseId, mode]);
```

- [ ] **Step 4: Implement the provider**

`src/contexts/SimulationSessionContext.tsx` — the existing file with `isGuest: boolean` replaced by
`mode: SimulationMode | null`, and the hook called with that mode (falling back to `"guest"` when
null so hook order never changes):

```ts
export function SimulationSessionProvider({ courseId, mode, children }: {
  courseId: string;
  mode: SimulationMode | null;
  children: React.ReactNode;
}) {
  const session = useSimulationSession(courseId, mode ?? "guest");
  return (
    <SimulationSessionContext.Provider value={{ ...session, mode }}>
      {children}
    </SimulationSessionContext.Provider>
  );
}
```

- [ ] **Step 5: Update the four consumers**

In `GuestAwareRail.tsx` and `GuestAwareProgressBar.tsx` swap the predicate and make completion
**authoritative** rather than additive — in simulation the owner may hold stale `LessonProgress`
rows from before, and "Restart simulation" must actually clear the ✓:

```ts
const sim = useSimulationSessionContext();
if (!sim?.mode) return <PlayerRail {...props} />;
const done = new Set(sim.completedLessonIds);
const markLesson = (l: PlayerLesson): PlayerLesson => ({
  ...l,
  // Replace, don't overlay: the session is the whole truth in both modes.
  status: done.has(l.id) ? "COMPLETED" : "NOT_STARTED",
});
```

Apply the same `done.has(l.id)` (rather than server status) in `GuestAwareProgressBar`'s aggregate.

`PlayerShell.tsx` and `LessonPane.tsx`: rename the import and pass `mode` instead of `isGuest`
(`mode={isGuest ? "guest" : simulate ? "simulate" : null}`).

- [ ] **Step 6: Run the whole player suite**

Run: `npx vitest run src/hooks src/contexts src/app/courses/components`
Expected: PASS. Guest tests must be green **without changing their assertions** — if a guest
assertion had to change, the namespace freeze was violated.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/hooks/useSimulationSession.ts src/contexts/SimulationSessionContext.tsx src/app/courses/components/GuestAware*.tsx src/app/courses/components/PlayerShell.tsx src/app/courses/components/LessonPane.tsx
git add -A src/hooks src/contexts src/app/courses/components
git commit -m "refactor(player): generalize the guest session into a simulation session (D-349)"
```

---

### Task 6: URL flag, toggle UI, i18n, restart

**Files:**

- Create: `src/app/courses/components/SimulationToggle.tsx` + `.test.tsx`
- Modify: `src/app/courses/[slug]/learn/page.tsx:63,83`, `src/app/courses/components/PlayerRail.tsx:62`,
  `src/app/courses/components/LessonPane.tsx:392`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `useSimulationSessionContext().reset` (Task 5).
- Produces: `<SimulationToggle simulate={boolean} lessonId={string | null} courseSlug={string} />`

- [ ] **Step 1: Add the i18n keys** (both files, under `courses.player`)

```ts
// vi.ts
simulate: {
  label: "Mô phỏng học sinh",
  tooltip:
    "Bật để trải nghiệm đúng như học sinh: khoá theo lịch và mật khẩu, chống tua video, giới hạn lượt nghe, giới hạn lượt làm bài, tiến độ mô phỏng. Không có gì được lưu lại.",
  banner: "Đang mô phỏng học sinh — mọi hạn chế có hiệu lực, không có gì được lưu.",
  restart: "Bắt đầu lại",
  restarted: "Đã xoá phiên mô phỏng.",
  notesOff: "Ghi chú tắt trong lúc mô phỏng: ghi chú là dữ liệu thật, mà chế độ này không lưu gì.",
},
```

```ts
// en.ts
simulate: {
  label: "Strict learner simulation",
  tooltip:
    "Turn on to experience exactly what a student does: schedule and password locks, video anti-seek, audio play limits, attempt limits, simulated progress. Nothing is saved.",
  banner: "Simulating a student — every restriction applies, nothing is saved.",
  restart: "Restart",
  restarted: "Simulation session cleared.",
  notesOff: "Notes are off while simulating: notes are real data, and this mode saves nothing.",
},
```

- [ ] **Step 2: Write the failing test** — `SimulationToggle.test.tsx`

```tsx
it("renders off by default and navigates with simulate=1 when switched on", async () => {
  render(<SimulationToggle simulate={false} lessonId="l1" courseSlug="s" />);
  const toggle = screen.getByRole("checkbox", { name: /Strict learner simulation/i });
  expect(toggle).not.toBeChecked();
  await userEvent.click(toggle);
  expect(push).toHaveBeenCalledWith("/courses/s/learn?lesson=l1&preview=1&simulate=1");
});

it("drops simulate=1 and clears the session when switched off", async () => {
  render(<SimulationToggle simulate lessonId="l1" courseSlug="s" />);
  await userEvent.click(screen.getByRole("checkbox", { name: /Strict learner simulation/i }));
  expect(reset).toHaveBeenCalled();
  expect(push).toHaveBeenCalledWith("/courses/s/learn?lesson=l1&preview=1");
});

it("offers Restart only while simulating, and it clears the session without navigating", async () => {
  const { rerender } = render(<SimulationToggle simulate={false} lessonId="l1" courseSlug="s" />);
  expect(screen.queryByRole("button", { name: /Restart/i })).toBeNull();
  rerender(<SimulationToggle simulate lessonId="l1" courseSlug="s" />);
  await userEvent.click(screen.getByRole("button", { name: /Restart/i }));
  expect(reset).toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
});

it("explains its purpose in a tooltip", async () => {
  render(<SimulationToggle simulate={false} lessonId="l1" courseSlug="s" />);
  await userEvent.hover(screen.getByLabelText(/what this does/i));
  expect(await screen.findByText(/Nothing is saved/i)).toBeInTheDocument();
});
```

- [ ] **Step 3: Run and watch it fail**

Run: `npx vitest run src/app/courses/components/SimulationToggle.test.tsx`
Expected: FAIL — component does not exist.

- [ ] **Step 4: Implement the component**

Use `ModernToggle` (D-285 — never MUI `Switch`) and `ModernHelpTooltip`; `useRouter` comes from
`nextjs-toploader/app` in this repo (see `UnlockForm.tsx:4`). The restart button also calls
`DELETE`-free client-side cookie clearing by navigating with `&simreset=1`? **No** — keep it
simple: `reset()` clears localStorage, and the unlock cookie is cleared by the same click through a
`fetch("/api/modules/sim-reset", …)`? Also no. **The cookie is left in place on restart**; it only
holds "which password I already typed", which a teacher does not need to re-verify every restart,
and it dies with the browser session. Document that in the component comment so nobody "fixes" it.

```tsx
"use client";
import { Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernButton from "@/components/ModernButton";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import ModernToggle from "@/components/ModernToggle";
import { useSimulationSessionContext } from "@/contexts/SimulationSessionContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Strict learner simulation switch (D-349). Off by default: preview stays the
 * loose authoring view until the teacher asks for the student's restrictions.
 *
 * "Restart" clears the ephemeral progress/attempt/play counters. It deliberately
 * does NOT clear the sim-unlock cookie — that cookie only records "I already
 * typed this module's password", it dies with the browser session, and forcing a
 * re-type on every restart is friction with no safety value.
 */
export default function SimulationToggle({
  simulate,
  lessonId,
  courseSlug,
}: {
  simulate: boolean;
  lessonId: string | null;
  courseSlug: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const session = useSimulationSessionContext();

  const go = (next: boolean) => {
    if (!next) session?.reset();
    const lesson = lessonId ? `?lesson=${lessonId}&` : "?";
    router.push(`/courses/${courseSlug}/learn${lesson}preview=1${next ? "&simulate=1" : ""}`);
  };

  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
      <ModernToggle
        size="small"
        label={t("courses.player.simulate.label")}
        checked={simulate}
        onChange={(_, next) => go(next)}
      />
      <ModernHelpTooltip title={t("courses.player.simulate.tooltip")} />
      {simulate ? (
        <ModernButton
          variant="ghost"
          size="small"
          onClick={() => {
            session?.reset();
            snackbar.success(t("courses.player.simulate.restarted"));
          }}
        >
          {t("courses.player.simulate.restart")}
        </ModernButton>
      ) : null}
    </Stack>
  );
}
```

> Before writing this, open `src/components/ModernToggle/index.tsx`, `ModernHelpTooltip` and
> `ModernButton` and match their real prop names — do not assume the signatures above are exact.

- [ ] **Step 5: Thread the flag through the page**

`src/app/courses/[slug]/learn/page.tsx`:

```ts
const preview = sp.preview === "1" && data.isOwnerOrAdmin;
// Honored only where preview is: a student appending it changes nothing.
const simulate = preview && sp.simulate === "1";
```

Pass `{ simulate }` into `getCoursePlayerData(slug, user, { guest, simulate })` — note this must
happen **before** `data` is used, so read `preview` from a first cheap resolution or re-order: call
the loader once with `simulate: sp.simulate === "1" && sp.preview === "1"`, then narrow with
`data.isOwnerOrAdmin` afterwards. A non-staff caller passing the params gets `isOwnerOrAdmin: false`
from the loader, so the lock computation is identical either way — verify this with the student test
in Task 1.

Keep it sticky next to `previewSuffix` (`:83`):

```ts
const previewSuffix = preview ? `&preview=1${simulate ? "&simulate=1" : ""}` : "";
```

`PlayerRail.tsx:62` builds its own suffix — apply the same change there, and pass `simulate` down
from the page.

- [ ] **Step 6: Render it in the banner** — `LessonPane.tsx:392`

```tsx
{
  preview ? (
    <ModernAlert severity="info" sx={{ mb: 3 }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 2, flexWrap: "wrap" }}>
        <Box sx={{ flex: 1, minWidth: 200 }}>
          {simulate ? t("courses.player.simulate.banner") : t("courses.player.previewBanner")}
        </Box>
        <SimulationToggle
          simulate={simulate}
          lessonId={lesson?.id ?? null}
          courseSlug={courseSlug}
        />
      </Stack>
    </ModernAlert>
  ) : null;
}
```

Notes stay off — `notesEnabled` at `:119` already excludes preview; add the explanation next to the
hidden control using `courses.player.simulate.notesOff` when `simulate` is true.

- [ ] **Step 7: Run, verify i18n parity, commit**

```bash
npx vitest run src/app/courses/components src/app/courses/[slug]
npx tsx scripts/check-i18n.ts   # expect only the 2 pre-existing unmapped keys (D-326 note)
npx prettier --write src/app/courses/components/SimulationToggle.tsx src/app/courses/components/SimulationToggle.test.tsx "src/app/courses/[slug]/learn/page.tsx" src/app/courses/components/PlayerRail.tsx src/app/courses/components/LessonPane.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A src/app/courses src/i18n
git commit -m "feat(player): strict-simulation toggle, sticky flag and copy (D-349)"
```

---

### Task 7: Anti-seek and the audio play budget

**Files:**

- Modify: `src/app/courses/components/VideoLessonPlayer.tsx:240` (anti-seek)
- Modify: `src/components/quiz/LimitedAudioPlayer.tsx:73` — **this** is the only component that
  calls `POST /api/lessons/[id]/quiz/audio-play`; it also owns the remaining-plays maths via
  `hasPlaysLeft` / `remainingPlays` from `src/lib/quiz-audio-plays.ts`. Read both before editing.
- Test: `VideoLessonPlayer.test.tsx`, `src/components/quiz/LimitedAudioPlayer.test.tsx`

**Interfaces:**

- Consumes: `useSimulationSessionContext().notePlay`, `.audioPlaysUsed` (Task 5); `simulate` prop.

- [ ] **Step 1: Write the failing tests**

```tsx
it("enforces anti-seek while simulating", async () => {
  render(<VideoLessonPlayer {...props} watchEnforced preview simulate completed={false} />);
  fireEvent.seeking(screen.getByTestId("video"), { target: { currentTime: 999 } });
  expect(screen.getByTestId("video").currentTime).toBeLessThan(999);
});

it("still allows free seeking in a plain preview (unchanged)", async () => {
  render(<VideoLessonPlayer {...props} watchEnforced preview simulate={false} completed={false} />);
  fireEvent.seeking(screen.getByTestId("video"), { target: { currentTime: 999 } });
  expect(screen.getByTestId("video").currentTime).toBe(999);
});

it("counts audio plays in the session and never calls the audio-play route while simulating", async () => {
  render(<LimitedAudioPlayer {...audioProps} questionId="q1" simulate />);
  await userEvent.click(screen.getByRole("button", { name: /play/i }));
  expect(notePlay).toHaveBeenCalledWith("q1");
  expect(fetchMock).not.toHaveBeenCalledWith(
    expect.stringContaining("/audio-play"),
    expect.anything(),
  );
});

it("blocks the play button once the simulated budget is spent", async () => {
  sessionMock.audioPlaysUsed = { q1: 2 };
  render(<LimitedAudioPlayer {...audioProps} questionId="q1" maxPlays={2} simulate />);
  expect(screen.getByRole("button", { name: /play/i })).toBeDisabled();
});

it("still calls the route for a real student (server stays authoritative)", async () => {
  render(<LimitedAudioPlayer {...audioProps} questionId="q1" simulate={false} />);
  await userEvent.click(screen.getByRole("button", { name: /play/i }));
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/audio-play"), expect.anything());
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run src/app/courses/components/VideoLessonPlayer.test.tsx src/components/quiz/LimitedAudioPlayer.test.tsx`
Expected: FAIL — anti-seek is off under preview and plays hit the route.

- [ ] **Step 3: Implement**

`VideoLessonPlayer.tsx:240`:

```ts
// Anti-seek stays off for loose preview (authors scrub), but a strict
// simulation must feel exactly what the student feels (D-349).
const strict = watchEnforced && !completed && (!preview || simulate);
```

`LimitedAudioPlayer.tsx:73`: when `simulate` is true, call `session.notePlay(questionId)` and
**return without fetching**, feeding `hasPlaysLeft` / `remainingPlays` from
`session.audioPlaysUsed[questionId] ?? 0` instead of the server-sent `playsUsed`. Read
`src/lib/quiz-audio-plays.ts` first and reuse those helpers — do not re-derive "plays left" inline.

- [ ] **Step 4: Run and confirm green**

Run: `npx vitest run src/app/courses/components/VideoLessonPlayer.test.tsx src/components/quiz/LimitedAudioPlayer.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/courses/components/VideoLessonPlayer.tsx src/components/quiz/LimitedAudioPlayer.tsx
git add src/app/courses/components src/components/quiz
git commit -m "feat(player): anti-seek and audio budget under strict simulation (D-349)"
```

---

### Task 8: Assignment — fillable with a local "try submit"

**Files:**

- Modify: `src/app/courses/components/AssignmentSubmit.tsx:207,232-300`
- Test: `src/app/courses/components/AssignmentSubmit.test.tsx`

**Interfaces:**

- Consumes: `simulate` prop threaded from `LessonPane.tsx:951`.

- [ ] **Step 1: Write the failing tests**

```tsx
it("lets a simulating owner type and try-submit, and posts NOTHING", async () => {
  render(<AssignmentSubmit lessonId="l1" isAuthenticated preview simulate />);
  await userEvent.type(screen.getByRole("textbox"), "my answer");
  await userEvent.click(screen.getByRole("button", { name: /submit/i }));
  expect(fetchMock).not.toHaveBeenCalledWith(
    expect.stringContaining("/submissions"),
    expect.objectContaining({ method: "POST" }),
  );
  expect(await screen.findByText(/submitted/i)).toBeInTheDocument();
});

it("attaches files locally without uploading to R2 while simulating", async () => {
  render(<AssignmentSubmit lessonId="l1" isAuthenticated preview simulate />);
  await userEvent.upload(screen.getByLabelText(/file/i), new File(["x"], "a.pdf"));
  expect(fetchMock).not.toHaveBeenCalledWith(
    expect.stringContaining("/submissions/upload"),
    expect.anything(),
  );
  expect(screen.getByText("a.pdf")).toBeInTheDocument();
});

it("stays read-only in a plain preview (unchanged D-227 behaviour)", async () => {
  render(<AssignmentSubmit lessonId="l1" isAuthenticated preview simulate={false} />);
  expect(screen.queryByRole("button", { name: /submit/i })).toBeNull();
});

it("stays read-only for a teacher browsing without preview", async () => {
  render(
    <AssignmentSubmit
      lessonId="l1"
      isAuthenticated
      preview={false}
      simulate={false}
      role="teacher"
    />,
  );
  expect(screen.queryByRole("button", { name: /submit/i })).toBeNull();
});

it("still validates empty work before the simulated submit", async () => {
  render(<AssignmentSubmit lessonId="l1" isAuthenticated preview simulate />);
  await userEvent.click(screen.getByRole("button", { name: /submit/i }));
  expect(
    await screen.findByText(/assignmentEmpty|không được để trống|cannot be empty/i),
  ).toBeInTheDocument();
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run src/app/courses/components/AssignmentSubmit.test.tsx`
Expected: FAIL — the form is inert and has no submit button.

- [ ] **Step 3: Implement**

```ts
// Read-only unless we are strictly simulating: the author must be able to walk
// their own submission flow. `preview` stays in the expression (rather than
// trusting `role`) so a LOOSE preview can still never post a real submission.
const readOnly = (preview && !simulate) || (role === "teacher" && !simulate);
```

In `handleSubmit`, branch **before** any network call, after the existing `hasWork` validation so
the empty-work path behaves identically:

```ts
if (simulate) {
  // Zero persistence (D-349): render the submitted state from local state only.
  setSimSubmission({
    status: "SUBMITTED",
    submittedAt: new Date().toISOString(),
    content: allowsText && !hasQuestions ? content : undefined,
    answers: allowsText && hasQuestions ? answers : undefined,
    attachments: files,
  });
  return;
}
```

In `handleFiles`, short-circuit the R2 upload — this endpoint has **no** `assertLearner`
(`submissions/upload/route.ts:39` is `requireAuth` only), so a simulating teacher would otherwise
write real objects to R2:

```ts
if (simulate) {
  setFiles((f) => [
    ...f,
    ...Array.from(list)
      .slice(0, Math.max(assignment.maxFiles - f.length, 0))
      .map((file) => ({ id: `sim-${file.name}`, name: file.name, size: file.size, url: "" })),
  ]);
  return;
}
```

> Match the real `Attachment` type in this file — read it before writing the literal above.

Render the submitted card from `simSubmission ?? submission` so the existing status UI is reused.

- [ ] **Step 4: Run and confirm green**

Run: `npx vitest run src/app/courses/components/AssignmentSubmit.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/courses/components/AssignmentSubmit.tsx src/app/courses/components/AssignmentSubmit.test.tsx
git add src/app/courses/components/AssignmentSubmit.tsx src/app/courses/components/AssignmentSubmit.test.tsx
git commit -m "feat(player): fillable assignment with local try-submit in simulation (D-349)"
```

---

### Task 9: Simulated quiz attempt cap

**Files:**

- Modify: `src/app/courses/components/QuizRunner.tsx:105-146,535`
- Test: `src/app/courses/components/QuizRunner.test.tsx`

**Interfaces:**

- Consumes: `useSimulationSessionContext().quizAttemptsUsed`, `.noteQuizAttempt` (Task 5).

- [ ] **Step 1: Write the failing tests**

```tsx
it("counts a simulated start against the cap", async () => {
  render(<QuizRunner {...props} preview simulate quiz={{ ...quiz, maxAttempts: 2 }} />);
  await userEvent.click(screen.getByRole("button", { name: /start/i }));
  expect(noteQuizAttempt).toHaveBeenCalledWith("l1");
});

it("refuses to start once the simulated cap is reached and says so", async () => {
  sessionMock.quizAttemptsUsed = { l1: 2 };
  render(<QuizRunner {...props} preview simulate quiz={{ ...quiz, maxAttempts: 2 }} />);
  expect(screen.getByRole("button", { name: /start/i })).toBeDisabled();
  expect(screen.getByText(/attempt limit|hết lượt/i)).toBeInTheDocument();
});

it("never caps when maxAttempts is null", async () => {
  sessionMock.quizAttemptsUsed = { l1: 9 };
  render(<QuizRunner {...props} preview simulate quiz={{ ...quiz, maxAttempts: null }} />);
  expect(screen.getByRole("button", { name: /start/i })).toBeEnabled();
});

it("does not cap a LOOSE preview (unchanged)", async () => {
  sessionMock.quizAttemptsUsed = { l1: 5 };
  render(<QuizRunner {...props} preview simulate={false} quiz={{ ...quiz, maxAttempts: 2 }} />);
  expect(screen.getByRole("button", { name: /start/i })).toBeEnabled();
});

it("leaves a real student on the server's count, not the session's", async () => {
  sessionMock.quizAttemptsUsed = { l1: 99 };
  render(
    <QuizRunner
      {...props}
      preview={false}
      simulate={false}
      quiz={{ ...quiz, maxAttempts: 2 }}
      attemptsCount={0}
    />,
  );
  expect(screen.getByRole("button", { name: /start/i })).toBeEnabled();
});
```

- [ ] **Step 2: Run and watch them fail**

Run: `npx vitest run src/app/courses/components/QuizRunner.test.tsx`
Expected: FAIL — nothing counts attempts in preview.

- [ ] **Step 3: Implement**

```ts
// Attempt cap (D-226) reproduced for the simulation. The server keeps creating
// no attempt, so the count has to live in the session — a client-side
// reproduction of a server rule, which is what a simulation is.
const simAttemptsUsed = simulate ? (session?.quizAttemptsUsed[lessonId] ?? 0) : 0;
const attemptsUsed = simulate ? simAttemptsUsed : attemptsCount;
const capReached = maxAttempts != null && attemptsUsed >= maxAttempts;
```

Gate the start handler on `capReached`, and call `session?.noteQuizAttempt(lessonId)` immediately
after a successful `?preview=1&simulate=1` start response — not before, so a failed draw does not
burn a simulated attempt.

- [ ] **Step 4: Run and confirm green**

Run: `npx vitest run src/app/courses/components/QuizRunner.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/courses/components/QuizRunner.tsx src/app/courses/components/QuizRunner.test.tsx
git add src/app/courses/components/QuizRunner.tsx src/app/courses/components/QuizRunner.test.tsx
git commit -m "feat(player): simulated quiz attempt cap (D-349)"
```

---

### Task 10: Zero-persistence invariant test, full verification, docs

**Files:**

- Create: `src/app/courses/simulation-persistence.test.ts`
- Modify: `docs/changelogs.html` (append `D-349`)
- Modify: `docs/superpowers/specs/2026-08-07-strict-learner-simulation-design.md` (status → shipped)

- [ ] **Step 1: Write the invariant test**

One test file that drives the four simulating routes with a fully mocked `prisma` and asserts the
write surface is untouched. This is the guard that catches a future edit re-introducing persistence.

```ts
const WRITE_METHODS = [
  "create",
  "createMany",
  "update",
  "updateMany",
  "upsert",
  "delete",
  "deleteMany",
] as const;
const GUARDED_MODELS = [
  "lessonProgress",
  "quizAttempt",
  "quizAudioPlay",
  "moduleUnlock",
  "submission",
  "enrollment",
  "note",
  "certificate",
] as const;

function expectNoWrites() {
  for (const model of GUARDED_MODELS) {
    for (const method of WRITE_METHODS) {
      expect(
        (prisma as never as Record<string, Record<string, { mock?: { calls: unknown[] } }>>)[
          model
        ]?.[method],
        `${model}.${method} was called during simulation`,
      ).not.toHaveBeenCalled();
    }
  }
}

it("writes nothing when an owner runs quiz start + submit + unlock + content in simulation", async () => {
  await GETContent(reqWith({ url: "http://x/api/lessons/l1/content?simulate=1" }), params("l1"));
  await POSTStart(
    reqWith({ url: "http://x/api/lessons/l1/quiz/start?preview=1&simulate=1" }),
    params("l1"),
  );
  await POSTSubmit(
    reqWith({ url: "http://x/api/lessons/l1/quiz/submit?preview=1&simulate=1", body: submitBody }),
    params("l1"),
  );
  await POSTUnlock(
    reqWith({ url: "http://x/api/modules/m1/unlock?simulate=1", body: { password: "letmein" } }),
    params("m1"),
  );
  expectNoWrites();
});
```

- [ ] **Step 2: Run it**

Run: `npx vitest run src/app/courses/simulation-persistence.test.ts`
Expected: PASS. If it fails, a route persisted something — fix the route, never the assertion.

- [ ] **Step 3: Full verification (evidence before claims)**

```bash
npm run test          # record the file/test totals; compare against the pre-branch baseline
npm run lint
npm run build
```

Expected: 0 red. Per `known-preexisting-test-env-issues` the baseline on `master` is **0 failures**,
so any red here belongs to this branch. If `tsc` seems to skip semantic checks, delete `.next` and
rebuild (D-200 gotcha).

- [ ] **Step 4: Append the Decision Log entry**

`Edit` only the `];` tail of `DECISIONS[]` in `docs/changelogs.html` — do **not** read the whole
file (~100k tokens):

```js
,{ "id":"D-349", "date":"2026-08-07", "decision":"**Chế độ mô phỏng học sinh chặt (`?preview=1&simulate=1`).** Preview của D-227 dựng trên đường vòng owner nên giáo viên không bao giờ gặp chính hạn chế mình đặt ra. Thêm công tắc **mặc định TẮT** trong banner preview: bật lên thì khoá theo lịch/mật khẩu, chống tua, giới hạn lượt nghe, trần lượt làm bài và tiến độ đều có hiệu lực, **không ghi bất cứ thứ gì**. `simulate` chỉ được phép chảy vào **đúng một chỗ**: tham số `isOwnerOrAdmin` của `computeModuleLock` — mọi phép kiểm visibility giữ nguyên, nếu không giáo viên bị 404 khỏi khoá DRAFT của chính mình. Mở khoá mật khẩu ghi vào **cookie phiên** `lh-sim-unlock-<courseId>` thay vì `ModuleUnlock`. Khung phiên ephemeral của guest mode (D-233/237) được tổng quát hoá dùng chung cho cả hai chế độ — cố ý KHÔNG tạo đường code thứ ba.",
   "notes":"**Bẫy đắt nhất, suýt làm chế độ này phản tác dụng:** `quiz/route.ts:135` short-circuit `if (gate.isOwnerOrAdmin) return jsonOk(responseData)` trả **nguyên đáp án** (`isCorrect`, `explanation`, `data`) cho staff — đúng kiểu tách đường teacher/student đã đẻ ra D-213. Phải thành `gate.isOwnerOrAdmin && !simulate`, có test riêng khoá lại. Hai chỗ khác lệch nhau, đừng áp một luật: `content/route.ts:30` guard trần `if (gate.lock.locked)` nên **không cần sửa** (computeModuleLock đã trả đúng), còn `quiz/route.ts:52` + `quiz/start:53` thì **phải** sửa. `submissions/upload` chỉ có `requireAuth` (không `assertLearner`) nên simulate phải chặn upload ở client, nếu không giáo viên ghi file thật vào R2. **Cố ý không làm:** ghi chú/highlight tắt (là dữ liệu thật, `assertLearner` chặn vai teacher — D-150); chứng chỉ/sổ điểm/ghế lớp ngoài phạm vi theo định nghĩa; **cooldown giữa các lượt quiz KHÔNG tồn tại trong sản phẩm** (`model Quiz` chỉ có `maxAttempts` + `timeLimitSeconds`) nên không mô phỏng, muốn có thì đó là feature mới. Trần lượt làm và ngân sách audio khi mô phỏng là **đếm phía client** — minh hoạ hạn chế, không kiểm chứng được server. Bỏ hẳn hướng đổi vai student↔teacher kiểu Azota sau khi rà: `/my-learning` gated `roles=[student,admin]`, `assertLearner` chặn 6 route học viên, ghế vẫn bị tiêu (`countOwnerSeats` không lọc role), và teacher tự hạ vai là mất quyền ghi trên chính khoá mình.",
   "tags":["Player","Teaching","Testing"] }
```

- [ ] **Step 5: Update the spec status and commit everything**

```bash
npx prettier --write docs/superpowers/specs/2026-08-07-strict-learner-simulation-design.md
git add docs src/app/courses/simulation-persistence.test.ts
git commit -F <(printf '%s\n' "docs: close strict learner simulation (D-349)" "" "Decision Log entry + spec status. Full suite/lint/build green.")
```

---

## Self-Review

**Spec coverage.** §4 UX → Task 6. §5.1 flag → Task 6 (page) + Task 1 (server). §5.2 one-place
application → Task 1. §5.2b answer-key early return → Task 4. §5.3 session generalization → Task 5.
§6.1 anti-seek → Task 7. §6.2 assignment → Task 8. §6.3 audio budget → Tasks 4 (serve) + 7 (count).
§7 unlock cookie → Tasks 2–3. §8 attempt cap → Task 9. §9 invariants → Task 10 (invariant 1),
Task 1 (invariants 2 & 4), Tasks 3–4 (invariant 3), Task 5 (invariant 5). §10 testing → each task's
test step. §3 non-goals → Task 6 keeps notes off with an explanation; nothing implements
certificates/gradebook/cooldown, by design.

**Type consistency.** `SimulationMode = "guest" | "simulate"` is used identically in Tasks 5, 6, 7, 9. `readSimUnlockedModuleIds` (Task 2) is consumed only in Tasks 1–2; `simUnlockCookieName` /
`parseSimUnlock` / `serializeSimUnlock` in Tasks 2–3. `opts.simulate` has the same shape in
`getCoursePlayerData` and `getLessonGate`.

**Known soft spots the implementer must resolve by reading code, not guessing:** the exact prop
signatures of `ModernToggle` / `ModernHelpTooltip` / `ModernButton` (Task 6), the real `Attachment`
type in `AssignmentSubmit` (Task 8), and the actual audio-play call site (Task 7) — each step says
so explicitly.
