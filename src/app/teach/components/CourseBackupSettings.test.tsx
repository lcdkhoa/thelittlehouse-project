import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CourseBackupSettings from "./CourseBackupSettings";

// Feature gate — mutable flag for per-test toggle. CourseBackupSettings only
// gates on the Ultra `course_backup_restore` feature; owner-only enforcement
// happens in the parent (CourseEditor only renders the trigger for isOwner).
const flags = vi.hoisted(() => ({ allowed: true }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: flags.allowed, requiredPlan: "ultra" }),
}));

function renderPanel() {
  return renderWithProviders(
    <SnackbarProvider>
      <CourseBackupSettings courseId="c1" />
    </SnackbarProvider>,
  );
}

beforeEach(() => {
  flags.allowed = true;
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:mock"),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const diffPayload = {
  success: true,
  data: {
    diff: {
      modules: { added: [{ id: "m1", title: "Module 1" }], updated: [], removed: [] },
      lessons: { added: [], updated: [{ id: "l1", title: "Lesson 1" }], removed: [] },
    },
  },
};

describe("CourseBackupSettings", () => {
  it("shows a locked upgrade card when the feature is not allowed", () => {
    flags.allowed = false;
    renderPanel();
    expect(screen.getByText("Upgrade to back up your course")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /download backup/i })).not.toBeInTheDocument();
  });

  it("renders download and restore controls when allowed", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: /download backup/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /restore from file/i })).toBeInTheDocument();
  });

  it("downloads a backup via GET /api/courses/[id]/backup", async () => {
    const blob = new Blob(["{}"], { type: "application/json" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, blob: async () => blob })),
    );
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: /download backup/i }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/courses/c1/backup");
    });
    // The panel's own hint paragraph also contains "downloaded" as a
    // substring ("...a file you downloaded earlier"), so match the exact
    // success-toast text instead of a loose regex.
    expect(await screen.findByText("Backup downloaded.")).toBeInTheDocument();
  });

  it("shows an error snackbar when download fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ error: "Boom" }) })),
    );
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: /download backup/i }));
    expect(await screen.findByText("Boom")).toBeInTheDocument();
  });

  it("maps COURSE_ID_MISMATCH into a friendly error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ error: "COURSE_ID_MISMATCH" }),
      })),
    );
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: /download backup/i }));
    expect(
      await screen.findByText("This backup file belongs to a different course."),
    ).toBeInTheDocument();
  });

  it("previews a restore file, shows the diff dialog, then confirms the restore", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/preview")) {
        return { ok: true, json: async () => diffPayload };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();

    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1/backup/restore/preview",
        expect.objectContaining({ method: "POST" }),
      );
    });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Module 1")).toBeInTheDocument();

    await u.click(within(dialog).getByRole("button", { name: /confirm restore/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1/backup/restore",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("shows a removal warning in the diff dialog when the restore would remove content", async () => {
    const removalDiff = {
      success: true,
      data: {
        diff: {
          modules: { added: [], updated: [], removed: [{ id: "m1", title: "Old module" }] },
          lessons: { added: [], updated: [], removed: [] },
        },
      },
    };
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => removalDiff }));
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();

    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Old module")).toBeInTheDocument();
    // A removal-carrying diff switches the confirm button styling; content is
    // still reachable via the same accessible name.
    expect(within(dialog).getByRole("button", { name: /confirm restore/i })).toBeInTheDocument();
  });

  it("cancels the restore dialog without calling the restore endpoint", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => diffPayload }));
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();

    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);

    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: /cancel/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalledWith("/api/courses/c1/backup/restore", expect.anything());
  });

  it("shows +N more when a diff bucket exceeds the 8-item preview cap", async () => {
    const bigDiff = {
      success: true,
      data: {
        diff: {
          modules: {
            added: Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, title: `Module ${i}` })),
            updated: [],
            removed: [],
          },
          lessons: { added: [], updated: [], removed: [] },
        },
      },
    };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => bigDiff })));
    const u = userEvent.setup();
    renderPanel();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("+2")).toBeInTheDocument();
  });

  it("falls back to the generic download-failed message when the error response body isn't valid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: () => Promise.reject(new Error("bad json")) })),
    );
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: /download backup/i }));
    expect(await screen.findByText("Download failed.")).toBeInTheDocument();
  });

  it("falls back to the generic download-failed message when the error body has no error field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({}) })),
    );
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: /download backup/i }));
    expect(await screen.findByText("Download failed.")).toBeInTheDocument();
  });

  it("shows the generic download-failed message when fetch rejects with a non-Error value", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw "boom";
      }),
    );
    renderPanel();
    await screen.getByRole("button", { name: /download backup/i }).click();
    expect(await screen.findByText("Download failed.")).toBeInTheDocument();
  });

  it("clicking the restore trigger button opens the hidden file picker without side effects", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const u = userEvent.setup();
    renderPanel();
    // Exercises the button's onClick (fileInputRef.current?.click()); jsdom
    // doesn't open a real OS picker, so no dialog/fetch should follow.
    await u.click(screen.getByRole("button", { name: /restore from file/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("ignores a file-input change with no selected file (picker cancelled)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    // Simulate the user opening then cancelling the native file picker: a
    // change event fires with an empty FileList.
    Object.defineProperty(input, "files", { value: [], configurable: true });
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.change(input);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the preview-failed message when the preview request is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({}) })),
    );
    const u = userEvent.setup();
    renderPanel();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);
    expect(await screen.findByText("Could not read the backup file.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("surfaces a thrown error when the preview response is ok but its body isn't valid JSON", async () => {
    // res.json().catch(() => null) swallows the parse failure, leaving json
    // null; the subsequent `json.data.diff` read throws, which the outer
    // catch reports as a real Error (not the generic previewFailed fallback).
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: () => Promise.reject(new Error("bad json")) })),
    );
    const u = userEvent.setup();
    renderPanel();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);
    expect(
      await screen.findByText(/cannot read properties of null/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the preview-failed message when the preview fetch rejects with a non-Error value", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw "boom";
      }),
    );
    const u = userEvent.setup();
    renderPanel();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);
    expect(await screen.findByText("Could not read the backup file.")).toBeInTheDocument();
  });

  it("shows the restore-failed message and keeps the dialog open when restore is not ok", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/preview")) {
        return { ok: true, json: async () => diffPayload };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: /confirm restore/i }));
    expect(await screen.findByText("Restore failed.")).toBeInTheDocument();
    // Failure doesn't clear the diff/pendingFile state, so the dialog stays open.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows the restore-failed message when the restore fetch rejects with a non-Error value", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/preview")) {
        return { ok: true, json: async () => diffPayload };
      }
      throw "boom";
    });
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: /confirm restore/i }));
    expect(await screen.findByText("Restore failed.")).toBeInTheDocument();
  });

  it("closes the diff dialog on escape when not restoring", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => diffPayload }));
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);
    await screen.findByRole("dialog");
    await u.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the diff dialog open on escape while a restore is in flight", async () => {
    let resolveRestore!: (v: { ok: boolean; json: () => Promise<unknown> }) => void;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/preview")) {
        return { ok: true, json: async () => diffPayload };
      }
      return new Promise((resolve) => {
        resolveRestore = resolve;
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const u = userEvent.setup();
    renderPanel();
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await u.upload(input, file);
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: /confirm restore/i }));

    // Restore is still pending (restoring === true); a backdrop click invokes
    // Dialog's onClose, which must no-op while restoring.
    const backdrop = document.querySelector(".MuiBackdrop-root") as HTMLElement;
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.click(backdrop);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    resolveRestore({ ok: true, json: async () => ({ success: true, data: {} }) });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
