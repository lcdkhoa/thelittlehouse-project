# Strict Learner Simulation — design

**Date:** 2026-08-07
**Status:** **shipped** 2026-08-08 (branch `feat/strict-learner-simulation`, 10/10 tasks)
**Decision Log entry:** **D-349**
**Supersedes nothing.** Extends D-227 (full-simulation quiz preview) and reuses the D-233/D-237
guest-session frame.

---

## 1. Problem

A teacher who finishes authoring a course wants to experience it the way a student will. The
product already ships a preview (`?preview=1`, D-227), but that preview is **not faithful**: it is
built on the owner/admin bypass, so the author never meets the restrictions they themselves
configured.

Verified divergences between preview and a real learner (read from code, 2026-08-07):

| #   | Divergence                                                | Evidence                                                                                                                                             |
| --- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Module gating (schedule + password) fully bypassed        | `src/lib/module-gating.ts:38-40` returns `{locked:false}` when `isOwnerOrAdmin`; preview keeps that flag true (`src/utils/get-course-player.ts:191`) |
| 2   | Video anti-seek disabled                                  | `src/app/courses/components/VideoLessonPlayer.tsx:240` — `strict = watchEnforced && !completed && !preview`                                          |
| 3   | Audio play budget not served                              | `src/app/api/lessons/[id]/quiz/start/route.ts:124` — `playRows` empty when ephemeral (deliberate, D-250)                                             |
| 4   | Assignment form read-only, submit hidden                  | `src/app/courses/components/AssignmentSubmit.tsx:207` — `readOnly = preview \|\| role === "teacher"`                                                 |
| 5   | Completion is loose local state, no course-level progress | `src/app/courses/components/LessonActions.tsx:65` `previewCompleted`                                                                                 |
| 6   | Quiz attempt cap never felt                               | `src/app/api/lessons/[id]/quiz/start/route.ts:86-119` — the whole cap + attempt block is skipped when ephemeral                                      |

There is precedent that this class of divergence ships real bugs: **D-213** exists because the
student (exam-serve) path and the teacher (preview) path diverged, dropping question media and
misplacing the timer, while tests only covered the teacher path.

## 2. Goal

Add a **Strict learner simulation** mode inside the existing preview: the author walks the exact
restrictions a student meets, while **nothing whatsoever is persisted**.

**Success criteria.** With strict mode on, a course owner:

1. is blocked by their own schedule window and password lock, and can unlock the password module by
   typing the password (thereby verifying it is the password they think it is);
2. cannot seek past unwatched video when the course enforces it;
3. hears an audio prompt at most the configured number of times;
4. can fill in and "submit" an assignment and see the resulting state;
5. accumulates lesson completions and a course progress percentage for the session;
6. runs out of quiz attempts at `maxAttempts` like a student does;
7. leaves **zero** rows behind in Postgres and R2.

## 3. Non-goals (explicitly decided by the owner, 2026-08-07)

- **Notes / highlights stay disabled** in simulation. They are real DB writes and `assertLearner`
  (`src/lib/auth.ts:221`) blocks the teacher role by D-150. Simulating them would mean either
  junk rows or a fake notes surface. The mode shows a tooltip explaining why instead.
- **Certificates, gradebook rows, class roster and seats are out of scope.** They exist only as
  consequences of persisted data; a session that persists nothing cannot produce them.
- **Cooldown between quiz attempts is out of scope because the feature does not exist.** `model
Quiz` (`prisma/schema.prisma`) has `maxAttempts` and `timeLimitSeconds` only — there is no
  retry-delay column anywhere. Adding one would be a new product feature, not a simulation.
- **Role switching (student ↔ teacher) is dropped**, per the 2026-08-07 feasibility review.
- **Guest mode behaviour is unchanged.** Strict simulation reuses its machinery; it must not alter
  a guest's experience.

## 4. UX

**Entry.** Unchanged. The four existing preview entry points keep working exactly as today —
`CourseEditor.tsx:822`, `LessonEditor.tsx:895`, `TeachCourseCard.tsx:159`,
`overview/EnrollCta.tsx:62`.

**The toggle.** A switch rendered in the existing preview banner row
(`src/app/courses/components/LessonPane.tsx:392`), **default off**, built with the shared
`ModernToggle` (D-285 — the only switch primitive in the repo) plus `ModernHelpTooltip`.

Copy (both locales required, D-200 discipline for user-visible text):

- Label — vi: "Mô phỏng học sinh" · en: "Strict learner simulation"
- Tooltip — vi: "Bật để trải nghiệm đúng như học sinh: khoá theo lịch và mật khẩu, chống tua video,
  giới hạn lượt nghe, giới hạn lượt làm bài, tiến độ mô phỏng. Không có gì được lưu lại."
  en: "Turn on to experience exactly what a student does: schedule and password locks, video
  anti-seek, audio play limits, attempt limits, simulated progress. Nothing is saved."
