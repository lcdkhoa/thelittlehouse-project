import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ShareCourseDialog from "./ShareCourseDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en", setLocale: () => {} }),
}));

function mockFetch() {
  return vi.spyOn(global, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    const method = init?.method ?? "GET";
    if (u.endsWith("/invites") && method === "GET")
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    if (u.endsWith("/share") && method === "POST")
      return new Response(
        JSON.stringify({
          success: true,
          data: { token: "tok", url: "http://x/courses/s/learn?share=tok" },
        }),
        { status: 200 },
      );
    if (u.endsWith("/share") && method === "DELETE")
      return new Response(JSON.stringify({ success: true, data: { disabled: true } }), {
        status: 200,
      });
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
  });
}

const props = {
  open: true,
  onClose: () => {},
  courseId: "c1",
  courseSlug: "s1",
  courseTitle: "C",
  initialShareToken: null,
};

beforeEach(() => {
  // Restore any prior spies (fetch, window.confirm) so mock.calls don't leak
  // across tests, then install a fresh fetch mock.
  vi.restoreAllMocks();
  mockFetch();
});

describe("ShareCourseDialog", () => {
  it("enabling 'anyone with link' POSTs /share and reveals the link", async () => {
    render(<ShareCourseDialog {...props} />);
    fireEvent.click(screen.getByText("teach.share.anyone"));
    await waitFor(() => expect(screen.getByText("teach.share.copy")).toBeInTheDocument());
    const posted = vi
      .mocked(global.fetch)
      .mock.calls.some(
        ([u, i]) => String(u).endsWith("/api/courses/c1/share") && i?.method === "POST",
      );
    expect(posted).toBe(true);
  });

  it("switching to restricted DELETEs /share", async () => {
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    fireEvent.click(screen.getByText("teach.share.restricted"));
    await waitFor(() => {
      const deleted = vi
        .mocked(global.fetch)
        .mock.calls.some(
          ([u, i]) => String(u).endsWith("/api/courses/c1/share") && i?.method === "DELETE",
        );
      expect(deleted).toBe(true);
    });
  });

  it("shows the invite input and posts an invite", async () => {
    render(<ShareCourseDialog {...props} />);
    const input = screen.getByPlaceholderText("teach.share.invitePlaceholder");
    fireEvent.change(input, { target: { value: "Learner@Example.com" } });
    fireEvent.click(screen.getByText("teach.share.invite"));
    await waitFor(() => {
      const posted = vi
        .mocked(global.fetch)
        .mock.calls.some(
          ([u, i]) => String(u).endsWith("/api/courses/c1/invites") && i?.method === "POST",
        );
      expect(posted).toBe(true);
    });
  });

  it("shows the link box and copies to the clipboard when a token exists", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    // The link box + copy button are visible for an enabled link.
    fireEvent.click(await screen.findByText("teach.share.copy"));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(await screen.findByText("teach.share.copied")).toBeInTheDocument();
  });

  it("rotates the link after confirmation (POST { rotate: true })", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    fireEvent.click(await screen.findByText("teach.share.rotate"));
    await waitFor(() => {
      const rotated = vi
        .mocked(global.fetch)
        .mock.calls.some(
          ([u, i]) =>
            String(u).endsWith("/api/courses/c1/share") &&
            i?.method === "POST" &&
            String(i?.body ?? "").includes("rotate"),
        );
      expect(rotated).toBe(true);
    });
  });

  it("does not rotate when the confirm is dismissed", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    fireEvent.click(await screen.findByText("teach.share.rotate"));
    const rotated = vi
      .mocked(global.fetch)
      .mock.calls.some(
        ([u, i]) =>
          String(u).endsWith("/api/courses/c1/share") &&
          i?.method === "POST" &&
          String(i?.body ?? "").includes("rotate"),
      );
    expect(rotated).toBe(false);
  });

  it("does not post an empty invite", () => {
    render(<ShareCourseDialog {...props} />);
    fireEvent.click(screen.getByText("teach.share.invite"));
    const posted = vi
      .mocked(global.fetch)
      .mock.calls.some(
        ([u, i]) => String(u).endsWith("/api/courses/c1/invites") && i?.method === "POST",
      );
    expect(posted).toBe(false);
  });
});
