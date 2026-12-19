---
name: verify
description: Use when verifying a change in this repo by running the app — builds/launches the Next.js dev server and drives the real UI with Playwright, logging in as teacher or student and capturing screenshots plus DOM measurements.
---

# Verify (littlehouse-project)

Surface is **pixels** — a Next.js 16 App Router app. Almost nothing here is
observable without logging in: `/` redirects, `/courses` is `307` for guests,
and every authoring screen is behind a teacher session.

## Launch

```bash
npm run dev          # port 3000; run in background
```

- Layout questions (which element scrolls, a height chain) go to
  `npm run test:layout` (D-393); this skill is for one-off checks.
- Stop the dev server you started by its PID when done; a stopped task has
  left `next` holding port 3000 before.
- **Only one `next dev` may run.** A second one prints
  `⨯ Another next dev server is already running` and **exits 0** — so a
  background launch that "completed successfully" may have done nothing.
  Always poll before driving:
  ```bash
  until curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/login | grep -q 200; do sleep 3; done
  ```
- `WebFetch` is useless here: it upgrades HTTP→HTTPS and fails on
  authenticated URLs. Use Playwright.
- `next dev` rewrites `next-env.d.ts` (`./.next/types` ↔ `./.next/dev/types`).
  `git checkout -- next-env.d.ts` before committing.

## Drive

Playwright is installed (`@playwright/test`, chromium). The repo config
(`playwright.config.ts`, `testDir: ./e2e`) targets the real e2e suite — for
verification write a throwaway spec + config under `design-review.local/`
(gitignored by `*.local`) so it never joins the e2e suite:

```ts
// design-review.local/verify.config.ts
export default defineConfig({
  testDir: ".",
  testMatch: /verify\.spec\.ts/,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://localhost:3000", viewport: { width: 1440, height: 900 } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
```

```bash
npx playwright test --config design-review.local/verify.config.ts verify.spec.ts
```

- **Credentials via env vars only.** `.env.local` carries `TEACHER_*`,
  `STUDENT_*` and `ADMIN_*` test accounts (the layout gate signs in as the
  student); load them with dotenv, and never print them or write them into a
  repo file. `e2e/helpers.ts` `TEST_USERS` are placeholders that do not exist.
- **The app runs in Vietnamese.** Every locator regex must cover both
  languages: `getByLabel(/mật khẩu|password/i)`,
  `getByRole("button", { name: /^(đăng nhập|sign in)$/i })`.
- Login form: `/login`, default mode has email + password (there are also
  magic-link and QR modes that render no password field).

## Reaching the surfaces

| Surface                        | How                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `/account`                     | direct — has a `ModernField` group + `ModernDateTimePicker`                                                            |
| `/teach/multimedia`            | direct — media library, search box; the edit drawer needs an existing media file                                       |
| Course drawer (`CourseEditor`) | needs a course. `/teach` → "Tạo khóa học" → 3 fields (Tiêu đề / Đường dẫn / Mô tả ngắn) → "Tạo" → then "Cài đặt chung" |
| Player / student fields        | needs an **enrolled** student. Not enrolled → the "continue" CTA lands on `/my-learning`, not the player               |

**`DATABASE_URL` points at the real Supabase project** — creating a course is
a real write. Ask before doing it, and clean up:
`DELETE /api/courses/<id>` (returns `{success, filesDeleted}`).

## Measure, don't eyeball

A screenshot shows layout; it does not show whether a label is _associated_.
Compute the accessible name in the page:

```ts
await page.evaluate(() => {
  /* aria-label → aria-labelledby → label[for=id] → closest("label") */
});
```

Gotchas that produced wrong conclusions before:

- MUI wraps every `SwitchBase` input in its own `<label>`, so
  `closest("label")` being truthy proves **nothing** — check whether that
  label carries text (a card with `component="label"` does; MUI's inner one
  doesn't).
- MUI renders `aria-hidden` shadow `<textarea>`s for multiline fields and a
  hidden value `<input>` for `Select`. Filter `aria-hidden="true"` out or
  you will "find" phantom unnamed fields.
- `[role="combobox"]` is a `<div>`, so `<label htmlFor>` cannot name it.

## Probe list that has paid off

Typing into a search box (does the name survive the placeholder
disappearing?) · repeated rows (distinct names? duplicate `id`s?) · opening a
`select` after changing how it is labelled (does it still open — count the
`option`s?) · Escape mid-dropdown · the cleanup call actually returning 2xx.
