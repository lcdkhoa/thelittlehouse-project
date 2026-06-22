import type { Metadata } from "next";
import { LocaleProvider } from "@/contexts/LocaleContext";
import "@/styles/css/article.css";

export const metadata: Metadata = {
  title: {
    template: "%s — Learning",
    default: "Learning",
  },
  description: "Notes and deep dives into technology, coding concepts, and science.",
};

export default function LearningLayout({ children }: { children: React.ReactNode }) {
  return <LocaleProvider>{children}</LocaleProvider>;
}
