import { ThemeProvider } from "@mui/material/styles";
import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { LocaleProvider, type Locale } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";

/**
 * `renderWithProviders` — render a client component inside the same providers it
 * gets in the app (MUI theme + locale), so `useTranslation`, `theme.palette.*`,
 * etc. resolve for real. `next/navigation` is already mocked globally in
 * `test/setup.ts`.
 *
 * Usage:
 *   renderWithProviders(<OrderStatusChip status="PAID" />, { locale: "vi" });
 */
export function renderWithProviders(
  ui: ReactElement,
  { locale = "en", ...options }: { locale?: Locale } & Omit<RenderOptions, "wrapper"> = {},
) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider theme={appTheme}>
        <LocaleProvider initialLocale={locale}>{children}</LocaleProvider>
      </ThemeProvider>
    );
  }
  return render(ui, { wrapper: Wrapper, ...options });
}

// Re-export the rest of Testing Library so tests import everything from one place.
export * from "@testing-library/react";
export { default as userEvent } from "@testing-library/user-event";
