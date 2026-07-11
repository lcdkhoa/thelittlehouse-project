import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import TeachCourseCard from "./TeachCourseCard";

// The component uses `useRouter` from nextjs-toploader/app (not next/navigation,
// which test/setup mocks), so stub it here.
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const base = {
  id: "c1",
  title: "Toán 10",
  slug: "toan-10",
  coverImage: null,
  updatedAt: new Date("2026-07-05").toISOString(),
  students: 84,
  modules: 6,
  ownerId: null,
};

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

describe("TeachCourseCard", () => {
  it("shows the public visibility chip", () => {
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "PUBLIC" }} />),
    );
    expect(screen.getByText("Public")).toBeInTheDocument();
  });

  it("opens the delete confirm dialog from the trash action", async () => {
    renderWithProviders(
      withSnackbar(<TeachCourseCard course={{ ...base, visibility: "DRAFT" }} />),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete course" }));
    expect(screen.getByText(/and all its modules and lessons/i)).toBeInTheDocument();
  });
});
