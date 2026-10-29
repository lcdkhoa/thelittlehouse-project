import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassBar, { type ClassBarClass } from "./ClassBar";

const replace = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const searchParamsRef = vi.hoisted(() => ({ current: new URLSearchParams() }));
const apiClientMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace,
    refresh,
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: vi.fn(() => "/teach/classroom/c1"),
  useSearchParams: () => searchParamsRef.current,
}));

vi.mock("@/utils/api-client", () => ({
  apiClient: (...args: unknown[]) => apiClientMock(...args),
}));

vi.mock("@/components/ModernDateTimePicker", () => ({
  default: ({
    label,
    value,
    onChange,
    disabled,
  }: {
    label?: string;
    value?: Date | null;
    onChange?: (v: Date | null) => void;
    disabled?: boolean;
  }) => (
    <input
      aria-label={typeof label === "string" ? label : "date"}
      disabled={disabled}
      value={value && !Number.isNaN(value.getTime()) ? value.toISOString() : ""}
      onChange={(e) => {
        const d = e.target.value ? new Date(e.target.value) : null;
        onChange?.(d && !Number.isNaN(d.getTime()) ? d : null);
      }}
    />
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  searchParamsRef.current = new URLSearchParams();
  apiClientMock.mockResolvedValue({});
});

const managedActive: ClassBarClass = {
  id: "cls-m",
  kind: "MANAGED",
  status: "ACTIVE",
  title: "Term 1",
  note: null,
  anchor: "CLASS_START",
  startsAt: null,
  endsAt: null,
  seatCount: 3,
};

const open: ClassBarClass = {
  id: "cls-o",
  kind: "OPEN",
  status: "ACTIVE",
  title: null,
  note: null,
  anchor: "CLASS_START",
  startsAt: null,
  endsAt: null,
  seatCount: 9,
};

function renderBar(classes: ClassBarClass[], search = "") {
  searchParamsRef.current = new URLSearchParams(search);
  return renderWithProviders(
    <SnackbarProvider>
      <ClassBar courseId="c1" classes={classes} canManage />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

/** Mở menu `⋯` của ClassBar rồi chọn một mục. */
async function pickFromMenu(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await user.click(screen.getByRole("button", { name: /Class actions/i }));
  await user.click(await screen.findByRole("menuitem", { name }));
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

describe("ClassBar", () => {
  it("puts Edit / End / Delete in the ⋯ menu, not on the bar", async () => {
    const user = userEvent.setup();
    renderBar([{ ...managedActive, seatCount: 0 }, open], "class=cls-m");
    expect(screen.queryByRole("button", { name: /^Edit class$/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Class actions/i }));
    expect(await screen.findByRole("menuitem", { name: /^Edit class$/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^End class$/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^Delete class$/i })).toBeInTheDocument();
  });

  it("omits Delete from the menu while the class still has learners", async () => {
    const user = userEvent.setup();
    renderBar([managedActive, open], "class=cls-m"); // seatCount 3
    await user.click(screen.getByRole("button", { name: /Class actions/i }));
    expect(await screen.findByRole("menuitem", { name: /^End class$/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /^Delete class$/i })).not.toBeInTheDocument();
  });

  it("has no ⋯ menu for the OPEN class", () => {
    renderBar([managedActive, open], "class=cls-o");
    expect(screen.queryByRole("button", { name: /Class actions/i })).not.toBeInTheDocument();
  });

  it("has no ⋯ menu for an ENDED managed class", () => {
    renderBar([{ ...managedActive, status: "ENDED" }, open], "class=cls-m");
    expect(screen.queryByRole("button", { name: /Class actions/i })).not.toBeInTheDocument();
  });

  it("has no ⋯ menu and no Create when canManage is false", () => {
    searchParamsRef.current = new URLSearchParams("class=cls-m");
    renderWithProviders(
      <SnackbarProvider>
        <ClassBar courseId="c1" classes={[managedActive, open]} canManage={false} />
      </SnackbarProvider>,
      { locale: "en" },
    );
    expect(screen.queryByRole("button", { name: /Class actions/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create class/i })).not.toBeInTheDocument();
  });

  it("shows the learner count of the selected class next to the picker", () => {
    renderBar([managedActive, open], "class=cls-m");
    expect(screen.getByText("3 learners")).toBeInTheDocument();
  });

  it("P3-1: shows Create even when a MANAGED ACTIVE class already exists", () => {
    renderBar([managedActive, open]);
    expect(screen.getByRole("button", { name: /Create class/i })).toBeInTheDocument();
  });

  it("shows Create when there is no MANAGED ACTIVE class", () => {
    renderBar([open]);
    expect(screen.getByRole("button", { name: /Create class/i })).toBeInTheDocument();
  });

  it("calls router.replace with ?class= when selecting a class", async () => {
    const user = userEvent.setup();
    renderBar([managedActive, open]);
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /Self-paced learners/i }));
    expect(replace).toHaveBeenCalledWith("?class=cls-o");
  });

  it("hides Edit / End / Delete for the OPEN class", () => {
    renderBar([managedActive, open], "class=cls-o");
    expect(screen.queryByRole("button", { name: /^Edit class$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^End class$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete class$/i })).not.toBeInTheDocument();
  });

  it("defaults EndClassDialog to review mode", async () => {
    const user = userEvent.setup();
    renderBar([managedActive, open], "class=cls-m");
    await pickFromMenu(user, /^End class$/i);
    const review = screen.getByRole("radio", { name: /Keep review access/i });
    expect(review).toBeChecked();
  });

  it("edit dialog seeds note from the active class, has no anchor field, and PATCHes without anchor", async () => {
    const user = userEvent.setup();
    const withNote: ClassBarClass = {
      ...managedActive,
      note: "ghi chú cũ",
      anchor: "ENROLLMENT",
    };
    renderBar([withNote, open], "class=cls-m");
    await pickFromMenu(user, /^Edit class$/i);

    expect(screen.getByDisplayValue("ghi chú cũ")).toBeInTheDocument();
    expect(screen.queryByText(/From each learner's enrollment date/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Save$/i }));
    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith(
        "/api/classes/cls-m",
        "PATCH",
        expect.objectContaining({ note: "ghi chú cũ" }),
      );
    });
    const body = apiClientMock.mock.calls.find((c) => c[1] === "PATCH")![2];
    expect(body).not.toHaveProperty("anchor");
  });

  it("maps CLASS_HAS_HISTORY to errorHasHistory, not the generic requestFailed", async () => {
    const user = userEvent.setup();
    apiClientMock.mockRejectedValueOnce(new Error("CLASS_HAS_HISTORY"));
    renderBar([{ ...managedActive, seatCount: 0 }, open], "class=cls-m");
    await pickFromMenu(user, /^Delete class$/i);
    // Confirm dialog has another Delete class button.
    const buttons = await screen.findAllByRole("button", { name: /^Delete class$/i });
    await user.click(buttons[buttons.length - 1]!);
    expect(
      await screen.findByText(/This class already has member history and cannot be deleted/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/That didn't work/i)).not.toBeInTheDocument();
  });

  it("shows a spinner on the delete-confirm button while the DELETE request is in flight", async () => {
    const user = userEvent.setup();
    let resolveDelete!: (v: unknown) => void;
    apiClientMock.mockImplementation((_url: string, method?: string) => {
      if (method === "DELETE") {
        return new Promise((resolve) => {
          resolveDelete = resolve;
        });
      }
      return Promise.resolve({});
    });
    renderBar([{ ...managedActive, seatCount: 0 }, open], "class=cls-m");
    await pickFromMenu(user, /^Delete class$/i);
    const buttons = await screen.findAllByRole("button", { name: /^Delete class$/i });
    await user.click(buttons[buttons.length - 1]!);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveDelete({});
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("shows a spinner on the create-confirm button while the POST request is in flight", async () => {
    const user = userEvent.setup();
    let resolveCreate!: (v: unknown) => void;
    apiClientMock.mockImplementation(() => {
      return new Promise((resolve) => {
        resolveCreate = resolve;
      });
    });
    renderBar([open]);
    await user.click(screen.getByRole("button", { name: /^Create class$/i }));
    await user.type(screen.getByLabelText(/Class name/i), "Term 2");
    const buttons = await screen.findAllByRole("button", { name: /^Create class$/i });
    await user.click(buttons[buttons.length - 1]!);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    // D-347/D6: the verb comes back alongside the spinner (owner's call), so the
    // button now reads "Creating…" rather than hiding its label under a spinner.
    const creating = await screen.findByRole("button", { name: /Creating/i });
    expect(creating.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(creating).color).not.toBe("rgba(0, 0, 0, 0)");
    resolveCreate({ id: "cls-new" });
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("shows a spinner on the save-confirm button while editing a class", async () => {
    const user = userEvent.setup();
    let resolveEdit!: (v: unknown) => void;
    apiClientMock.mockImplementation(() => {
      return new Promise((resolve) => {
        resolveEdit = resolve;
      });
    });
    renderBar([managedActive, open], "class=cls-m");
    await pickFromMenu(user, /^Edit class$/i);
    await user.click(screen.getByRole("button", { name: /^Save$/i }));
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveEdit({});
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("shows a spinner on the end-confirm button while ending a class", async () => {
    const user = userEvent.setup();
    let resolveEnd!: (v: unknown) => void;
    apiClientMock.mockImplementation(() => {
      return new Promise((resolve) => {
        resolveEnd = resolve;
      });
    });
    renderBar([managedActive, open], "class=cls-m");
    await pickFromMenu(user, /^End class$/i);
    await user.click(await screen.findByRole("button", { name: /^End · 3 learners$/i }));
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveEnd({});
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });
});
