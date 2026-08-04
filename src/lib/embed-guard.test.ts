import { describe, expect, it } from "vitest";
import { collectBlockedEmbedUrls } from "./embed-guard";

const PHET =
  "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";

describe("collectBlockedEmbedUrls", () => {
  it("cho qua URL trong allowlist", () => {
    const doc = { type: "doc", content: [{ type: "externalEmbed", attrs: { url: PHET } }] };
    expect(collectBlockedEmbedUrls(doc)).toEqual([]);
  });

  it("bắt URL ngoài allowlist", () => {
    const doc = {
      type: "doc",
      content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/x" } }],
    };
    expect(collectBlockedEmbedUrls(doc)).toEqual(["https://evil.example.com/x"]);
  });

  it("bắt cả node lồng sâu", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/y" } }],
        },
      ],
    };
    expect(collectBlockedEmbedUrls(doc)).toEqual(["https://evil.example.com/y"]);
  });

  it("bắt nguồn chưa verified (Azota) — không phải chỉ domain lạ", () => {
    const doc = {
      type: "doc",
      content: [{ type: "externalEmbed", attrs: { url: "https://azota.vn/de-thi/abc" } }],
    };
    expect(collectBlockedEmbedUrls(doc)).toEqual(["https://azota.vn/de-thi/abc"]);
  });

  it("bỏ qua node khác và doc rỗng/rác", () => {
    expect(collectBlockedEmbedUrls({ type: "doc", content: [{ type: "paragraph" }] })).toEqual([]);
    expect(collectBlockedEmbedUrls(null)).toEqual([]);
    expect(collectBlockedEmbedUrls("khong-phai-doc")).toEqual([]);
    expect(collectBlockedEmbedUrls(undefined)).toEqual([]);
  });

  it("node externalEmbed không có url thì bỏ qua, không báo chuỗi rỗng", () => {
    expect(collectBlockedEmbedUrls({ type: "doc", content: [{ type: "externalEmbed" }] })).toEqual(
      [],
    );
    expect(
      collectBlockedEmbedUrls({ type: "doc", content: [{ type: "externalEmbed", attrs: {} }] }),
    ).toEqual([]);
  });

  it("không lặp vô hạn với cấu trúc tự tham chiếu", () => {
    const node: Record<string, unknown> = { type: "doc" };
    node.content = [node];
    expect(() => collectBlockedEmbedUrls(node)).not.toThrow();
  });
});
