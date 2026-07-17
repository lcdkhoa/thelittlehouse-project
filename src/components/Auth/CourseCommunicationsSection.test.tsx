import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import CourseCommunicationsSection from "./CourseCommunicationsSection";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("CourseCommunicationsSection", () => {
  it("shows a spinner while loading", () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    renderWithProviders(<CourseCommunicationsSection />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("renders the learner's real enrolled courses when the API succeeds", async () => {
    vi.mocked(fetch).mockResolvedValue({
      json: async () => ({
        success: true,
        data: [{ id: "c1", title: "Algebra Basics", slug: "algebra", ownerName: "Ms. Lan" }],
      }),
    } as Response);
    renderWithProviders(<CourseCommunicationsSection />);
    expect(await screen.findByText("Algebra Basics")).toBeInTheDocument();
    expect(screen.getByText("Ms. Lan")).toBeInTheDocument();
  });

  it("falls back to a display-only owner label when ownerName is missing", async () => {
    vi.mocked(fetch).mockResolvedValue({
      json: async () => ({
        success: true,
        data: [{ id: "c1", title: "Algebra Basics", slug: "algebra" }],
      }),
    } as Response);
    renderWithProviders(<CourseCommunicationsSection />);
    await screen.findByText("Algebra Basics");
    expect(screen.getByText("Instructor")).toBeInTheDocument();
  });

  it("falls back to mock courses when the API returns an empty list", async () => {
    vi.mocked(fetch).mockResolvedValue({
      json: async () => ({ success: true, data: [] }),
    } as Response);
    renderWithProviders(<CourseCommunicationsSection />);
    expect(await screen.findByText("Algorithms, Part I")).toBeInTheDocument();
    expect(screen.getByText("Princeton University")).toBeInTheDocument();
  });

  it("falls back to mock courses when the API reports failure", async () => {
    vi.mocked(fetch).mockResolvedValue({
      json: async () => ({ success: false }),
    } as Response);
    renderWithProviders(<CourseCommunicationsSection />);
    expect(await screen.findByText("Algorithms, Part I")).toBeInTheDocument();
  });

  it("falls back to mock courses when the fetch itself throws", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    renderWithProviders(<CourseCommunicationsSection />);
    expect(await screen.findByText("Algorithms, Part I")).toBeInTheDocument();
  });

  it("changes the per-course notification selection locally", async () => {
    vi.mocked(fetch).mockResolvedValue({
      json: async () => ({ success: false }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(<CourseCommunicationsSection />);
    await screen.findByText("Algorithms, Part I");

    const selects = screen.getAllByRole("combobox");
    await u.click(selects[0]);
    await u.click(screen.getByRole("option", { name: "None" }));
    expect(selects[0]).toHaveTextContent("None");
  });
});
