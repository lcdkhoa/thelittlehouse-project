import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { appTheme } from "@/styles/theme";
import { render, screen, userEvent, waitFor, within } from "../../../../test/render";
import DiscussionThread from "./DiscussionThread";

// renderWithProviders doesn't include SnackbarProvider (DiscussionThread needs it),
// so wrap locally instead of importing test/render's helper.
function renderThread(ui: ReactElement) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider theme={appTheme}>
        <LocaleProvider initialLocale="en">
          <SnackbarProvider>{children}</SnackbarProvider>
        </LocaleProvider>
      </ThemeProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

interface Message {
  id: string;
  body: string;
  imageUrl: string | null;
  parentId: string | null;
  createdAt: string;
  userId: string | null;
  author: { name: string; image: string | null; role: string | null } | null;
}

const MSG: Message = {
  id: "m1",
  body: "Hello there",
  imageUrl: null,
  parentId: null,
  createdAt: "2026-07-15T00:00:00.000Z",
  userId: "user-1",
  author: { name: "Alice", image: null, role: "student" },
};

function jsonResponse(body: unknown, ok = true) {
  return { ok, json: () => Promise.resolve(body) } as Response;
}

describe("DiscussionThread", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("loads and renders messages", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: { messages: [MSG], fields: [] } }),
    );
    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    expect(await screen.findByText("Hello there")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/lessons/lesson-1/discussion");
  });

  it("shows an empty state when there are no messages", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: { messages: [], fields: [] } }),
    );
    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    expect(await screen.findByText("No discussion yet. Be the first!")).toBeInTheDocument();
  });

  it("shows a load error when the fetch fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network"));
    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    // A thrown Error's own `.message` is shown verbatim (the loadErrorShort
    // fallback text is only used for non-Error throws).
    expect(await screen.findByText("network")).toBeInTheDocument();
  });

  it("shows a sign-in prompt instead of the composer for guests", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: { messages: [], fields: [] } }),
    );
    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId={null}
        canModerate={false}
        isAuthenticated={false}
        preview={false}
      />,
    );
    expect(await screen.findByText("Sign in to join the discussion.")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Share your thoughts…")).not.toBeInTheDocument();
  });

  it("posts a new top-level comment and clears the composer", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { messages: [], fields: [] } })) // initial load
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: "m2" } })) // POST
      .mockResolvedValueOnce(
        jsonResponse({ success: true, data: { messages: [MSG], fields: [] } }),
      ); // reload after post

    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    const input = await screen.findByPlaceholderText("Share your thoughts…");
    await user.type(input, "My comment");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-1/discussion",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => expect((input as HTMLTextAreaElement).value).toBe(""));
  });

  // D-347/D5: Send only greyed out. Worse, `busy` is shared by the whole thread —
  // a naive `loading={busy}` would spin the reply composer's Send too. The flag is
  // therefore LOCAL to each Composer, which is per-composer by construction.
  it("spins the Send button of the composer that was used, not the other one", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { messages: [MSG], fields: [] } })) // initial load
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(jsonResponse({ success: true, data: { id: "m2" } }));
          }),
      );

    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    await screen.findByText("Hello there");
    // Open the reply composer so TWO Send buttons are on screen at once.
    await user.click(screen.getByRole("button", { name: "Reply" }));
    await screen.findByPlaceholderText("Write a reply…");

    const input = screen.getByPlaceholderText("Share your thoughts…");
    await user.type(input, "My comment");
    const [rootSend, replySend] = screen.getAllByRole("button", { name: "Send" });
    await user.click(rootSend);

    await waitFor(() => expect(rootSend.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(replySend.querySelector(".MuiCircularProgress-root")).toBeNull();
    release();
  });

  it("preview mode appends the comment locally without calling the POST endpoint", async () => {
    const user = userEvent.setup();
    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview
      />,
    );
    // No GET load happens synchronously in preview mode's effect either, but the
    // component still calls load() via useEffect (preview only affects post/delete).
    const input = await screen.findByPlaceholderText("Share your thoughts…");
    await user.type(input, "Preview comment");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Preview comment")).toBeInTheDocument();
    // Only the initial GET load call, never a POST to the discussion endpoint.
    const postCalls = (fetch as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c) => (c[1] as RequestInit | undefined)?.method === "POST",
    );
    expect(postCalls.length).toBe(0);
  });

  // D-347/D5: the delete confirm only greyed out. The trash icon that OPENS this
  // dialog stays spinner-free — it fires nothing.
  it("spins the delete confirm while the DELETE is in flight", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { messages: [MSG], fields: [] } })) // initial load
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(jsonResponse({}, true));
          }),
      );

    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    await screen.findByText("Hello there");
    const deleteBtn = screen
      .getAllByRole("button")
      .find((b) => b.querySelector("svg") && !b.textContent && b.className.includes("colorError"));
    await user.click(deleteBtn!);

    const dialog = (await screen.findByText("Confirm deletion")).closest(
      '[role="dialog"]',
    ) as HTMLElement;
    const confirm = within(dialog).getByRole("button", { name: "Delete" });
    await user.click(confirm);

    await waitFor(() => expect(confirm.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(
      within(dialog)
        .getByRole("button", { name: "Cancel" })
        .querySelector(".MuiCircularProgress-root"),
    ).toBeNull();
    release();
  });

  // Adjacent silent-failure found while fixing the spinner (D-347/D5): the DELETE
  // response was never checked, so a 403 still announced "Comment deleted." and the
  // comment just reappeared on the next load.
  it("reports a rejected delete instead of claiming success", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { messages: [MSG], fields: [] } })) // initial load
      .mockResolvedValueOnce(jsonResponse({ success: false, error: "errors.forbidden" }, false));

    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    await screen.findByText("Hello there");
    const deleteBtn = screen
      .getAllByRole("button")
      .find((b) => b.querySelector("svg") && !b.textContent && b.className.includes("colorError"));
    await user.click(deleteBtn!);
    const dialog = (await screen.findByText("Confirm deletion")).closest(
      '[role="dialog"]',
    ) as HTMLElement;
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("You don't have permission to do this.")).toBeInTheDocument();
    expect(screen.queryByText("Comment deleted.")).not.toBeInTheDocument();
  });

  it("toggles a reply composer for a top-level message", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: { messages: [MSG], fields: [] } }),
    );
    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    await screen.findByText("Hello there");
    await user.click(screen.getByRole("button", { name: "Reply" }));
    expect(await screen.findByPlaceholderText("Write a reply…")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reply" }));
    expect(screen.queryByPlaceholderText("Write a reply…")).not.toBeInTheDocument();
  });

  it("deletes a comment through the confirm dialog when the owner can delete", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { messages: [MSG], fields: [] } })) // initial load
      .mockResolvedValueOnce(jsonResponse({}, true)) // DELETE
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { messages: [], fields: [] } })); // reload

    renderThread(
      <DiscussionThread
        lessonId="lesson-1"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );
    await screen.findByText("Hello there");
    // The delete icon button has no accessible name beyond the icon; the
    // composer's "attach image" icon button is also icon-only and renders
    // first in the DOM, so match on the error-colored delete button
    // specifically instead of the first icon-only button found.
    const buttons = screen.getAllByRole("button");
    const deleteBtn = buttons.find(
      (b) => b.querySelector("svg") && !b.textContent && b.className.includes("colorError"),
    );
    expect(deleteBtn).toBeTruthy();
    await user.click(deleteBtn!);

    const dialog = await screen.findByText("Confirm deletion");
    expect(dialog).toBeInTheDocument();
    const confirmBtn = within(dialog.closest('[role="dialog"]') as HTMLElement).getByRole(
      "button",
      { name: "Delete" },
    );
    await user.click(confirmBtn);

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/discussion/m1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });

  it("includes lessonId in FormData when uploading a discussion image", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { messages: [], fields: [] } }))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { url: "https://res.cloudinary.com/demo/image/upload/v1/discussion/user-1/a.png" },
        }),
      );

    renderThread(
      <DiscussionThread
        lessonId="lesson-42"
        currentUserId="user-1"
        canModerate={false}
        isAuthenticated
        preview={false}
      />,
    );

    await screen.findByPlaceholderText("Share your thoughts…");
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    const file = new File([new Uint8Array([1, 2, 3])], "pic.png", { type: "image/png" });
    await user.upload(fileInput, file);

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/discussion/upload-image",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const uploadCall = (fetch as ReturnType<typeof vi.fn>).mock.calls.find(
      ([url]) => url === "/api/discussion/upload-image",
    );
    const body = uploadCall?.[1]?.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("lessonId")).toBe("lesson-42");
  });
});
