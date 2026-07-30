import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassBar, { type ClassBarClass } from "./ClassBar";

const replace = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const searchParamsRef = vi.hoisted(() => ({ current: new URLSearchParams() }));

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
});

const managedActive: ClassBarClass = {
  id: "cls-m",
  kind: "MANAGED",
  status: "ACTIVE",
  title: "Term 1",
  startsAt: null,
  endsAt: null,
  seatCount: 3,
};

const open: ClassBarClass = {
  id: "cls-o",
  kind: "OPEN",
  status: "ACTIVE",
  title: null,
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

describe("ClassBar", () => {
  it("hides Create when a MANAGED ACTIVE class already exists", () => {
    renderBar([managedActive, open]);
    expect(screen.queryByRole("button", { name: /Create class/i })).not.toBeInTheDocument();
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
    await user.click(screen.getByRole("button", { name: /^End class$/i }));
    const review = screen.getByRole("radio", { name: /Keep review access/i });
    expect(review).toBeChecked();
  });
});
