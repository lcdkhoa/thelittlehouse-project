import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";

/**
 * Heavy Modern* primitives (Dialog/TextField) have historically hung this
 * suite under jsdom when rendered for real; stub them and assert behaviour.
 */

const apiClientMock = vi.hoisted(() => vi.fn());
vi.mock("@/utils/api-client", () => ({
  apiClient: (...args: unknown[]) => apiClientMock(...args),
}));

vi.mock("@/components/ModernDialog", () => ({
  default: ({
    open,
    title,
    children,
    footer,
  }: {
    open: boolean;
    title?: string;
    children?: React.ReactNode;
    footer?: React.ReactNode;
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
        {footer}
      </div>
    ) : null,
}));

vi.mock("@/components/ModernTextField", () => ({
  default: ({
    label,
    value,
    onChange,
    onBlur,
  }: {
    label?: string;
    value?: string;
    onChange?: (e: { target: { value: string } }) => void;
    onBlur?: () => void;
  }) => (
    <label>
      {label}
      <input
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange?.(e)}
        onBlur={onBlur}
      />
    </label>
  ),
}));

vi.mock("@/components/ModernChip", () => ({
  default: ({ label }: { label: string }) => <span>{label}</span>,
}));

vi.mock("@/components/ModernAlert", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div role="alert">{children}</div>,
}));

// The stub must reflect `loading`, or a spinner assertion can never fail here
// (D-347/D5). Real spinner rendering is covered by ModernButton's own suite;
// what matters in THIS file is that only the clicked action gets the flag.
vi.mock("@/components/ModernButton", () => ({
  default: ({
    children,
    onClick,
    disabled,
    loading,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    loading?: boolean;
  }) => (
    <button type="button" onClick={onClick} disabled={disabled || loading}>
      {loading ? <span data-testid="btn-spinner" /> : null}
      {children}
    </button>
  ),
}));

import OwnerTransferPanel from "./OwnerTransferPanel";

function renderPanel(props: Partial<Parameters<typeof OwnerTransferPanel>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <OwnerTransferPanel courseId="c1" isOwner {...props} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  apiClientMock.mockReset();
  apiClientMock.mockResolvedValue({
    pending: null,
    cooldown: { blocked: false, availableAt: null },
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("OwnerTransferPanel owner-only", () => {
  it("does not fetch or show the form for a non-owner", () => {
    renderPanel({ isOwner: false });
    expect(screen.getByText("Only the course owner can manage co-teachers.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Recipient teacher's email")).not.toBeInTheDocument();
    expect(apiClientMock).not.toHaveBeenCalled();
  });
});

describe("OwnerTransferPanel invite form", () => {
  it("loads status and keeps Send disabled until a preview exists", async () => {
    renderPanel();
    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/transfer");
    });
    expect(screen.getByRole("button", { name: "Send transfer invitation" })).toBeDisabled();
  });

  it("shows cooldown as a warning but still allows Check once an email is entered", async () => {
    const user = userEvent.setup();
    apiClientMock.mockResolvedValueOnce({
      pending: null,
      cooldown: { blocked: true, availableAt: "2026-08-01T00:00:00.000Z" },
    });
    renderPanel();
    expect(await screen.findByText(/This course was transferred recently/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Recipient teacher's email"), "t2@x.com");
    // Cooldown is advisory only — empty email disables Check, cooldown does not.
    expect(screen.getByRole("button", { name: "Check" })).not.toBeDisabled();
  });

  it("previews on Check and disables Send when blockers are present", async () => {
    const user = userEvent.setup();
    apiClientMock
      .mockResolvedValueOnce({
        pending: null,
        cooldown: { blocked: false, availableAt: null },
      })
      .mockResolvedValueOnce({
        blockers: [{ code: "PRIVATE_QUOTA", limit: 0, current: 0 }],
        warnings: [],
        effects: [],
      });

    renderPanel();
    await waitFor(() => expect(apiClientMock).toHaveBeenCalled());
    await user.type(screen.getByLabelText("Recipient teacher's email"), "t2@x.com");
    await user.click(screen.getByRole("button", { name: "Check" }));

    expect(await screen.findByText(/private-course quota/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send transfer invitation" })).toBeDisabled();
    expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/transfer/preview", "POST", {
      email: "t2@x.com",
      keepAsCoTeacher: true,
    });
  });

  // D-347/D5: Check and Send share this panel (and Cancel-invitation the pending
  // branch), so the flag is keyed — only the clicked action spins.
  it("spins Check only, leaving Send clean, while the preview runs", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    apiClientMock.mockResolvedValueOnce({
      pending: null,
      cooldown: { blocked: false, availableAt: null },
    });
    renderPanel();
    await waitFor(() => expect(apiClientMock).toHaveBeenCalled());
    await user.type(screen.getByLabelText("Recipient teacher's email"), "t2@x.com");

    apiClientMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ blockers: [], warnings: [], effects: [] });
        }),
    );
    const check = screen.getByRole("button", { name: "Check" });
    const send = screen.getByRole("button", { name: "Send transfer invitation" });
    await user.click(check);

    await waitFor(() => expect(check.querySelector('[data-testid="btn-spinner"]')).not.toBeNull());
    expect(send.querySelector('[data-testid="btn-spinner"]')).toBeNull();
    release();
  });

  it("previews with keepAsCoTeacher false when Leave is selected", async () => {
    const user = userEvent.setup();
    apiClientMock
      .mockResolvedValueOnce({
        pending: null,
        cooldown: { blocked: false, availableAt: null },
      })
      .mockResolvedValueOnce({
        blockers: [],
        warnings: [],
        effects: [],
      });

    renderPanel();
    await waitFor(() => expect(apiClientMock).toHaveBeenCalled());
    await user.click(screen.getByLabelText("I leave the course entirely"));
    await user.type(screen.getByLabelText("Recipient teacher's email"), "t2@x.com");
    await user.tab();

    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/transfer/preview", "POST", {
        email: "t2@x.com",
        keepAsCoTeacher: false,
      });
    });
  });

  it("enables Send after a clean preview and opens the confirm dialog", async () => {
    const user = userEvent.setup();
    apiClientMock
      .mockResolvedValueOnce({
        pending: null,
        cooldown: { blocked: false, availableAt: null },
      })
      .mockResolvedValueOnce({
        blockers: [],
        warnings: [{ code: "IMAGES_STAY_WITH_OLD_OWNER" }],
        effects: [],
      });

    renderPanel();
    await waitFor(() => expect(apiClientMock).toHaveBeenCalled());
    await user.type(screen.getByLabelText("Recipient teacher's email"), "t2@x.com");
    await user.click(screen.getByRole("button", { name: "Check" }));

    expect(await screen.findByText(/Images embedded in lessons stay/i)).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Send transfer invitation" });
    expect(send).not.toBeDisabled();
    await user.click(send);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/Once t2@x.com accepts/i)).toBeInTheDocument();
  });

  it("shows a pending invite and cancels it", async () => {
    const user = userEvent.setup();
    apiClientMock
      .mockResolvedValueOnce({
        pending: {
          id: "tr1",
          expiresAt: "2026-08-01T00:00:00.000Z",
          to: { email: "t2@x.com", name: "Tara" },
        },
        cooldown: { blocked: false, availableAt: null },
      })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        pending: null,
        cooldown: { blocked: false, availableAt: null },
      });

    renderPanel();
    expect(await screen.findByText(/Waiting for t2@x.com/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel invitation" }));
    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith("/api/courses/c1/transfer", "DELETE");
    });
  });
});
