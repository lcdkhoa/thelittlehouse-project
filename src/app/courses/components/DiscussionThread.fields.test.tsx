import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { appTheme } from "@/styles/theme";
import { render } from "../../../../test/render";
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

const DECLARED_FIELDS = [
  { id: "f1", label: "Tóm tắt", kind: "TEXT" as const },
  { id: "f2", label: "Số phút", kind: "NUMBER" as const },
];

const MSG_STRUCTURED = {
  id: "m1",
  body: "Tóm tắt: Hay lắm\nSố phút: 45",
  fields: { f1: "Hay lắm", f2: 45 },
  imageUrl: null as string | null,
  parentId: null as string | null,
  createdAt: "2026-07-15T00:00:00.000Z",
  userId: "student-1",
  author: { name: "Student", image: null, role: "student" },
};

function thread(props: Partial<Parameters<typeof DiscussionThread>[0]> = {}) {
  return (
    <DiscussionThread
      lessonId="l1"
      currentUserId="student-1"
      canModerate={false}
      isAuthenticated
      preview={false}
      {...props}
    />
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DiscussionThread — structured fields (Task 9)", () => {
  it("learner sees N labelled inputs instead of free-text composer", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { messages: [], fields: DECLARED_FIELDS },
      }),
    });

    renderThread(thread({ canModerate: false }));

    expect(await screen.findByLabelText("Tóm tắt")).toBeInTheDocument();
    expect(screen.getByLabelText("Số phút")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Share your thoughts…")).not.toBeInTheDocument();
  });

  it("submit missing ⇒ server 400 field ⇒ error under that input, submit button stays enabled, clears on input", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "GET") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { messages: [], fields: DECLARED_FIELDS },
          }),
        };
      }
      if (method === "POST") {
        return {
          ok: false,
          status: 400,
          json: async () => ({
            success: false,
            error: "errors.discussionField.required",
            field: "f1",
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderThread(thread());
    await screen.findByLabelText("Tóm tắt");

    const sendBtn = screen.getByRole("button", { name: "Send" });
    expect(sendBtn).toBeEnabled();

    // Click Send without entering values
    await user.click(sendBtn);

    // Expect error under the "Tóm tắt" input
    expect(await screen.findByText("This field is empty.")).toBeInTheDocument();
    expect(sendBtn).toBeEnabled();

    // Type in "Tóm tắt" input -> error clears on change
    const input1 = screen.getByLabelText("Tóm tắt");
    await user.type(input1, "Đã có nội dung");
    expect(screen.queryByText("This field is empty.")).not.toBeInTheDocument();
  });

  it("full submit ⇒ POST body has fields and no free text", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "GET") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { messages: [], fields: DECLARED_FIELDS },
          }),
        };
      }
      if (method === "POST") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { id: "m2" },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderThread(thread());
    const input1 = await screen.findByLabelText("Tóm tắt");
    const input2 = screen.getByLabelText("Số phút");

    await user.type(input1, "Tóm tắt bài học số 7");
    await user.type(input2, "45");

    const sendBtn = screen.getByRole("button", { name: "Send" });
    await user.click(sendBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find((call) => call[1]?.method === "POST");
      expect(postCall).toBeDefined();
      const body = JSON.parse(postCall![1]!.body as string);
      expect(body.fields).toEqual({
        f1: "Tóm tắt bài học số 7",
        f2: "45",
      });
      expect(body.body).toBeUndefined();
    });
  });

  it("teacher/moderator sees free-text composer", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { messages: [], fields: DECLARED_FIELDS },
      }),
    });

    renderThread(thread({ canModerate: true, preview: false }));

    expect(await screen.findByPlaceholderText("Share your thoughts…")).toBeInTheDocument();
    expect(screen.queryByLabelText("Tóm tắt")).not.toBeInTheDocument();
  });

  it("reply composer is free text", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { messages: [MSG_STRUCTURED], fields: DECLARED_FIELDS },
      }),
    });

    renderThread(thread({ canModerate: false }));

    await screen.findByText("Hay lắm");
    const replyBtn = screen.getByRole("button", { name: "Reply" });
    await user.click(replyBtn);

    expect(await screen.findByPlaceholderText("Write a reply…")).toBeInTheDocument();
  });

  it("structured message renders labels in declared order", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { messages: [MSG_STRUCTURED], fields: DECLARED_FIELDS },
      }),
    });

    renderThread(thread());

    expect(await screen.findByText("Hay lắm")).toBeInTheDocument();
    expect(screen.getAllByText("Tóm tắt").length).toBeGreaterThanOrEqual(2); // In composer and in message
    expect(screen.getAllByText("Số phút").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("45")).toBeInTheDocument();
  });

  it("orphan value renders under removed field label", async () => {
    const msgWithOrphan = {
      ...MSG_STRUCTURED,
      fields: { f1: "Hay lắm", deleted_field: "Giá trị ô cũ" },
    };
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { messages: [msgWithOrphan], fields: [DECLARED_FIELDS[0]] },
      }),
    });

    renderThread(thread());

    expect(await screen.findByText("Hay lắm")).toBeInTheDocument();
    expect(screen.getAllByText("Tóm tắt").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Removed field")).toBeInTheDocument();
    expect(screen.getByText("Giá trị ô cũ")).toBeInTheDocument();
  });

  it("learner delete hiding: own top-level structured post has no delete, while own reply and own free-text post show delete; moderator sees delete on structured post", async () => {
    const ownStructured = {
      id: "m-struct",
      body: "Hay lắm",
      fields: { f1: "Hay lắm" },
      imageUrl: null,
      parentId: null,
      createdAt: "2026-07-15T00:00:00.000Z",
      userId: "student-1",
      author: { name: "Student", image: null, role: "student" },
    };
    const ownReply = {
      id: "m-reply",
      body: "My reply",
      fields: null,
      imageUrl: null,
      parentId: "m-struct",
      createdAt: "2026-07-15T01:00:00.000Z",
      userId: "student-1",
      author: { name: "Student", image: null, role: "student" },
    };
    const ownFreeText = {
      id: "m-free",
      body: "My free text post",
      fields: null,
      imageUrl: null,
      parentId: null,
      createdAt: "2026-07-15T02:00:00.000Z",
      userId: "student-1",
      author: { name: "Student", image: null, role: "student" },
    };

    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          messages: [ownStructured, ownReply, ownFreeText],
          fields: DECLARED_FIELDS,
        },
      }),
    });

    const getDeleteButtons = () =>
      screen
        .getAllByRole("button")
        .filter((b) => b.querySelector("svg") && b.className.includes("colorError"));

    // Case 1: Student viewing own posts
    // ownStructured has NO delete; ownReply and ownFreeText DO have delete (total 2)
    const { unmount } = renderThread(thread({ currentUserId: "student-1", canModerate: false }));
    await screen.findByText("Hay lắm");
    expect(screen.getByText("My reply")).toBeInTheDocument();
    expect(screen.getByText("My free text post")).toBeInTheDocument();

    const learnerDeleteButtons = getDeleteButtons();
    // If `if (isStructuredTopLevel) return false;` is removed, this becomes 3 and fails
    expect(learnerDeleteButtons).toHaveLength(2);
    unmount();

    // Case 2: Moderator viewing the same posts: sees delete on ALL 3 posts (including structured)
    renderThread(thread({ currentUserId: "teacher-1", canModerate: true }));
    await screen.findByText("Hay lắm");
    const modDeleteButtons = getDeleteButtons();
    expect(modDeleteButtons).toHaveLength(3);
  });

  it("moderator in preview mode sees structured fields composer; outside preview sees free text composer", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { messages: [], fields: DECLARED_FIELDS },
      }),
    });

    // 1. Moderator in preview mode (simulating learner)
    const { unmount } = renderThread(
      thread({ currentUserId: "teacher-1", canModerate: true, preview: true }),
    );
    expect(await screen.findByLabelText("Tóm tắt")).toBeInTheDocument();
    expect(screen.getByLabelText("Số phút")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Share your thoughts…")).not.toBeInTheDocument();
    unmount();

    // 2. Moderator outside preview mode (normal teacher view)
    renderThread(thread({ currentUserId: "teacher-1", canModerate: true, preview: false }));
    expect(await screen.findByPlaceholderText("Share your thoughts…")).toBeInTheDocument();
    expect(screen.queryByLabelText("Tóm tắt")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Số phút")).not.toBeInTheDocument();
  });

  it("renders translated imageUrl field error when structured post fails with field: imageUrl", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/discussion/upload-image") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/discussion/u1/1-abcd1234.png",
            },
          }),
        };
      }
      if ((init?.method ?? "GET") === "POST") {
        return {
          ok: false,
          status: 400,
          json: async () => ({
            success: false,
            error: "errors.field.discussionImageInvalid",
            field: "imageUrl",
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ success: true, data: { messages: [], fields: DECLARED_FIELDS } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderThread(thread());
    await screen.findByLabelText("Tóm tắt");

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(
      fileInput,
      new File([new Uint8Array([1, 2, 3])], "pic.png", { type: "image/png" }),
    );
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/discussion/upload-image",
        expect.objectContaining({ method: "POST" }),
      ),
    );

    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText("This image was not uploaded here. Attach it again."),
    ).toBeInTheDocument();

    const removeBtn = document.querySelector("#discussion-image button") as HTMLButtonElement;
    expect(removeBtn).not.toBeNull();
    await waitFor(() => expect(removeBtn).toHaveFocus());
    const describedBy = removeBtn.getAttribute("aria-describedby");
    expect(describedBy).toBe("discussion-image-helper-text");
    expect(document.getElementById(describedBy!)).toHaveTextContent(
      "This image was not uploaded here. Attach it again.",
    );

    await user.click(removeBtn);
    expect(
      screen.queryByText("This image was not uploaded here. Attach it again."),
    ).not.toBeInTheDocument();
  });

  it("clears imageUrl field error when picking a new image", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/discussion/upload-image") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/discussion/u1/1-abcd1234.png",
            },
          }),
        };
      }
      if ((init?.method ?? "GET") === "POST") {
        return {
          ok: false,
          status: 400,
          json: async () => ({
            success: false,
            error: "errors.field.discussionImageInvalid",
            field: "imageUrl",
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ success: true, data: { messages: [], fields: DECLARED_FIELDS } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderThread(thread());
    await screen.findByLabelText("Tóm tắt");

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(
      fileInput,
      new File([new Uint8Array([1, 2, 3])], "pic.png", { type: "image/png" }),
    );
    await waitFor(() => expect(document.querySelector("#discussion-image button")).not.toBeNull());

    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(
      await screen.findByText("This image was not uploaded here. Attach it again."),
    ).toBeInTheDocument();

    await user.upload(
      fileInput,
      new File([new Uint8Array([4, 5, 6])], "pic2.png", { type: "image/png" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByText("This image was not uploaded here. Attach it again."),
      ).not.toBeInTheDocument(),
    );
  });
});
