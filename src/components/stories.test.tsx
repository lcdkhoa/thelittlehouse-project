import fs from "node:fs";
import path from "node:path";
import { useTheme } from "@mui/material/styles";
import { composeStories } from "@storybook/react";
import { act, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "@/contexts/AuthContext";
import AppProviders from "../../.storybook/AppProviders";

vi.mock("@/contexts/AuthContext", { spy: true });
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

type StoryModule = Parameters<typeof composeStories>[0];

const modules = import.meta.glob<StoryModule>("./**/*.stories.tsx", { eager: true });

function countStoryFiles(dir: string): number {
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      count += countStoryFiles(full);
    } else if (entry.isFile() && entry.name.endsWith(".stories.tsx")) {
      count += 1;
    }
  }
  return count;
}

function ThemeProbe() {
  const theme = useTheme();
  return <span data-testid="primary-color">{theme.palette.primary.main}</span>;
}

describe("stories harness", () => {
  it("finds every story file", () => {
    const countFromFs = countStoryFiles(path.resolve(import.meta.dirname));
    expect(countFromFs).toBeGreaterThan(0);
    expect(Object.keys(modules).length).toBe(countFromFs);
  });

  it("every Modern* component has a story", () => {
    const componentsDir = path.resolve(import.meta.dirname);
    const modernDirs = fs
      .readdirSync(componentsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith("Modern"))
      .map((entry) => entry.name);
    const missing = modernDirs.filter(
      (name) => !Object.hasOwn(modules, `./${name}/${name}.stories.tsx`),
    );
    expect(missing).toEqual([]);
  });

  it("every story title uses a fixed group", () => {
    const groupRe = /^(Actions|Inputs|Feedback|Overlays|Data|Navigation|Layout|Icons|Patterns)\//;
    const invalid = Object.entries(modules)
      .map(([filePath, mod]) => {
        const title = (mod as { default?: { title?: string } }).default?.title ?? "";
        return groupRe.test(title) ? null : `${filePath} (${title || "<missing>"})`;
      })
      .filter((x): x is string => x !== null);
    expect(invalid).toEqual([]);
  });

  it("AppProviders applies the skin", () => {
    const { getByTestId, rerender } = render(
      <AppProviders skin="hoc-vui" locale="vi">
        <ThemeProbe />
      </AppProviders>,
    );
    expect(getByTestId("primary-color").textContent?.toUpperCase()).toBe("#2563EB");

    rerender(
      <AppProviders skin="nha-nho" locale="vi">
        <ThemeProbe />
      </AppProviders>,
    );
    expect(getByTestId("primary-color").textContent?.toUpperCase()).toBe("#1F5C43");
  });
});

describe("stories smoke tests", () => {
  const networkGuard = vi.fn(() => Promise.reject(new Error("network in story")));

  beforeAll(() => {
    vi.stubGlobal("fetch", networkGuard);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    networkGuard.mockClear();
  });

  afterEach(() => {
    vi.mocked(useAuth).mockReset();
    vi.restoreAllMocks();
  });

  for (const [filePath, mod] of Object.entries(modules)) {
    const title = (mod as { default?: { title?: string } }).default?.title ?? filePath;
    const composed = composeStories(mod);

    for (const [storyName, Story] of Object.entries(composed)) {
      it(`${title} › ${storyName}`, async () => {
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        await Story.load?.();

        const { container } = render(
          <AppProviders skin="nha-nho" locale="vi">
            <Story />
          </AppProviders>,
        );

        if (Story.play) {
          await act(async () => {
            await Story.play!({ canvasElement: container } as Parameters<
              NonNullable<typeof Story.play>
            >[0]);
          });
        }

        expect(networkGuard).not.toHaveBeenCalled();
        expect(
          errorSpy,
          errorSpy.mock.calls.map((args) => args.map(String).join(" ")).join("\n"),
        ).not.toHaveBeenCalled();
        expect(
          warnSpy,
          warnSpy.mock.calls.map((args) => args.map(String).join(" ")).join("\n"),
        ).not.toHaveBeenCalled();

        const hasText = Boolean(document.body.textContent?.trim());
        const hasMedia = Boolean(document.body.querySelector("svg, img, input"));
        expect(hasText || hasMedia).toBe(true);
      });
    }
  }
});
