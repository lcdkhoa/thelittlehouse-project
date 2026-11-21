import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState, type ComponentProps } from "react";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../../test/render";
import StudentCodeCell from "./StudentCodeCell";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => router }));

const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: () => snackbar }));

const apiFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-fetch", () => ({ apiFetch: apiFetchMock }));

type CellProps = ComponentProps<typeof StudentCodeCell>;

function renderCell(props: Partial<CellProps> = {}, locale: "en" | "vi" = "en") {
  return renderWithProviders(
    <StudentCodeCell
      classId="c1"
      userId="u1"
      studentName="Ann Lee"
      code={null}
      canEdit={false}
      {...props}
    />,
    { locale },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  apiFetchMock.mockReset();
});

describe("StudentCodeCell", () => {
  it("renders the code as plain text when the viewer cannot edit", () => {
    renderCell({ code: "12B2-07" });
    expect(screen.getByText("12B2-07")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("keeps the read-only code on one line", () => {
    renderCell({ code: "test-01" });
    expect(getComputedStyle(screen.getByText("test-01")).whiteSpace).toBe("nowrap");
  });

  it("keeps the editable display code on one line", () => {
    renderCell({ canEdit: true, code: "test-01" });
    expect(getComputedStyle(screen.getByText("test-01")).whiteSpace).toBe("nowrap");
  });

  it("opens the editor from the add button", async () => {
    const user = userEvent.setup();
    renderCell({ canEdit: true });
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("refuses an invalid code before calling the API", async () => {
    const user = userEvent.setup();
    renderCell({ canEdit: true });
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    await user.type(screen.getByRole("textbox"), "12B2 07{Enter}");
    expect(await screen.findByText(/only letters/i)).toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("PUTs a valid code and refreshes the roster", async () => {
    apiFetchMock.mockResolvedValue(Response.json({ success: true, data: { saved: 1 } }));
    const user = userEvent.setup();
    renderCell({ canEdit: true });
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    await user.type(screen.getByRole("textbox"), "12B2-07{Enter}");
    await waitFor(() => expect(apiFetchMock).toHaveBeenCalled());
    expect(apiFetchMock).toHaveBeenCalledWith(
      "/api/classes/c1/student-codes",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ assignments: [{ userId: "u1", code: "12B2-07", expected: null }] }),
      }),
    );
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(snackbar.success).toHaveBeenCalled();
  });

  it("sends code: null when the field is cleared", async () => {
    apiFetchMock.mockResolvedValue(Response.json({ success: true, data: { saved: 1 } }));
    const user = userEvent.setup();
    renderCell({ canEdit: true, code: "12B2-07" });
    await user.click(screen.getByRole("button", { name: /Edit Ann Lee/i }));
    await user.clear(screen.getByRole("textbox"));
    await user.keyboard("{Enter}");
    await waitFor(() => expect(apiFetchMock).toHaveBeenCalled());
    expect(apiFetchMock.mock.calls[0][1]).toMatchObject({
      body: JSON.stringify({
        assignments: [{ userId: "u1", code: null, expected: "12B2-07" }],
      }),
    });
  });

  it("shows who already owns the code on a 409", async () => {
    apiFetchMock.mockResolvedValue(
      Response.json(
        {
          success: false,
          error: "errors.studentCodes.conflict",
          details: {
            conflicts: [
              { userId: "u1", reason: "taken", code: "12B2-05", takenBy: "Nguyễn Thu Hà" },
            ],
          },
        },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    renderCell({ canEdit: true });
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    await user.type(screen.getByRole("textbox"), "12B2-05{Enter}");
    expect(await screen.findByText(/Nguyễn Thu Hà/)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(snackbar.success).not.toHaveBeenCalled();
  });

  it("shows stale message when 409 conflict reason is stale", async () => {
    apiFetchMock.mockResolvedValue(
      Response.json(
        {
          success: false,
          error: "errors.studentCodes.conflict",
          details: {
            conflicts: [{ userId: "u1", reason: "stale" }],
          },
        },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    renderCell({ canEdit: true });
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    await user.type(screen.getByRole("textbox"), "12B2-05{Enter}");
    expect(await screen.findByText(/was just changed elsewhere/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(snackbar.success).not.toHaveBeenCalled();
  });

  it("shows stale message when 409 has empty conflicts", async () => {
    apiFetchMock.mockResolvedValue(
      Response.json(
        {
          success: false,
          error: "errors.studentCodes.conflict",
          details: {
            conflicts: [],
          },
        },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    renderCell({ canEdit: true });
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    await user.type(screen.getByRole("textbox"), "12B2-05{Enter}");
    expect(await screen.findByText(/was just changed elsewhere/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(snackbar.success).not.toHaveBeenCalled();
  });

  it("shows the code the student holds now on a stale 409", async () => {
    apiFetchMock.mockResolvedValue(
      Response.json(
        {
          success: false,
          error: "errors.studentCodes.conflict",
          details: {
            conflicts: [{ userId: "u1", reason: "stale", current: "12B2-09" }],
          },
        },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    renderCell({ canEdit: true, code: "12B2-07" });
    await user.click(screen.getByRole("button", { name: /Edit Ann Lee/i }));
    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "12B2-08{Enter}");
    expect(await screen.findByText(/changed this student's code to 12B2-09/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("12B2-08");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("shows that the code was removed elsewhere when the conflict carries null", async () => {
    apiFetchMock.mockResolvedValue(
      Response.json(
        {
          success: false,
          error: "errors.studentCodes.conflict",
          details: {
            conflicts: [{ userId: "u1", reason: "stale", current: null }],
          },
        },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    renderCell({ canEdit: true, code: "12B2-07" });
    await user.click(screen.getByRole("button", { name: /Edit Ann Lee/i }));
    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "12B2-08{Enter}");
    expect(await screen.findByText(/just removed this student's code/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("12B2-08");
  });

  it("asks for a reload when the stale conflict has no current code", async () => {
    apiFetchMock.mockResolvedValue(
      Response.json(
        {
          success: false,
          error: "errors.studentCodes.conflict",
          details: {
            conflicts: [{ userId: "u1", reason: "stale" }],
          },
        },
        { status: 409 },
      ),
    );
    const user = userEvent.setup();
    renderCell({ canEdit: true, code: "12B2-07" });
    await user.click(screen.getByRole("button", { name: /Edit Ann Lee/i }));
    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "12B2-08{Enter}");
    expect(await screen.findByText(/Reload the page to see it/i)).toBeInTheDocument();
  });

  it("refreshes on a stale 409 and retries with the refreshed code", async () => {
    apiFetchMock
      .mockResolvedValueOnce(
        Response.json(
          {
            success: false,
            error: "errors.studentCodes.conflict",
            details: { conflicts: [{ userId: "u1", reason: "stale" }] },
          },
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ success: true, data: { saved: 1 } }));

    function Harness() {
      const [code, setCode] = useState<string | null>("12B2-07");
      return (
        <>
          <button type="button" onClick={() => setCode("12B2-09")}>
            refresh-props
          </button>
          <StudentCodeCell classId="c1" userId="u1" studentName="Ann Lee" code={code} canEdit />
        </>
      );
    }

    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "en" });

    await user.click(screen.getByRole("button", { name: /Edit Ann Lee/i }));
    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "12B2-08{Enter}");

    expect(await screen.findByText(/was just changed elsewhere/i)).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox")).toHaveValue("12B2-08");

    await user.click(screen.getByRole("button", { name: "refresh-props" }));
    await user.click(screen.getByRole("textbox"));
    await user.keyboard("{Enter}");

    await waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(2));
    expect(apiFetchMock.mock.calls[1][1]).toMatchObject({
      body: JSON.stringify({
        assignments: [{ userId: "u1", code: "12B2-08", expected: "12B2-09" }],
      }),
    });
  });

  it("treats an NFD retype of the same code as no edit", async () => {
    const user = userEvent.setup();
    renderCell({ canEdit: true, code: "Bảo-01" });
    await user.click(screen.getByRole("button", { name: /Edit Ann Lee/i }));
    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "Bảo-01".normalize("NFD"));
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("cancels on Escape without calling the API", async () => {
    const user = userEvent.setup();
    renderCell({ canEdit: true });
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    await user.type(screen.getByRole("textbox"), "12B2-07{Escape}");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("does not let a click or keydown inside the cell reach the roster row", async () => {
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    apiFetchMock.mockResolvedValue(Response.json({ success: true, data: { saved: 1 } }));
    const user = userEvent.setup();
    renderWithProviders(
      <div onClick={onClick} onKeyDown={onKeyDown}>
        <StudentCodeCell classId="c1" userId="u1" studentName="Ann Lee" code={null} canEdit />
      </div>,
      { locale: "en" },
    );
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    await user.type(screen.getByRole("textbox"), "12B2-07 {Enter}");
    await waitFor(() => expect(apiFetchMock).toHaveBeenCalled());
    expect(onKeyDown).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("closes without saving when the value is unchanged", async () => {
    const user = userEvent.setup();
    renderCell({ canEdit: true, code: "12B2-07" });
    await user.click(screen.getByRole("button", { name: /Edit Ann Lee/i }));
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("closes without saving when an empty cell stays empty", async () => {
    const user = userEvent.setup();
    renderCell({ canEdit: true });
    await user.click(screen.getByRole("button", { name: /Add a code/i }));
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it("shows the server's translated error on a non-409 failure", async () => {
    apiFetchMock.mockResolvedValue(
      new Response(JSON.stringify({ success: false, error: "errors.studentCodes.openClass" }), {
        status: 400,
      }),
    );
    const user = userEvent.setup();
    renderCell({ canEdit: true }, "vi");
    await user.click(screen.getByRole("button", { name: /Thêm mã/i }));
    await user.type(screen.getByRole("textbox"), "12B2-07{Enter}");
    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Lớp tự học không có mã học sinh."),
    );
  });

  it("falls back to the generic save error for an unknown error key", async () => {
    apiFetchMock.mockResolvedValue(
      new Response(JSON.stringify({ success: false, error: "some.unknown.key" }), { status: 500 }),
    );
    const user = userEvent.setup();
    renderCell({ canEdit: true }, "vi");
    await user.click(screen.getByRole("button", { name: /Thêm mã/i }));
    await user.type(screen.getByRole("textbox"), "12B2-07{Enter}");
    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Không lưu được mã. Thử lại sau."),
    );
  });

  it("shows the network error when the request throws", async () => {
    apiFetchMock.mockRejectedValue(new Error("network"));
    const user = userEvent.setup();
    renderCell({ canEdit: true }, "vi");
    await user.click(screen.getByRole("button", { name: /Thêm mã/i }));
    await user.type(screen.getByRole("textbox"), "12B2-07{Enter}");
    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Lỗi kết nối. Vui lòng thử lại."),
    );
  });

  it("clears the red field once the typed value becomes valid", async () => {
    const defaultHint = "Enter để lưu · Esc để huỷ · để trống là bỏ mã";
    const user = userEvent.setup();
    renderCell({ canEdit: true }, "vi");
    await user.click(screen.getByRole("button", { name: /Thêm mã/i }));
    await user.type(screen.getByRole("textbox"), "12B2 07{Enter}");
    await waitFor(() => expect(screen.queryByText(defaultHint)).not.toBeInTheDocument());
    expect(apiFetchMock).not.toHaveBeenCalled();

    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "12B2-07");
    expect(await screen.findByText(defaultHint)).toBeInTheDocument();
  });

  it("Save button saves like Enter", async () => {
    apiFetchMock.mockResolvedValue(Response.json({ success: true, data: { saved: 1 } }));
    const user = userEvent.setup();
    renderCell({ canEdit: true }, "vi");
    await user.click(screen.getByRole("button", { name: /Thêm mã/i }));
    await user.type(screen.getByRole("textbox"), "12B2-09");
    await user.click(screen.getByRole("button", { name: "Lưu mã" }));
    await waitFor(() => expect(apiFetchMock).toHaveBeenCalled());
    expect(apiFetchMock.mock.calls[0][1]).toMatchObject({
      body: JSON.stringify({ assignments: [{ userId: "u1", code: "12B2-09", expected: null }] }),
    });
  });
});
