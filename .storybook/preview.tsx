import type { Decorator, Preview } from "@storybook/nextjs-vite";
import { useEffect } from "react";
import { sb } from "storybook/test";
import { ALL_FONT_CLASSES } from "@/app/fonts";
import type { Locale } from "@/i18n/config";
import type { Density, ShapePatch } from "@/styles/shape";
import { THEME_IDS } from "@/themes/registry";
import AppProviders from "./AppProviders";

sb.mock("../src/contexts/AuthContext.tsx", { spy: true });

function StorybookShell({
  skin,
  locale,
  shapePatch,
  children,
}: {
  skin: string;
  locale: Locale;
  shapePatch?: ShapePatch;
  children: React.ReactNode;
}) {
  useEffect(() => {
    document.documentElement.classList.add(...ALL_FONT_CLASSES.split(" ").filter(Boolean));
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <AppProviders skin={skin} locale={locale} shapePatch={shapePatch}>
      {children}
    </AppProviders>
  );
}

const withAppProviders: Decorator = (Story, ctx) => {
  const skin = (ctx.globals.skin as string) ?? "nha-nho";
  const locale = (ctx.globals.locale as Locale) ?? "vi";
  const radius = ctx.globals.radius as string | undefined;
  const density = ctx.globals.density as string | undefined;
  const shapePatch: ShapePatch = {};
  if (radius && radius !== "skin") shapePatch.radiusScale = Number(radius);
  if (density && density !== "skin") shapePatch.density = density as Density;
  return (
    <StorybookShell
      skin={skin}
      locale={locale}
      shapePatch={Object.keys(shapePatch).length > 0 ? shapePatch : undefined}
    >
      <Story />
    </StorybookShell>
  );
};

const preview: Preview = {
  tags: ["autodocs"],
  decorators: [withAppProviders],
  parameters: {
    nextjs: { appDirectory: true },
    layout: "padded",
    controls: { expanded: true },
    a11y: { test: "todo" },
  },
  globalTypes: {
    skin: {
      description: "Theme skin (D-181)",
      toolbar: { title: "Skin", icon: "paintbrush", items: THEME_IDS, dynamicTitle: true },
    },
    locale: {
      description: "Locale",
      toolbar: { title: "Locale", icon: "globe", items: ["vi", "en"], dynamicTitle: true },
    },
    radius: {
      description: "Corner radius scale override (Theme 2.0)",
      toolbar: {
        title: "Radius",
        icon: "circlehollow",
        items: ["skin", "0", "0.5", "1", "1.5", "2"],
        dynamicTitle: true,
      },
    },
    density: {
      description: "Spacing density override (Theme 2.0)",
      toolbar: {
        title: "Density",
        icon: "component",
        items: ["skin", "compact", "regular", "airy"],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { skin: "nha-nho", locale: "vi", radius: "skin", density: "skin" },
};

export default preview;