- Banner when on — vi: "Đang mô phỏng học sinh — mọi hạn chế có hiệu lực, không có gì được lưu."
  en: "Simulating a student — every restriction applies, nothing is saved."

**Toggling** rewrites the URL (`&simulate=1` added/removed) preserving `?lesson=`, the same way
`previewSuffix` already keeps preview sticky across navigation
(`src/app/courses/[slug]/learn/page.tsx:83`).

**Reset.** Turning the toggle off, and an explicit "Bắt đầu lại" / "Restart simulation" action in
the banner, clear the simulation session (localStorage keys + the unlock cookie of §7). Without a
reset, a teacher who completed lessons in a previous simulation would see stale ✓ marks and could
not re-test the first-visit experience.

## 5. Architecture

The core insight: **guest mode is already an ephemeral learner session.** `GuestSessionProvider`
(`src/contexts/GuestSessionContext.tsx`) holds localStorage progress for the whole player, and
`GuestAwareRail` / `GuestAwareProgressBar` overlay it on the server-rendered module tree. Strict
simulation is the same session for a signed-in owner. We generalize, we do not build a parallel
system — a parallel path is exactly the D-213 failure mode.

### 5.1 The flag

URL parameter `simulate=1`, honored **only when preview itself is honored**:

```
const preview  = sp.preview === "1" && data.isOwnerOrAdmin;   // existing, unchanged
const simulate = preview && sp.simulate === "1";              // new
```

A student appending `&simulate=1` changes nothing — they are already under every restriction, and
`preview` is already false for them. An anonymous guest likewise: `preview` requires a user.

### 5.2 Server: split "may see" from "may bypass gating" — the critical trap

`isOwnerOrAdmin` currently carries **two unrelated meanings**:

1. _may view this course at all_ — DRAFT/PRIVATE visibility (`get-course-player.ts:205-211`,
   `course-access.ts:239-252`);
2. _may walk past module gating_ — `computeModuleLock(..., isOwnerOrAdmin)`.

Naively passing `isOwnerOrAdmin: false` when simulating would revoke meaning (1) and make
`getCoursePlayerData` return `null` — **a teacher would 404 out of their own draft course.**

Rule: `simulate` may flow into **exactly one place** — the `isOwnerOrAdmin` argument of
`computeModuleLock`. Every visibility/ownership check keeps the real value.

