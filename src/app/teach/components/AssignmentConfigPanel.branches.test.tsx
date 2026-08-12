import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import AssignmentConfigPanel from "./AssignmentConfigPanel";

/**
 * Branch-coverage top-up for AssignmentConfigPanel.tsx.
 * AssignmentConfigPanel.test.tsx covers the happy paths (defaults, save,
 * file-type toggle, no-type-selected guard, locked rubric CTA, add/edit/remove
 * criterion, sum-mismatch guard, allow-late toggle); this file targets the
 * remaining reachable branches: loading a fully-populated existing assignment
 * (dueAt/submissionTypes/rubric all present) vs one that needs the defaulting
 * fallbacks, the unmount-during-fetch cleanup guard (both the success and the
 * failure timing), a load failure while still mounted, both flavors of the
 * save-failure message (present/absent) and both an Error and a non-Error save
 * rejection, setting *and* clearing a due date via the picker, and turning the
 * rubric switch back off.
 */

const flags = vi.hoisted(() => ({ canRubric: true }));
const openUpgrade = vi.fn();
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade }),
}));
// D-219 — xem ghi chú cùng nội dung ở AssignmentConfigPanel.test.tsx: cổng rubric
// giải trên tier CHỦ KHOÁ, nên mock useOwnerFeature chứ không phải useFeature.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => flags.canRubric,
}));

function renderPanel(props: Partial<Parameters<typeof AssignmentConfigPanel>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <AssignmentConfigPanel lessonId="l1" {...props} />
    </SnackbarProvider>,
  );
}

const noAssignmentYet = { success: true, data: null };

