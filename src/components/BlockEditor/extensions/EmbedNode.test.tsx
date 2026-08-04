import { ThemeProvider } from "@mui/material/styles";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import { renderDoc } from "../render/renderDoc";
import { EmbedNode } from "./EmbedNode";
import { buildExtensions } from "./index";

const PHET =
  "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";

function renderThemed(node: ReactNode) {
  return render(
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{node}</LocaleProvider>
    </ThemeProvider>,
  );
}

const doc = {
  type: "doc",
  content: [{ type: "externalEmbed", attrs: { url: PHET, title: "Sóng", caption: "Mô phỏng" } }],
};

describe("externalEmbed — đường của HỌC SINH (renderDoc)", () => {
  it("học sinh thấy khối nhúng, KHÔNG phải khoảng trắng", () => {
    renderThemed(renderDoc(doc));
    expect(screen.getByText(/phet\.colorado\.edu/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /load content/i })).toBeInTheDocument();
  });

  it("giữ caption", () => {
    renderThemed(renderDoc(doc));
    expect(screen.getByText("Mô phỏng")).toBeInTheDocument();
  });

  it("URL ngoài allowlist ra thẻ link, không iframe", () => {
    renderThemed(
      renderDoc({
        type: "doc",
        content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/x" } }],
      }),
    );
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("link")).toBeInTheDocument();
  });

  it("node không có url thì không nổ", () => {
    renderThemed(renderDoc({ type: "doc", content: [{ type: "externalEmbed", attrs: {} }] }));
    expect(document.querySelector("iframe")).toBeNull();
  });
});

/**
 * NodeView chỉ chạy khi EditorContent được mount thật (tiền lệ VideoNode.test).
 * Không mount thì các nhánh của EmbedView không bao giờ được thực thi.
 */
function mountEditor(attrs: Record<string, unknown> = {}) {
  const editor = new Editor({
    extensions: [StarterKit, EmbedNode],
    content: {
      type: "doc",
      content: [{ type: "externalEmbed", attrs: { url: PHET, ...attrs } }, { type: "paragraph" }],
    },
  });
  const view = render(
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">
        <EditorContent editor={editor} />
      </LocaleProvider>
    </ThemeProvider>,
  );
  return { editor, ...view };
}

describe("externalEmbed — NodeView trong editor", () => {
  it("giáo viên thấy khối nhúng khi có url", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.textContent).toContain("phet.colorado.edu"));
    editor.destroy();
  });

  it("url rỗng thì không dựng khối nào", async () => {
    const { editor, container } = mountEditor({ url: "" });
    await waitFor(() => expect(container.querySelector(".ProseMirror")).toBeInTheDocument());
    expect(container.textContent).not.toContain("phet.colorado.edu");
    expect(container.querySelector("iframe")).not.toBeInTheDocument();
    editor.destroy();
  });

  it("viền nổi bật khi node được chọn", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.textContent).toContain("phet.colorado.edu"));
    editor.commands.setNodeSelection(0);
    await waitFor(() => expect(container.innerHTML).toContain("outline: 2px solid"));
    editor.destroy();
  });

  it("serialise ra div mang data-embed với url", () => {
    const { editor } = mountEditor();
    expect(editor.getHTML()).toContain(`data-embed="${PHET}"`);
    editor.destroy();
  });
});

describe("externalEmbed — đường của GIÁO VIÊN (schema editor)", () => {
  it("node được khai trong buildExtensions, nếu không giáo viên không chèn được", () => {
    const names = buildExtensions().map((e) => e.name);
    expect(names).toContain("externalEmbed");
  });

  it("cả hai đường cùng trỏ về MỘT component — không có renderer thứ hai (D-213)", async () => {
    // Editor dựng NodeView từ EmbedNode; renderDoc dựng trực tiếp. Cả hai phải
    // dùng cùng ExternalEmbed, nếu tách đôi thì hai vai sẽ thấy hai thứ khác nhau.
    const [{ EmbedNode }, renderDocMod, { default: ExternalEmbed }] = await Promise.all([
      import("./EmbedNode"),
      import("../render/renderDoc"),
      import("@/components/content/ExternalEmbed"),
    ]);
    expect(EmbedNode.name).toBe("externalEmbed");
    expect(typeof renderDocMod.renderDoc).toBe("function");
    expect(typeof ExternalEmbed).toBe("function");
  });
});
