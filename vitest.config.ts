import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Vitest config for the course platform.
 *
 * Two "projects" so a single `npm run test` runs both halves of the pyramid with
 * the right environment each:
 *   - **unit**   → node env, for pure logic + API route handlers (`src/lib`,
 *                  `src/utils`, `src/app/api/**`). Fast, no DOM.
 *   - **dom**    → jsdom env, for React component tests (`src/components`,
 *                  `src/hooks`, `src/contexts`) via Testing Library.
 *
 * Notes:
 *   - `@/*` alias mirrors tsconfig `paths`.
 *   - `server-only` / `client-only` are import guards that throw outside the
 *     Next bundler; we alias them to an empty stub so server modules (e.g.
 *     `module-gating.ts`, `auth.ts`) import cleanly under test.
 *   - Coverage uses v8. The floor tracks what we have ALREADY achieved and is
 *     stepped up a rung at a time toward the 90% goal (D-202, raised from 80) —
 *     see `scripts/coverage-ratchet.ts` and `coverage-baseline.json`. Ladder:
 *     70 → 72 → 75 → 78 → 80 → 82 → 85 → 88 → 90, read off BRANCHES (the binding
 *     metric; the other three run ahead of it). Raise a rung only once branches
 *     genuinely clears it. NEVER lower this to make CI green — write the tests.
 *     See docs/testing-strategy.md.
 */

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const alias = {
  "@": r("./src"),
  "server-only": r("./test/stubs/empty-module.ts"),
  "client-only": r("./test/stubs/empty-module.ts"),
};

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ["./test/setup.ts"],
    css: false,
    // MUI ships ESM that does directory imports of react-transition-group, which
    // Node's ESM resolver rejects under jsdom. Inlining these deps lets Vitest
    // transform them so the imports resolve.
    server: {
      deps: {
        inline: [/@mui\//, "react-transition-group"],
      },
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      reportsDirectory: "./coverage",
      // Measure our own source only; exclude generated/config/type-only files.
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.d.ts",
        "src/**/*.test.{ts,tsx}",
        "src/**/*.stories.tsx",
        "src/i18n/messages/**", // static translation tables
        "src/styles/**", // design tokens / theme, no logic
        "src/app/**/layout.tsx",
        "src/app/**/page.tsx", // exercised via E2E, not unit coverage
        // NOTE: do NOT exclude "src/**/index.ts" — the v8/test-exclude matcher
        // also matches "index.tsx", and this repo puts component IMPLEMENTATIONS
        // in "ComponentName/index.tsx". That rule silently hid ~33 components
        // (incl. every reusable primitive) from coverage. True barrels are
        // re-export only (≈0 executable lines) so counting them is harmless.
      ],
      // Ladder toward the 90% goal (D-202 goal raised 80 → 90; ladder
      // 70 → 72 → 75 → 78 → 80 → 82 → 85 → 88 → 90, read off branches). The FINAL
      // rung 90 is CLEARED by the coverage-100 epic Wave 3 (player shell + lesson
      // pane, certificate settings/anchor, live sessions, submissions, the block
      // editor + Tiptap image/math nodes, Auth profile/QR login taken to ~98–100%)
      // — measured branches 91.13 / functions 90.33 / statements 94.81 / lines
      // 95.72. All four metrics now clear 90; the 90% goal is MET. The shared floor
      // tracks the lagging metric (branches) and sits at the cleared rung (90), a
      // ~1pt cushion below measured so an occasional flaky-timeout run can't
      // red-line the gate. The epic continues toward pragmatic 100% by file, but
      // the ladder tops out here. Precise per-metric guard is the ratchet in
      // coverage-baseline.json. Never lower — add tests instead.
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 90,
        statements: 90,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          // Some async unit tests (e.g. auth-server's Better Auth databaseHooks,
          // which await option loading + DB-mock round-trips) run in ~1s alone but
          // blow the 5s default under the full parallel suite + v8 instrumentation
          // and fail as flaky timeouts — the work is real, not hung. Same rationale
          // and value as the "dom" project below.
          testTimeout: 20_000,
          hookTimeout: 20_000,
          include: [
            "src/*.test.ts", // root-level modules e.g. src/proxy.ts (edge middleware)
            "src/brands/**/*.test.ts", // server-only brand resolution (node env)
            "src/lib/**/*.test.ts",
            "src/utils/**/*.test.ts",
            // Every non-JSX test colocated with a route, not just api/ and teach/:
            // pure helpers extracted out of a server component (e.g.
            // admin/users/build-where.ts) live next to their page. Before this
            // pattern existed such a test matched NEITHER project — the `dom`
            // project below takes `src/app/**/*.test.tsx` (JSX only) — so it was
            // collected by nothing and silently never ran.
            "src/app/**/*.test.ts",
            "src/app/api/**/*.test.ts",
            "src/app/teach/**/*.test.ts", // server-only teach guards (e.g. classroom access)
            "src/configs/**/*.test.ts",
            "src/themes/**/*.test.ts",
            "src/styles/**/*.test.ts",
            "src/i18n/**/*.test.ts",
            "scripts/**/*.test.ts",
          ],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          // Heavy MUI trees (the 300-row cyclic TimeWheel, CourseEditor,
          // QuizEditor) take ~1-4s each on their own; under the full parallel
          // run — more so with v8 coverage instrumentation — they blow the 5s
          // default and fail as flaky timeouts. The work is real, not hung.
          testTimeout: 20_000,
          hookTimeout: 20_000,
          include: [
            "src/components/**/*.test.{ts,tsx}",
            "src/hooks/**/*.test.{ts,tsx}",
            "src/contexts/**/*.test.{ts,tsx}",
            // App-colocated client components (e.g. /teach, /courses) are jsdom
            // too. `.tsx` only so the node-env `.ts` API-route tests stay in `unit`.
            "src/app/**/*.test.tsx",
            // `src/themes/` holds client components too (ThemePreferenceContext,
            // SkinThemeProvider, PagePatternVars), not just the node-env registry.
            // Same trap as the `src/app/**/*.test.ts` line above: without this,
            // a `.tsx` test here matches NEITHER project and never runs — it
            // reports no failures because it reports nothing at all. `.tsx` only,
            // so the node-env `.ts` tests stay in `unit`.
            "src/themes/**/*.test.tsx",
          ],
        },
      },
    ],
  },
  resolve: { alias },
});
