import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor, within } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassOverrideDialog from "./ClassOverrideDialog";
import type { ScheduleRowDto } from "./schedule-types";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const flags = vi.hoisted(() => ({ canLock: true }));
const authUser = vi.hoisted(() => ({ role: "teacher" }));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({ useOwnerFeature: () => flags.canLock }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", role: authUser.role } }),
}));
vi.mock("@/components/ModernDateTimePicker", () => ({
  default: ({
    label,
    value,
    onChange,
    id,
    helperText,
  }: {
    label?: string;
    value?: Date | null;
    onChange?: (v: Date | null) => void;
    id?: string;
    helperText?: string;
  }) => (
    <>
      <input
        id={id}
        aria-label={label}
        value={value ? value.toISOString() : ""}
        onChange={(e) => onChange?.(e.target.value ? new Date(e.target.value) : null)}
      />
      {helperText ? <span>{helperText}</span> : null}
    </>
  ),
}));

const fetchOk = () =>
  vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data: { removed: false } }),
  });

const row = (over: Partial<ScheduleRowDto> = {}): ScheduleRowDto => ({
  scope: "module",
  id: "m1",
  title: "Chapter 1",
  depth: 0,
  isAssignment: false,
  course: {
    availableFrom: "2026-09-01T00:00:00.000Z",
    availableUntil: null,
    dueAt: null,
    hasPassword: false,
  },
  override: null,
  ...over,
});

function renderDialog(r: ScheduleRowDto, onClose = vi.fn()) {
  renderWithProviders(
    <SnackbarProvider>
      <ClassOverrideDialog open onClose={onClose} classId="clsA" row={r} />
    </SnackbarProvider>,
    { locale: "en" },
  );
  return onClose;
}
const sentBody = () =>
  JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);

beforeEach(() => {
  vi.clearAllMocks();
  flags.canLock = true;
  authUser.role = "teacher";
  vi.stubGlobal("fetch", fetchOk());
});

describe("ClassOverrideDialog", () => {
  it("defaults to Follow the course and PUTs window inherit; no due/password for a module", async () => {
    const user = userEvent.setup();
    const onClose = renderDialog(row());
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/classes/clsA/schedule/module/m1",
      expect.objectContaining({ method: "PUT" }),
    );
    expect(sentBody()).toEqual({ window: { mode: "inherit" } });
    expect(refresh).toHaveBeenCalled();
  });

  it("Set for this class pre-fills the course date and sends it", async () => {
    const user = userEvent.setup();
    renderDialog(row());
    const windowGroup = screen.getByRole("group", { name: "Open / close" });
    await user.click(within(windowGroup).getByRole("radio", { name: "Set for this class" }));
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(sentBody().window).toEqual({
      mode: "set",
      availableFrom: "2026-09-01T00:00:00.000Z",
      availableUntil: null,
    });
  });

  it("assignment row also sends the due block", async () => {
    const user = userEvent.setup();
    renderDialog(
      row({
        scope: "lesson",
        id: "l1",
        isAssignment: true,
        course: {
          availableFrom: null,
          availableUntil: null,
          dueAt: "2026-09-10T00:00:00.000Z",
          hasPassword: false,
        },
      }),
    );
    const dueGroup = screen.getByRole("group", { name: "Due date" });
    await user.click(within(dueGroup).getByRole("radio", { name: "Remove for this class" }));
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(sentBody().due).toEqual({ mode: "none" });
  });

  it("an existing class password is NOT re-sent when untouched", async () => {
    const user = userEvent.setup();
    renderDialog(
      row({
        override: {
          windowSet: false,
          availableFrom: null,
          availableUntil: null,
          dueSet: false,
          dueAt: null,
          passwordSet: true,
          hasPassword: true,
        },
      }),
    );
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(sentBody()).not.toHaveProperty("password");
  });

  it("a typed new password is sent", async () => {
    const user = userEvent.setup();
    renderDialog(row());
    const pwGroup = screen.getByRole("group", { name: "Password" });
    await user.click(within(pwGroup).getByRole("radio", { name: "Set for this class" }));
    await user.type(screen.getByLabelText("New password"), "lop-sang");
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(sentBody().password).toEqual({ mode: "set", password: "lop-sang" });
  });

  it("owner without module locking: Set is disabled for window and password, never for due date", () => {
    flags.canLock = false;
    renderDialog(row({ scope: "lesson", id: "l1", isAssignment: true }));
    expect(
      within(screen.getByRole("group", { name: "Open / close" })).getByRole("radio", {
        name: "Set for this class",
      }),
    ).toBeDisabled();
    expect(
      within(screen.getByRole("group", { name: "Password" })).getByRole("radio", {
        name: "Set for this class",
      }),
    ).toBeDisabled();
    expect(
      within(screen.getByRole("group", { name: "Due date" })).getByRole("radio", {
        name: "Set for this class",
      }),
    ).toBeEnabled();
  });

  it("owner without module locking + admin actor: Set is enabled for window and password", () => {
    flags.canLock = false;
    authUser.role = "admin";
    renderDialog(row({ scope: "lesson", id: "l1", isAssignment: true }));
    expect(
      within(screen.getByRole("group", { name: "Open / close" })).getByRole("radio", {
        name: "Set for this class",
      }),
    ).toBeEnabled();
    expect(
      within(screen.getByRole("group", { name: "Password" })).getByRole("radio", {
        name: "Set for this class",
      }),
    ).toBeEnabled();
  });

  it("server field error lands under its field, dialog stays open", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        clone() {
          return this;
        },
        json: async () => ({
          success: false,
          error: "errors.validation",
          fields: { "window.availableFrom": "teach.class.schedule.windowEmpty" },
        }),
      }),
    );
    const user = userEvent.setup();
    const onClose = renderDialog(row());
    await user.click(
      within(screen.getByRole("group", { name: "Open / close" })).getByRole("radio", {
        name: "Set for this class",
      }),
    );
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    expect(await screen.findByText("Pick an open or a close date")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
