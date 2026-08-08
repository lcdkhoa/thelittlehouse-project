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

const onShareTokenChangeMock = vi.fn();
const props = {
  open: true,
  onClose: () => {},
  courseId: "c1",
  courseSlug: "s1",
  courseTitle: "C",
  initialShareToken: null,
  onShareTokenChange: onShareTokenChangeMock,
};

beforeEach(() => {
  // Restore any prior spies (fetch, window.confirm) so mock.calls don't leak
  // across tests, then install a fresh fetch mock.
  vi.restoreAllMocks();
  onShareTokenChangeMock.mockReset();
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
    expect(onShareTokenChangeMock).toHaveBeenCalledWith("tok");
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
    expect(onShareTokenChangeMock).toHaveBeenCalledWith(null);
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

  it("rotates the link after the in-dialog confirm (POST { rotate: true })", async () => {
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    // First click reveals the inline confirm — no native window.confirm.
    fireEvent.click(await screen.findByText("teach.share.rotate"));
    fireEvent.click(await screen.findByText("teach.share.rotateYes"));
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
    expect(onShareTokenChangeMock).toHaveBeenCalledWith("tok");
  });

  it("does not rotate when the inline confirm is cancelled", async () => {
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    fireEvent.click(await screen.findByText("teach.share.rotate"));
    fireEvent.click(await screen.findByText("common.cancel"));
    // The confirm collapses back to the copy/reset row; no rotate POST fired.
    expect(screen.queryByText("teach.share.rotateYes")).not.toBeInTheDocument();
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

  it("does not use the native window.confirm to rotate", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    fireEvent.click(await screen.findByText("teach.share.rotate"));
    fireEvent.click(await screen.findByText("teach.share.rotateYes"));
    await waitFor(() => expect(vi.mocked(global.fetch).mock.calls.length).toBeGreaterThan(0));
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("shows a spinner on Invite while the request is in flight", async () => {
    let resolveInvite!: (r: Response) => void;
    vi.spyOn(global, "fetch").mockImplementation(async (url, init) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      if (u.endsWith("/invites") && method === "GET")
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      if (u.endsWith("/invites") && method === "POST") {
        return new Promise((resolve) => {
          resolveInvite = resolve;
        });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    render(<ShareCourseDialog {...props} />);
    fireEvent.change(screen.getByPlaceholderText("teach.share.invitePlaceholder"), {
      target: { value: "learner@example.com" },
    });
    fireEvent.click(screen.getByText("teach.share.invite"));
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    resolveInvite(
      new Response(
        JSON.stringify({ success: true, data: { id: "i1", email: "learner@example.com" } }),
        {
          status: 200,
        },
      ),
    );
  });

  it("shows a spinner on the segmented control while enabling 'anyone with link'", async () => {
    let resolveShare!: (r: Response) => void;
    vi.spyOn(global, "fetch").mockImplementation(async (url, init) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      if (u.endsWith("/invites") && method === "GET")
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      if (u.endsWith("/share") && method === "POST") {
        return new Promise((resolve) => {
          resolveShare = resolve;
        });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    render(<ShareCourseDialog {...props} />);
    fireEvent.click(screen.getByText("teach.share.anyone"));
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    resolveShare(
      new Response(JSON.stringify({ success: true, data: { token: "tok", url: "http://x/s" } }), {
        status: 200,
      }),
    );
  });

  it("keeps the rotate confirm open with a spinner while rotating, in flight, not closed early", async () => {
    let resolveRotate!: (r: Response) => void;
    vi.spyOn(global, "fetch").mockImplementation(async (url, init) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      if (u.endsWith("/invites") && method === "GET")
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      if (
        u.endsWith("/share") &&
        method === "POST" &&
        String(init?.body ?? "").includes("rotate")
      ) {
        return new Promise((resolve) => {
          resolveRotate = resolve;
        });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    fireEvent.click(await screen.findByText("teach.share.rotate"));
    fireEvent.click(await screen.findByText("teach.share.rotateYes"));
    // the confirm row must stay visible (not auto-close before the request resolves)
    expect(screen.getByText("teach.share.rotateYes")).toBeInTheDocument();
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    resolveRotate(
      new Response(JSON.stringify({ success: true, data: { token: "tok2", url: "http://x/s2" } }), {
        status: 200,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText("teach.share.rotateYes")).not.toBeInTheDocument(),
    );
  });

  // D-347/D3: these calls used to have no `catch`. On failure the spinner stopped, the confirm
  // row stayed open and NOTHING was reported — the exact "looks like nothing happened" symptom
  // this epic exists to remove — plus an unhandled promise rejection. Tier-2 (form banner) per
  // the 3-tier rule in CLAUDE.md: these are whole-dialog failures, not one bad field.
  const failing = (match: (u: string, init?: RequestInit) => boolean, body?: string) =>
    vi.spyOn(global, "fetch").mockImplementation(async (url, init) => {
      const u = String(url);
      if (u.endsWith("/invites") && (init?.method ?? "GET") === "GET")
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      if (match(u, init as RequestInit))
        return new Response(JSON.stringify({ success: false, error: body ?? "errors.generic" }), {
          status: 500,
        });
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });

  it("reports a failed rotate and resets the confirm row instead of leaving it stuck", async () => {
    failing((u, i) => u.endsWith("/share") && String(i?.body ?? "").includes("rotate"));
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    fireEvent.click(await screen.findByText("teach.share.rotate"));
    fireEvent.click(await screen.findByText("teach.share.rotateYes"));

    expect(await screen.findByText("errors.generic")).toBeInTheDocument();
    // The confirm row must not stay stuck open with a dead spinner.
    await waitFor(() =>
      expect(screen.queryByText("teach.share.rotateYes")).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    // The old link is still the live one — the dialog must not pretend it rotated.
    expect(screen.getByText(/share=tok/)).toBeInTheDocument();
  });

  it("reports a failed switch to restricted and keeps showing the still-live link", async () => {
    failing((u, i) => u.endsWith("/share") && i?.method === "DELETE");
    render(<ShareCourseDialog {...props} initialShareToken="tok" />);
    fireEvent.click(screen.getByText("teach.share.restricted"));

    expect(await screen.findByText("errors.generic")).toBeInTheDocument();
    expect(screen.getByText(/share=tok/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("reports a failed enable of 'anyone with the link'", async () => {
    failing((u, i) => u.endsWith("/share") && i?.method === "POST");
    render(<ShareCourseDialog {...props} />);
    fireEvent.click(screen.getByText("teach.share.anyone"));

    expect(await screen.findByText("errors.generic")).toBeInTheDocument();
    expect(screen.queryByText("teach.share.copy")).not.toBeInTheDocument();
  });

  // Tier-1: an invite failure the server blames on the email box paints THAT box, not a banner.
  it("marks the email box invalid when the server rejects the address", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (url, init) => {
      const u = String(url);
      if (u.endsWith("/invites") && (init?.method ?? "GET") === "GET")
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
      return new Response(
        JSON.stringify({
          success: false,
          error: "errors.validation",
          fields: { email: "errors.field.emailInvalid" },
        }),
        { status: 400 },
      );
    });
    render(<ShareCourseDialog {...props} />);
    const input = screen.getByPlaceholderText("teach.share.invitePlaceholder");
    fireEvent.change(input, { target: { value: "nope" } });
    fireEvent.click(screen.getByText("teach.share.invite"));

    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    // The message is announced through aria-describedby (needs the id on the field).
    const describedBy = input.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)?.textContent).toBeTruthy();
    // The typed address survives so it can be corrected, and typing clears the red.
    expect(input).toHaveValue("nope");
    fireEvent.change(input, { target: { value: "nope@example.com" } });
    expect(input).toHaveAttribute("aria-invalid", "false");
  });

  it("falls back to the form banner when an invite fails for a non-field reason", async () => {
    failing((u, i) => u.endsWith("/invites") && i?.method === "POST");
    render(<ShareCourseDialog {...props} />);
    fireEvent.change(screen.getByPlaceholderText("teach.share.invitePlaceholder"), {
      target: { value: "learner@example.com" },
    });
    fireEvent.click(screen.getByText("teach.share.invite"));

    expect(await screen.findByText("errors.generic")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("teach.share.invitePlaceholder")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
  });

  it("clears a previous error once a later action succeeds", async () => {
    failing((u, i) => u.endsWith("/share") && i?.method === "POST");
    const { rerender } = render(<ShareCourseDialog {...props} />);
    fireEvent.click(screen.getByText("teach.share.anyone"));
    expect(await screen.findByText("errors.generic")).toBeInTheDocument();

    mockFetch();
    rerender(<ShareCourseDialog {...props} />);
    fireEvent.click(screen.getByText("teach.share.anyone"));
    await waitFor(() => expect(screen.queryByText("errors.generic")).not.toBeInTheDocument());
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
