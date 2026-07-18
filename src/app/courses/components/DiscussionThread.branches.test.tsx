import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { appTheme } from "@/styles/theme";
import { render, userEvent } from "../../../../test/render";
import DiscussionThread from "./DiscussionThread";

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

const MSG = {
  id: "m1",
  body: "Hello there",
  imageUrl: null as string | null,
  parentId: null as string | null,
  createdAt: "2026-07-15T00:00:00.000Z",
  userId: "user-1",
  author: { name: "Alice", image: null, role: "student" },
};

/** URL-dispatching fetch mock; `messages` seeds the load, `onPost` records posts. */
function installFetch(
  opts: {
    messages?: (typeof MSG)[];
    uploadOk?: boolean;
    deleteOk?: boolean;
  } = {},
) {
  const messages = opts.messages ?? [MSG];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    const method = init?.method ?? "GET";
    if (u.includes("/discussion/upload-image")) {
      return opts.uploadOk === false
        ? { ok: false, json: async () => ({ success: false, error: "upload failed" }) }
        : { ok: true, json: async () => ({ success: true, data: { url: "https://img/x.png" } }) };
    }
    if (u.endsWith("/discussion") && method === "POST") {
      return { ok: true, json: async () => ({ success: true, data: { id: "m2" } }) };
    }
    if (u.endsWith("/discussion")) {
      return { ok: true, json: async () => ({ success: true, data: messages }) };
    }
    if (u.includes("/discussion/") && method === "DELETE") {
      return opts.deleteOk === false
        ? { ok: false, json: async () => ({ success: false, error: "no" }) }
        : { ok: true, json: async () => ({ success: true }) };
    }
    return { ok: true, json: async () => ({ success: true, data: {} }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function thread(props: Partial<Parameters<typeof DiscussionThread>[0]> = {}) {
  return (
    <DiscussionThread
      lessonId="lesson-1"
      currentUserId="user-1"
      canModerate={false}
      isAuthenticated
      preview={false}
      {...props}
    />
  );
}

beforeEach(() => installFetch());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DiscussionThread — reply", () => {
  it("posts a reply carrying the parent id", async () => {
    const fetchMock = installFetch();
    const user = userEvent.setup();
    renderThread(thread());
    await screen.findByText("Hello there");
    await user.click(screen.getByRole("button", { name: "Reply" }));
    const replyBox = await screen.findByPlaceholderText("Write a reply…");
    fireEvent.change(replyBox, { target: { value: "A reply" } });
    // The reply composer's Send is the second one on the page.
    const sends = screen.getAllByRole("button", { name: "Send" });
    fireEvent.click(sends[sends.length - 1]);
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(
        ([u, i]) => String(u).endsWith("/discussion") && (i as RequestInit)?.method === "POST",
      );
      expect(post).toBeTruthy();
      expect(JSON.parse((post![1] as RequestInit).body as string).parentId).toBe("m1");
    });
  });
});

describe("DiscussionThread — image attachment", () => {
  it("uploads an image and includes it in the posted comment", async () => {
    const fetchMock = installFetch({ messages: [] });
    const user = userEvent.setup();
    const { container } = renderThread(thread());
    await screen.findByText("No discussion yet. Be the first!");

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "pic.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/discussion/upload-image",
        expect.objectContaining({ method: "POST" }),
      ),
    );

    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(
        ([u, i]) => String(u).endsWith("/discussion") && (i as RequestInit)?.method === "POST",
      );
      expect(post).toBeTruthy();
      expect(JSON.parse((post![1] as RequestInit).body as string).imageUrl).toBe(
        "https://img/x.png",
      );
    });
  });

  it("toasts an error when the image upload fails", async () => {
    installFetch({ messages: [], uploadOk: false });
    const { container } = renderThread(thread());
    await screen.findByText("No discussion yet. Be the first!");
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["x"], "pic.png", { type: "image/png" })] },
    });
    expect(await screen.findByText("upload failed")).toBeInTheDocument();
  });
});

describe("DiscussionThread — preview delete", () => {
  it("drops the message locally without calling the DELETE endpoint", async () => {
    const fetchMock = installFetch();
    const user = userEvent.setup();
    renderThread(thread({ preview: true }));
    await screen.findByText("Hello there");
    const deleteBtn = screen
      .getAllByRole("button")
      .find((b) => b.querySelector("svg") && !b.textContent && b.className.includes("colorError"))!;
    await user.click(deleteBtn);
    const dialog = (await screen.findByText("Confirm deletion")).closest(
      '[role="dialog"]',
    ) as HTMLElement;
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    // Preview mode removes it from local state only — no DELETE request fires.
    await waitFor(() => expect(screen.queryByText("Hello there")).toBeNull());
    expect(fetchMock.mock.calls.some(([, i]) => (i as RequestInit)?.method === "DELETE")).toBe(
      false,
    );
  });
});