Two functions gain an options bag (additive, default preserves today's behaviour):

- `getCoursePlayerData(slug, user, { guest, simulate })` — `src/utils/get-course-player.ts`
- `getLessonGate(lessonId, user, { simulate })` — `src/lib/course-access.ts:261`

Inside each, only the lock computation changes:

```
const lock = computeModuleLock({
  ...,
  isUnlocked: unlockedModuleIds.has(m.id),      // now also fed by the simulated unlock cookie (§7)
  isOwnerOrAdmin: isOwnerOrAdmin && !simulate,  // the ONLY place simulate is applied
});
```

Callers of `getLessonGate` that must pass `simulate` (they read `simulate=1` from their own
request URL, and only trust it when `gate.isOwnerOrAdmin`): the lesson content route, `quiz` (GET),
`quiz/start`, `quiz/submit`. `progress`, `submissions`, `notes` and `audio-play` are **never called
in simulation** (§6) so they are untouched.

Per-route detail — these differ, do not apply one rule blindly:

- `content/route.ts:30` guards with a bare `if (gate.lock.locked)` — no owner escape, because
  `computeModuleLock` already returned unlocked for the owner. Passing `simulate` into
  `getLessonGate` is therefore **sufficient**; the guard needs no edit.
- `quiz/route.ts:52` guards with `gate.lock.locked && !gate.isOwnerOrAdmin`. This one **must**
  become `!(gate.isOwnerOrAdmin && !simulate)`, or a simulating owner still receives a locked
  module's quiz and the lock is cosmetic. Same for `quiz/start/route.ts:53`.

### 5.2b The answer-key early return — the second trap

`quiz/route.ts:135` short-circuits for staff: `if (gate.isOwnerOrAdmin) return jsonOk(responseData)`
— the **full record including `isCorrect` on every option, explanations, and `data` intact**. The
learner path below it strips the answer key, attaches the audio budget, and applies the D-228 /
D-251 transcript-reveal rules.

In simulation the owner must take the **learner** path:
`if (gate.isOwnerOrAdmin && !simulate) return jsonOk(responseData)`.

Leaving this untouched would make the mode worse than useless — the "student view" would show the
answers. This early return is precisely the teacher-path / student-path split that caused **D-213**,
which is why it gets its own test asserting a simulating owner receives **no** `isCorrect` field.

### 5.3 Client: one ephemeral session for both modes

`GuestSessionContext` is generalized to a **simulation session** serving both guest mode and strict
preview:

- `useGuestSession(courseId)` → `useSimulationSession(courseId, kind)` where `kind` is
  `"guest" | "preview"`. The only behavioural difference is the localStorage key namespace:
  `guest-progress:<courseId>` (unchanged, so existing guests keep their progress) versus
  `sim-progress:<courseId>`.
- The provider exposes `mode: "guest" | "simulate" | null`. `GuestAwareRail` /
  `GuestAwareProgressBar` switch their predicate from `guest?.isGuest` to `mode !== null`, so the
  rail ✓ marks and the progress pill work identically in both modes.
- New session state beyond today's guest store: `quizAttemptsUsed: Record<lessonId, number>`
  (§8) and `audioPlaysUsed: Record<questionId, number>` (§6.3).

Renaming is mechanical but touches guest tests; keeping the guest key namespace unchanged is what
makes the rename safe.

## 6. Per-surface behaviour

| Surface                 | Preview today            | Strict simulation                                           | Where                       |
| ----------------------- | ------------------------ | ----------------------------------------------------------- | --------------------------- |
| Module schedule lock    | bypassed                 | **enforced**, no bypass (turn the toggle off to author)     | §5.2                        |
| Module password lock    | bypassed                 | **enforced**; unlock by typing the password, session-scoped | §7                          |
| Video anti-seek         | off                      | **on**                                                      | `VideoLessonPlayer.tsx:240` |
| Audio play budget       | not served               | **served, counted in memory**                               | §6.3                        |
| Quiz draw / timer       | faithful already (D-227) | unchanged                                                   | —                           |
| Quiz answer key on load | served in full to staff  | **stripped**, learner path taken                            | §5.2b                       |
| Quiz attempt cap        | not felt                 | **enforced per session**                                    | §8                          |
| Assignment              | read-only, no submit     | **fillable + "try submit"**, never POSTs                    | §6.2                        |
| Discussion              | local fake post          | unchanged                                                   | `DiscussionThread.tsx:352`  |
| Lesson completion       | loose local flag         | **session progress feeding rail + progress pill**           | §5.3                        |
| Notes / highlights      | hidden                   | **stays hidden**, with an explanatory tooltip               | §3                          |
| Certificate / gradebook | none                     | **none**                                                    | §3                          |

### 6.1 Video anti-seek

`strict = watchEnforced && !completed && (!preview || simulate)`. Nothing else changes; enforcement
is client-side only, as documented in D-250 (HTTP Range makes server enforcement impossible).

`POST /api/lessons/[id]/video-play` (bandwidth metering) **keeps running in simulation.** Its own
comment states owner/admin previews are metered because "the bytes are real". Simulation does not
change who pays for bytes.

### 6.2 Assignment "try submit"

`readOnly` becomes `(preview && !simulate) || (role === "teacher" && !simulate)` — the form is
editable in simulation.

**Hard invariant:** in simulation the submit button performs **no `fetch` at all**. It renders the
submitted-state card from local state. The current condition deliberately keeps `preview` in the
expression rather than trusting `role` alone precisely so a preview can never post a real
submission; simulation must not weaken that. `POST /api/lessons/[id]/submissions` keeps its
`assertLearner` guard untouched (`route.ts:113`).

### 6.3 Audio play budget

Server (`quiz/start` and `quiz/route.ts`): attach `audioMaxPlays` when `simulate`, always with
`audioPlaysUsed: 0` — there is no attempt to scope persisted plays to, and none is created.

Client: `POST /api/lessons/[id]/quiz/audio-play` is **not called** in simulation (it carries
`assertLearner`, `route.ts:72`). The remaining budget is decremented in the simulation session,
which is why the counter lives there (§5.3). Fidelity limit worth stating: the real budget is
attempt-scoped and server-authoritative; the simulated one is session-scoped and client-side. It
demonstrates the restriction, it does not test the server's enforcement of it.

## 7. Simulated password unlock

Owner decision: the teacher types the password like a student, and it opens for the session only.

`POST /api/modules/[id]/unlock?simulate=1`:

- **Authorization:** the caller must be the course owner, an ACCEPTED co-teacher, or an admin —
  resolved with `getCourseViewAccess(...).isOwnerOrAdmin`. `assertLearner` is skipped **only** on
  this branch (the teacher role would otherwise be rejected outright, `route.ts:25`).
- Keeps the existing rate limit (10 / 5 min per user+module) and the timing-safe scrypt compare, so
  a wrong password fails exactly as a student's would — this is what makes the mode able to _verify_
  the password.
- **Does not** write `ModuleUnlock`. Instead it sets a **session cookie** carrying the unlocked
  module ids for that course.

Cookie: name `lh-sim-unlock-<courseId>`, value a comma-separated module-id list, `httpOnly`,
`sameSite: "lax"`, `path: "/"`, `secure` in production, **no `maxAge`** (dies with the browser
session). Capped at 50 ids to bound the header size; overflow drops the oldest. Precedent for
setting cookies from a route handler: `src/app/api/device-link/route.ts:33`.

The page loader and `getLessonGate` read the cookie and fold its ids into `isUnlocked`, so the
existing server-rendered lock/unlock flow works unchanged — `UnlockForm` already calls
`router.refresh()` after success (`UnlockForm.tsx:39`).

**Threat model:** a forged cookie would let a co-teacher open a password module without knowing the
password — but co-teachers already bypass module locks entirely in normal preview
(`course-access.ts:239-241` folds them into `isOwnerOrAdmin`). No privilege is gained, so the cookie
is not signed. The cookie is only _read_ on requests that already pass the owner/co-teacher/admin
check.

## 8. Simulated quiz attempt cap

Real rule (`quiz/start/route.ts:97-102`): `used = count(QuizAttempt where userId, lessonId)`;
starting is refused with `RateLimitError` when `maxAttempts != null && used >= maxAttempts`.

Simulated rule: the session counts starts per lesson in `quizAttemptsUsed`. The client refuses to
start attempt N+1 and shows the same exhausted-attempts state a student sees. The server stays
ephemeral: `quiz/start?preview=1&simulate=1` still creates no `QuizAttempt`.

Stated fidelity limit: this is a **client-side** reproduction of a server-enforced rule. It shows
the teacher what a student hits; it does not test the server's enforcement. "Restart simulation"
(§4) resets the counter, which is the intended way to try again.

## 9. Invariants (must be locked by tests)

1. **Zero persistence.** In simulation there is no write to `LessonProgress`, `QuizAttempt`,
   `QuizAudioPlay`, `ModuleUnlock`, `Submission`, `Enrollment`, `Note`, `Certificate`.
2. **`simulate` never widens access.** It only ever removes the gating bypass. No course, module or
   lesson becomes visible because of it.
3. **`simulate` is inert for non-privileged callers.** Student, anonymous guest, and any
   non-team teacher get identical behaviour with and without the parameter.
4. **A draft course stays visible to its owner in simulation** (the §5.2 trap).
5. **Guest mode is byte-for-byte unchanged.**

## 10. Testing (D-213 — behaviour, all roles)

Every gate below is exercised for **student / teacher-owner / co-teacher (ACCEPTED) / admin**, and
for the anonymous guest where the surface admits one. Assert observable behaviour — payloads and
what the user sees — not mock calls.

- `computeModuleLock` via `getCoursePlayerData` / `getLessonGate`: locked when simulating, open when
  not; draft-visibility preserved (invariant 4).
- Lesson content route: a locked module's body is withheld from a simulating owner and served when
  simulation is off.
- Unlock route: correct password + `simulate=1` → cookie set, **no `ModuleUnlock` row**; wrong
  password → 403; a student calling with `simulate=1` → normal student behaviour (row written);
  rate limit still applies.
- Quiz GET: a simulating owner receives **no** `isCorrect` on any option and no `explanation`
  (§5.2b), and the same transcript-reveal outcome a student gets; with simulation off the staff
  payload is unchanged.
- Quiz start: `simulate=1` creates no attempt, serves `audioMaxPlays`; cap exhaustion is refused
  client-side.
- Assignment: simulation renders an editable form and its submit performs **no** network call.
- Rail / progress bar: session completions surface in both guest and simulate modes.
- Notes stay hidden in simulation.

Coverage target for new code: ~70% branches (D-234). New files under `src/lib`, `src/utils`,
`src/app/api/**` require a co-located `.test.ts`; new components with logic require `.test.tsx`.

## 11. Risks

- **Rename blast radius.** Generalizing `GuestSessionContext` touches guest tests. Mitigation: keep
  the guest localStorage key namespace unchanged and land the rename as its own commit.
- **Two ephemeral paths were already a bug source (D-213).** This design deliberately merges them
  rather than adding a third. Any new "simulate-only" component is a design smell.
- **The `!(isOwnerOrAdmin && !simulate)` guard is easy to get half-right.** Missing it in one route
  makes the lock cosmetic — the server would still hand over the body. Worse, missing it at
  `quiz/route.ts:135` leaks the **answer key** into the simulated student view (§5.2b). Each
  affected route gets an explicit test.
- **Simulated cap and audio budget are client-side.** Documented above; they demonstrate rather than
  verify server enforcement.
- **Toggle discoverability.** Default-off means a teacher may never find it. Accepted for this
  round; revisit if teachers report surprise about student-side locks.
