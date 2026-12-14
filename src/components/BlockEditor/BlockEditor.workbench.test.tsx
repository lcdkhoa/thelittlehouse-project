import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { createRef, useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BlockEditor, { type BlockSaveState } from "./BlockEditor";

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

const zeroRect = () =>
  ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON() {},
  }) as DOMRect;
if (!Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  });
}
if (!Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = zeroRect;
}
if (!document.elementFromPoint) {
  document.elementFromPoint = () => null;
}

const originalFetch = global.fetch;

function renderEditor(ui: ReactElement) {
  return renderWithProviders(<SnackbarProvider>{ui}</SnackbarProvider>, { locale: "en" });
}

describe("BlockEditor workbench extensions", () => {
  beforeEach(() => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { content: null } }),
    })) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("hideSaveBar hides the bottom save button", async () => {
    renderEditor(<BlockEditor lessonId="l-wb-1" hideSaveBar autosaveEnabled={false} />);
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
  });

  it("toolbarContainer portals Toolbar into the given element", async () => {
    const slot = document.createElement("div");
    slot.setAttribute("data-testid", "external-toolbar-slot");
    document.body.appendChild(slot);

    try {
      renderEditor(
        <BlockEditor lessonId="l-wb-2" toolbarContainer={slot} autosaveEnabled={false} />,
      );
      await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
      expect(slot.querySelector("[aria-label*='Bold']")).toBeTruthy();
    } finally {
      slot.remove();
    }
  });

  it("onSaveStateChange is not re-fired when only the callback identity changes (no update loop)", async () => {
    // Prod crash 2026-12-08 (React #185): parent passed a fresh inline handler that
    // set its own state → re-render → new handler → effect fired again → loop.
    let calls = 0;
    function Parent() {
      const [, setState] = useState<BlockSaveState | null>(null);
      return (
        <BlockEditor
          lessonId="l-wb-loop"
          hideSaveBar
          autosaveEnabled={false}
          onSaveStateChange={(s) => {
            calls += 1;
            // Cầu chì: dừng ở 50 để test ĐỎ thay vì treo nếu lặp.
            if (calls < 50) setState({ ...s });
          }}
        />
      );
    }
    renderEditor(<Parent />);
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    // Mount + loading→loaded transitions only; a loop would hit the 50 cap.
    expect(calls).toBeLessThan(10);
  });

  it("onSaveStateChange and saveRef report dirty, saving, savedAt, error and return true/false", async () => {
    const user = userEvent.setup();
    let call = 0;
    global.fetch = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return { ok: true, json: async () => ({ success: true, data: { content: null } }) };
      }
      if (call === 2) {
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }
      return { ok: false, json: async () => ({ success: false, error: "Network fail" }) };
    }) as unknown as typeof fetch;

    const states: BlockSaveState[] = [];
    const saveRef = createRef<(() => Promise<boolean>) | null>();

    renderEditor(
      <BlockEditor
        lessonId="l-wb-3"
        hideSaveBar
        saveRef={saveRef}
        onSaveStateChange={(s) => states.push(s)}
        autosaveEnabled={false}
      />,
    );

    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    await user.click(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "Updated");

    await waitFor(() => expect(states.at(-1)?.dirty).toBe(true));

    const ok = await saveRef.current?.();
    expect(ok).toBe(true);
    await waitFor(() => {
      const last = states.at(-1);
      expect(last?.dirty).toBe(false);
      expect(last?.saving).toBe(false);
      expect(last?.savedAt).toBeTruthy();
      expect(last?.error).toBe(false);
    });

    await user.type(screen.getByRole("textbox"), " more");
    const fail = await saveRef.current?.();
    expect(fail).toBe(false);
    await waitFor(() => {
      expect(states.at(-1)?.error).toBe(true);
    });
  });

  it("keeps dirty=true when user types while save request is in flight", async () => {
    const user = userEvent.setup();
    let resolveSave!: (value: Response) => void;
    let call = 0;
    global.fetch = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return { ok: true, json: async () => ({ success: true, data: { content: null } }) };
      }
      return new Promise<Response>((resolve) => {
        resolveSave = resolve;
      });
    }) as unknown as typeof fetch;

    const states: BlockSaveState[] = [];
    const saveRef = createRef<(() => Promise<boolean>) | null>();

    renderEditor(
      <BlockEditor
        lessonId="l-wb-4"
        hideSaveBar
        saveRef={saveRef}
        onSaveStateChange={(s) => states.push(s)}
        autosaveEnabled={false}
      />,
    );

    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    await user.click(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "First");

    const savePromise = saveRef.current?.();
    await waitFor(() => expect(states.at(-1)?.saving).toBe(true));

    // No ModernLoadingOverlay blocking the textbox: user can type while saving
    await user.type(screen.getByRole("textbox"), " Second");

    resolveSave({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    } as Response);

    const res = await savePromise;
    expect(res).toBe(true);
    await waitFor(() => expect(states.at(-1)?.saving).toBe(false));
    expect(states.at(-1)?.dirty).toBe(true);
  });

  it("Toolbar grouped menus (Text style, Align, Insert, More) execute commands on editor", async () => {
    const user = userEvent.setup();
    renderEditor(<BlockEditor lessonId="l-wb-5" autosaveEnabled={false} />);
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());

    await user.click(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "Hello");

    // Text style menu -> Heading 2
    await user.click(screen.getByRole("button", { name: /text style/i }));
    await user.click(screen.getByRole("menuitem", { name: /heading 2/i }));
    expect(screen.getByRole("textbox").querySelector("h2")).toBeTruthy();

    // Align menu -> Align center
    await user.click(screen.getByRole("button", { name: /^align$/i }));
    await user.click(screen.getByRole("menuitem", { name: /align center/i }));
    expect(screen.getByRole("textbox").querySelector("h2")?.getAttribute("style")).toContain(
      "text-align: center",
    );

    // More tools menu -> Subscript (menu item toggles subscript)
    await user.click(screen.getByRole("button", { name: /more tools/i }));
    const subItem = screen.getByRole("menuitem", { name: /subscript/i });
    expect(subItem).toBeInTheDocument();
    await user.click(subItem);

    // Insert menu -> Code block
    await user.click(screen.getByRole("button", { name: /^insert$/i }));
    await user.click(screen.getByRole("menuitem", { name: /code block/i }));
    expect(screen.getByRole("textbox").querySelector("pre")).toBeTruthy();
  });
});
