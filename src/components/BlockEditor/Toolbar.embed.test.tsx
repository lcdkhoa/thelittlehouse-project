import { Editor } from "@tiptap/core";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import { renderWithProviders } from "../../../test/render";
import { buildExtensions } from "./extensions";
import Toolbar from "./Toolbar";

/**
 * Gate nhúng nội dung ngoài, kiểm theo ĐỦ VAI (D-213).
 *
 * Bám harness của Toolbar.test.tsx: editor Tiptap headless thật, và các nút là
 * <Tooltip><span><IconButton/></span></Tooltip> nên aria-label nằm trên <span>
 * bọc, KHÔNG trên <button> — phải lấy qua iconBtn(), không dùng getByRole.
 * SymbolPicker/MathButton đọc useFeature nên cần EntitlementProvider thật.
 */
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => ({ flags: { billing: true } }) }));
vi.mock("@/components/ModernUpgradeModal", () => ({ default: () => null }));

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock }) }));

const actorSnapshot = { planKey: "ultra", isAdmin: false, values: {}, catalog: [] } as never;

/** `snapshot.values` là cái OwnerEntitlementProvider đọc (context dòng 41-48). */
function renderToolbar(node: ReactNode, ownerHasEmbed: boolean | null) {
  const inner =
    ownerHasEmbed === null ? (
      node
    ) : (
      <OwnerEntitlementProvider snapshot={{ values: { external_embed: ownerHasEmbed } } as never}>
        {node}
      </OwnerEntitlementProvider>
    );
  return renderWithProviders(
    <EntitlementProvider snapshot={actorSnapshot}>{inner}</EntitlementProvider>,
  );
}

const EMBED_LABEL = "Insert interactive content";
const LOCKED_LABEL = "Upgrade to Premium to embed interactive content";

describe("Toolbar — nút nhúng nội dung ngoài", () => {
  let editor: Editor;

  beforeEach(() => {
    pushMock.mockClear();
    editor = new Editor({ extensions: buildExtensions("placeholder"), content: "<p>x</p>" });
  });

  afterEach(() => {
    editor.destroy();
  });

  it("chủ khoá PREMIUM: nút mở, bấm ra dialog", async () => {
    renderToolbar(<Toolbar editor={editor} />, true);
    await userEvent.click(screen.getByRole("button", { name: /^insert$/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: EMBED_LABEL }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("chủ khoá FREE: nút hiện ổ khoá, KHÔNG mở dialog, điều hướng nâng cấp", async () => {
    renderToolbar(<Toolbar editor={editor} />, false);
    await userEvent.click(screen.getByRole("button", { name: /^insert$/i }));
    const btn = screen.getByRole("menuitem", { name: LOCKED_LABEL });
    // KHÔNG disable — disable giấu mất lý do (D-317→D-324).
    expect(btn).toBeEnabled();
    await userEvent.click(btn);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(pushMock).toHaveBeenCalledWith("/upgrade");
  });

  it("CO-TEACHER free trong khoá của chủ premium: nút MỞ (gate theo tier CHỦ KHOÁ — D-219)", async () => {
    // Provider dựng server-side từ tier chủ khoá; tier của actor không đổi kết quả.
    renderToolbar(<Toolbar editor={editor} />, true);
    await userEvent.click(screen.getByRole("button", { name: /^insert$/i }));
    expect(screen.getByRole("menuitem", { name: EMBED_LABEL })).toBeEnabled();
    expect(screen.queryByRole("menuitem", { name: LOCKED_LABEL })).toBeNull();
  });

  it("ADMIN đi qua đúng gate client đó, không có bypass riêng ở toolbar", async () => {
    renderToolbar(<Toolbar editor={editor} />, false);
    await userEvent.click(screen.getByRole("button", { name: /^insert$/i }));
    expect(screen.queryByRole("menuitem", { name: LOCKED_LABEL })).not.toBeNull();
  });

  it("không có OwnerEntitlementProvider ⇒ fail-closed (hiện ổ khoá)", async () => {
    renderToolbar(<Toolbar editor={editor} />, null);
    await userEvent.click(screen.getByRole("button", { name: /^insert$/i }));
    expect(screen.queryByRole("menuitem", { name: LOCKED_LABEL })).not.toBeNull();
    expect(screen.queryByRole("menuitem", { name: EMBED_LABEL })).toBeNull();
  });

  it("chèn xong thì document có node externalEmbed với URL đã chuẩn hoá", async () => {
    renderToolbar(<Toolbar editor={editor} />, true);
    await userEvent.click(screen.getByRole("button", { name: /^insert$/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: EMBED_LABEL }));
    await userEvent.type(
      screen.getByLabelText(/content url/i),
      "https://scratch.mit.edu/projects/10128407",
    );
    await userEvent.click(screen.getByRole("button", { name: /^insert$/i }));

    const types: string[] = [];
    editor.state.doc.descendants((n) => {
      types.push(n.type.name);
    });
    expect(types).toContain("externalEmbed");
    const json = JSON.stringify(editor.getJSON());
    expect(json).toContain("https://scratch.mit.edu/projects/10128407/embed");
  });
});
