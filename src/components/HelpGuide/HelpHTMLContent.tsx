"use client";

/**
 * Client Component — renders a pre-compiled HTML body for a help guide page
 * and applies locale-section visibility based on the current app locale.
 *
 * The HTML is produced from `.html` files in `src/app/help/content/`.
 * It is safe to inject via `dangerouslySetInnerHTML` because:
 *   - the files are committed to the repository (no user-supplied HTML)
 *   - they are read at build time / server render only
 *
 * Each HTML file wraps its content in `<section data-locale="vi">` and
 * `<section data-locale="en">` elements.  CSS rules on `data-active-locale`
 * ensure immediate hiding of non-active sections without flash.
 * In addition, `useEffect([locale, content])` toggles inline display and
 * notifies HelpTableOfContents via `HELP_LOCALE_CHANGED`.
 */

import { useEffect, useRef } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

interface HelpHTMLContentProps {
  content: string;
}

/** Custom event dispatched after locale sections are toggled. */
export const HELP_LOCALE_CHANGED = "help:locale-changed";

export default function HelpHTMLContent({ content }: HelpHTMLContentProps) {
  const { locale } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const sections = container.querySelectorAll<HTMLElement>("[data-locale]");
    sections.forEach((section) => {
      const sectionLocale = section.getAttribute("data-locale");
      section.style.display = sectionLocale === locale ? "" : "none";
    });

    // Notify HelpTableOfContents (and anything else that needs to re-scan
    // the DOM for visible headings/steps) that the visible content changed.
    window.dispatchEvent(new Event(HELP_LOCALE_CHANGED));
  }, [locale, content]);

  return (
    <div
      ref={containerRef}
      className="help-prose"
      data-active-locale={locale}
      dangerouslySetInnerHTML={{ __html: content }}
    />
  );
}
