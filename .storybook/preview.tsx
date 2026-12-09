import type { Decorator, Preview } from "@storybook/nextjs-vite";
import { useEffect } from "react";
import { sb } from "storybook/test";
import { ALL_FONT_CLASSES } from "@/app/fonts";
import type { Locale } from "@/i18n/config";
import { THEME_IDS } from "@/themes/registry";
import AppProviders from "./AppProviders";

sb.mock("../src/contexts/AuthContext.tsx", { spy: true });

function StorybookShell({
  skin,
  locale,
  children,
}: {
  skin: string;
  locale: Locale;
  children: React.ReactNode;
}) {
  useEffect(() => {
    document.documentElement.classList.add(...ALL_FONT_CLASSES.split(" ").filter(Boolean));
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <AppProviders skin={skin} locale={locale}>
      {children}
    </AppProviders>
  );
}

const withAppProviders: Decorator = (Story, ctx) => {
  const skin = (ctx.globals.skin as string) ?? "nha-nho";
  const locale = (ctx.globals.locale as Locale) ?? "vi";
  return (
    <StorybookShell skin={skin} locale={locale}>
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
  },
  initialGlobals: { skin: "nha-nho", locale: "vi" },
};

export default preview;