beforeEach(() => {
  flags.canRubric = true;
  openUpgrade.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => noAssignmentYet })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("AssignmentConfigPanel — branch coverage", () => {
  // ── load() branches: a-truthy field variants ────────────────────────────

  it("loads a fully-populated existing assignment (dueAt/submissionTypes/rubric all set)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            maxPoints: 80,
            dueAt: "2030-01-01T00:00:00.000Z",
            allowLate: false,
            submissionTypes: ["TEXT", "FILE"],
            maxFileSizeMB: 20,
            maxFiles: 5,
            rubric: { criteria: [{ title: "Clarity", maxPoints: 30 }] },
          },
        }),
      })),
    );
    renderPanel();
    await screen.findByText("Assignment settings");
    expect(screen.getByDisplayValue("80")).toBeInTheDocument();
    // dueAt truthy → the picker shows a formatted date, not the placeholder.
    expect(screen.queryByText("Pick date & time")).not.toBeInTheDocument();
    // rubric truthy → criterion fields render straight away.
    expect(screen.getByDisplayValue("Clarity")).toBeInTheDocument();
  });

  it("falls back to TEXT-only submission types and a null rubric when the loaded assignment omits them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            maxPoints: 50,
            dueAt: null,
            allowLate: true,
            submissionTypes: [],
            maxFileSizeMB: 10,
            maxFiles: 3,
            rubric: null,
          },
        }),
      })),
    );
    renderPanel();
    await screen.findByText("Assignment settings");
    expect(screen.getByDisplayValue("50")).toBeInTheDocument();
    // Falls back to ["TEXT"] — no file-size/count fields shown.
    expect(screen.queryByText(/max file size/i)).not.toBeInTheDocument();
    // rubric null → locked/unlocked CTA shown, no criterion fields.
    expect(screen.queryByPlaceholderText("Criterion title")).not.toBeInTheDocument();
  });

  // ── load() cleanup-guard / failure branches ─────────────────────────────

  it("does not update state after unmounting while the (successful) initial fetch is still in flight", async () => {
    let resolveFetch: (v: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = renderPanel();
    unmount();
    resolveFetch({ ok: true, json: async () => noAssignmentYet });
    await new Promise((r) => setTimeout(r, 0));
    // No "update state on an unmounted component" warning leaked.
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("does not update state after unmounting while the initial fetch is still failing", async () => {
    let rejectFetch: (e: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((_resolve, reject) => {
            rejectFetch = reject;
          }),
      ),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = renderPanel();
    unmount();
    rejectFetch(new Error("network down"));
    await new Promise((r) => setTimeout(r, 0));
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("shows a load error when the initial fetch rejects while still mounted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("network down"))),
    );
    renderPanel();
    expect(await screen.findByText("Could not save assignment settings")).toBeInTheDocument();
    // Falls back to DEFAULT_CONFIG so the form is still usable.
    expect(screen.getByDisplayValue("100")).toBeInTheDocument();
  });

  // ── save() failure branches ──────────────────────────────────────────────

  it("shows the server's save error message when the PUT resolves not-ok", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return { ok: false, json: async () => ({ success: false, error: "Rubric invalid" }) };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    await screen.findByText("Assignment settings");
    fireEvent.change(screen.getByDisplayValue("100"), { target: { value: "60" } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(await screen.findByText("Rubric invalid")).toBeInTheDocument();
  });

  it("shows the generic save error when the PUT succeeds but success:false with no message", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return { ok: true, json: async () => ({ success: false }) };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    await screen.findByText("Assignment settings");
    fireEvent.change(screen.getByDisplayValue("100"), { target: { value: "60" } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(await screen.findByText("Could not save assignment settings")).toBeInTheDocument();
  });

  it("shows the save error message when the PUT request itself rejects with an Error", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") throw new Error("Save exploded");
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    await screen.findByText("Assignment settings");
    fireEvent.change(screen.getByDisplayValue("100"), { target: { value: "60" } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(await screen.findByText("Save exploded")).toBeInTheDocument();
  });

  it("shows the generic save error when the PUT request rejects with a non-Error value", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return Promise.reject("offline");
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    await screen.findByText("Assignment settings");
    fireEvent.change(screen.getByDisplayValue("100"), { target: { value: "60" } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(await screen.findByText("Could not save assignment settings")).toBeInTheDocument();
  });

  // ── due date picker branches ─────────────────────────────────────────────

  it("sets a due date via the picker and includes its ISO string in the save payload", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return { ok: true, json: async () => ({ success: true, data: { ...body } }) };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");

    await u.click(screen.getByRole("button", { name: /pick date & time/i }));
    await u.click(await screen.findByRole("button", { name: "Now" }));
    await u.click(screen.getByRole("button", { name: "Done" }));
    // The trigger now shows a concrete value instead of the placeholder.
    expect(screen.queryByText("Pick date & time")).not.toBeInTheDocument();

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Save settings" })).toBeEnabled(),
    );
    await u.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find((c) => (c[1] as RequestInit)?.method === "PUT");
      expect(putCall).toBeTruthy();
      const body = JSON.parse(String((putCall![1] as RequestInit).body));
      expect(typeof body.dueAt).toBe("string");
    });
  });

  it("clears a previously-set due date via the picker's Clear action", async () => {
    const u = userEvent.setup();
    renderPanel();
    await screen.findByText("Assignment settings");

    await u.click(screen.getByRole("button", { name: /pick date & time/i }));
    await u.click(await screen.findByRole("button", { name: "Now" }));
    // Still the same popover session — click Clear directly (no re-open needed).
    await u.click(screen.getByRole("button", { name: "Clear" }));
    await u.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("Pick date & time")).toBeInTheDocument();
  }, 60_000);

  // ── rubric switch off ────────────────────────────────────────────────────

  it("turns the rubric switch back off, dropping the criteria", async () => {
    renderPanel();
    await screen.findByText("Assignment settings");
    const rubricSwitch = screen.getByRole("switch", { name: /use a rubric/i });
    fireEvent.click(rubricSwitch);
    expect(screen.getByPlaceholderText("Criterion title")).toBeInTheDocument();
    fireEvent.click(rubricSwitch);
    expect(screen.queryByPlaceholderText("Criterion title")).not.toBeInTheDocument();
  });

  // ── misc field edits + dismissing the top error alert ───────────────────

  it("edits the file-size/count fields and a criterion description, and dismisses the error alert", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return { ok: false, json: async () => ({ success: false }) };
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    await screen.findByText("Assignment settings");

    fireEvent.click(screen.getByRole("button", { name: /file attachments/i }));
    const maxSize = await screen.findByDisplayValue("10");
    fireEvent.change(maxSize, { target: { value: "25" } });
    expect(screen.getByDisplayValue("25")).toBeInTheDocument();
    const maxFiles = screen.getByDisplayValue("3");
    fireEvent.change(maxFiles, { target: { value: "5" } });
    expect(screen.getByDisplayValue("5")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: /use a rubric/i }));
    fireEvent.change(screen.getByPlaceholderText("Description (optional)"), {
      target: { value: "Be thorough" },
    });
    expect(screen.getByDisplayValue("Be thorough")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await screen.findByText("Could not save assignment settings");
    fireEvent.click(screen.getByRole("button", { name: "close" }));
    expect(screen.queryByText("Could not save assignment settings")).not.toBeInTheDocument();
  });
});
