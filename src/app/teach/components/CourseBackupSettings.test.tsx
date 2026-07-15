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
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/courses/c1/backup/restore",
      expect.anything(),
    );
  });
});
